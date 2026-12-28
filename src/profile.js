const PLATFORM_USAGE_URL = 'https://platform.deepseek.com/usage';

const PROFILE_MONTHS = 12;

function profileDayKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** 从「有活动的日期」计算当前与最长连续天数。 */
function buildProfileStreaks(days) {
  const unique = [...new Set(days)].sort();
  if (!unique.length) return { current: 0, longest: 0 };
  let longest = 1;
  let run = 1;
  for (let index = 1; index < unique.length; index += 1) {
    const previous = Date.parse(unique[index - 1]);
    const current = Date.parse(unique[index]);
    if (current - previous === 86400000) { run += 1; longest = Math.max(longest, run); } else run = 1;
  }
  const today = profileDayKey(new Date());
  const previousDay = key => new Date(Date.parse(key) - 86400000).toISOString().slice(0, 10);
  const yesterday = previousDay(today);
  let current = 0;
  if (unique.includes(today) || unique.includes(yesterday)) {
    let cursor = unique.includes(today) ? today : yesterday;
    while (unique.includes(cursor)) {
      current += 1;
      cursor = previousDay(cursor);
    }
  }
  return { current, longest };
}

/** 最近 12 个月的日历网格：每列一周，每行一天；最后一列对齐到本周。 */
function buildProfileGrid(activity, now = new Date()) {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end.getFullYear(), end.getMonth() - (PROFILE_MONTHS - 1), 1);
  const first = new Date(start);
  first.setDate(first.getDate() - first.getDay());
  const weeks = [];
  let cursor = new Date(first);
  while (cursor <= end) {
    const week = [];
    for (let day = 0; day < 7; day += 1) {
      const key = profileDayKey(cursor);
      week.push({ key, count: activity.get(key) || 0, future: cursor < start || cursor > end, month: cursor.getMonth() });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }
  return weeks;
}

function formatProfileMoney(wallets, fallback = '—') {
  if (!Array.isArray(wallets) || !wallets.length) return fallback;
  const valid = wallets.filter(row => row?.balance != null && Number.isFinite(Number(row.balance)));
  if (!valid.length) return fallback;
  return valid.map(wallet => `${wallet.currency === 'CNY' ? '¥' : '$'}${Number(wallet.balance).toFixed(2)}`).join(' / ');
}

// 只从 DSH 只读历史提取时间与用量。分页结束后不保留消息正文或工具内容。
// 2026-12-28 快照，人民币 / 百万 Token，按未命中输入、缓存命中、输出排列。
// https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
const PROFILE_RATES = {
  'deepseek-flash': [1, 0.02, 4],
  'deepseek-v4-flash': [1, 0.02, 4],
  'deepseek-v4-flash-vision-exp': [1, 0.02, 4],
  'deepseek-v4-pro': [4.5, 0.15, 13.5]
};

function profileEstimate(sample) {
  const { provider, model, time, input, hit, output } = sample;
  if (!['deepseek-account', 'deepseek'].includes(provider) || !Object.hasOwn(PROFILE_RATES, model) || !time) return null;
  const [uncached, cached, generated] = PROFILE_RATES[model];
  const china = new Date(time + 8 * 3600000);
  const hour = china.getUTCHours();
  const weekday = china.getUTCDay();
  const peak = weekday >= 1 && weekday <= 5 && ((hour >= 9 && hour < 12) || (hour >= 14 && hour < 18));
  return (input * uncached + hit * cached + output * generated) * (peak ? 2 : 1) / 1e6;
}

function profileSample(event) {
  if (!event?.data || !Number.isFinite(event.time)) return null;
  const { type, data, time } = event;
  const { turn, step } = data;
  if (type === 'turn/start' || type === 'turn/end' || type === 'llm/retry-started') return { type, time, turn, step };
  if (type !== 'assistant/message' && type !== 'assistant/attempt') return null;
  const stream = Array.isArray(data.stream) ? data.stream : [];
  const usage = data.usage ?? stream.findLast(row => row.chunk?.type === 'usage')?.chunk.usage;
  if (!usage) return null;
  const { inputTokens, outputTokens, cacheReadTokens = 0, cacheWriteTokens = 0 } = usage;
  if (![inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
  const route = data.message?.source ?? data.source;
  return {
    type, time, turn, step, provider: route?.provider, model: route?.model,
    input: inputTokens + cacheWriteTokens, hit: cacheReadTokens, output: outputTokens,
    closed: type === 'assistant/attempt' && stream.some(row => row.chunk?.type === 'finish')
  };
}

// 与宿主 tokenUsage 一致，同一步的更新替换前一次采样，真正的重试单独计量。
function profileFold(samples) {
  const starts = new Map();
  const days = new Set();
  const requests = [];
  let last = null;
  let longest = null;
  for (const sample of samples) {
    const { type, turn, step, time } = sample;
    if (type === 'turn/start') {
      starts.set(turn, time);
      days.add(profileDayKey(time));
    } else if (type === 'turn/end') {
      const elapsed = time - starts.get(turn);
      if (Number.isFinite(elapsed) && elapsed >= 0) longest = Math.max(longest ?? 0, elapsed);
      starts.delete(turn);
    } else {
      const same = last && last.turn === turn && last.step === step;
      if (type === 'llm/retry-started') {
        if (same) last = null;
        continue;
      }
      if (same) requests.pop();
      requests.push(sample);
      last = sample.closed ? null : sample;
    }
  }
  return { requests, longest, days };
}

async function readProfileSession(remote, sessionId, signal) {
  const pages = [];
  let beforeSeq, throughSeq;
  for (;;) {
    signal.throwIfAborted();
    const request = { address: { kind: 'session', sessionId }, maxMessages: 50 };
    if (beforeSeq !== undefined) Object.assign(request, { beforeSeq, throughSeq });
    const result = await remote.events(request, signal);
    const page = result?.ok ? result.value : null;
    if (!Array.isArray(page?.records)) throw new Error('无法读取会话用量');
    throughSeq ??= page.cursor;
    const samples = [];
    for (const { event } of page.records) {
      const sample = profileSample(event);
      if (sample) samples.push(sample);
    }
    pages.push(samples);
    if (!page.hasMore) break;
    const first = page.records[0]?.event?.seq;
    if (!Number.isSafeInteger(first) || first <= 0 || first >= (beforeSeq ?? Infinity)) throw new Error('会话分页异常');
    beforeSeq = first;
  }
  return profileFold(pages.reverse().flat());
}

async function loadProfileUsage(remote, sessions, signal, now = new Date()) {
  const month = profileDayKey(now).slice(0, 7);
  const stats = { tokens: 0, hit: 0, prompt: 0, amount: 0, monthly: 0, billed: 0, requests: 0,
    longest: null, read: 0, activity: new Map() };
  for (const session of sessions) {
    signal.throwIfAborted();
    // 分支可能带有完整的父会话记录，不能把继承部分再次计费。
    if (session.parentId || session.origin === 'rewind' || session.origin === 'side') continue;
    let summary;
    try { summary = await readProfileSession(remote, session.id ?? session.sessionId, signal); }
    catch { signal.throwIfAborted(); continue; }
    stats.read++;
    if (summary.longest !== null) stats.longest = Math.max(stats.longest ?? 0, summary.longest);
    for (const day of summary.days) if (day) stats.activity.set(day, (stats.activity.get(day) ?? 0) + 1);
    for (const row of summary.requests) {
      stats.requests++;
      stats.tokens += row.input + row.hit + row.output;
      stats.prompt += row.input + row.hit;
      stats.hit += row.hit;
      const cost = profileEstimate(row);
      if (cost === null) continue;
      stats.billed++;
      stats.amount += cost;
      if (profileDayKey(row.time)?.slice(0, 7) === month) stats.monthly += cost;
    }
  }
  return stats;
}

/** 个人浮层：由齿轮菜单挂载，portal 到 body，Esc/遮罩/右上角关闭。 */
function ProfileOverlay({ ctx, onClose }) {
  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return createPortal(h('div', { className: 'dsc-ui dsc-profile-layer', role: 'dialog', 'aria-modal': 'true', 'aria-label': '个人' },
    h('div', { className: 'dsc-profile-backdrop', 'aria-hidden': true, onClick: onClose }),
    h('div', { className: 'dsc-profile-sheet' },
      h('button', { type: 'button', className: 'dsc-profile-close', 'aria-label': '关闭', onClick: onClose }, '\u00d7'),
      h(ProfileMain, { ctx }))), document.body);
}

function ProfileMain({ ctx }) {
  const catalog = useSource(ctx.sessions.list);
  const [refresh, setRefresh] = useState(0);
  const [account, setAccount] = useState({ status: 'loading', profile: null, wallets: [], bonus: [] });
  useEffect(() => {
    let alive = true;
    const client = {
      version: ctx.modules.manifest.release?.version,
      locale: ctx.locale.getSnapshot().active,
      timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60
    };
    const read = (promise, pick) => promise.then(result => {
      if (!result?.ok) return null;
      const details = result.value;
      return details?.status === 'ready' ? pick(details) : null;
    }).catch(() => null);
    Promise.allSettled([
      read(ctx.remote.account.getProfile(client), details => details.value),
      typeof ctx.remote.account.getBalance === 'function'
        ? read(ctx.remote.account.getBalance(client), details => ({ wallets: details.value || [], bonus: details.bonusWallets || [] }))
        : Promise.resolve(null)
    ]).then(([profile, balance]) => {
      if (!alive) return;
      setAccount({
        status: 'ready',
        profile: profile.status === 'fulfilled' ? profile.value : null,
        wallets: balance.status === 'fulfilled' ? balance.value?.wallets || [] : [],
        bonus: balance.status === 'fulfilled' ? balance.value?.bonus || [] : []
      });
    });
    return () => { alive = false; };
  }, [ctx, refresh]);

  // 本次打开固定一份目录快照，不在流式更新时反复拉取历史。
  const [sessions, setSessions] = useState(null);
  const snapshot = () => catalog.ids.flatMap(id => {
    const row = catalog.byId[id];
    return row && row.origin !== 'subagent' && !row.blank ? [{ id, origin: row.origin, parentId: row.parentId }] : [];
  });
  useEffect(() => {
    if (sessions === null && (catalog.phase !== 'loading' || catalog.ids.length)) setSessions(snapshot());
  }, [catalog, sessions]);
  const [usage, setUsage] = useState(null);
  useEffect(() => {
    if (!sessions) return;
    const controller = new AbortController();
    const { signal } = controller;
    setUsage(null);
    loadProfileUsage(ctx.remote.session, sessions, signal).then(result => {
      if (!signal.aborted) setUsage(result);
    }).catch(() => { if (!signal.aborted) setUsage({ read: 0 }); });
    return () => controller.abort();
  }, [ctx, sessions]);
  const activity = usage?.activity ?? new Map();
  const grid = buildProfileGrid(activity);
  const streaks = buildProfileStreaks([...activity.keys()]);
  const peak = Math.max(0, ...activity.values());
  const missing = !usage ? '统计中…' : !usage.read && sessions?.length ? '读取失败' : '暂无记录';
  const cost = value => !usage?.billed ? (usage?.requests ? '暂无定价' : missing)
    : value > 0 && value < 0.01 ? '< ¥0.01' : '¥' + value.toFixed(2);
  const wallet = rows => formatProfileMoney(rows, account.status === 'loading' ? '读取中…' : '未获取');
  const metric = (label, value, hint) => h('div', { className: 'dsc-profile-card' },
    h('span', null, label), h('strong', null, value), h('small', null, hint));
  const link = (label, url) => h('a', { className: 'dsc-profile-link', href: url, target: '_blank', rel: 'noopener noreferrer' },
    label, h(Icon, { name: 'arrowUpRight', size: 14 }));
  const monthName = (week, index) => {
    const day = week.find(item => item.key.endsWith('-01') && !item.future);
    return day && index < grid.length - 1 ? (day.month + 1) + '月' : '';
  };
  const refreshAll = () => { setSessions(snapshot()); setRefresh(n => n + 1); };
  const loaded = usage && usage.read > 0;
  return h('div', { className: 'dsc-ui dsc-profile' },
    h('header', { className: 'dsc-profile-head' },
      h('span', { className: 'dsc-profile-avatar' }, account.profile?.avatarUrl
        ? h('img', { src: account.profile.avatarUrl, alt: '' }) : h(Icon, { name: 'chat', size: 24 })),
      h('div', { className: 'dsc-profile-identity' },
        h('strong', null, account.profile?.name || (account.status === 'loading' ? '正在读取账号…' : '本地用量')),
        h('span', null, 'DeepSeek Harness')),
      h('div', { className: 'dsc-wallets' },
        h('div', null, h('span', null, '充值余额'), h('strong', null, wallet(account.wallets))),
        h('div', null, h('span', null, '赠送余额'), h('strong', null, wallet(account.bonus))))),
    h('section', { className: 'dsc-profile-block' },
      h('div', { className: 'dsc-profile-title' }, h('h2', null, '本机用量'),
        h('button', { type: 'button', onClick: refreshAll, className: 'dsc-profile-refresh', disabled: !usage,
          'aria-label': '刷新用量', title: '刷新用量' }, h(IconRefreshOutlineRegular, { size: 15 }))),
      h('div', { className: 'dsc-profile-stats', 'aria-live': 'polite' },
        metric('Token 消耗', usage?.requests ? usage.tokens.toLocaleString('zh-CN') : missing,
          usage?.prompt ? '缓存命中 ' + (100 * usage.hit / usage.prompt).toFixed(1) + '%' : '含输入与输出'),
        metric('最长任务用时', usage?.longest != null ? bodyDuration(usage.longest) : missing, '按已结束的回合统计'),
        metric('本月预估费用', cost(usage?.monthly), '本月 1 日至今'),
        metric('累计预估费用', cost(usage?.amount), usage?.requests ? '已计价 ' + usage.billed + ' / ' + usage.requests + ' 次' : '按可计价的模型统计')),
      h('div', { className: 'dsc-profile-note' },
        h('span', null, '按 ', link('公开单价', 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/'),
          ' 估算模型费用，实际扣费以平台账单为准。'),
        link('查看平台用量', PLATFORM_USAGE_URL)),
      usage && usage.read < sessions.length && h('p', { className: 'dsc-profile-warning', role: 'status' },
        '已统计 ' + usage.read + ' / ' + sessions.length + ' 个会话。分支和读取失败的会话未计入。')),
    h('section', { className: 'dsc-profile-block dsc-profile-activity' },
      h('div', { className: 'dsc-profile-title' }, h('h2', null, '使用活动'), h('span', null, '近 12 个月')),
      h('div', { className: 'dsc-profile-summary' },
        [['会话总数', sessions?.length], ['活跃天数', activity.size], ['连续天数', streaks.current],
          ['最长连续', streaks.longest], ['单日会话峰值', peak]].map(([name, n], i) =>
          h('span', { key: name }, name, h('b', null, (i === 0 ? n != null : loaded || sessions?.length === 0) ? n : usage ? '未获取' : '…')))),
      h('div', { className: 'dsc-profile-heatmap', role: 'img', 'aria-label': '近 12 个月每日活跃会话数' },
        grid.map((week, index) => h('div', { key: index, className: 'dsc-profile-week' },
          h('span', { className: 'dsc-profile-month' }, monthName(week, index)),
          week.map(day => h('span', {
            key: day.key,
            className: 'dsc-profile-day' + (day.future ? ' is-future' : ''),
            'data-level': day.count === 0 ? 0 : day.count <= 1 ? 1 : day.count <= 3 ? 2 : day.count <= 6 ? 3 : 4,
            title: day.future ? undefined : day.key + ' · ' + day.count + ' 个会话'
          }))))),
      h('div', { className: 'dsc-profile-heatmap-meta' },
        h('span', null, '按每天发起任务的会话数统计，同一会话当天只计一次。'),
        h('span', { className: 'dsc-profile-legend' }, '少', [0, 1, 2, 3, 4].map(level => h('i', { key: level, 'data-level': level })), '多'))));
}
