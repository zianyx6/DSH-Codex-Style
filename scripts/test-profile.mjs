import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';

// 个人主页只读宿主公开数据：账号资料、钱包、会话历史。预估费用与实际账单分开。
const [profileSource, chrome, css, bundle, clientSource] = await Promise.all([
  readFile(new URL('../src/profile.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/chrome.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/style.css', import.meta.url), 'utf8'),
  readFile(new URL('../lib/client.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/client.js', import.meta.url), 'utf8')
]);

test('个人页由齿轮菜单直接挂载浮层', () => {
  assert.match(profileSource, /function ProfileOverlay\(\{ ctx, onClose \}\)/, '浮层组件');
  assert.match(profileSource, /className: 'dsc-profile-sheet'/, '浮层卡片');
  assert.match(chrome, /title: '个人', detail: '用量与统计'/, '菜单入口');
  assert.match(chrome, /setProfileOpen\(true\)/, '点击打开');
  assert.match(chrome, /h\(ProfileOverlay, \{ ctx, onClose/, '菜单组件内挂载浮层');
  assert.match(css, /\.dsc-profile-sheet/, '浮层样式');
  assert.match(clientSource, /ctx\.inject\(\[[^\]]*'sessions'[^\]]*'workspaces'[^\]]*'uiWorkspace'[^\]]*\]/, '齿轮作用域注入会话/工作区/打开会话');
});

test('Windows 个人页遮罩和滚动区避开完整标题栏，网页端默认不留空', () => {
  assert.ok(css.includes('html[data-windows-titlebar] .dsc-profile-layer { --dsc-profile-top: var(--dsh-windows-titlebar-height, 40px); }'));
  assert.ok(css.includes('.dsc-profile-layer { position: fixed; inset: var(--dsc-profile-top, 0px) 0 0;'));
  for (const gap of ['48px', '28px']) {
    assert.ok(css.includes('max-height: calc(100dvh - var(--dsc-profile-top, 0px) - ' + gap + ')'));
  }
});

test('只展示真实可得数据，消费金额交给平台', () => {
  assert.match(profileSource, /ctx\.remote\.account\.getProfile\(client\)/, '读取资料');
  assert.match(profileSource, /ctx\.remote\.account\.getBalance\(client\)/, '读取余额');
  assert.match(profileSource, /formatProfileMoney/, '余额格式化');
  assert.match(profileSource, /platform\.deepseek\.com\/usage/, '平台用量页入口');
  assert.match(profileSource, /实际扣费以平台账单为准/, '不伪造消费金额');
  for (const label of ['Token 消耗', '单日会话峰值', '最长任务用时', '累计预估费用', '本月预估费用']) assert.ok(profileSource.includes(`\u0027${label}\u0027`), `${label} 卡片`);
  assert.doesNotMatch(profileSource, /最近会话/, '已移除最近会话');
  assert.doesNotMatch(profileSource, /洞察/, '已移除洞察');
  assert.doesNotMatch(profileSource, /account\.profile\?\.contact/, '昵称下不再显示联系方式');
  assert.match(css, /\.dsc-profile, \.dsc-profile \* \{ font-family: [^}]*Microsoft YaHei[^}]*\}/, '页内固定含中文的系统字体栈');
  assert.doesNotMatch(css, /\.dsc-profile, \.dsc-profile \* \{ font-family: var\(--cx-font-sans\)/, '不再跟随外观字体');
  assert.doesNotMatch(profileSource, /累计消费/, '没有编造的累计消费卡片');
});

test('活动统计：按天聚合、连续天数、日历网格', async () => {
  const window = { __ModuleLoader__: { load: definition => { window.__definition = definition; } } };
  const document = { body: {}, head: { appendChild() {} }, documentElement: {} };
  new Script(bundle.replace('    return module.exports;', 'module.exports.fixture = { loadProfileUsage, buildProfileStreaks, buildProfileGrid }; return module.exports;'), { filename: 'dsh-codex-style/client.js' })
    .runInNewContext({ window, document, console: { warn() {}, error() {} } });
  const factory = window.__definition.factory;
  const plugin = factory(name => {
    if (name === 'react') return { Component: class {} };
    if (name === '@deepseek-ai/dsh-client-store') return { createSnapshotStore: initial => ({ getSnapshot: () => initial, set() {}, subscribe: () => () => {} }) };
    return {};
  });
  const { loadProfileUsage, buildProfileStreaks, buildProfileGrid } = plugin.fixture;

  const today = new Date();
  const iso = daysAgo => new Date(today.getTime() - daysAgo * 86400000);
  const { activity } = await loadProfileUsage({
    async events({ address }) {
      const times = [[0, 0, 1], [0], [3]][address.sessionId];
      return { ok: true, value: { records: times.map((day, turn) => ({
        event: { type: 'turn/start', time: +iso(day), data: { turn } }
      })) } };
    }
  }, [0, 1, 2].map(id => ({ id })), new AbortController().signal);
  assert.equal([...activity.values()].reduce((sum, value) => sum + value, 0), 4, '按天累计会话数');
  assert.equal(activity.size, 3, '三天有活动');

  const streaks = buildProfileStreaks([...activity.keys()]);
  assert.equal(streaks.current, 2, '今天与昨天算连续两天');
  assert.equal(streaks.longest, 2, '最长连续两天');

  const grid = buildProfileGrid(activity, today);
  assert.ok(grid.length >= 48 && grid.length <= 58, '约 12 个月的周数');
  assert.ok(grid.every(week => week.length === 7), '每周 7 天');
  assert.ok(grid.flat().some(day => day.count === 2), '网格包含当天计数');
  assert.ok(grid.at(-1).filter(day => day.future).length < 7, '只有末尾少量未来格');
});

const { loadProfileUsage, profileEstimate, profileSample } = new Script(profileSource +
  '\n;({loadProfileUsage,profileEstimate,profileSample})').runInNewContext({});
const flash = { provider: 'deepseek-account', model: 'deepseek-flash' };
const time = Date.UTC(2026, 11, 14, 1);
const event = (seq, type, data, at = time) => ({ event: { seq, type, data: { turn: 1, step: 0, ...data }, time: at } });
const message = (seq, count, at = time) => event(seq, 'assistant/message', {
  message: { source: flash }, usage: { inputTokens: count, cacheReadTokens: 10, outputTokens: 5, reasoningTokens: 4 }
}, at);

test('分页固定游标，合并同一步的采样，跨重试和跨月单独计量', async () => {
  const records = [
    event(0, 'turn/start', {}), message(1, 12, Date.UTC(2026, 10, 15)),
    event(2, 'llm/retry-started', {}),
    event(3, 'assistant/attempt', { stream: [{ type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 7, outputTokens: 3 } } }] }),
    message(4, 8), event(5, 'turn/end', {}, time + 3010)
  ];
  const calls = [];
  const stats = await loadProfileUsage({
    async events(request) {
      calls.push(request);
      const older = request.beforeSeq === 4;
      return { ok: true, value: { cursor: 5, records: older ? records.slice(0, 4) : records.slice(4), hasMore: !older } };
    }
  }, [{ id: 'test' }], new AbortController().signal, new Date(time));
  assert.equal(calls.length, 2);
  assert.equal(calls[1].throughSeq, 5);
  assert.equal(stats.longest, 3010);
  assert.equal(stats.tokens, 50);
  assert.equal(stats.hit, 20);
  assert.equal(stats.requests, 2);
  assert.equal(stats.billed, 2);
  assert.ok(stats.amount > stats.monthly && stats.monthly > 0);
});

test('高峰、周末、缓存和未定价模型分别处理', () => {
  const row = { ...flash, input: 1e6, hit: 1e6, output: 1e6, time };
  assert.equal(profileEstimate(row), 10.04);
  assert.equal(profileEstimate({ ...row, time: time - 86400000 }), 5.02);
  assert.equal(profileEstimate({ ...row, model: 'deepseek-v4-pro' }), 36.3);
  assert.equal(profileEstimate({ ...row, provider: 'other' }), null);
  assert.equal(profileEstimate({ ...row, model: 'unknown' }), null);
  assert.equal(profileSample(event(1, 'assistant/message', { usage: { inputTokens: -3, outputTokens: 2 } }).event), null);
});

test('分支不重复计费，读取失败不影响其他会话，取消后停止读取', async () => {
  const sessions = [{ id: 'broken' }, { id: 'ok' }, { id: 'fork', parentId: 'ok' }];
  const remote = { async events({ address }) {
    if (address.sessionId === 'broken') throw new Error('missing');
    return { ok: true, value: { records: [message(0, 5)] } };
  } };
  const controller = new AbortController();
  const result = await loadProfileUsage(remote, sessions, controller.signal);
  assert.equal(result.read, 1);
  assert.equal(result.tokens, 20);
  assert.equal(result.longest, null);
  controller.abort();
  await assert.rejects(loadProfileUsage(remote, sessions, controller.signal), { name: 'AbortError' });
});
