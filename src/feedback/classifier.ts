import type { Failure } from '../core/types.js';

export interface ClassifiedResult {
  byType: Record<Failure['type'], Failure[]>;
  errors: Failure[];
  warnings: Failure[];
}

// 失败分类器：把扁平失败列表按类型（test/lint/type_error/build_error）与严重度分组。
// 让 agent 能按优先级处理（先修 error 再修 warning）。
export function classifyFailures(failures: Failure[]): ClassifiedResult {
  const byType: Record<Failure['type'], Failure[]> = { test: [], lint: [], type_error: [], build_error: [] };
  for (const f of failures) {
    byType[f.type].push(f);
  }
  return {
    byType,
    errors: failures.filter((f) => f.severity === 'error'),
    warnings: failures.filter((f) => f.severity === 'warning'),
  };
}
