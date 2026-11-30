import {
  compactScores,
  topScores,
  validScores,
  type Course,
  type KartBoards,
  type Period,
  type RankedKartScore,
  type Score,
} from '@pixelhub/shared';
import { formatRaceTime } from './canvasDraw';

const bestKey = (course: Course): string => `pixelhub.${course.id}.best`;
const scoreKey = (course: Course): string => `pixelhub.${course.id}.scores.v1`;

export function readBestTime(course: Course): number {
  try {
    const seconds = Number(localStorage.getItem(bestKey(course)));
    return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  } catch {
    return 0;
  }
}

export function saveBestTime(course: Course, seconds: number): void {
  try {
    localStorage.setItem(bestKey(course), String(seconds));
  } catch {
    /* Storage may be disabled. */
  }
}

export function readLocalScores(course: Course): Score[] {
  try {
    return validScores(JSON.parse(localStorage.getItem(scoreKey(course)) ?? '[]'));
  } catch {
    return [];
  }
}

export function appendLocalScore(
  course: Course,
  existing: readonly Score[],
  seconds: number,
  finishedAt = Date.now(),
): Score[] {
  const next = compactScores([...existing, { seconds, finishedAt }], new Date(finishedAt));
  try {
    localStorage.setItem(scoreKey(course), JSON.stringify(next));
  } catch {
    /* Storage may be disabled. */
  }
  return next;
}

export interface ScoreboardElements {
  readonly list: HTMLOListElement;
  readonly empty: HTMLElement;
  readonly heading: HTMLElement;
}

export function renderScoreboard(
  elements: ScoreboardElements,
  course: Course,
  period: Period,
  localScores: readonly Score[],
  online: boolean,
  serverScores: KartBoards | undefined,
): void {
  const top: readonly (Score | RankedKartScore)[] = online
    ? (serverScores?.[period] ?? [])
    : topScores(localScores, period);

  elements.heading.textContent =
    course.name.toUpperCase() + (online ? ' · SHARED ON THIS SERVER' : ' · THIS BROWSER');
  elements.empty.hidden = top.length > 0;
  elements.list.replaceChildren(
    ...top.map((score) => {
      const item = document.createElement('li');
      const row = document.createElement('div');
      row.className = 'score-row';
      const raceTime = document.createElement('span');
      const stamp = document.createElement('time');
      raceTime.textContent = formatRaceTime(score.seconds);
      raceTime.className = 'score-time';
      const date = new Date(score.finishedAt);
      stamp.dateTime = date.toISOString();
      stamp.textContent = date.toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      if ('name' in score) {
        const driverName = document.createElement('span');
        driverName.className = 'score-name';
        driverName.textContent = score.name;
        row.append(driverName);
      }
      row.append(raceTime, stamp);
      item.append(row);
      return item;
    }),
  );
}
