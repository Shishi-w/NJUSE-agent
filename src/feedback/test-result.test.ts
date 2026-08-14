import { describe, it, expect } from 'vitest';
import { TestResultValidator } from './test-result.js';
import type { ToolResult } from '../core/types.js';

const validator = new TestResultValidator();

function result(output: string): ToolResult {
  return { success: output.includes('failed'), output };
}

describe('TestResultValidator', () => {
  it('提取 FAIL 文件与 ❯ 行号', () => {
    const v = validator.validate(
      result(
        'FAIL src/auth.test.ts > login returns 500\nAssertionError: expected 200\n ❯ src/auth.test.ts:42:25\n ❯ src/auth.ts:15:10\n\nTest Files  1 failed (1)\n',
      ),
    );
    expect(v.passed).toBe(false);
    expect(v.failures[0].file).toBe('src/auth.test.ts');
    expect(v.failures[0].line).toBe(42);
    expect(v.failures[0].type).toBe('test');
    expect(v.failures[0].message).toContain('login returns 500');
  });

  it('从栈帧提取源文件位置（供 agent 定位修复点）', () => {
    const v = validator.validate(
      result('FAIL src/auth.test.ts > login\n ❯ src/auth.test.ts:42:25\n ❯ src/auth.ts:42:10\n'),
    );
    const files = v.failures.map((f) => `${f.file}:${f.line}`);
    expect(files).toContain('src/auth.ts:42');
  });

  it('全部通过 → passed=true', () => {
    const v = validator.validate(result('Test Files  1 passed (1)\n     Tests  3 passed (3)\n'));
    expect(v.passed).toBe(true);
    expect(v.failures).toHaveLength(0);
  });

  it('summary 包含文件名和行号', () => {
    const v = validator.validate(result('FAIL src/auth.test.ts\n ❯ src/auth.test.ts:42:25\n'));
    expect(v.summary).toContain('src/auth.test.ts:42');
  });

  it('无任何测试输出 → passed=true', () => {
    const v = validator.validate(result('some unrelated stdout'));
    expect(v.passed).toBe(true);
  });
});
