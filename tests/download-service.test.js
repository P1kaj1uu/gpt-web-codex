const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { DownloadService, safeFilename, uniquePath } = require('../electron/services/downloadService');

test('attachment names are sanitized and cannot escape the workspace', () => {
  assert.equal(safeFilename('..\\bad:name?.docx'), '.._bad_name_.docx');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'download-service-'));
  const first = uniquePath(root, '..\\report.docx');
  assert.equal(path.dirname(first), root);
  fs.writeFileSync(first, 'one');
  assert.match(path.basename(uniquePath(root, '..\\report.docx')), /\(1\)\.docx$/);
});

test('attachment names avoid Windows device names', () => {
  assert.equal(safeFilename('CON'), '_CON');
  assert.equal(safeFilename('com1.txt'), '_com1.txt');
  assert.equal(safeFilename('NUL .txt'), '_NUL .txt');
  assert.equal(safeFilename('normal.txt'), 'normal.txt');
});

test('simultaneous downloads reserve distinct paths and listeners can be removed', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'download-service-'));
  const electronSession = new EventEmitter();
  const service = new DownloadService({ electronSession, settings: { load: () => ({ workspace: root }) }, log: {}, onState() {} });
  const targets = [];
  const item = () => Object.assign(new EventEmitter(), {
    getFilename: () => 'result.txt',
    getTotalBytes: () => 0,
    setSavePath: (target) => targets.push(target)
  });
  try {
    service.bind();
    service.bind();
    assert.equal(electronSession.listenerCount('will-download'), 1);
    electronSession.emit('will-download', {}, item());
    electronSession.emit('will-download', {}, item());
    assert.deepEqual(targets.map((target) => path.basename(target)), ['result.txt', 'result (1).txt']);
    service.unbind();
    assert.equal(electronSession.listenerCount('will-download'), 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('downloads are cancelled when no authorized workspace exists', () => {
  const electronSession = new EventEmitter();
  const states = [];
  let cancelled = false;
  new DownloadService({ electronSession, settings: { load: () => ({ workspace: '' }) }, log: {}, onState: (state) => states.push(state) }).bind();
  electronSession.emit('will-download', {}, { cancel: () => { cancelled = true; } });
  assert.equal(cancelled, true);
  assert.equal(states[0].status, 'interrupted');
  assert.match(states[0].error, /工作区/);
});

test('cancelled downloads expose a visible terminal error', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'download-service-'));
  const electronSession = new EventEmitter();
  const item = new EventEmitter();
  item.getFilename = () => 'result.txt';
  item.getTotalBytes = () => 10;
  item.setSavePath = () => {};
  const states = [];
  new DownloadService({ electronSession, settings: { load: () => ({ workspace: root }) }, log: {}, onState: (state) => states.push(state) }).bind();
  electronSession.emit('will-download', {}, item);
  item.emit('done', {}, 'cancelled');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(states.at(-1).status, 'cancelled');
  assert.match(states.at(-1).error, /取消/);
});
