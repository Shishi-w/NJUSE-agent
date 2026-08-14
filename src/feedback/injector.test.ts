import { describe, it, expect } from 'vitest';
import { injectFeedback } from './injector.js';
import type { ValidationResult } from '../core/types.js';

describe('FeedbackInjector', () => {
  it('有失败 → 消息含 [FAILED] 与文件:行号', () => {
    const results: ValidationResult[] = [
      {
        validator: 'TestResultValidator',
        passed: false,
        failures: [{ type: 'test', file: 'auth.ts', line: 42, message: 'login returns 500', severity: 'error' }],
        summary: '1 failure',
      },
    ];
    const msg = injectFeedback(results);
    expect(msg.role).toBe('tool');
    expect(msg.content).toContain('[FAILED]');
    expect(msg.content).toContain('auth.ts:42');
    expect(msg.content).toContain('login returns 500');
  });

  it('全部通过 → 消息含 [PASSED]', () => {
    const msg = injectFeedback([{ validator: 'TestResultValidator', passed: true, failures: [], summary: 'ok' }]);
    expect(msg.content).toContain('[PASSED]');
  });

  it('聚合多个 validator 的失败并按类型汇总', () => {
    const results: ValidationResult[] = [
      {
        validator: 'TestResultValidator',
        passed: false,
        failures: [{ type: 'test', file: 'a.ts', line: 1, message: 't', severity: 'error' }],
        summary: '1',
      },
      {
        validator: 'TypeCheckValidator',
        passed: false,
        failures: [
          { type: 'type_error', file: 'b.ts', line: 2, message: 'x', severity: 'error' },
          { type: 'type_error', file: 'c.ts', line: 3, message: 'y', severity: 'error' },
        ],
        summary: '2',
      },
    ];
    const msg = injectFeedback(results);
    expect(msg.content).toContain('3 个失败信号');
    expect(msg.content).toContain('1 个测试失败');
    expect(msg.content).toContain('2 个类型错误');
  });
});
