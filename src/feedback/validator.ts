import type { ToolResult, ValidationResult } from '../core/types.js';

// 反馈校验器接口：输入工具执行结果，输出结构化判定。
// 每个实现都是纯函数（string in → ValidationResult out），无副作用、无 LLM 依赖。
export interface Validator {
  name: string;
  validate(result: ToolResult): ValidationResult;
}
