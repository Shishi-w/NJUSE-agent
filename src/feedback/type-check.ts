import type { ToolResult, ValidationResult, Failure } from '../core/types.js';
import type { Validator } from './validator.js';

// 解析 tsc --noEmit 输出：
//   src/auth.ts(42,10): error TS2322: Type 'string' is not assignable to type 'number'.
export class TypeCheckValidator implements Validator {
  name = 'TypeCheckValidator';

  private static readonly ERR_RE = /^(.+?)\((\d+),(\d+)\):\s+(error|warning)\s+TS(\d+):\s+(.+)$/gm;

  validate(result: ToolResult): ValidationResult {
    const failures: Failure[] = [];
    let m: RegExpExecArray | null;
    TypeCheckValidator.ERR_RE.lastIndex = 0;
    while ((m = TypeCheckValidator.ERR_RE.exec(result.output)) !== null) {
      failures.push({
        type: 'type_error',
        file: m[1],
        line: Number(m[2]),
        message: `TS${m[5]}: ${m[6].trim()}`,
        severity: m[4] === 'error' ? 'error' : 'warning',
      });
    }

    const passed = failures.length === 0;
    const summary = passed
      ? 'no type errors'
      : `${failures.length} type error${failures.length > 1 ? 's' : ''}: ${failures
          .map((f) => `${f.file}:${f.line}`)
          .join(', ')}`;

    return { validator: this.name, passed, failures, summary };
  }
}
