import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import {
  KART_COURSE_IDS,
  compactScores,
  topScores,
  validScores,
  validateDisplayName,
  type CourseId,
  type KartBoards,
  type RankedKartScore,
} from '@pixelhub/shared';
import { loadConfig } from '../config';

type ScoreMap = Readonly<Partial<Record<CourseId, readonly RankedKartScore[]>>>;

export interface KartScoreStore {
  getBoards(course: CourseId, now?: Date): KartBoards;
  recordScores(course: CourseId, entries: readonly RankedKartScore[], now?: Date): KartBoards;
}

function readPersistedBoards(filePath: string): ScoreMap {
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as Record<string, unknown> | null;
    const loaded: Partial<Record<CourseId, readonly RankedKartScore[]>> = {};
    for (const courseId of KART_COURSE_IDS) {
      loaded[courseId] = validScores(parsed?.[courseId]).filter(
        (entry): entry is RankedKartScore =>
          'name' in entry && validateDisplayName(entry.name).ok,
      );
    }
    return loaded;
  } catch {
    return {};
  }
}

export function createKartScoreStore(filePath: string): KartScoreStore {
  let boards: ScoreMap = readPersistedBoards(filePath);

  const getBoards = (course: CourseId, now = new Date()): KartBoards => {
    const scores = boards[course] ?? [];
    return {
      week: topScores(scores, 'week', now),
      month: topScores(scores, 'month', now),
      year: topScores(scores, 'year', now),
      all: topScores(scores, 'all', now),
    };
  };

  const recordScores = (
    course: CourseId,
    entries: readonly RankedKartScore[],
    now = new Date(),
  ): KartBoards => {
    const combined = [...(boards[course] ?? []), ...entries];
    boards = { ...boards, [course]: compactScores(combined, now) };
    try {
      const tmpPath = `${filePath}.${process.pid}.tmp`;
      writeFileSync(tmpPath, JSON.stringify(boards), { mode: 0o600 });
      renameSync(tmpPath, filePath);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(
        'Could not persist kart scores; kept this process’s scores in memory.',
        error,
      );
    }
    return getBoards(course, now);
  };

  return { getBoards, recordScores };
}

let cachedDefaultStore: KartScoreStore | undefined;

export function getDefaultKartScoreStore(): KartScoreStore {
  cachedDefaultStore ??= createKartScoreStore(loadConfig().kartScoresFile);
  return cachedDefaultStore;
}

export function kartBoards(course: CourseId, now = new Date()): KartBoards {
  return getDefaultKartScoreStore().getBoards(course, now);
}

export function recordKartScores(
  course: CourseId,
  entries: readonly RankedKartScore[],
  now = new Date(),
): KartBoards {
  return getDefaultKartScoreStore().recordScores(course, entries, now);
}
