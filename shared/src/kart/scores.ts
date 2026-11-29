export type Period = 'week' | 'month' | 'year' | 'all';
export const KART_PERIODS: readonly Period[] = ['week', 'month', 'year', 'all'] as const;
export type Score = Readonly<{ seconds: number; finishedAt: number }>;

export function startOfPeriod(period: Period, now = new Date()): number {
  if (period === 'all') return -Infinity;
  const date = new Date(now.getTime());
  date.setHours(0, 0, 0, 0);
  if (period === 'week') date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  if (period === 'month') date.setDate(1);
  if (period === 'year') date.setMonth(0, 1);
  return date.getTime();
}

export function validScores(raw: unknown): Score[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is Score =>
      entry !== null &&
      typeof entry === 'object' &&
      Number.isFinite(entry.seconds) &&
      entry.seconds > 0 &&
      Number.isFinite(entry.finishedAt) &&
      entry.finishedAt > 0,
  );
}

export function topScores<T extends Score>(scores: readonly T[], period: Period, now = new Date()): T[] {
  const earliest = startOfPeriod(period, now);
  return scores
    .filter((entry) => entry.finishedAt >= earliest && entry.finishedAt <= now.getTime())
    .sort((a, b) => a.seconds - b.seconds || a.finishedAt - b.finishedAt)
    .slice(0, 10);
}

/** Keep exactly what can still appear after period rollovers, plus the all-time top 10. */
export function compactScores<T extends Score>(scores: readonly T[], now = new Date()): T[] {
  return [...new Set(KART_PERIODS.flatMap((period) => topScores(scores, period, now)))];
}
