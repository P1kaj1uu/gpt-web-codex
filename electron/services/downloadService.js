const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function safeFilename(value) {
  const cleaned = String(value || 'attachment').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').slice(0, 180);
  if (!cleaned) return 'attachment';
  const stem = cleaned.split('.')[0].replace(/[. ]+$/g, '');
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem) ? `_${cleaned}` : cleaned;
}

function uniquePath(root, filename, reserved = new Set()) {
  const parsed = path.parse(safeFilename(filename));
  let candidate = path.join(root, parsed.base);
  for (let index = 1; fs.existsSync(candidate) || reserved.has(candidate); index += 1) candidate = path.join(root, `${parsed.name} (${index})${parsed.ext}`);
  return candidate;
}

function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

class DownloadService {
  constructor({ electronSession, settings, log, onState = () => {} }) {
    this.electronSession = electronSession;
    this.settings = settings;
    this.log = log;
    this.onState = onState;
    this.activePaths = new Set();
    this.downloadListener = null;
  }

  bind() {
    if (this.downloadListener) return;
    this.downloadListener = (_event, item) => {
      const workspace = String(this.settings.load().workspace || '').trim();
      let validWorkspace = false;
      try { validWorkspace = Boolean(workspace && fs.statSync(workspace).isDirectory()); } catch { /* removed or inaccessible */ }
      if (!validWorkspace) {
        item.cancel();
        this.onState({ status: 'interrupted', error: '未选择有效工作区，附件未自动保存。' });
        return;
      }
      const target = uniquePath(path.resolve(workspace), item.getFilename(), this.activePaths);
      this.activePaths.add(target);
      item.setSavePath(target);
      const startedAt = Date.now();
      this.onState({ status: 'progressing', path: target, receivedBytes: 0, totalBytes: item.getTotalBytes() });
      item.on('updated', (_e, state) => this.onState({
        status: state,
        path: target,
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes()
      }));
      item.once('done', async (_e, state) => {
        this.activePaths.delete(target);
        const payload = { status: state, path: target, durationMs: Date.now() - startedAt };
        if (state === 'completed') {
          try {
            const stat = fs.statSync(target);
            payload.size = stat.size;
            payload.sha256 = await sha256(target);
            this.log.info('ChatGPT 附件已自动保存到工作区', payload);
          } catch (error) { payload.error = error.message; }
        } else payload.error = state === 'cancelled' ? '附件下载已取消。' : '附件下载已中断。';
        this.onState(payload);
      });
    };
    this.electronSession.on('will-download', this.downloadListener);
  }

  unbind() {
    if (!this.downloadListener) return;
    this.electronSession.removeListener('will-download', this.downloadListener);
    this.downloadListener = null;
  }
}

module.exports = { DownloadService, safeFilename, uniquePath };
