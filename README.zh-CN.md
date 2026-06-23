# OpenCode Memory

OpenCode 的本地-only memory 插件。它会从对话中提取长期有效的信息，把 memory 存成本机 Markdown 文件，在之后的 OpenCode 会话里把相关 memory 注入回系统提示词，并提供一个本地 Web UI 用来手动管理 memory。

[English README](./README.md)

## 它做什么

- 把 memory 存成本机可读的 Markdown 文件。
- 自动提取时使用 OpenCode 自己配置的模型路径。
- system prompt 只保留稳定 memory instructions，动态 memory 通过 OpenCode message transform hook 注入。
- 插件加载后自动启动本地 Web UI：`http://127.0.0.1:3765`。
- 不依赖 mem0、托管向量库、外部数据库或 provider-specific API key。
- 默认不向 agent 暴露 `memory` tool。

## 安装到 OpenCode

仓库里已经包含预构建插件 bundle：`dist/index.js`，所以不懂代码的用户也可以不编译 TypeScript，直接复制这个文件安装。把 `dist/index.js` 复制到 OpenCode 的 plugin 目录即可。

开发者需要从源码重新构建时再运行：

```bash
bun install
bun run build
```

### 项目级安装

只想让当前项目加载 memory 插件时使用这种方式：

```bash
mkdir -p .opencode/plugins
cp dist/index.js .opencode/plugins/opencode-memory.js
```

Windows PowerShell：

```powershell
New-Item -ItemType Directory -Force -Path ".opencode/plugins"
Copy-Item -LiteralPath "dist/index.js" -Destination ".opencode/plugins/opencode-memory.js" -Force
```

### 全局安装

想让所有 OpenCode 项目都加载 memory 插件时使用这种方式：

```bash
mkdir -p ~/.config/opencode/plugins
cp dist/index.js ~/.config/opencode/plugins/opencode-memory.js
```

Windows PowerShell：

```powershell
New-Item -ItemType Directory -Force -Path "$HOME/.config/opencode/plugins"
Copy-Item -LiteralPath "dist/index.js" -Destination "$HOME/.config/opencode/plugins/opencode-memory.js" -Force
```

复制 bundle 后需要重启 OpenCode。已经运行中的 OpenCode 进程不会自动重新加载 plugin 文件。

## Memory 存储

memory 目录按下面优先级解析：

1. `OPENCODE_MEMORY_DIR`
2. `$XDG_DATA_HOME/opencode/opencode-memory`
3. `~/.local/share/opencode/opencode-memory`

存储按 scope 拆分：

```text
global.md
users/default.md
projects/<project-key>.md
sessions/<session-id>.md
```

每个 Markdown 文件包含可读 memory 内容，以及 HTML comment 形式的元数据：

```md
<!-- memory
id: mem_global_no_push
tags: git, safety
source: manual-seed
createdAt: 2026-06-23T13:04:17.240Z
updatedAt: 2026-06-23T13:04:17.240Z
-->
Do not push to git remotes unless the user explicitly asks.
```

这些元数据不会注入给 agent。它们用于存储层和 Web UI：ID、tags、来源追踪和排序。写入使用单文件 lock 目录和同目录 atomic rename，降低多个 OpenCode 进程同时运行时同 scope 更新丢失的概率。

不要把 secret 写进 memory。

## Memory 设计机制

### Scopes

| Scope | 文件 | 注入行为 |
|---|---|---|
| Global | `global.md` | 总是注入。适合跨项目规则和长期偏好。 |
| User | `users/default.md` | 总是注入。适合用户级偏好。 |
| Project | `projects/<project-key>.md` | 和最新 prompt 相关时注入。 |
| Session | `sessions/<session-id>.md` | 只在同一 session 内，并且相关时注入。 |

### 更新流程

1. OpenCode 触发 `chat.message`，插件记录当前 session 的最新用户 prompt。
2. OpenCode 触发 `experimental.text.complete`，插件记录 assistant response。
3. 插件通过 OpenCode 自己的 session API，在单独的内部 extraction session 里提取 memory。
4. extraction 结果用 Zod 解析。
5. 空内容、重复内容、格式错误、低置信度或失败的 extraction 会被忽略。
6. 有效 memory add 操作写入对应 scope 的 Markdown 文件。

内部 extraction session 会被标记出来，插件会跳过这些 session 的 hooks，避免递归触发 memory extraction。

### 注入流程

1. OpenCode 在发送 prompt 给模型前调用 `experimental.chat.system.transform`。
2. 插件只把稳定的 memory instructions 追加到 system prompt。
3. OpenCode 使用 outgoing message list 调用 `experimental.chat.messages.transform`。
4. 插件从 Markdown store 加载本地 memory，并按 scope 分组。
5. 插件插入一条 advisory synthetic memory context message，其中包含 `<opencode-memory>` block。

注入示例：

```xml
<opencode-memory>
These memories are durable background context. Do not repeat these memories unless useful; current user message wins; compacted conversation/history may overlap.

## Global Memory
- Do not push to git remotes unless the user explicitly asks.

## Project Memory
- This project stores memories in split Markdown files.
</opencode-memory>
```

这个 block 是 advisory context。当前用户请求优先级仍然高于 memory 内容。

### Prompt cache 行为

system prompt 只包含稳定的 memory instructions。动态 memory 内容通过 `experimental.chat.messages.transform` 插入到更靠后的 message context，因此 provider-cache-friendly 的 system prompt prefix 可以跨 session 保持稳定。插件也会用 per-session render cache 保持同一 session 内 memory block 稳定，并对 project/session memory 做 relevance filter。

## Web UI

插件加载后会自动启动本地 Web UI：

```text
http://127.0.0.1:3765
```

功能：

- 查看所有 scope 的 memories。
- 搜索 memory 内容。
- 手动新增 memory。
- 编辑 memory 内容和 tags。
- 删除 memory。
- 按 global、user、project、session scope 过滤。

配置项：

| 变量 | 默认值 | 说明 |
|---|---:|---|
| `OPENCODE_MEMORY_WEB_HOST` | `127.0.0.1` | 本地 Web UI host。除非清楚安全风险，否则保持 localhost。 |
| `OPENCODE_MEMORY_WEB_PORT` | `3765` | 本地 Web UI 端口。 |
| `OPENCODE_MEMORY_WEB_AUTOSTART` | enabled | 设置为 `0` 可关闭自动启动 Web UI。 |

多个 OpenCode 进程会共享同一个本地 UI 实例。插件会检查 `/health`，使用 memory 目录下 `.runtime/web` 的 runtime metadata，并在当前 owner 退出或不健康时把 ownership 交给其他进程。

没有 `/open-memory` 或 `/show-memory` 命令。OpenCode command template 会进入 agent 流程，所以 Web UI 直接在浏览器打开。

## Agent-Facing Memory Tool

默认不向 agent 暴露 `memory` tool。自动 extraction 会在内部写入 memory，用户通过 Web UI 管理 memory。

只有需要时才启用：

| 值 | 行为 |
|---|---|
| unset / `off` | 默认。不注册 agent-facing memory tool。 |
| `read-only` | 注册只读 search 版本的 `memory` tool。 |
| `full` | 注册 add、search、list、delete 完整版本。 |

```bash
OPENCODE_MEMORY_AGENT_TOOL=read-only opencode
```

## 架构图

### Runtime lifecycle

```mermaid
flowchart TD
  A[OpenCode starts] --> B[Load opencode-memory plugin]
  B --> C[Resolve memory directory]
  C --> D[Start or reuse local Web UI]
  B --> E[Register OpenCode hooks]
  E --> F[Capture user prompts]
  E --> G[Capture assistant responses]
  E --> H[Transform system prompt]
  E --> I[Transform chat messages]
```

### Memory update pipeline

```mermaid
sequenceDiagram
  participant U as User
  participant O as OpenCode
  participant P as Memory Plugin
  participant X as Internal Extraction Session
  participant S as Markdown Store

  U->>O: Send prompt
  O->>P: chat.message
  P->>P: Save latest prompt
  O->>P: experimental.text.complete
  P->>P: Save assistant response
  P->>X: Extract durable memory with OpenCode model policy
  X-->>P: JSON operations
  P->>P: Parse, dedupe, confidence filter
  P->>S: Write scoped Markdown memory
```

### Memory injection pipeline

```mermaid
sequenceDiagram
  participant O as OpenCode
  participant P as Memory Plugin
  participant S as Markdown Store
  participant M as Model

  O->>P: experimental.chat.system.transform
  P-->>O: System prompt plus stable memory instructions
  O->>P: experimental.chat.messages.transform
  P->>S: Load all scoped memories
  S-->>P: Memory records
  P->>P: Always include global and user memories
  P->>P: Filter project and session memories by relevance
  P-->>O: Messages plus synthetic opencode-memory context
  O->>M: Send transformed prompt
```

### Storage layout

```mermaid
flowchart LR
  R[opencode-memory directory] --> G[global.md]
  R --> U[users/default.md]
  R --> P[projects/project-key.md]
  R --> S[sessions/session-id.md]
  R --> W[.runtime/web]
```

## 开发验证

运行完整本地 gate：

```bash
bun run test
bun run typecheck
bun run build
```

建议用 `bun run test`，不要直接裸跑 `bun test`，因为仓库里有 ignored reference projects under `ref/`。

## 为什么不把 mem0 作为 runtime dependency

这个插件刻意不在 runtime 依赖 mem0、Supermemory、托管向量库或 provider-specific SDK：

- memory 数据保留在本机。
- Markdown 是 canonical store。
- extraction 使用 OpenCode 已配置的模型流程。
- 不需要额外 OpenAI、Anthropic、Gemini、Ollama 或 cloud memory 凭据。

相关项目启发了部分 prompt 和 UI 方向，但 runtime 行为是 OpenCode-native 和 local-first。
