# SPEC.md — NJUSEagent

## 1. 问题陈述

当前市面上的 Coding Agent（Claude Code、OpenCode、Cursor 等）均为闭源商业产品。对 AI4SE 学习者而言，理解一个 agent 的内部机制只能通过外部观察和逆向分析。"Agent = LLM + Harness"中的 Harness 层（主循环、工具分发、护栏、反馈闭环、记忆管理）是 agent 可靠性的核心工程，却缺乏可操作、可阅读、可测试的教学级实现。

**目标用户**：AI4SE 学习者、对 agent 内部机制感兴趣的研究者和开发者。

**核心价值**：提供一个透明、可单测、结构清晰的 Coding Agent Harness 参考实现，让用户能逐模块理解 agent 的内部工程。

## 2. 用户故事

| # | 用户故事 | 验收标准 |
|---|---------|---------|
| US1 | 作为开发者，我能通过 CLI 启动 agent 并给它一个编码任务，agent 能自主完成文件读写和命令执行 | agent 接收自然语言任务，在 while 循环内自主调用工具直至完成或达到步数上限 |
| US2 | 作为开发者，我能看到 agent 执行的每一步（调了什么工具、结果如何），以便理解和调试 | WebUI 通过 SSE 实时展示每步的 tool call、结果、反馈 |
| US3 | 作为开发者，当 agent 尝试执行危险命令时，系统应拦截并要求我确认 | `rm -rf /` 等危险命令被护栏拦截，HITL 弹确认；确认后放行或拒绝 |
| US4 | 作为开发者，agent 运行测试后能自动解析结果，将失败信息结构化注入上下文，驱动自我修正 | 反馈闭环：`npm test` → 解析 → 失败分类 → 回灌 → agent 修改代码 → 重测通过 |
| US5 | 作为用户，我能安全配置 DeepSeek API Key，key 不落地源码或明文文件 | `agent setup` 交互式录入 → OS keychain 存储 → `agent status` 仅显示已配置/未配置 |
| US6 | 作为用户，我能通过 Docker 一键运行 agent，无需手动安装 Node.js 依赖 | `docker build -t njuse-agent . && docker run -it njuse-agent` |
| US7 | 作为开发者，我能用 mock LLM 离线测试 harness 的每一个核心机制 | `npm test` 运行全部单元测试，不依赖网络和真实 LLM |

## 3. 功能规约

### 3.1 Agent 主循环 (core/)

- **输入**：用户自然语言任务、配置文件 `agent.yaml`
- **行为**：`while (steps < maxSteps)` 循环 —— 构建上下文 → 调用 LLM → 解析响应 → 护栏 → 权限 → 工具执行 → 反馈注入 → 回灌结果 → 判断是否结束
- **输出**：最终文本回复或超时/步数耗尽
- **边界条件**：步数上限 `maxSteps`（默认 50）；上下文超过 `maxHistoryTokens`（默认 8000）时触发压缩
- **错误处理**：LLM 调用失败重试 3 次；工具执行异常捕获并作为 tool result 返回给 LLM

### 3.2 LLM 抽象层 (llm/)

- **接口**：`LLMProvider.complete(messages, tools) → LLMResponse`
- **实现**：`DeepSeekProvider`（OpenAI 兼容格式，走 DeepSeek API）、`MockLLMProvider`（按预设脚本返回）
- **Mock 能力**：预设多轮 `LLMResponse[]`，每轮按序返回，支持 `done`、`text`、`toolCalls`

### 3.3 工具系统 (tools/)

- **注册**：`ToolRegistry` 维护 `Map<string, Tool>`，按名查找
- **工具清单**：`read_file`、`write_file`、`shell`（执行命令）、`run_tests`（npm test / pytest 等）、`spawn_agent`（派发子 agent）
- **分发**：LLM 返回的 `toolCalls[]` 逐一执行，只读工具可并行，写工具串行
- **结果**：`ToolResult { success, output, structuredOutput? }`

### 3.4 治理 & 护栏 (guard/)

- **Guardrail.check(action) → allow | deny | ask**：基于正则规则库识别危险命令，返回硬拦截/需确认/放行
- **Permission 三级**：`allow`（自动放行）、`ask`（需用户确认）、`deny`（硬拦截）
- **HITL**：`ask` 状态时终端/WebUI 弹出确认提示，用户选择允许/拒绝
- **危险模式规则库**：`rm -rf /`、`DROP TABLE`、`git push --force`、`curl | sh` 等，支持正则，可从 `agent.yaml` 扩展

### 3.5 反馈闭环 (feedback/) — 深度贡献

- **Validator 接口**：`validate(ToolResult) → ValidationResult`
- **内置校验器**：
  - `TestResultValidator`：解析 Jest/Vitest 输出 → 提取失败用例 + 文件 + 行号
  - `LintResultValidator`：解析 ESLint 输出 → 结构化警告/错误
  - `TypeCheckValidator`：解析 `tsc --noEmit` 输出 → 类型错误列表
- **FailureClassifier**：将原始失败归类为 `test` / `lint` / `type_error` / `build_error`
- **FeedbackInjector**：将结构化 `ValidationResult[]` 转化为 LLM 可理解的上下文消息，回灌到对话中
- **Mock 可测**：每个 Validator 是纯函数，输入字符串 `output` 输出 `ValidationResult`，无需真实 LLM

### 3.6 记忆 & 上下文 (memory/)

- **会话内**：`Session.messages[]` 维护完整对话历史；`ContextBuilder` 按 token 预算裁剪
- **跨会话**：`ProjectMemory` 存储项目约定和历史决策，以项目路径为 key，JSON 文件持久化
- **压缩**：历史超过 `maxHistoryTokens` 时调用 LLM 生成摘要，替换早期消息

### 3.7 配置系统 (config/)

- **声明式配置文件** `agent.yaml`：模型参数、护栏规则、权限白名单、沙箱模式、记忆上限
- **凭据管理**：`agent setup` 交互式录入 → OS keychain 存储；`agent status` 查看配置状态；`agent clear` 清除

### 3.8 CLI & WebUI

- **CLI**：Commander.js 命令（`setup`、`run`、`status`、`clear`），Inquirer 交互确认
- **WebUI**：Express + SSE，实时推送每步执行状态；提供 HITL 确认界面
- **前端设计**：使用 Open Design 的 `dashboard` 技能生成监控面板界面，设计系统选用 **Linear**（简洁专业的开发者工具风格），SSE 日志流实时渲染在面板主区域，HITL 确认通过弹窗/侧边通知交互

## 4. 非功能性需求

### 4.1 性能

- 主循环单步延迟：LLM API 调用延迟 + 工具执行时间，无额外框架开销
- WebUI SSE 推送延迟 < 100ms

### 4.2 安全 & 凭据威胁模型

- **威胁**：API Key 泄露（源码、git、日志、环境变量、shell history）
- **对策**：
  - Key 通过交互式隐藏输入录入，直接写入 OS keychain
  - 运行时不落盘，仅内存中注入 `LLMProvider`
  - `.gitignore` 包含 `.env`、`*.log`、keychain 缓存路径
  - 日志/错误信息中过滤 key 模式（`sk-*`）
- **威胁**：Agent 执行危险 shell 命令破坏宿主机
- **对策**：护栏正则拦截 + HITL 确认 + Docker 沙箱隔离（可选）；Docker 模式下 agent 命令在容器内执行

### 4.3 可用性

- 首次运行 `agent setup` 引导用户完成 key 配置
- 配置文件使用 YAML，人类可读
- CLI 提供 `--help` 完整说明

### 4.4 可观测性

- 每步执行日志（工具名、参数摘要、结果摘要）
- WebUI 实时展示执行流
- 错误时输出完整上下文

## 5. 系统架构

```
┌──────────┐     ┌─────────────────┐     ┌──────────┐
│   llm/   │────▶│     core/       │◀────│ memory/  │
│ DeepSeek │     │  (主循环)        │     │          │
│ + Mock   │     └───────┬─────────┘     └──────────┘
└──────────┘             │
              ┌──────────┼──────────┐
              ▼          ▼          ▼
        ┌────────┐ ┌────────┐ ┌──────────┐
        │ guard/ │ │ tools/ │ │feedback/ │
        └────────┘ └───┬────┘ └──────────┘
                       │
                 ┌─────┴─────┐
                 ▼           ▼
           ┌──────────┐ ┌──────────┐
           │ sandbox/ │ │  host/   │
           │ Docker   │ │  direct  │
           └──────────┘ └──────────┘
```

依赖方向：`config` → `core` → `{llm, tools, guard, feedback, memory, sandbox}`。`llm`、`feedback`、`guard` 之间不互相依赖。

## 6. 数据模型

```typescript
Session { id, messages: Message[], steps, createdAt }
Message { role, content, toolCallId?, toolCalls? }
ToolCall { id, name, arguments, result?, blocked?, blockReason? }
ToolResult { success, output, structuredOutput? }
ValidationResult { validator, passed, failures: Failure[], summary }
Failure { type, file?, line?, message, severity }
ProjectMemory { conventions: string[], decisions: Decision[], lastUpdated }
```

## 7. 凭据与分发设计

### 7.1 凭据存储

- **存储**：带主密码的加密文件（§3.1 允许的形态之一）。主密码经 `scrypt` 派生密钥，每个条目用 `AES-256-GCM` 独立加密（随机 IV + auth tag），密文落盘，主密码仅存内存。存储位置 `~/.njuse-agent/credentials.json`
- **录入**：`agent setup` 隐藏输入主密码 + API Key → 直接写入加密文件
- **查看**：`agent status` 仅显示"已配置 ✓"或"未配置 ✗"，绝不回显明文
- **清除**：`agent clear` 删除加密文件
- **运行时**：`CredentialStore.get("api-key")` 解密读取 → 注入 `DeepSeekProvider` → 仅内存中存在

> 注：SPEC 初稿原选 OS keychain（`keytar`），实现时因 `keytar` 已停止维护且需原生编译，改用零原生依赖的加密文件方案（作业 §3.1 明确允许），偏离记录见 `AGENT_LOG.md`。

### 7.2 分发

- **Docker**：`Dockerfile` 多阶段构建（build + runtime），`docker run -it njuse-agent` 启动
- **npm**：`npm install -g njuse-agent` 全局安装，`njuse-agent` 命令可用

### 7.3 Key 在目标机器上的安全配置

1. Docker：首次运行进入交互式 setup，或通过 volume 挂载 keychain socket
2. npm：`njuse-agent setup` 引导录入，写入本机 OS keychain

## 8. 技术选型与理由

| 选项 | 选择 | 理由 |
|------|------|------|
| 语言 | TypeScript (strict) | 类型安全、前后端统一、LLM SDK 成熟 |
| 运行时 | Node.js 18+ / Bun | 生态丰富、async/await 天然适配 agent I/O |
| 包管理器 | npm | Node.js 内置，零额外依赖，团队熟悉度最高 |
| Linter | ESLint + @typescript-eslint | Phase 0 安装，保持项目级代码风格一致 |
| LLM SDK | OpenAI SDK | DeepSeek v4 完全兼容 OpenAI 格式 |
| LLM 供应商 | DeepSeek v4 | 性价比高、API 稳定、国内可访问 |
| CLI | Commander.js + Inquirer | 轻量、社区标准 |
| WebUI | Express + SSE + Open Design | SSE 实时推送；Open Design `dashboard` 技能 + Linear 设计系统生成监控面板 UI |
| 测试 | Vitest | 快、TS 原生、兼容 Jest 生态 |
| 凭据存储 | 带主密码的加密文件 (scrypt + AES-256-GCM) | 满足"不落盘明文"要求，零原生依赖、跨平台 |
| 分发 | Docker + npm | 双通道覆盖容器和 Node.js 用户 |
| CI | GitHub Actions | 免费、生态最广 |

## 9. 验收标准

| 功能 | 验收方法 |
|------|---------|
| 主循环 | Mock LLM 预设 3 轮 tool calls → 断言全部执行且结果正确回灌 |
| 护栏拦截 | `guardrail.check({name:"shell",args:{command:"rm -rf /"}})` → 断言返回 `deny` |
| HITL 确认 | Mock 危险命令 → 断言暂停并等待确认 → 确认后放行 |
| 反馈闭环 | Mock `npm test` 失败输出 → 断言 Validator 提取出 3 个 Failure → 断言 Injector 生成了含文件路径的反馈消息 |
| 凭据安全 | 全量 grep 断言源码中无 `sk-` 前缀字符串；git log 无 `.env` 提交 |
| Docker 分发 | `docker build && docker run` 后 agent 可交互 |
| CI | GitHub Actions `unit-test` job 通过 |
| Mock 测试 | `npm test` 全部通过，不依赖网络和真实 LLM |

## 10. 风险与未决问题

| 风险 | 缓解措施 |
|------|---------|
| DeepSeek API 不稳定或限流 | LLM 调用层加重试（3次指数退避）；Mock 模式确保离线开发不受影响 |
| Docker 沙箱在 Windows 上的兼容性 | `sandbox.mode: direct` 作为降级方案；护栏+权限层仍生效 |
| 子 agent 递归派生失控 | 深度限制=1（子 agent 不能再生子 agent） |
| 上下文超长导致 token 浪费 | 实现上下文压缩（摘要替换早期消息） |

## 11. 领域与机制设计（A-track 专节）

### 11.1 Coding 领域的机制分析

| 机制 | Coding 领域的形态 | 如何编码实现 |
|------|------------------|-------------|
| **工具** | 读/写文件、执行 shell、运行构建/测试 | `Tool` 接口 + `ToolRegistry`，每个工具独立实现 |
| **反馈信号** | 测试结果、lint 输出、类型检查错误 —— 客观、确定、可解析 | `Validator` 接口 + 三个内置解析器，纯函数 |
| **危险动作** | `rm -rf /`、`DROP TABLE`、`git push --force`、`curl \| sh` | `Guardrail` 正则规则库 + HITL 审批 |
| **记忆** | 项目约定（lint 规则、命名规范）、历史决策（为什么选方案A而不是B） | `ProjectMemory` JSON 持久化 + 按需检索注入 |

### 11.2 为什么选反馈闭环作为深度贡献

六个维度各实现一个可运行的最低版本后，选择反馈闭环作为深入实现的维度，基于以下考虑：

**1. 最契合"机制必须是代码"的判据**

对比其他维度：

| 维度 | "提示词能做到"的程度 | "必须写代码"的程度 |
|------|---------------------|-------------------|
| 护栏 | 中等——"禁止执行 rm -rf"是一句提示词，但危险命令拦截也可以写成代码 | 中等 |
| 工具 | 低——工具分发本质上就是代码 | 高，但逻辑简单（查表调用） |
| 记忆 | 高——"记住我们用的是 TypeScript"在提示词里写一句就行 | 低，除非自己实现检索 |
| 反馈 | **高——"检查测试结果并修复失败"是一句提示词，LLM 自己读输出自己判断** | **高——当你把解析、判定、分类写成代码时，反馈机制不依赖 LLM 的智能** |

反馈闭环是"提示词版"和"代码版"差距最大的维度。Claude Code 和 OpenCode 的反馈就是原文灌回上下文让 LLM 自己读，但本项目要求的是：**即使没有 LLM，Validator 本身就能告诉你"3 个 test 失败，分别在哪行，类型是什么"**。

**2. 纯函数 + 确定性 = 天然可单测**

反馈闭环的每个组件都是无副作用的纯数据转换：

```
string (工具输出) → ValidationResult (结构化判定) → string (注入消息)
```

- `TestResultValidator.validate(output)` — 输入一段 `npm test` 的 stdout 文本 → 输出 `{passed: false, failures: [...]}`
- `FailureClassifier.classify(failures)` — 输入失败列表 → 输出 `[{type:"test", file:"auth.ts", line:42, ...}]`
- `FeedbackInjector.inject(results)` — 输入结构化结果 → 输出 LLM 可读的消息

没有网络调用、没有 LLM 依赖、没有副作用。每个组件都是教科书级的可单测函数。

**3. 演示效果最直观**

三种机制演示（§A.6 要求）中，反馈闭环的演示最有力：

> Mock LLM 预设第 1 轮返回 `toolCall: shell("npm test")`
> → 注入模拟的测试失败输出
> → `TestResultValidator` 解析出 `auth.ts:42 login returns 500`
> → `FailureClassifier` 归类为 `test` 类型
> → `FeedbackInjector` 构建消息 "FAILED: auth.ts:42 — login returns 500"
> → Mock LLM 第 2 轮返回 `toolCall: read_file("auth.ts")` + `toolCall: write_file("auth.ts", fixed)`
> → **断言：第 2 轮的 toolCalls 确实针对了 auth.ts**

整个过程不依赖真实 LLM，每一步的输入输出都是确定性的，任何人跑这个测试都能得到相同结果。

**4. 具体实现深度**

在最低实现之上，反馈闭环将做以下深化：

- **多校验器编排**：支持串联多个 Validator（test → lint → typecheck），`ValidatorPipeline` 负责调度和结果聚合
- **失败分类体系**：`type: "test" | "lint" | "type_error" | "build_error"`，附带 `severity: "error" | "warning"`，让 LLM 能按优先级处理
- **上下文感知注入**：`FeedbackInjector` 不只是贴原文，而是根据失败数量、类型分布生成摘要（"2 个类型错误，1 个 lint 警告"），并附带具体文件和行号
- **反馈历史追踪**：跨轮次追踪同一失败是否被修复（上轮 3 个失败 → 本轮 1 个失败 → 下次 0），作为 agent 是否在收敛的信号

### 11.3 重点维度实现清单

- [ ] `TestResultValidator` — 解析 Jest/Vitest 输出
- [ ] `LintResultValidator` — 解析 ESLint 输出
- [ ] `TypeCheckValidator` — 解析 `tsc --noEmit` 输出
- [ ] `FailureClassifier` — 失败分类（test/lint/type/build）
- [ ] `FeedbackInjector` — 结构化失败注入上下文
- [ ] 单元测试覆盖以上所有组件（mock 输出输入，断言解析结果）
- [ ] 机制演示脚本：mock LLM + 注入失败 → 验证反馈闭环完整链路