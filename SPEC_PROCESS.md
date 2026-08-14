# SPEC_PROCESS.md — Brainstorming 过程记录

## 一、关键决策节点

### 节点 1：主要贡献维度的选择

**追问**：六个维度都需要实现，但哪个做深？解释了 §A.4-D 的"最低实现 + 一个深度"要求。

**我的决策**：选择「反馈闭环」作为深度贡献。

**过程**：最初不确定"主要贡献"的含义，理解了"每个维度都要做但做到能跑通即可，选一个做深"之后，选了反馈闭环。

---

### 节点 2：技术栈选型

**追问**：依次确认了语言（TypeScript）、LLM 供应商（DeepSeek v4）、分发形态（Docker + npm 双通道）。

**我的决策**：
- 语言：TypeScript/Node.js，理由是生态成熟、前后端统一
- LLM：DeepSeek v4，API 兼容 OpenAI 格式，性价比高且国内可直接访问
- 分发：Docker + npm 都做，双通道覆盖更广

---

### 节点 3：沙箱策略的调整

**追问**：Agent 执行 shell 命令时如何隔离？给出了进程级黑名单、Docker 容器、分层策略三个选项。

**我的决策**：你动要求调研"成熟 agent 怎么做"，在了解了 Claude Code 的三层防线（OS 沙箱 + 权限 + Hooks）和 OpenCode 的权限层做法后，采纳了分层策略——护栏代码拦截 + HITL + Docker 沙箱作为可选隔离层。

**关键洞察**：2025 年 12 月的 `rm -rf ~/` 事故让你理解了为什么沙箱是安全边界、权限只是防意外。

---

### 节点 4：架构范式的重大修正

这是整个 brainstorming 中最关键的一次转向。

**原始推荐**：三个方案（Pipeline 中间件链 / 状态机 / 事件驱动），推荐了状态机（方案 B），理由是反馈闭环在状态图上最直观。

**质疑**："多 agent 是什么意思？选 C 可以多 agent，选 B 就只有单 agent？"

**追问**："现在市面上成熟的 agent 是怎么选择的？"

**调研发现**：
- Claude Code 核心循环是极简 `while(true)` + ReAct 模式，设计哲学是"Minimal Scaffolding, Maximal Harness"
- 他们有一篇文章标题直接叫《一个 while 循环凭什么干掉状态机》
- 决策逻辑只占代码库 1.6%，剩下 98.4% 全是运行时基础设施（权限、沙箱、工具、上下文压缩）
- OpenCode 也是 `SessionProcessor` 持久化异步循环 + ReAct

**最终架构**：ai 推翻了之前的状态机推荐，转向**极简 while 循环 + ReAct + harness 基础设施做深**，和 Claude Code 的做法一致。

**为什么这个修正重要**：如果ai坚持状态机方案，harness 主循环会多出一层不必要的复杂性，而这恰恰是业界明确反对的做法。追问"成熟 agent 怎么做的"救了架构设计。

---

### 节点 5：Open Design 的引入

**追问**：检查 SPEC 完整性时，发现遗漏了 Open Design 要求。通用要求规定凡涉及前端/UI 须使用 Open Design，纯 CLI 可豁免。

**我的决策**：选择引入 Open Design（方案 A），`dashboard` 技能 + Linear 设计系统。理由：WebUI 虽简单（SSE 日志流 + HITL 按钮），但作为交付物清单第 9 条的硬性要求，引入 Open Design 比声明豁免更稳妥。

**接着的追问**："CLI 和 WebUI 有什么区别？能同时交互吗？确认按钮两边都能点？"

**澄清后的设计**：CLI 和 WebUI 是二选一模式——`agent run` 进 CLI 模式（Inquirer 确认），`agent serve` 进 WebUI 模式（浏览器按钮确认），不同时挂同一个 session。

---

### 节点 6：WebUI 功能边界的质疑

**追问**："我的 WebUI 的功能是什么？"

**审视**：怀疑 WebUI 是否是作业硬要求，确认了 §五.9 的硬性要求。又追问"这和 CLI 有什么区别"，最终确定了 WebUI 的本质定位：功能极简（SSE 日志流 + HITL 按钮），核心目的是满足交付清单，而非增加功能复杂度。CLI/WebUI 二选一的设计就是在这个讨论中确定的。

---

## 二、AI 提出而我采纳的建议

| 建议 | 来源                     | 你采纳的原因 |
|------|------------------------|------------|
| 反馈闭环作为深度贡献 | 自主选择，AI 确认合理性          | 纯函数、可单测、演示效果最直观 |
| TypeScript 技术栈 | AI 列出选项对比，我选 TS        | 生态、前后端统一 |
| 分层护栏策略 | 要求调研后 AI 总结，我同意        | 和 Claude Code 一致，护栏+权限+沙箱 |
| 极简 while 循环 | AI 调研后推翻自己之前的状态机推荐，我同意 | 业界标准做法 |
| `dashboard` 技能 + Linear 设计系统 | AI 推荐                  | 开发者工具风格契合 |
| CLI/WebUI 二选一 | AI 建议                  | 避免不必要的复杂性 |

## 三、AI 提出而我推翻或修正的建议

| 原建议 | 你的回应 | 结果 |
|--------|---------|------|
| 状态机架构（方案 B） | 追问"成熟 agent 怎么做的" | 推翻，改为极简 while 循环 |
| 推荐 Anthropic 作为 LLM 供应商 | 你明确选择 DeepSeek v4（国内、性价比） | 修正为 DeepSeek |
| "方案 C 方便扩展成多 agent" | 质疑"多 agent 和单 agent 的区别到底是什么" | 澄清了架构选择不影响子 agent 能力 |

## 四、反思：Brainstorming 技能的评价

### 做得好的地方

1. **逐问题推进的节奏**：每个决策点只问一个问题，不堆砌选项，让讨论有焦点
2. **调研驱动的修正**：追问"成熟 agent 怎么做"时，技能允许转向调研而非固执推荐，这避免了架构层面的错误决策
3. **可视化辅助**：架构图和接口设计通过浏览器展示，比纯文本描述直观，尤其是模块依赖图和数据流图
4. **从模糊到具体**：从"我要做个 harness"到 11 个模块、明确接口、配置 schema 的完整 SPEC

### 不足的地方

1. **初始架构推荐是错的**：ai一上来推荐了状态机方案，如果不是你追问业界做法，这个错误会进入 SPEC。这说明我对"业界标准"的了解前置不够，应该在推荐方案前先做调研
2. **Open Design 遗漏**：第一次写 SPEC 时忘记检查 Open Design 要求，是人工审阅时发现的。brainstorming 应该在设计阶段就主动提醒这个约束
3. **初期过度设计**：状态机、事件驱动、Pipeline——三种方案都是把简单问题复杂化。Claude Code 的"一个 while 循环凭什么干掉状态机"点醒了这点

### 如果重做ai改变什么

- 在每个架构决策前，先做 5 分钟的业界调研，而非凭直觉推荐
- 先把所有硬性约束（Open Design、WebUI、凭据存储等）列清单过一遍，再展开设计

---

## 五、冷启动验证（§4.5）

> 使用 **OpenCode**（不同类型 agent），全新 session，不导入任何先前会话或 memory，仅提供 `SPEC.md` + `PLAN.md`，执行 Phase 0 两个 task。

### OpenCode 暂停并提问的位置

**问题 1：「使用 npm 还是 pnpm？」**

- 暴露的 SPEC/PLAN 缺陷：技术选型表没有包管理器，Task 0.1 的安装命令写的是 `npm install` 但 OpenCode 不确定这是"推荐 npm"还是"随手写的例子"
- 是 SPEC/PLAN 写错了还是 agent 读错了：**SPEC 未写明**，这是规范缺陷。PLAN 用了 `npm install` 但不够显式
- 修订：SPEC §8 新增「包管理器: npm」行；PLAN Task 0.1 新增「包管理器：**npm**（不用 pnpm/yarn）」显式声明

**问题 2：「Phase 0 安装 ESLint 还是等用到了再安装？」**

- 暴露的 SPEC/PLAN 缺陷：SPEC 提到了 LintResultValidator 需要 ESLint 输出，但 PLAN Task 0.1 的 `npm install -D` 列表里没写 ESLint，只在后续 feedback 模块才提到
- 是 SPEC/PLAN 写错了还是 agent 读错了：**PLAN 不够明确**。scripts 里有 `"lint": "eslint src/"` 但没指定依赖何时安装
- 修订：PLAN Task 0.1 新增「**ESLint 在 Phase 0 安装**」，并在 `npm install -D` 命令中显式列出三个包；SPEC §8 新增「Linter: ESLint + @typescript-eslint」行

### OpenCode 做出的与原意不一致的解读

| 不一致之处 | PLAN 原意 | OpenCode 产出 | 原因分析 | 影响 |
|-----------|----------|--------------|---------|------|
| `ToolCall.result` 类型 | `ToolResult`（对象） | `string` | **PLAN 写的是 `result?` 没标类型**，agent 凭直觉选了 string | 严重——后续 harness 主循环需要通过 `result.success` 判断工具是否成功 |
| `Failure.type` 类型 | `"test" \| "lint" \| "type_error" \| "build_error"`（字面量联合） | `string` | **PLAN 写的 `{ type, ... }` 没显式标字面量**，agent 简化成了宽类型 | 中等——FailureClassifier 的分类逻辑失去了类型安全保障 |
| `Session` 类型位置 | `src/memory/session.ts`（Task 3.1） | `src/core/types.ts` | **PLAN 没在 Task 0.2 说"不要在 types.ts 里定义 Session"** | 轻微——编译没问题，但模块边界被打乱 |
| `MessageRole` 类型别名 | 不需要（PLAN 用内联字面量） | 额外导出 `export type MessageRole` | agent 觉得"four roles"的描述需要一个类型别名 | 无害——不影响功能 |

### 产出与预期差距

Phase 0 的产出质量整体中等：

- **符合预期的**：项目结构、tsconfig strict mode、ESM、Vitest 配置、13 个类型测试全部通过
- **有偏差的**：3 个类型定义不够精确（上面表的 3 项），需要后续修复
- **unexpected 但可以接受的**：`"private": true`（npm 分发前需移除）、ESLint 配置（符合预期）
- **缺失的**：`package.json` 没有 `main`、`bin`、`description`、`keywords`、`license` 字段（npm 分发需要）

### 据此对 SPEC / PLAN 的修订

**SPEC 修订：**

```diff
+ | 包管理器 | npm | Node.js 内置，零额外依赖，团队熟悉度最高 |
+ | Linter | ESLint + @typescript-eslint | Phase 0 安装，保持项目级代码风格一致 |
```

**PLAN 修订（Task 0.1）：**

```diff
- - 创建 package.json、tsconfig.json、vitest.config.ts、.gitignore、src/index.ts
+ - 创建 package.json、tsconfig.json、vitest.config.ts、.eslintrc.json、.gitignore、src/index.ts

+ - 包管理器：**npm**（不用 pnpm/yarn）
+ - **ESLint 在 Phase 0 安装**（eslint + @typescript-eslint/eslint-plugin + @typescript-eslint/parser），后续 LintResultValidator 依赖它

- npm install && npm install -D typescript vitest @types/node
+ npm install -D typescript vitest @types/node eslint @typescript-eslint/eslint-plugin @typescript-eslint/parser
```

**PLAN 修订（Task 0.2）：**

```diff
- - `ToolCall { id, name, arguments, result?, blocked?, blockReason? }`
+ - `ToolCall { ..., result?: ToolResult, ... }` — **result 类型是 `ToolResult`，不是 `string`**

- - `Failure { type, file?, line?, message, severity }`
+ - `Failure { type: "test"|"lint"|"type_error"|"build_error", ..., severity: "error"|"warning" }` — **type 是字面量联合，不是 `string`**

+ - **不在此文件定义 `Session`**（Session 属于 memory 模块，在 Task 3.1 的 `src/memory/session.ts` 中定义）
```

### 冷启动验证的结论

1. **SPEC 的问题**：技术选型表遗漏了包管理器和 linter 两个基础设施决策。这两个是"我知道但没写下来"的隐性上下文，冷启动 agent 直接受阻。
2. **PLAN 的问题**：类型定义的粒度不够——写了字段名但没标类型，agent 自行脑补后产出了弱类型版本。证明了"类型定义必须精确到字面量联合级别，agent 不会替你加类型安全"。
3. **工作流验证**：OpenCode 确实在 SPEC/PLAN 不明确的地方暂停提问，而不是硬猜。这验证了 §4.5 的设计意图——换个 agent 确实能暴露隐性上下文缺口。
4. **SPEC_PROCESS 的价值**：如果不做这个冷启动验证，`ToolCall.result: string` 和 `Failure.type: string` 这两个弱类型会流入后续 task，到 harness 集成阶段才会炸。现在在 Phase 0 就发现了。

---
### 冷启动环节的思考
   我刚开始以为总共的task数量很多，只是简单的选择了最开始的两个小task的效果应该不会特别好，但是又不好跳过前面的task直接完成后面的task
   ，不过真的完成了这个流程发现，除了用另一个agent（我这里选择的是opencode，调用的de-v4-flash）过程中提出的疑问在返回claude之后做了补充，claude还会审核
   opencode完成task0、1的质量，来继续找出更多SPEC和PLAN编写的漏洞，这样效果比我预期的好一些。
   不过，肯定还是不能完全找出所有plan和spec的问题，或许后面开发过程中还会遇到问题，就只能走一步算一步，不过冷启动的确有发现一些可能影响比较大的未定义清晰的问题。
   ![img.png](img.png)