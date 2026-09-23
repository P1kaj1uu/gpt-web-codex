const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const VERSION = '3.12.13';

function runtimeTarget(root, arch = process.arch) {
  if (!['arm64', 'x64'].includes(arch)) throw new Error(`不支持的 macOS 架构：${arch}`);
  return path.join(root, 'resources', 'native-python', `darwin-${arch}`);
}

function usable(python, arch = process.arch) {
  const result = spawnSync(python, ['--version'], { encoding: 'utf8' });
  const binary = spawnSync('/usr/bin/file', ['-b', python], { encoding: 'utf8' });
  const expectedArch = arch === 'arm64' ? 'arm64' : 'x86_64';
  return !result.error && result.status === 0
    && `${result.stdout}${result.stderr}`.trim() === `Python ${VERSION}`
    && binary.status === 0 && binary.stdout.includes(expectedArch);
}

function prepare(root = path.resolve(__dirname, '..'), arch = process.arch) {
  if (process.platform !== 'darwin') throw new Error('macOS 便携运行时只能在 macOS 构建机上准备。');
  const target = runtimeTarget(root, arch);
  const python = path.join(target, 'bin', 'python3');
  if (usable(python, arch)) return target;
  if (spawnSync('uv', ['--version']).status !== 0) {
    throw new Error('构建 macOS 安装包需要 uv：请先执行 brew install uv。');
  }
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gpt-webcodex-python-'));
  const uvArch = arch === 'arm64' ? 'aarch64' : 'x86_64';
  try {
    const result = spawnSync('uv', [
      'python', 'install', `cpython-${VERSION}-macos-${uvArch}-none`,
      '--install-dir', temporary, '--no-bin', '--reinstall'
    ], { stdio: 'inherit', env: { ...process.env, UV_CACHE_DIR: path.join(os.tmpdir(), 'gpt-webcodex-uv-cache') } });
    if (result.status !== 0) throw new Error('uv 下载 macOS 便携 Python 失败。');
    const source = fs.readdirSync(temporary)
      .map((name) => path.join(temporary, name))
      .find((candidate) => usable(path.join(candidate, 'bin', 'python3'), arch));
    if (!source) throw new Error('下载内容中没有可用的 Python。');
    fs.rmSync(target, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(source, target, { recursive: true });
    return target;
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

if (require.main === module) {
  const target = prepare();
  console.log(`macOS 便携 Python 已就绪：${target}`);
}

module.exports = { VERSION, runtimeTarget, usable, prepare };
