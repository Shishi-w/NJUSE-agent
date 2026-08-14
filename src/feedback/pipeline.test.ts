import { describe, it, expect } from 'vitest';
import { ValidatorPipeline } from './pipeline.js';
import type { Validator } from './validator.js';
import type { ToolResult, ValidationResult } from '../core/types.js';

function makeValidator(name: string, passed: boolean): Validator {
  return {
    name,
    validate: (): ValidationResult => ({
      validator: name,
      passed,
      failures: passed ? [] : [{ type: 'test', message: name, severity: 'error' }],
      summary: name,
    }),
  };
}

describe('ValidatorPipeline', () => {
  it('串联多个 validator，聚合结果', () => {
    const pipeline = new ValidatorPipeline([makeValidator('pass', true), makeValidator('fail', false)]);
    const results = pipeline.run({ success: false, output: '' });
    expect(results).toHaveLength(2);
    expect(results[0].passed).toBe(true);
    expect(results[1].passed).toBe(false);
  });

  it('空 pipeline 返回空数组', () => {
    const pipeline = new ValidatorPipeline([]);
    expect(pipeline.run({ success: true, output: '' })).toEqual([]);
  });

  it('单个 validator 抛异常不阻塞其他', () => {
    const throwing: Validator = {
      name: 'boom',
      validate: (): ValidationResult => {
        throw new Error('kaboom');
      },
    };
    const pipeline = new ValidatorPipeline([throwing, makeValidator('ok', true)]);
    const results = pipeline.run({ success: true, output: '' } as ToolResult);
    expect(results).toHaveLength(2);
    expect(results[0].passed).toBe(false);
    expect(results[0].failures[0].type).toBe('build_error');
    expect(results[1].passed).toBe(true);
  });
});
