import type { ToolResult, ValidationResult, Failure } from '../core/types.js';
import type { Validator } from './validator.js';

// 解析 Vitest / Jest 输出，提取失败的测试文件与精确行号。
// 关键：即使没有 LLM，它也能告诉你"哪个文件哪一行挂了"——这是确定性的代码机制。
export class TestResultValidator implements Validator {
  name = 'TestResultValidator';

  // FAIL <file> [> test name]
  private static readonly FAIL_RE = /^FAIL\s+(\S+)(?:\s+>\s+(.*))?/gm;
  // ❯ <file>:<line>:<col>   (Vitest 栈帧)
  private static readonly LOC_RE = /❯\s+(\S+):(\d+):\d+/gm;

  validate(result: ToolResult): ValidationResult {
    const output = result.output;
    const failedTests = this.extractFailedTests(output);
    const locations = this.extractLocations(output);

    const failures: Failure[] = [];
    const seen = new Set<string>();

    // 每个精确位置（含源文件栈帧）生成一个 Failure。
    for (const loc of locations) {
      const key = `${loc.file}:${loc.line}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const testName = this.matchTestName(loc.file, failedTests);
      failures.push({
        type: 'test',
        file: loc.file,
        line: loc.line,
        message: testName ?? `test assertion failed at ${loc.file}:${loc.line}`,
        severity: 'error',
      });
    }

    // 有 FAIL 头但没有精确行号的失败测试文件。
    const coveredFiles = new Set(locations.map((l) => l.file));
    for (const ft of failedTests) {
      if (coveredFiles.has(ft.file)) continue;
      failures.push({ type: 'test', file: ft.file, message: ft.name ?? `test suite ${ft.file} failed`, severity: 'error' });
    }

    const passed = failures.length === 0;
    const summary = passed
      ? 'all tests passed'
      : `${failures.length} failure${failures.length > 1 ? 's' : ''}: ${failures
          .map((f) => (f.line !== undefined ? `${f.file}:${f.line}` : f.file))
          .join(', ')}`;

    return { validator: this.name, passed, failures, summary };
  }

  private extractFailedTests(output: string): { file: string; name?: string }[] {
    const out: { file: string; name?: string }[] = [];
    let m: RegExpExecArray | null;
    TestResultValidator.FAIL_RE.lastIndex = 0;
    while ((m = TestResultValidator.FAIL_RE.exec(output)) !== null) {
      const name = m[2]?.trim();
      if (!out.some((x) => x.file === m![1])) {
        out.push({ file: m[1], name: name || undefined });
      }
    }
    return out;
  }

  private extractLocations(output: string): { file: string; line: number }[] {
    const locs: { file: string; line: number }[] = [];
    let m: RegExpExecArray | null;
    TestResultValidator.LOC_RE.lastIndex = 0;
    while ((m = TestResultValidator.LOC_RE.exec(output)) !== null) {
      locs.push({ file: m[1], line: Number(m[2]) });
    }
    return locs;
  }

  private matchTestName(file: string, failedTests: { file: string; name?: string }[]): string | undefined {
    return failedTests.find((f) => f.file === file)?.name;
  }
}
