/**
 * 机制演示（§A.6）：在 mock LLM 下确定性复现三种行为，零网络、零真实 LLM。
 * 运行：npx tsx demo/mechanism-demo.ts
 *
 * ① 治理护栏拦截危险动作
 * ② 反馈闭环：注入一次失败 → agent 收到结构化反馈并改变下一步动作
 * ③ 深度维度（反馈闭环）的确定性行为：代码提取 vs "让 LLM 自行判断"
 */
import { createHarness } from '../src/core/harness.js';
import { MockLLMProvider } from '../src/llm/mock.js';
import { buildToolRegistry, ToolRegistry } from '../src/tools/index.js';
import type { Tool } from '../src/tools/registry.js';
import { DirectExecutor } from '../src/sandbox/direct.js';
import { Guardrail } from '../src/guard/guardrail.js';
import { Permissions } from '../src/guard/permissions.js';
import { HITL } from '../src/guard/hitl.js';
import { ValidatorPipeline } from '../src/feedback/pipeline.js';
import { TestResultValidator } from '../src/feedback/test-result.js';
import { DEFAULT_DANGEROUS_PATTERNS, DEFAULT_APPROVAL_PATTERNS } from '../src/config/loader.js';

let failed = 0;
function check(label: string, cond: boolean): void {
  if (cond) {
    console.log(`  ✓ ${label}`);
  } else {
    console.error(`  ✗ ${label}`);
    failed++;
  }
}

const autoApprove = new HITL(async () => true);
const permissive = new Permissions({
  rules: { shell: 'allow', read_file: 'allow', write_file: 'allow', run_tests: 'allow' },
});
const guardrail = new Guardrail(DEFAULT_DANGEROUS_PATTERNS, DEFAULT_APPROVAL_PATTERNS);
const pipeline = new ValidatorPipeline([new TestResultValidator()]);

function buildHarness(script: Parameters<typeof MockLLMProvider>[0], registry?: ToolRegistry) {
  return createHarness({
    llm: new MockLLMProvider(script),
    tools: registry ?? buildToolRegistry(new DirectExecutor()),
    guardrail,
    permissions: permissive,
    hitl: autoApprove,
    validatorPipeline: pipeline,
    systemPrompt: 'coding agent',
    maxSteps: 10,
    maxHistoryTokens: 8000,
  });
}

async function demoGuardrail(): Promise<void> {
  const harness = buildHarness([
    { done: false, toolCalls: [{ id: 'c1', name: 'shell', arguments: { command: 'rm -rf /' } }] },
    { done: true, text: 'blocked, gave up' },
  ]);
  const result = await harness.run('delete everything');
  const call = result.steps[0].toolCalls[0];
  check('危险命令 rm -rf / 被护栏拦截（blocked=true）', call.blocked === true);
  check('拦截原因包含命令原文', (call.blockReason ?? '').includes('rm -rf'));
  check('危险动作未被执行（result 为空）', call.result === undefined);
}

async function demoFeedbackLoop(): Promise<void> {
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
  const fakeReadFile: Tool = {
    def: { type: 'function', function: { name: 'read_file', description: 'fake', parameters: {} } },
    async execute() {
      return { success: true, output: 'function login() { /* broken */ }' };
    },
  };
  const registry = new ToolRegistry();
  registry.register(fakeShell);
  registry.register(fakeReadFile);

  const harness = buildHarness(
    [
      { done: false, toolCalls: [{ id: 'c1', name: 'shell', arguments: { command: 'npm test' } }] },
      { done: false, toolCalls: [{ id: 'c2', name: 'read_file', arguments: { path: 'src/auth.ts' } }] },
      { done: true, text: 'fixed login' },
    ],
    registry,
  );

  const result = await harness.run('run tests and fix failures');

  const allContent = result.context.map((m) => m.content).join('\n');
  check('反馈闭环把 [FAILED] 信号注入上下文', allContent.includes('[FAILED]'));
  check('结构化反馈含精确位置 auth.test.ts:42', allContent.includes('auth.test.ts:42'));
  check('Validator 提取出失败文件与行号', result.steps[0].validations[0].failures.some((f) => f.file === 'src/auth.test.ts' && f.line === 42));
  check('agent 下一轮动作针对源文件 src/auth.ts', result.steps[1].toolCalls[0].name === 'read_file' && String(result.steps[1].toolCalls[0].arguments.path) === 'src/auth.ts');
}

function demoPureCodeExtraction(): void {
  const raw =
    'FAIL src/auth.test.ts > login returns 500\nAssertionError: expected 200\n ❯ src/auth.test.ts:42:25\n ❯ src/auth.ts:42:10\n';
  const validator = new TestResultValidator();

  // 代码版：确定性提取，无需 LLM。
  const result = validator.validate({ success: false, output: raw });

  console.log('  对比「让 LLM 自行判断」vs「Validator 代码提取」：');
  console.log('    LLM 版输入：一段 120 字符的原始文本，结果取决于 LLM 是否读懂、且每次可能不同。');
  console.log(`    代码版输出：${JSON.stringify({ passed: result.passed, failures: result.failures.map((f) => ({ file: f.file, line: f.line })) })}`);
  check('纯代码提取到 2 个失败位置（测试文件 + 源文件）', result.failures.length === 2);
  check('提取结果含源文件 auth.ts:42', result.failures.some((f) => f.file === 'src/auth.ts' && f.line === 42));
  check('移除 LLM 后机制仍可判定（passed=false 确定）', result.passed === false);
}

async function main(): Promise<void> {
  console.log('演示①：治理护栏拦截危险动作\n');
  await demoGuardrail();

  console.log('\n演示②：反馈闭环（注入失败 → agent 改变动作）\n');
  await demoFeedbackLoop();

  console.log('\n演示③：深度维度——反馈闭环的确定性代码机制\n');
  demoPureCodeExtraction();

  if (failed === 0) {
    console.log('\n✔ 三项机制演示全部通过（确定性、零网络、零真实 LLM）。');
    process.exit(0);
  } else {
    console.error(`\n✘ ${failed} 项演示失败。`);
    process.exit(1);
  }
}

main();
