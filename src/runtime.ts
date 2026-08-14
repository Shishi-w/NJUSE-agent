import type { AgentConfig } from './config/schema.js';
import type { LLMProvider } from './llm/provider.js';
import { DeepSeekProvider } from './llm/deepseek.js';
import { MockLLMProvider } from './llm/mock.js';
import type { SandboxExecutor } from './sandbox/executor.js';
import { DirectExecutor } from './sandbox/direct.js';
import { buildToolRegistry } from './tools/index.js';
import { Guardrail } from './guard/guardrail.js';
import { Permissions } from './guard/permissions.js';
import { HITL } from './guard/hitl.js';
import { ValidatorPipeline } from './feedback/pipeline.js';
import { TestResultValidator } from './feedback/test-result.js';
import { LintResultValidator } from './feedback/lint-result.js';
import { TypeCheckValidator } from './feedback/type-check.js';
import { createHarness, type Harness, type StepRecord } from './core/harness.js';

// 安全边界完全由代码机制（护栏/权限/HITL）负责，system prompt 只描述工具与任务，
// 不把任何安全要求写成提示词——判据见 §A.4-B。
export const SYSTEM_PROMPT = `You are a coding agent. You complete coding tasks by calling tools, observing their results, and iterating until done.

Available tools:
- read_file(path): read a file.
- write_file(path, content): write a file.
- shell(command): run a shell command.
- run_tests(command?): run the test suite.

When a tool result contains a [FAILED] feedback block listing file:line locations, fix those locations and re-run the tests. When the task is complete, respond with a final text summary and no tool calls.`;

export function createExecutor(mode: 'direct' | 'docker'): SandboxExecutor {
  if (mode === 'docker') {
    console.warn('[njuse-agent] docker 沙箱模式当前降级为 direct（宿主机直接执行），护栏/权限/HITL 仍生效。');
  }
  return new DirectExecutor();
}

export interface RuntimeDeps {
  config: AgentConfig;
  apiKey?: string;
  hitlPrompt: (reason: string) => Promise<boolean>;
  onStep?: (record: StepRecord) => void;
}

// 装配 harness：按配置组装 LLM 适配器、工具、护栏、权限、HITL、反馈流水线。
export function buildHarness(deps: RuntimeDeps): Harness {
  const { config, apiKey, hitlPrompt, onStep } = deps;

  let llm: LLMProvider;
  if (config.model.provider === 'mock') {
    llm = new MockLLMProvider([]); // mock 仅用于离线测试/演示，脚本由调用方注入
  } else {
    llm = new DeepSeekProvider({
      apiKey: apiKey ?? '',
      model: config.model.model,
      maxTokens: config.model.maxTokens,
      temperature: config.model.temperature,
    });
  }

  const executor = createExecutor(config.sandbox.mode);
  const tools = buildToolRegistry(executor);
  const guardrail = new Guardrail(config.guard.dangerousPatterns, config.guard.approvalPatterns);
  const permissions = new Permissions(config.permissions);
  const hitl = new HITL(hitlPrompt);
  const pipeline = new ValidatorPipeline([
    new TestResultValidator(),
    new LintResultValidator(),
    new TypeCheckValidator(),
  ]);

  return createHarness({
    llm,
    tools,
    guardrail,
    permissions,
    hitl,
    validatorPipeline: pipeline,
    systemPrompt: SYSTEM_PROMPT,
    maxSteps: config.loop.maxSteps,
    maxHistoryTokens: config.loop.maxHistoryTokens,
    onStep,
  });
}
