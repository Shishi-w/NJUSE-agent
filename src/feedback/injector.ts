import type { Message, ValidationResult, Failure } from '../core/types.js';

const TYPE_LABEL: Record<Failure['type'], string> = {
  test: '测试失败',
  lint: 'lint 问题',
  type_error: '类型错误',
  build_error: '构建错误',
};

// 反馈注入器：把结构化校验结果转成 LLM 可读的一条 tool 消息。
// 这是"代码机制"而非提示词——即使没有 LLM，它也能产出确定性的反馈文本。
export function injectFeedback(results: ValidationResult[]): Message {
  const failures = results.flatMap((r) => r.failures);

  if (failures.length === 0) {
    return { role: 'tool', content: '[PASSED] 所有校验通过，无失败信号。' };
  }

  const typeCounts = new Map<Failure['type'], number>();
  for (const f of failures) {
    typeCounts.set(f.type, (typeCounts.get(f.type) ?? 0) + 1);
  }
  const typeSummary = [...typeCounts.entries()]
    .map(([t, n]) => `${n} 个${TYPE_LABEL[t]}`)
    .join('，');

  const details = failures
    .map((f) => `  ${f.file ?? '<unknown>'}:${f.line ?? '?'} — ${f.message} [${f.severity}]`)
    .join('\n');

  return {
    role: 'tool',
    content: `[FAILED] 共 ${failures.length} 个失败信号（${typeSummary}）。请针对以下位置修复：\n\nDetails:\n${details}`,
  };
}
