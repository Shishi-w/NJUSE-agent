# NJUSE Agent — 透明、可单测的 Coding Agent Harness

一个从零实现的 **Coding Agent Harness** 内核。核心命题：**Agent = LLM + Harness**——LLM 只决定"下一步做什么"，其余工程（主循环、工具分发、治理护栏、反馈闭环、记忆管理、配置）全部由 harness 提供。

本项目是 NJU AI4SE 期末项目（A 类 · Coding Agent Harness），用于教学：让学习者逐模块阅读、单测、理解一个 agent 的内部工程。**不依赖任何现成 agent 框架**（LangChain/AutoGen/CrewAI 均未使用）。

## 核心特性

- **自研主循环**：极简 `while` 循环 + ReAct（组织上下文 → 调 LLM → 解析动作 → 治理 → 分发 → 反馈回灌 → 停机判断）。
- **可注入的 LLM 抽象层**：`MockLLMProvider`（离线确定性测试）+ `DeepSeekProvider`（真实 API，OpenAI 兼容）。
- **治理护栏（代码，非提示词）**：`Guardrail`（危险命令正则拦截）+ `Permissions`（三级权限）+ `HITL`（人工审批）。
- **反馈闭环（深度贡献）**：确定性校验器解析测试/lint/类型检查输出，结构化为 `Failure[]` 回灌给 LLM，驱动自我修正——移除 LLM 后仍可用单测验证。
- **凭据安全存储**：主密码加密文件（AES-256-GCM + scrypt），绝不落盘明文、绝不进 git。
- **CLI + WebUI**：终端命令与 SSE 实时日志面板，两种交互模式。

## 安装

```bash
git clone <repo-url>
cd NJUSEagent
npm install        # 安装依赖
npm run build      # 编译 TypeScript → dist/
```

前提：Node.js ≥ 20（本项目在 20.15 上开发验证）。

## 运行

### 1. 配置 API Key（安全录入）

```bash
node dist/cli/index.js setup
```

交互式输入**主密码**（用于加密凭据文件）和 **DeepSeek API Key**（输入不回显）。凭据以 AES-256-GCM 加密后存入 `~/.njuse-agent/credentials.json`，源码与 git 中不存在任何明文 key。

```bash
node dist/cli/index.js status   # 仅显示"已配置/未配置"，绝不回显明文
node dist/cli/index.js clear    # 删除凭据
```

### 2. 运行编码任务（CLI 模式）

```bash
node dist/cli/index.js run "修复 src/auth.ts 的登录返回 500 的错误"
```

每步执行都会打印工具调用与结果；遇到 `shell` 白名单之外的命令会弹出人工审批确认。

### 3. 启动 WebUI（浏览器模式）

```bash
node dist/cli/index.js serve --port 3000
# 浏览器打开 http://localhost:3000
```

WebUI 通过 SSE 实时展示每一步 tool call、结果与反馈；遇到 `ask` 动作会弹出"允许/拒绝"按钮。

WebUI 模式下 API Key 通过环境变量提供（见下"安全配置"）。

## 测试与机制演示

```bash
npm test           # 运行全部 101 个确定性单元测试（零网络、零真实 LLM）
npm run typecheck  # tsc --noEmit
npm run lint       # eslint
npm run demo       # 机制演示（§A.6 三项行为）
```

**机制演示**（`demo/mechanism-demo.ts`）在 mock LLM 下确定性复现：

1. **治理护栏拦截**：`shell("rm -rf /")` 被 `Guardrail` 拦截（`blocked=true`）。
2. **反馈闭环**：注入一次测试失败 → `TestResultValidator` 解析出 `auth.test.ts:42` → 结构化反馈回灌 → agent 下一轮动作针对失败文件。
3. **深度维度**：对比"让 LLM 自行判断"与"Validator 代码提取"——后者移除 LLM 后仍能确定性判定。

## 分发（Docker）

```bash
docker build -t njuse-agent .
docker run --rm njuse-agent --help
docker run --rm -it njuse-agent setup   # 首次运行录入 key
```

镜像为多阶段构建（编译 + 精简运行时），`ENTRYPOINT` 为 CLI。容器内凭据仍走主密码加密文件，需通过 volume 持久化：

```bash
docker run --rm -it -v ~/.njuse-agent:/root/.njuse-agent njuse-agent run "任务描述"
```

## 安全边界与威胁模型

| 威胁 | 对策 |
|------|------|
| API Key 泄露（源码/git/日志/明文文件） | 主密码加密文件（scrypt + AES-256-GCM）；`.gitignore` 排除 `.env`/`*.log`；日志不回显 key |
| Agent 执行危险命令破坏宿主机 | `Guardrail` 正则硬拦截（`rm -rf /`、`DROP TABLE`、`git push --force`、`curl \| sh` 等） |
| 高风险命令（`npm publish`、`git push`） | `Guardrail` 标记 `ask` → HITL 人工审批 |
| 工具越权 | `Permissions` 三级权限（allow/ask/deny），未注册工具默认 deny |
| 容器隔离 | `sandbox.mode` 支持 `direct`/`docker`（docker 模式当前降级为 direct，护栏/权限/HITL 仍生效） |

**已知限制**：

- 平台：Windows / macOS / Linux（凭据用纯 JS 加密文件，无原生依赖；未使用已停止维护的 `keytar`）。
- `docker` 沙箱模式当前降级为 `direct`（宿主机直接执行），隔离由护栏/权限层保证。
- Windows 下 shell 工具输出的中文可能因 cmd.exe 编码（GBK）出现乱码，不影响判定逻辑。
- 反馈闭环解析 Vitest/Jest、ESLint stylish、`tsc --noEmit` 三种输出格式。

## 目录结构

```
src/
  core/        # 类型定义 (types.ts) + harness 主循环 (harness.ts)
  llm/         # LLMProvider 接口 + MockLLMProvider + DeepSeekProvider
  config/      # YAML 配置加载 (schema/loader) + 凭据存储 (credentials)
  guard/       # Guardrail + Permissions + HITL
  tools/       # ToolRegistry + ToolDispatcher + 内置工具 (read/write/shell/run_tests)
  feedback/    # Validator 接口 + Test/Lint/TypeCheck 校验器 + Classifier + Injector + Pipeline
  memory/      # Session + ContextBuilder + MemoryStorage
  sandbox/     # SandboxExecutor 接口 + DirectExecutor
  cli/         # Commander CLI
  webui/       # Express + SSE 服务器
  runtime.ts   # harness 装配工厂
demo/          # 机制演示脚本
public/        # WebUI 静态文件
agent.yaml     # 默认声明式配置
```

## 技术栈

TypeScript (strict) + Node.js 20 + Vitest + Commander + Inquirer + Express(SSE) + YAML + OpenAI SDK（DeepSeek 兼容）。详见 `SPEC.md` §8。

## 许可与第三方

MIT。第三方依赖（`commander`、`inquirer`、`express`、`openai`、`yaml`、`tsx`、`vitest` 等）遵循各自许可证；核心 harness 内核为自研代码。
