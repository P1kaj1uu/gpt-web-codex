# v0.2.5 网页 MCP 助手

本版本补齐 Windows 与 macOS 的发行运行时，并加强 ChatGPT 到本地文件链路的真实就绪判定。

- OpenAI `tunnel-client` 统一升级至 v0.0.14，内置 Windows x64、macOS ARM64 与 macOS x64 版本及校验清单。
- macOS 安装包内置对应架构的 CPython 3.12.13，不再要求最终用户安装 Python。
- Tunnel 只有在进程、Tunnel ID、健康端口和 `/readyz` 全部匹配时才判定为可用。
- Windows 便携 Runtime 固定使用最后提供 embeddable package 的 CPython 3.12.10，校验官方 SHA-256，并直接加载唯一的 `coding-tools-mcp` 源码。
- 保留工作区与额外授权目录边界；网页渲染进程仍不直接接触磁盘。
- 修复 Electron 43 导航 API 弃用警告；生产与构建依赖完整审计为 0 个已知漏洞。

验证范围包括 Python/Node 全量回归、Schema 契约、内置 Runtime 启动、MCP 文件创建与修改，以及 macOS 打包产物资源检查。
