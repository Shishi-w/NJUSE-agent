import { describe, it, expect } from 'vitest';
import { LintResultValidator } from './lint-result.js';
import type { ToolResult } from '../core/types.js';

const validator = new LintResultValidator();

function result(output: string): ToolResult {
  return { success: false, output };
}

describe('LintResultValidator', () => {
  it('解析 2 errors + 1 warning → 3 个 Failure', () => {
    const v = validator.validate(
      result(
        'src/auth.ts\n  42:10  error  \'token\' is never reassigned  prefer-const\n  15:3   error  Missing return type  explicit-function-return-type\n  8:1    warning  Unexpected console statement  no-console\n\n✖ 3 problems (2 errors, 1 warning)\n',
      ),
    );
    expect(v.failures).toHaveLength(3);
    expect(v.failures[0]).toMatchObject({ file: 'src/auth.ts', line: 42, severity: 'error', type: 'lint' });
    expect(v.failures[0].message).toContain('never reassigned');
    expect(v.failures[2].severity).toBe('warning');
  });

  it('0 problems → passed=true', () => {
    const v = validator.validate(result('src/auth.ts\n\n✖ 0 problems\n'));
    expect(v.passed).toBe(true);
  });

  it('提取 error 与 warning 区分', () => {
    const v = validator.validate(result('src/a.ts\n  1:1  error  e  rule-a\n  2:2  warning  w  rule-b\n'));
    const errors = v.failures.filter((f) => f.severity === 'error');
    const warnings = v.failures.filter((f) => f.severity === 'warning');
    expect(errors).toHaveLength(1);
    expect(warnings).toHaveLength(1);
  });
});
