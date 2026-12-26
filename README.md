# mcp-lab

一个**零依赖、手写**的 MCP（Model Context Protocol）Server，用来理解 MCP 到底在做什么，并接入 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)。

> 设计原则：不用 SDK、不引第三方包，只用 Node.js 内置模块。把协议看清楚，比直接调库更有收获。

## 它长什么样

```
┌──────────────┐   JSON-RPC 2.0 over stdio   ┌──────────────┐
│  MCP Client  │  ─────────────────────────▶ │  MCP Server  │
│ (DSH / 任意)  │  ◀───────────────────────── │  (本仓库)     │
└──────────────┘    stdin/stdout 换行分隔     └──────────────┘
```

MCP 本质就是**一方向另一方发 JSON-RPC 请求**，传输层可以换（stdio / Streamable HTTP / SSE）。

## 快速开始

需要 Node.js >= 18。

```bash
# 直接跑起来（从终端输入 JSON 行，就能看到响应）
node src/server.js

# 或者跑自检脚本：自动完成 initialize → tools/list → tools/call
node scripts/probe.mjs
```

## 已实现的协议方法

| 方法 | 说明 |
| --- | --- |
| `initialize` | 握手，返回协议版本、能力声明、serverInfo |
| `notifications/initialized` | 客户端通知，不需要回复 |
| `ping` | 健康检查 |
| `tools/list` | 列出工具 |
| `tools/call` | 调用工具 |
| `resources/list` / `resources/templates/list` | 返回空列表（预留） |

## 内置工具

| 工具 | 参数 | 用途 |
| --- | --- | --- |
| `echo` | `text` | 原样返回，最小冒烟测试 |
| `add` | `a`, `b` | 两数相加，演示入参校验 |
| `now` | `tz`（可选） | 当前时间，演示可选参数 |
| `env_info` | 无 | Node 版本 / 平台 / 工作目录 |

## 接入 DeepSeek Harness

把下面这段加到 profile 补丁文件 `~/.dsh/profiles/<profile>/cordis.patch.yml`（注意必须放在 `insert:` 下，否则会被当成“按 id 覆盖”而静默忽略）：

```yaml
- insert:
    - id: mcp-lab
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: lab
        transport: stdio
        command: node
        args: ['C:/path/to/mcp-lab/src/server.js']
        toolLoading: on-demand
```

保存后热加载生效，随后就能在对话里用 `mcp__lab__add`、`mcp__lab__echo` 这些工具。

完整样例见 [`examples/cordis.patch.yml`](./examples/cordis.patch.yml)。

## 目录结构

```
src/server.js        手写 JSON-RPC + MCP 方法分发（核心，约 200 行）
scripts/probe.mjs    子进程方式自检：依次调用 initialize / tools/list / tools/call
examples/            接入 DSH 的配置片段
```

## 练习清单（想继续深入就动手改）

- [ ] 加一个 `fetch_url` 工具，把网页正文取回来（注意超时与体积限制）
- [ ] 实现 `resources/list` + `resources/read`，把本仓库 README 暴露成资源
- [ ] 实现 `prompts/list`，做一个代码评审提示词模板
- [ ] 用官方 SDK（`@modelcontextprotocol/sdk`）重写一遍，对比“手写 vs 框架”
- [ ] 把 stdio 换成本地 Streamable HTTP 传输，体验 transport 解耦
- [ ] 接入更多客户端（Claude Desktop / Codex 等）验证互操作性

## License

MIT © 2026 xuexiaide
