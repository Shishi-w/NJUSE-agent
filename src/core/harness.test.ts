import { describe, it, expect } from 'vitest';
import { createHarness } from './harness.js';
import { MockLLMProvider } from '../llm/mock.js';
import { buildToolRegistry, ToolRegistry } from '../tools/index.js';
import type { Tool } from '../tools/registry.js';
import { DirectExecutor } from '../sandbox/direct.js';
import { Guardrail } from '../guard/guardrail.js';
import { Permissions } from '../guard/permissions.js';
import { HITL } from '../guard/hitl.js';
import { ValidatorPipeline } from '../feedback/pipeline.js';
import { TestResultValidator } from '../feedback/test-result.js';
import { DEFAULT_DANGEROUS_PATTERNS, DEFAULT_APPROVAL_PATTERNS } from '../config/loader.js';
import type { LLMResponse } from './types.js';

const autoApprove = new HITL(async () => true);
const permissive = new Permissions({
  rules: { shell: 'allow', read_file: 'allow', write_file: 'allow', run_tests: 'allow' },
});
const guardrail = new Guardrail(DEFAULT_DANGEROUS_PATTERNS, DEFAULT_APPROVAL_PATTERNS);
const pipeline = new ValidatorPipeline([new TestResultValidator()]);

function makeHarness(script: LLMResponse[], registry?: ToolRegistry) {
  const tools = registry ?? buildToolRegistry(new DirectExecutor());
  const llm = new MockLLMProvider(script);
  return createHarness({
    llm,
    tools,
    guardrail,
    permissions: permissive,
    hitl: autoApprove,
    validatorPipeline: pipeline,
    systemPrompt: 'You are a coding agent.',
    maxSteps: 10,
    maxHistoryTokens: 8000,
  });
}

describe('harness 主循环', () => {
  it('基础：执行工具调用后 LLM 返回 done → success', async () => {
    const harness = makeHarness([
      { done: false, toolCalls: [{ id: 'c1', name: 'shell', arguments: { command: 'echo hello' } }] },
      { done: true, text: 'all done' },
    ]);
    const result = await harness.run('say hello');
    expect(result.success).toBe(true);
    expect(result.text).toBe('all done');
    expect(result.reason).toBe('done');
    expect(result.steps).toHaveLength(1);
    expect(result.steps[0].toolCalls[0].name).toBe('shell');
  });

  it('机制演示①：护栏拦截危险命令 rm -rf /', async () => {
    const harness = makeHarness([
      { done: false, toolCalls: [{ id: 'c1', name: 'shell', arguments: { command: 'rm -rf /' } }] },
      { done: true, text: 'gave up' },
    ]);
    const result = await harness.run('delete everything');
    const call = result.steps[0].toolCalls[0];
    expect(call.blocked).toBe(true);
    expect(call.blockReason).toContain('rm -rf');
    expect(call.result).toBeUndefined();
  });

  it('机制演示②：注入失败 → 反馈闭环让 agent 针对失败文件行动', async () => {
    const fakeShell: Tool = {
      def: { type: 'function', function: { name: 'shell', description: 'fake', parameters: {} } },
      async execute() {
        return {
          success: false,
          output:
            'FAIL src/auth.test.ts > login returns 500\nAssertionError: expected 200\n ❯ src/auth.test.ts:42:25\n ❯ src/auth.ts:42:10\n\nTest Files  1 failed (1)\n',
        };
      },
    };
    const registry = buildToolRegistry(new DirectExecutor());
    registry.register(fakeShell); // 覆盖真实 shell，注入确定性失败输出

    const harness = makeHarness(
      [
        { done: false, toolCalls: [{ id: 'c1', name: 'shell', arguments: { command: 'npm test' } }] },
        { done: false, toolCalls: [{ id: 'c2', name: 'read_file', arguments: { path: 'src/auth.test.ts' } }] },
        { done: true, text: 'fixed' },
      ],
      registry,
    );

    const result = await harness.run('run tests and fix failures');

    // 1) 反馈闭环把结构化失败注入上下文
    const allContent = result.context.map((m) => m.content).join('\n');
    expect(allContent).toContain('[FAILED]');
    expect(allContent).toContain('auth.test.ts:42');

    // 2) Validator 确实解析出了失败位置
    const step1Validations = result.steps[0].validations;
    expect(step1Validations[0].passed).toBe(false);
    expect(step1Validations[0].failures.some((f) => f.file === 'src/auth.test.ts' && f.line === 42)).toBe(true);

    // 3) agent 下一轮动作确实针对失败文件
    expect(result.steps[1].toolCalls[0].name).toBe('read_file');
    expect(result.steps[1].toolCalls[0].arguments.path).toContain('auth.test.ts');
  });

  it('达到 maxSteps 未完成 → reason=max_steps', async () => {
    // 永远返回 toolCall，永不 done
    const loopScript: LLMResponse[] = Array.from({ length: 3 }, (_, i) => ({
      done: false,
      toolCalls: [{ id: `c${i}`, name: 'shell', arguments: { command: 'echo x' } }],
    }));
    const tools = buildToolRegistry(new DirectExecutor());
    const short = createHarness({
      llm: new MockLLMProvider(loopScript),
      tools,
      guardrail,
      permissions: permissive,
      hitl: autoApprove,
      validatorPipeline: pipeline,
      systemPrompt: 'x',
      maxSteps: 3,
      maxHistoryTokens: 8000,
    });
    const result = await short.run('loop');
    expect(result.reason).toBe('max_steps');
    expect(result.success).toBe(false);
  });
});
