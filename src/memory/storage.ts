import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export interface Decision {
  title: string;
  rationale: string;
  date: string;
}

export interface ProjectMemory {
  conventions: string[];
  decisions: Decision[];
  lastUpdated: string;
}

function emptyMemory(): ProjectMemory {
  return { conventions: [], decisions: [], lastUpdated: '' };
}

// 跨会话记忆持久化：以项目路径 base64url 编码为文件名，存 JSON。
// 检索时按项目路径按需加载，而非全量载入所有历史。
export class MemoryStorage {
  constructor(private readonly dir: string) {}

  private pathFor(project: string): string {
    return join(this.dir, `${Buffer.from(project, 'utf8').toString('base64url')}.json`);
  }

  load(project: string): ProjectMemory {
    const p = this.pathFor(project);
    if (!existsSync(p)) return emptyMemory();
    try {
      return JSON.parse(readFileSync(p, 'utf8')) as ProjectMemory;
    } catch {
      return emptyMemory();
    }
  }

  save(project: string, memory: ProjectMemory): void {
    mkdirSync(this.dir, { recursive: true });
    const next: ProjectMemory = { ...memory, lastUpdated: new Date().toISOString() };
    writeFileSync(this.pathFor(project), JSON.stringify(next, null, 2), 'utf8');
  }
}
