const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const transient = path.join(root, '%SystemDrive%');
if (fs.existsSync(transient)) {
  fs.rmSync(transient, { recursive: true, force: true });
  console.log('cleaned transient %SystemDrive% artifact from older MCP runtime');
}

const junk = [
  'browser.css',
  'chatViewController.js',
  "x[1]).join('",
  '{',
  '{{'
];

const found = junk.filter((relative) => fs.existsSync(path.join(root, relative)));
const pythonRoot = path.join(root, 'resources', 'coding-tools-mcp');
const scanPythonJunk = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const target = path.join(directory, entry.name);
  if (entry.isDirectory()) return entry.name === '__pycache__' ? [path.relative(root, target)] : scanPythonJunk(target);
  return entry.isFile() && entry.name.endsWith('.pyc') ? [path.relative(root, target)] : [];
});
found.push(...scanPythonJunk(pythonRoot));
if (found.length) {
  console.error(`Unexpected generated files in source root: ${found.join(', ')}`);
  process.exit(1);
}
console.log('source root clean');
