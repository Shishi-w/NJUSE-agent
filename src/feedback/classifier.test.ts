import { describe, it, expect } from 'vitest';
import { classifyFailures } from './classifier.js';
import type { Failure } from '../core/types.js';

describe('FailureClassifier', () => {
  const failures: Failure[] = [
    { type: 'test', file: 'a.test.ts', line: 1, message: 't', severity: 'error' },
    { type: 'lint', file: 'a.ts', line: 2, message: 'l', severity: 'warning' },
    { type: 'type_error', file: 'a.ts', line: 3, message: 'te', severity: 'error' },
    { type: 'build_error', file: 'a.ts', line: 4, message: 'b', severity: 'error' },
  ];

  it('按类型分组', () => {
    const r = classifyFailures(failures);
    expect(r.byType.test).toHaveLength(1);
    expect(r.byType.lint).toHaveLength(1);
    expect(r.byType.type_error).toHaveLength(1);
    expect(r.byType.build_error).toHaveLength(1);
  });

  it('按严重度分组 error / warning', () => {
    const r = classifyFailures(failures);
    expect(r.errors).toHaveLength(3);
    expect(r.warnings).toHaveLength(1);
  });
});
