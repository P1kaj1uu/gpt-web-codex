# Electron 安全审计（2026-09-05）

## 运行时结论

- Electron 已由 31 升级到 43.2.0。
- `nodeIntegration` 在本地管理页、浏览器壳和 ChatGPT 视图中均关闭。
- 所有渲染进程均启用 `contextIsolation` 与 `sandbox`。
- ChatGPT 远程页面没有 preload，也不能调用助手 IPC。
- 主进程 IPC 统一验证调用来源必须为内置的 `browser.html` 或 `index.html`，并阻止本地窗口导航到其他页面。
- 禁止挂载 `<webview>`，默认 Session 拒绝权限请求。
- ChatGPT 独立 Session 只允许受信任 HTTPS 域的剪贴板安全写入。
- ChatGPT 导航和登录弹窗使用域名白名单；未知外链交给系统浏览器。
- 管理页和浏览器壳均设置严格 CSP，不允许内联脚本。
- Runtime Key 与 MCP Token 不进入渲染进程明文和普通日志。

## 依赖审计

- `npm audit`：生产与构建依赖均为 0 个已知漏洞。
- `js-yaml`、`@xmldom/xmldom`、`brace-expansion` 与 `fast-uri` 已更新到现有依赖范围内的安全补丁版本。
- Windows 与 macOS 打包产物中的 `js-yaml` 均为 4.3.2。

## 剩余注意事项

- macOS 发布构建已强制要求 Developer ID、Hardened Runtime 与公证；未安装证书时构建会失败，不再静默生成未签名发行包。
- 未进行代码签名的 Windows 安装包仍可能触发 SmartScreen；这与应用运行时安全加固是两件事。
- 文件操作仍限定在主工作区和用户显式添加的授权目录内；命令执行默认保持安全模式。
- 构建验证页只在用户明确点击后执行当前工作区内的本地命令，产物路径禁止越出工作区，符号链接不会被扫描。
- 真实 OpenAI Tunnel 端到端验收仍需要有效的 Tunnel ID、Runtime Key 和支持完整 MCP 写操作的 ChatGPT 账号。
