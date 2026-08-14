import type { ToolResult, ValidationResult, Failure } from '../core/types.js';
import type { Validator } from './validator.js';

// 校验器流水线：按注册顺序依次执行所有 Validator 并聚合结果。
// 单个 Validator 异常不阻塞其他——被隔离为一条 build_error 失败信号。
export class ValidatorPipeline {
  constructor(private readonly validators: Validator[]) {}

  run(result: ToolResult): ValidationResult[] {
    return this.validators.map((v) => {
      try {
        return v.validate(result);
      } catch (err) {
        const failure: Failure = {
          type: 'build_error',
          message: `validator ${v.name} 内部错误: ${err instanceof Error ? err.message : String(err)}`,
          severity: 'error',
        };
        return { validator: v.name, passed: false, failures: [failure], summary: 'validator error' };
      }
    });
  }
}
