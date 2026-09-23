const test = require('node:test');
const assert = require('node:assert/strict');

const { ChatViewController, CHAT_HOME, isAuthCompletionNavigation, isTransientChatLoadError } = require('../electron/chatViewController');

test('authentication completes only after leaving ChatGPT callback routes', () => {
  assert.equal(isAuthCompletionNavigation('https://chatgpt.com/auth/callback/email?code=demo'), false);
  assert.equal(isAuthCompletionNavigation('https://chatgpt.com/api/auth/callback/auth0?code=demo'), false);
  assert.equal(isAuthCompletionNavigation('https://chatgpt.com/login'), false);
  assert.equal(isAuthCompletionNavigation('https://chatgpt.com/'), true);
  assert.equal(isAuthCompletionNavigation('https://chatgpt.com/c/123'), true);
  assert.equal(isAuthCompletionNavigation('https://auth.openai.com/log-in'), false);
});

test('post-login refresh reloads ChatGPT even when the main URL is unchanged', async () => {
  const calls = [];
  const controller = new ChatViewController({ window: {}, log: { warn() {} }, settings: {} });
  controller.view = { webContents: {
    isDestroyed: () => false,
    getURL: () => CHAT_HOME,
    stop: () => calls.push('stop'),
    loadURL: (url) => { calls.push(url); return Promise.resolve(); },
    navigationHistory: { canGoBack: () => false, canGoForward: () => false }
  } };
  await controller.openUrl(CHAT_HOME, { force: true });
  assert.deepEqual(calls, ['stop', CHAT_HOME]);
});

test('blank ChatGPT pages get one cache-bypassing recovery attempt', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'electron', 'chatViewController.js'), 'utf8');
  assert.match(source, /blankRecoveryAttempt < 1/);
  assert.match(source, /reloadIgnoringCache\(\)/);
  assert.match(source, /pageReady: this\.pageReady/);
});

test('chat recovery classifies transient stream and network load errors', () => {
  assert.equal(isTransientChatLoadError('ERR_HTTP2_PROTOCOL_ERROR'), true);
  assert.equal(isTransientChatLoadError('ERR_INCOMPLETE_CHUNKED_ENCODING'), true);
  assert.equal(isTransientChatLoadError('ERR_CONNECTION_RESET'), true);
  assert.equal(isTransientChatLoadError('ERR_CONNECTION_CLOSED'), true);
  assert.equal(isTransientChatLoadError('ERR_TIMED_OUT'), true);
  assert.equal(isTransientChatLoadError('ERR_NETWORK_CHANGED'), true);
});

test('chat recovery does not retry permanent or application-level errors', () => {
  assert.equal(isTransientChatLoadError('ERR_NAME_NOT_RESOLVED'), false);
  assert.equal(isTransientChatLoadError('ERR_CERT_DATE_INVALID'), false);
  assert.equal(isTransientChatLoadError('连接已中断。正在等待完整回复'), false);
});
