import { describe, it, expect } from 'vitest';
import { TypeCheckValidator } from './type-check.js';
import type { ToolResult } from '../core/types.js';

const validator = new TypeCheckValidator();

function result(output: string): ToolResult {
  return { success: false, output };
}

describe('TypeCheckValidator', () => {
  it('解析 2 个类型错误，含文件与行号', () => {
    const v = validator.validate(
      result(
        "src/auth.ts(42,10): error TS2322: Type 'string' is not assignable to type 'number'.\nsrc/api.ts(7,3): error TS2304: Cannot find name 'foo'.\n",
      ),
    );
    expect(v.failures).toHaveLength(2);
    expect(v.failures[0]).toMatchObject({ file: 'src/auth.ts', line: 42, type: 'type_error', severity: 'error' });
    expect(v.failures[0].message).toContain('TS2322');
  });

  it('Found 0 errors → passed=true', () => {
    const v = validator.validate(result('Found 0 errors. Watching for file changes.\n'));
    expect(v.passed).toBe(true);
    expect(v.failures).toHaveLength(0);
  });

  it('无 tsc 输出 → passed=true', () => {
    const v = validator.validate(result('random text'));
    expect(v.passed).toBe(true);
  });
});
