import type { ToolResult, ValidationResult, Failure } from '../core/types.js';
import type { Validator } from './validator.js';

// 解析 ESLint stylish 输出：
//   /path/file.ts
//     42:10  error  'token' is never reassigned  prefer-const
//   ✖ 2 problems (1 error, 1 warning)
export class LintResultValidator implements Validator {
  name = 'LintResultValidator';

  // 文件行（非缩进、以代码文件扩展名结尾）
  private static readonly FILE_RE = /^(\S+\.(?:ts|tsx|js|jsx|mjs|cjs|vue))\s*$/;
  // 诊断行：<line>:<col>  <error|warning>  <message>  <rule>
  private static readonly DIAG_RE = /^\s+(\d+):(\d+)\s+(error|warning)\s+(.+?)\s+([\w/-]+)\s*$/;

  validate(result: ToolResult): ValidationResult {
    const failures: Failure[] = [];
    let currentFile: string | undefined;

    for (const line of result.output.split(/\r?\n/)) {
      const fileMatch = LintResultValidator.FILE_RE.exec(line);
      if (fileMatch) {
        currentFile = fileMatch[1];
        continue;
      }
      const diag = LintResultValidator.DIAG_RE.exec(line);
      if (diag && currentFile) {
        failures.push({
          type: 'lint',
          file: currentFile,
          line: Number(diag[1]),
          message: diag[4].trim(),
          severity: diag[3] === 'error' ? 'error' : 'warning',
        });
      }
    }

    const passed = failures.length === 0;
    const summary = passed
      ? 'no lint problems'
      : `${failures.length} problem${failures.length > 1 ? 's' : ''}: ${failures
          .map((f) => `${f.file}:${f.line}`)
          .join(', ')}`;

    return { validator: this.name, passed, failures, summary };
  }
}
