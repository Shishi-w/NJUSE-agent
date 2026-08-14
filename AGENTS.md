# AGENTS.md — NJUSEagent

**项目状态**：设计阶段，零代码。首个任务是 Phase 0 脚手架（Task 0.1）。

## 关键约束

- **无 agent 框架依赖**：Harness 内核（主循环、工具分发、护栏、反馈闭环）必须自己写。不能用 LangChain/AutoGen/CrewAI。
- **机制必须是代码，不是提示词**：护栏、反馈、记忆检索必须是确定性代码，不是 system prompt 里的指令。判据：换成 mock LLM 后机制仍然工作。
- **TDD 强制**：每个核心机制先用 mock/stub LLM 写失败测试（零网络），再实现。
- **凭据永不落地源码**：API key 走 OS keychain（keytar），测试用 mock store。

## 技术栈（SPEC §8）

TypeScript strict + ESM + Node.js 18+ / Bun + Vitest + Commander.js + Inquirer + Express+SSE + keytar + DeepSeek (OpenAI SDK)

## 开发流程（Superpowers）

`SPEC.md → PLAN.md → TDD → subagent 实现 → code review`

- 每阶段先读 `PLAN.md` 找到对应 Task
- Task 粒度：2-5 分钟一个 subagent 会话
- 并行 worktree：Worktree A (Phase 1 Config+LLM → Guard), Worktree B (Phase 2 Feedback+Tools), Worktree C (Phase 3 Memory+Sandbox)

## 预期命令（Phase 0 后生效）

```json
// package.json scripts 预期：
// "build": "tsc"
// "test": "vitest run"
// "test:watch": "vitest"
// "typecheck": "tsc --noEmit"
```

- 单文件测试：`npx vitest run src/路径/文件.test.ts`
- CI 命令：`npm run typecheck && npm test`
- mock LLM 测试，永远不调真实 API

## 项目文件结构规划（PLAN.md Phase 0-8）

```
src/
  core/        — 类型定义 (types.ts) + 主循环 (harness.ts)
  llm/         — LLMProvider 接口 + MockLLMProvider + DeepSeekProvider
  config/      — YAML 加载器 + 凭据管理
  guard/       — Guardrail + Permissions + HITL
  tools/       — ToolRegistry + ToolDispatcher + 内置工具
  feedback/    — Validator 接口 + TestResult/LintResult/TypeCheck + Classifier + Injector + Pipeline
  memory/      — Session + ContextBuilder + MemoryStorage
  sandbox/     — SandboxExecutor 接口 + DirectExecutor
  cli/         — Commander.js 命令
  webui/       — Express + SSE 服务器
demo/          — 机制演示脚本
public/        — WebUI 静态文件
```

## 深度贡献：反馈闭环（SPEC §11.2）

TestResultValidator / LintResultValidator / TypeCheckValidator — 纯函数解析输出，零 LLM 依赖。FailureClassifier 分类 + FeedbackInjector 回灌。

## 凭据安全（SPEC §7）

- `agent setup`：交互式隐藏输入 → keytar 写入 OS keychain（标识: `njuse-agent/api-key`）
- `agent status`：仅显示"已配置/未配置"，永不回显明文
- 测试：`CredentialStore({useMock: true})` 内存 Map

## 参考文件

- `CLAUDE.md` — 详细项目描述（语言偏好、架构、交付清单等补充信息）
- `SPEC.md` — 完整设计文档
- `PLAN.md` — 23 个 Task 的逐步实现计划
- 本文件只保留 AGENTS.md 独有、CLAUDE.md 未覆盖的高信噪比内容