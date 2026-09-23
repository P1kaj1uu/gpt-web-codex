# 网页 MCP 助手架构

## 进程边界

```text
Renderer（无 Node 权限）
  ↓ contextBridge / allowlisted IPC
Electron Main
  ├─ SettingsStore：非敏感配置
  ├─ SecretStore：Electron safeStorage（Windows DPAPI / macOS Keychain）
  ├─ RuntimeOrchestrator：部署状态机
  ├─ NativeService：内置/系统 Python Runtime
  ├─ TunnelService：OpenAI Tunnel
  └─ LogService：脱敏诊断日志
```

渲染进程启用 `contextIsolation`、关闭 `nodeIntegration` 并启用沙箱。它不能读取文件、密钥或执行系统命令，只能调用预加载层暴露的固定方法。

## 本地运行模式

- Windows x64、macOS Apple Silicon 与 Intel 安装包分别携带对应架构的 Python 3.12。
- Coding Tools MCP 与 Python vendor 依赖从安装包资源目录加载，不向系统 Python 安装包。
- 源码开发模式可回退到系统 Python 3.11+。
- MCP 仅绑定 `127.0.0.1`，并使用随机 Bearer Token 验证本地请求。
- 文件读写受主工作区与额外授权目录边界约束；默认使用安全权限模式。

## 密钥与认证

- Runtime API Key 使用 Electron `safeStorage` 加密后保存。
- MCP Bearer Token 由 `crypto.randomBytes(32)` 生成并加密保存。
- 渲染进程只能查询“是否已经保存”，不能取回明文。
- 日志元数据中匹配 `key/token/authorization/secret` 的字段会被替换为 `[已隐藏]`。
- 代理 URL 禁止嵌入用户名和密码。

## 部署状态机

```text
配置校验
→ 环境检测
→ 停止本助手旧实例
→ 启动本地 Python Runtime
→ MCP 本地发现接口健康检查
→ 启动 OpenAI Tunnel
→ Tunnel 健康端口检查
→ 完成
```

任意阶段失败都会产生结构化日志和用户可读错误，不继续执行后续阶段。ChatGPT 页面、Tunnel 与 MCP Runtime 分层恢复：仅 Tunnel 故障时不重启健康的 Runtime。

## 第三方许可

内置的 Coding Tools MCP 使用 Apache License 2.0。源码、LICENSE、NOTICE 与来源声明随安装包保留。
