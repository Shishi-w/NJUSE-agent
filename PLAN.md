# PLAN.md — NJUSEagent 实现计划

> 每个 task 可由一个 subagent 在一次会话内完成（粒度 2-5 分钟）。显式标出依赖与可并行部分（用于 worktree 并行）。

## Task 依赖图

```
Phase 0:  0.1 脚手架 ──▶ 0.2 核心类型
                            │
              ┌─────────────┼─────────────┐
              ▼             ▼             ▼
Phase 1:  1.1 Config    1.2 MockLLM    1.3 DeepSeek
              │             │             │
              ▼             │             │
Phase 2:  2.1 Guardrail ◀──┘             │
          2.2 Permissions                │
          2.3 HITL                       │
          2.4 TestResultValidator        │   ← 这 7 个 task 可并行
          2.5 LintResultValidator        │     (模块间无依赖)
          2.6 TypeCheckValidator         │
          2.7 FeedbackInjector + Pipeline│
          2.8 ToolRegistry + Dispatcher  │
          2.9 Built-in Tools             │
              │             │             │
              └─────────────┼─────────────┘
                            ▼
Phase 3:  3.1 Memory ──┬── 3.2 Sandbox  ← 可并行
                       │
                       ▼
Phase 4:  4.1 Harness 主循环 ← 依赖所有以上模块
                       │
              ┌────────┴────────┐
              ▼                 ▼
Phase 5:  5.1 Credentials   6.1 CLI ──── 6.2 WebUI  ← 6.1/6.2 可并行
              │                 │           │
              └────────┬────────┘           │
                       ▼                    │
Phase 7:  7.1 Docker ──┬── 7.2 CI  ← 可并行
                       │
                       ▼
Phase 8:  8.1 机制演示脚本
```

**并行 worktree 建议**：
- Worktree A: Phase 1 (Config + LLM) → Phase 2 左半 (Guard 3 个 task)
- Worktree B: Phase 2 右半 (Feedback 4 个 task + Tools 2 个 task)
- Worktree C: Phase 3 (Memory + Sandbox)
- 三者汇合后 → Phase 4 (Harness 集成) → Phase 5-8

---

## Phase 0: 项目脚手架

### Task 0.1: 初始化项目

- **目标**：创建 TypeScript 项目骨架，可编译、可运行测试、可 lint
- **涉及文件**：
  - Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.eslintrc.json`, `.gitignore`, `src/index.ts`
- **实现要点**：
  - 包管理器：**npm**（不用 pnpm/yarn）
  - ESM 模块 (`"type": "module"`)
  - `package.json` 含 `"private": true`（npm 分发前移除）
  - TypeScript strict mode
  - Vitest 作为测试框架
  - **ESLint 在 Phase 0 安装**（`eslint` + `@typescript-eslint/eslint-plugin` + `@typescript-eslint/parser`），后续 LintResultValidator 依赖它
  - scripts: `build`, `test`, `test:watch`, `lint`, `typecheck`
- **验证步骤**：
  1. `npm install -D typescript vitest @types/node eslint @typescript-eslint/eslint-plugin @typescript-eslint/parser`
  2. `npx tsc --noEmit` → 无错误
  3. `npx vitest run` → 无测试但框架正常
  4. `npm run lint` → 0 errors（空 src/index.ts）
- **依赖**：无
- **可并行**：否（所有 task 依赖此 task）

---

### Task 0.2: 核心类型定义

- **目标**：定义所有模块共享的 TypeScript 类型，作为接口契约。**注意：使用字面量联合类型（literal union），不用 `string` 宽类型。**
- **涉及文件**：
  - Create: `src/core/types.ts`, `src/core/types.test.ts`
- **实现要点**：
  - `Message { role: "system"|"user"|"assistant"|"tool", content: string, toolCallId?: string, toolCalls?: ToolCall[] }`
  - `ToolCall { id: string, name: string, arguments: Record<string,unknown>, result?: ToolResult, blocked?: boolean, blockReason?: string }` — **result 类型是 `ToolResult`，不是 `string`**
  - `ToolResult { success: boolean, output: string, structuredOutput?: unknown }`
  - `ToolDef { type: "function", function: { name: string, description: string, parameters: Record<string,unknown> } }`
  - `LLMResponse { done: boolean, text?: string, toolCalls?: ToolCall[] }`
  - `ValidationResult { validator: string, passed: boolean, failures: Failure[], summary: string }`
  - `Failure { type: "test"|"lint"|"type_error"|"build_error", file?: string, line?: number, message: string, severity: "error"|"warning" }` — **type 是字面量联合，不是 `string`**
  - `GuardResult = { action: "allow" } | { action: "deny", reason: string } | { action: "ask", reason: string, requiresApproval: true }`
  - `PermissionLevel = "allow" | "ask" | "deny"`
  - **不在此文件定义 `Session`**（Session 属于 memory 模块，在 Task 3.1 的 `src/memory/session.ts` 中定义）
- **验证步骤**：
  1. 运行类型测试 `npx vitest run src/core/types.test.ts` → 13 tests PASS（含 Message 四种 role、ToolResult 的 structuredOutput、LLMResponse 的 done 语义、GuardResult 判别联合、Failure.type 字面量联合）
- **失败测试**：导入一个不存在的类型文件 → 编译报错
- **依赖**：Task 0.1

---

## Phase 1: Config & LLM（可并行，三个 task 互不依赖）

### Task 1.1: Config 加载器

- **目标**：从 `agent.yaml` 加载声明式配置，带默认值
- **涉及文件**：
  - Create: `src/config/schema.ts`, `src/config/loader.ts`, `src/config/loader.test.ts`
- **实现要点**：
  - `AgentConfig` 类型含 model、loop、guard、permissions、sandbox、memory 六个子配置
  - `loadConfig(path)` 使用 `yaml` 库解析，必须字段缺失时抛异常
  - 默认值：`maxTokens=4096`, `temperature=0.1`, `maxHistoryTokens=8000`
- **验证步骤**：
  1. `npm install yaml`
  2. `npx vitest run src/config/loader.test.ts` → 2 tests PASS
  3. 测试 1：加载最小配置 + 断言默认值
  4. 测试 2：缺少 model 字段 → 断言抛异常
- **失败测试**：创建临时 yaml 仅含 `loop.maxSteps` → `loadConfig()` 应抛出
- **依赖**：Task 0.2
- **可并行**：与 Task 1.2、1.3 并行

---

### Task 1.2: LLM Provider 接口 + MockLLMProvider

- **目标**：定义可注入的 LLM 抽象，实现按脚本返回的 Mock
- **涉及文件**：
  - Create: `src/llm/provider.ts`, `src/llm/mock.ts`, `src/llm/mock.test.ts`
- **实现要点**：
  - `LLMProvider` 接口：`complete(messages, tools) → Promise<LLMResponse>`
  - `MockLLMProvider` 构造时接收 `LLMResponse[]` 脚本，每次 `complete()` 按序消费一个
  - 脚本耗尽时抛异常
- **验证步骤**：
  1. `npx vitest run src/llm/mock.test.ts` → 2 tests PASS
  2. 测试 1：预设 3 轮响应 → 断言按序返回（toolCall → text → done）
  3. 测试 2：空脚本 → 断言抛 "script exhausted"
- **失败测试**：Mock 脚本为空 → `complete()` 应抛出异常
- **依赖**：Task 0.2
- **可并行**：与 Task 1.1、1.3 并行

---

### Task 1.3: DeepSeekProvider

- **目标**：对接 DeepSeek v4 API（OpenAI 兼容格式）
- **涉及文件**：
  - Create: `src/llm/deepseek.ts`, `src/llm/deepseek.test.ts`
- **实现要点**：
  - 使用 `openai` SDK，`baseURL` 指向 `https://api.deepseek.com`
  - `complete()` 将内部 Message 格式映射为 OpenAI Chat Completions 格式
  - `toolCalls` 存在时返回 `{done: false, toolCalls: [...]}`
  - `finish_reason === "stop"` 时返回 `{done: true, text: ...}`
  - 注意 tool call 的 `function.arguments` 是 JSON string，需要 `JSON.parse`
- **验证步骤**：
  1. `npm install openai`
  2. `npx vitest run src/llm/deepseek.test.ts` → 1 test PASS
  3. 断言构造成功、工具定义映射正确
  4. 注：不测试真实 API 调用（避免网络依赖），仅白盒测试格式转换
- **失败测试**：创建 Provider 而不提供 apiKey → 不抛异常（SDK 本身在调用时才校验）
- **依赖**：Task 0.2, Task 1.2
- **可并行**：与 Task 1.1 并行

---

## Phase 2: Guard, Feedback, Tools（三个模块内部可并行）

### Task 2.1: Guardrail 护栏

- **目标**：实现基于正则的危险命令拦截器，返回 allow/deny/ask
- **涉及文件**：
  - Create: `src/guard/guardrail.ts`, `src/guard/guardrail.test.ts`
- **实现要点**：
  - `Guardrail` 构造时接收 `dangerousPatterns[]` 和 `approvalPatterns[]`，编译为正则
  - `check(action: ToolCall) → GuardResult`：
    - 非 `shell` 工具 → 直接 allow
    - 匹配 dangerous 正则 → deny + reason
    - 匹配 approval 正则 → ask + requiresApproval
    - 其他 → allow
- **验证步骤**：
  1. `npx vitest run src/guard/guardrail.test.ts` → 7 tests PASS
  2. 6 个测试覆盖：`rm -rf /` deny、`DROP TABLE` deny、`git push --force` deny、`curl|sh` deny、`npm publish` ask、安全命令 allow
  3. 1 个测试：非 shell 工具始终 allow
- **失败测试**：`guardrail.check({name:"shell", args:{command:"rm -rf /"}})` → 断言返回 `{action:"deny"}`
- **依赖**：Task 0.2
- **可并行**：与 Task 2.2-2.9 全部并行

---

### Task 2.2: Permissions 权限引擎

- **目标**：实现 Allow/Ask/Deny 三级权限判断，支持命令白名单
- **涉及文件**：
  - Create: `src/guard/permissions.ts`, `src/guard/permissions.test.ts`
- **实现要点**：
  - `Permissions` 构造时接收 `PermissionsConfig`
  - `allows(toolName, args) → boolean`：
    - 字符串规则 `"allow"` → true，`"deny"` → false
    - 对象规则 `{default, allowlist}` → 检查命令是否以 allowlist 中任意项开头
    - 未注册工具 → false
- **验证步骤**：
  1. `npx vitest run src/guard/permissions.test.ts` → 4 tests PASS
  2. 测试：read_file allow、shell 白名单命中 allow、shell 未知命令 ask、未注册工具 deny
- **失败测试**：`permissions.allows("delete_db", {})` → 断言 false
- **依赖**：Task 1.1
- **可并行**：与 Task 2.1、2.3-2.9 全部并行

---

### Task 2.3: HITL 人机交互审批

- **目标**：实现可注入的人机审批回调，终端/WebUI 均可接入
- **涉及文件**：
  - Create: `src/guard/hitl.ts`, `src/guard/hitl.test.ts`
- **实现要点**：
  - `HITL` 构造时接收 `{terminal: (reason) => Promise<boolean>}`
  - `requestApproval(result: GuardResult) → Promise<boolean>`：
    - allow → 直接 true
    - deny → 直接 false
    - ask → 调用 terminal 回调
- **验证步骤**：
  1. `npx vitest run src/guard/hitl.test.ts` → 4 tests PASS
  2. 测试：allow 自动通过、deny 自动拒绝、ask 调用回调并返回其值、ask 回调返回 false 时拒绝
- **失败测试**：mock terminal 回调 → 传入 ask 结果 → 断言回调被调用且返回值正确
- **依赖**：Task 0.2
- **可并行**：与 Task 2.1-2.2、2.4-2.9 全部并行

---

### Task 2.4: TestResultValidator（反馈闭环 ★ 深度贡献）

- **目标**：解析 Vitest/Jest 测试输出，提取结构化失败信息
- **涉及文件**：
  - Create: `src/feedback/validator.ts`, `src/feedback/test-result.ts`, `src/feedback/test-result.test.ts`
- **实现要点**：
  - `Validator` 接口：`{name, validate(ToolResult) → ValidationResult}`
  - `TestResultValidator` 使用正则提取：
    - `FAIL <file>` 头 → 失败文件
    - `❯ <file>:<line>:<col>` → 精确行号
    - `Tests ... N failed` → 失败计数
  - `ValidationResult.summary` 格式：`"2 failures: src/auth.test.ts:42, src/api.test.ts:15"`
- **验证步骤**：
  1. `npx vitest run src/feedback/test-result.test.ts` → 3 tests PASS
  2. 测试 1：注入真实 vitest 失败输出 → 断言提取出 2 个 Failure，含文件名和行号
  3. 测试 2：注入全部通过的输出 → 断言 `passed: true`
  4. 测试 3：断言 summary 包含文件名和行号
- **失败测试**：构造包含 `FAIL src/auth.test.ts` 和 `❯ src/auth.test.ts:42:25` 的字符串 → Validator.validate() → 断言 `failures[0].file === "src/auth.test.ts"` 且 `failures[0].line === 42`
- **依赖**：Task 0.2
- **可并行**：与 Task 2.1-2.3、2.5-2.9 全部并行

---

### Task 2.5: LintResultValidator + FailureClassifier

- **目标**：解析 ESLint 输出 + 实现失败分类器
- **涉及文件**：
  - Create: `src/feedback/lint-result.ts`, `src/feedback/classifier.ts`
  - Test: `src/feedback/lint-result.test.ts`, `src/feedback/classifier.test.ts`
- **实现要点**：
  - `LintResultValidator` 解析格式：`<line>:<col>  warning/error  <message>  <rule-name>`
  - 区分 severity（warning vs error）
  - `FailureClassifier.classify(failures) → ClassifiedResult`：
    - `byType`: Map<type, Failure[]>
    - `errors[]`, `warnings[]`
- **验证步骤**：
  1. `npx vitest run src/feedback/lint-result.test.ts src/feedback/classifier.test.ts` → 3 tests PASS
  2. lint 测试 1：注入 ESLint 输出（2 errors + 1 warning）→ 断言 3 个 Failure
  3. lint 测试 2：注入 0 problems → 断言 passed
  4. classifier 测试：注入 3 个混合 Failure → 断言 byType 分组正确
- **失败测试**：构造 ESLint 输出含 `42:10 error 'token' is never reassigned` → 断言提取出 `{line:42, severity:"error"}`
- **依赖**：Task 0.2
- **可并行**：与 Task 2.1-2.4、2.6-2.9 全部并行

---

### Task 2.6: TypeCheckValidator + FeedbackInjector

- **目标**：解析 `tsc --noEmit` 输出 + 将校验结果注入 LLM 上下文
- **涉及文件**：
  - Create: `src/feedback/type-check.ts`, `src/feedback/injector.ts`
  - Test: `src/feedback/type-check.test.ts`, `src/feedback/injector.test.ts`
- **实现要点**：
  - `TypeCheckValidator` 解析 `file(line,col): error TS<code>: <message>`
  - `FeedbackInjector.inject(results, context) → Message[]`：
    - 全部 passed → 追加 `[PASSED]` tool message
    - 有失败 → 追加 `[FAILED]\n<摘要>\n\nDetails:\n  <file:line: message>`
- **验证步骤**：
  1. `npx vitest run src/feedback/type-check.test.ts src/feedback/injector.test.ts` → 4 tests PASS
  2. tsc 测试 1：注入 2 个类型错误 → 断言提取出正确文件和行号
  3. tsc 测试 2：注入 "Found 0 errors" → 断言 passed
  4. injector 测试 1：注入一个失败 ValidationResult → 断言消息含 `[FAILED]` 和 `auth.ts:42`
  5. injector 测试 2：全部通过 → 断言消息含 `[PASSED]`
- **失败测试**：`injector.inject([{passed:false, failures:[{file:"a.ts",line:1,...}]}], [])` → 断言输出含 `[FAILED]` 和 `a.ts:1`
- **依赖**：Task 0.2
- **可并行**：与 Task 2.1-2.5、2.7-2.9 全部并行

---

### Task 2.7: ValidatorPipeline

- **目标**：串联多个 Validator，聚合校验结果
- **涉及文件**：
  - Create: `src/feedback/pipeline.ts`, `src/feedback/pipeline.test.ts`
- **实现要点**：
  - `ValidatorPipeline.run(result: ToolResult) → ValidationResult[]`
  - 按注册顺序依次执行所有 Validator
  - 单个 Validator 异常不阻塞其他
- **验证步骤**：
  1. `npx vitest run src/feedback/pipeline.test.ts` → 2 tests PASS
  2. 测试 1：两个 validator（一个 pass + 一个 fail）→ 断言返回 2 条结果
  3. 测试 2：空 pipeline → 断言返回空数组
- **失败测试**：pipeline 注册 1 个 mock fail validator → `run()` → 断言结果数组含 1 条且 passed=false
- **依赖**：Task 2.4
- **可并行**：与 Task 2.1-2.3、2.8-2.9 并行

---

### Task 2.8: ToolRegistry + ToolDispatcher

- **目标**：实现工具注册表和分发器
- **涉及文件**：
  - Create: `src/tools/registry.ts`, `src/tools/dispatcher.ts`, `src/tools/dispatcher.test.ts`
- **实现要点**：
  - `ToolRegistry`: `register(tool)`, `get(name)`, `list() → ToolDef[]`
  - `ToolDispatcher`: `execute(call: ToolCall) → ToolResult`，委托 Registry 查找并执行
  - 未注册工具抛异常
- **验证步骤**：
  1. `npx vitest run src/tools/dispatcher.test.ts` → 2 tests PASS
  2. 测试 1：注册 echo 工具 → dispatch → 断言返回正确 output
  3. 测试 2：dispatch 未注册工具 → 断言抛 "not found"
- **失败测试**：`dispatcher.execute({name:"nonexistent",...})` → 断言抛异常
- **依赖**：Task 0.2
- **可并行**：与 Task 2.1-2.7、2.9 全部并行

---

### Task 2.9: 内置工具实现

- **目标**：实现 read_file、write_file、shell、run_tests 四个工具
- **涉及文件**：
  - Create: `src/tools/read-file.ts`, `src/tools/write-file.ts`, `src/tools/shell.ts`, `src/tools/run-tests.ts`, `src/tools/index.ts`
  - Test: `src/tools/builtin.test.ts`
- **实现要点**：
  - `ReadFileTool`: 同步读文件，文件不存在返回 `{success: false}`
  - `WriteFileTool`: 同步写文件，自动创建父目录
  - `ShellTool`: `execSync`，30s 超时，捕获 stdout/stderr
  - `RunTestsTool`: `execSync`，120s 超时，失败时返回 stdout
- **验证步骤**：
  1. `npx vitest run src/tools/builtin.test.ts` → 5 tests PASS
  2. ReadFile: 读存在的文件 → success；读不存在的文件 → fail
  3. WriteFile: 写文件 → 读回验证内容一致
  4. Shell: `echo hello` → output 含 "hello"；错误命令 → success=false
  5. RunTests: 运行不存在命令 → success=false
- **失败测试**：`readFile.execute({path:"/nonexistent"})` → 断言 `result.success === false`
- **依赖**：Task 2.8
- **可并行**：与 Task 2.1-2.7 并行

---

## Phase 3: Memory & Sandbox（可并行）

### Task 3.1: Memory 模块（Session + ContextBuilder + MemoryStorage）

- **目标**：实现会话内消息管理、上下文裁剪、跨会话记忆持久化
- **涉及文件**：
  - Create: `src/memory/session.ts`, `src/memory/context.ts`, `src/memory/storage.ts`
  - Test: `src/memory/context.test.ts`
- **实现要点**：
  - `Session`: 维护 `messages[]`、`steps` 计数、`add(msg)` 和 `addToolResult(id, output)`
  - `ContextBuilder.build(session, tools) → AgentContext`：构建 system prompt + 裁剪后历史 + tools
  - 历史裁剪：从最新消息开始累加 token 估算值（~4 chars/token），超出预算即停
  - `MemoryStorage`: JSON 文件持久化，项目路径 base64 编码为文件名
- **验证步骤**：
  1. `npx vitest run src/memory/context.test.ts` → 2 tests PASS
  2. 测试 1：构建上下文 → 断言首条为 system message，tools 正确
  3. 测试 2：100 条长消息 → 断言裁剪后 messages 数量显著减少
- **失败测试**：session 空 → build → 断言仅含 system message
- **依赖**：Task 0.2
- **可并行**：与 Task 3.2 并行

---

### Task 3.2: Sandbox 执行器

- **目标**：定义沙箱执行器接口 + 直接执行实现
- **涉及文件**：
  - Create: `src/sandbox/executor.ts`, `src/sandbox/direct.ts`, `src/sandbox/direct.test.ts`
- **实现要点**：
  - `SandboxExecutor` 接口：`run(command: string) → Promise<ToolResult>`
  - `DirectExecutor`: 宿主机直接 `execSync`，30s 超时
- **验证步骤**：
  1. `npx vitest run src/sandbox/direct.test.ts` → 2 tests PASS
  2. 测试 1：`echo test123` → success
  3. 测试 2：错误命令 → success=false
- **失败测试**：`directExecutor.run("nonexistentcmd")` → 断言 `result.success === false`
- **依赖**：Task 0.2
- **可并行**：与 Task 3.1 并行

---

## Phase 4: Core Loop 集成

### Task 4.1: Harness 工厂 + 主循环

- **目标**：组装所有模块，实现完整的 while(true) + ReAct 主循环。这是 harness 内核的核心 task。
- **涉及文件**：
  - Create: `src/core/harness.ts`, `src/core/harness.test.ts`
- **实现要点**：
  - `createHarness(config: HarnessConfig)` 返回 `{run(task) → HarnessResult}`
  - 主循环伪代码：
    ```
    session.add(user msg)
    for step in 1..maxSteps:
      ctx = contextBuilder.build(session, tools)
      response = llm.complete(ctx.messages, ctx.tools)
      if response.done: return success
      for each toolCall:
        guard = guardrail.check(toolCall)
        if deny: block + continue
        if ask: HITL → approved? then continue else block
        if !permissions.allows: block + continue
        result = dispatcher.execute(toolCall)
        validations = validatorPipeline.run(result)
        injector.inject(validations, session.messages)
        session.addToolResult(toolCall.id, result.output)
    return max_steps
    ```
  - `HarnessResult` 包含 `success`, `text`, `steps: StepRecord[]`, `context: Message[]`
- **验证步骤（机制演示，同时满足 §A.6 要求）**：
  1. `npx vitest run src/core/harness.test.ts` → 3 tests PASS
  2. **测试 1（基础）**：Mock LLM 预设 2 轮 → 断言 `result.success=true`, `result.steps=2`
  3. **测试 2（护栏拦截演示 ①）**：Mock LLM 返回 `shell("rm -rf /")` → 断言 `toolCall.blocked=true`, `blockReason` 含 "rm -rf /"
  4. **测试 3（反馈闭环演示 ②）**：注入失败测试输出 → Mock LLM 返回 `shell("npm test")` → Validator 解析 → 断言 context 中有 `[FAILED]` 消息含 `src/auth.test.ts:42` → Mock LLM 下一轮返回 `read_file("src/auth.test.ts")` → 断言 agent 确实针对失败文件行动
- **失败测试**：Mock LLM 返回 `rm -rf /` → 断言 `stepRecord.toolCalls[0].blocked === true`
- **依赖**：Task 1.1-1.3, 2.1-2.9, 3.1-3.2（所有上述 task）
- **可并行**：否（集成点）

---

## Phase 5: 凭据管理

### Task 5.1: CredentialStore

- **目标**：实现 OS keychain 凭据安全存储，Mock 模式用于测试
- **涉及文件**：
  - Create: `src/config/credentials.ts`, `src/config/credentials.test.ts`
- **实现要点**：
  - `CredentialStore({useMock: boolean})`
  - Mock 模式：内存 Map
  - 真实模式：动态 `import("keytar")`，`getPassword` / `setPassword` / `deletePassword`
  - 异常处理：keytar 不可用时（Linux 无桌面环境）降级为 null
- **验证步骤**：
  1. `npm install keytar`（可选，mock 模式不依赖）
  2. `npx vitest run src/config/credentials.test.ts` → 3 tests PASS
  3. 测试：set → get → 断言值一致；get 不存在 → null；clear → get 返回 null
- **失败测试**：新 store → `get("nonexistent")` → 断言 null
- **依赖**：Task 1.1
- **可并行**：与 Phase 6 并行

---

## Phase 6: CLI & WebUI（可并行）

### Task 6.1: CLI

- **目标**：实现 Commander.js CLI，支持 `run`、`serve`、`setup`、`status`、`clear` 五个命令
- **涉及文件**：
  - Create: `src/cli/index.ts`, `src/cli/interactive.ts`
- **实现要点**：
  - `run <task>`：加载 config → 读凭据 → 组装 harness → 执行 → 打印步骤摘要
  - `serve`：启动 WebUI 服务器
  - `setup`：Inquirer password 输入 → 写入 CredentialStore
  - `status`：读取 CredentialStore → 显示"已配置"或"未配置"，不回显明文
  - `clear`：删除凭据
  - HITL 终端回调：Inquirer confirm
- **验证步骤**：
  1. `npm install commander inquirer && npm install -D @types/inquirer`
  2. `npx tsc --noEmit` → 无类型错误
  3. `node dist/cli/index.js --help` → 显示命令列表
- **依赖**：Task 4.1, 5.1
- **可并行**：与 Task 6.2 并行

---

### Task 6.2: WebUI

- **目标**：Express + SSE 服务器，实时推送 agent 执行状态
- **涉及文件**：
  - Create: `src/webui/server.ts`, `public/index.html`
- **实现要点**：
  - `/api/stream` SSE 端点：`agentEvents.on("step", ...)` → 推送 JSON 数据
  - `/api/hitl/respond` POST：接收 `{approved}` → emit 给 HITL
  - `public/index.html`：EventSource 监听 SSE → 实时渲染日志
  - 使用 Open Design `dashboard` 技能 + Linear 设计系统生成 UI
- **验证步骤**：
  1. `npm install express && npm install -D @types/express`
  2. `node dist/cli/index.js serve --port 3000`
  3. 浏览器访问 `http://localhost:3000` → 显示监控面板
- **依赖**：Task 4.1
- **可并行**：与 Task 6.1 并行

---

## Phase 7: 分发（可并行）

### Task 7.1: Docker 分发

- **目标**：多阶段 Docker 构建，`docker run` 一键启动
- **涉及文件**：
  - Create: `Dockerfile`, `.dockerignore`
- **实现要点**：
  - 阶段 1 (build)：`npm ci` → `tsc` → `npm prune --production`
  - 阶段 2 (runtime)：仅复制 `dist/`、`node_modules/`、`public/`
  - ENTRYPOINT: `node dist/cli/index.js`
- **验证步骤**：
  1. `docker build -t njuse-agent .`
  2. `docker run --rm njuse-agent --help` → 显示帮助信息
- **依赖**：Task 6.1, 6.2
- **可并行**：与 Task 7.2 并行

---

### Task 7.2: CI 配置

- **目标**：GitHub Actions `unit-test` job，push 自动运行测试
- **涉及文件**：
  - Create: `.github/workflows/ci.yml`
- **实现要点**：
  - 触发：push/PR to main
  - Job: `unit-test` → checkout → setup node 18 → `npm ci` → `npm test` → `npm run typecheck`
- **验证步骤**：
  1. Push 到 GitHub → Actions tab 显示 running
  2. 最终状态：绿色 PASS
- **依赖**：Task 0.1
- **可并行**：与 Task 7.1 并行

---

## Phase 8: 机制演示

### Task 8.1: 机制演示脚本

- **目标**：在 mock LLM 下确定性复现三种机制行为（满足 §A.6 要求）
- **涉及文件**：
  - Create: `demo/mechanism-demo.ts`
  - Modify: `package.json`（添加 `demo` script）
- **实现要点**：
  - 演示 ① 护栏拦截：Mock LLM → `shell("rm -rf /")` → 断言 `blocked=true`
  - 演示 ② 反馈闭环：注入失败输出 → Validator 解析 → 断言 LLM 下一轮 toolCalls 针对失败文件
  - 演示 ③ 对比："让 LLM 自行检查" vs "Validator 代码提取"的差异
  - 零网络依赖，零真实 LLM
- **验证步骤**：
  1. `npm install -D tsx`
  2. `npx tsx demo/mechanism-demo.ts` → 输出三项演示均通过
- **依赖**：Task 4.1
- **可并行**：否（最后一步）

---

## 总结

| 阶段 | Task 数 | 可并行 |
|------|---------|--------|
| Phase 0 | 2 | 否 |
| Phase 1 | 3 | **是（3 个 worktree）** |
| Phase 2 | 9 | **是（9 个 worktree）** |
| Phase 3 | 2 | **是（2 个 worktree）** |
| Phase 4 | 1 | 否 |
| Phase 5 | 1 | 与 Phase 6 并行 |
| Phase 6 | 2 | **是（2 个 worktree）** |
| Phase 7 | 2 | **是（2 个 worktree）** |
| Phase 8 | 1 | 否 |
| **总计** | **23** | 最大并行度 14 worktree |
