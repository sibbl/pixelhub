import { describe, expect, it } from 'vitest';
import { KART_PERIODS, compactScores, startOfPeriod, topScores, validScores } from '../kart/scores';

const now = new Date(2026, 10, 27, 21);
const run = (seconds: number, year: number, month: number, day: number) => ({
  seconds,
  finishedAt: +new Date(year, month, day, 12),
});

describe('local scoreboards', () => {
  it('uses local calendar periods and starts the week on Monday', () => {
    expect(startOfPeriod('week', now)).toBe(+new Date(2026, 10, 23));
    expect(startOfPeriod('month', now)).toBe(+new Date(2026, 10, 1));
    expect(startOfPeriod('year', now)).toBe(+new Date(2026, 0, 1));
    const items = [
      run(10, 2026, 10, 24),
      run(9, 2026, 10, 4),
      run(8, 2026, 5, 1),
      run(7, 2025, 5, 1),
    ];
    expect(KART_PERIODS.map((period) => topScores(items, period, now).length)).toEqual([1, 2, 3, 4]);
  });

  it('ranks the best ten, preserves the first equal time, and ignores future results', () => {
    const items = Array.from({ length: 17 }, (_, index) => run(20 - index, 2026, 10, 24));
    const earlier = run(4, 2026, 10, 23);
    const top = topScores([...items, earlier, run(2, 2026, 10, 28)], 'week', now);
    expect(top).toHaveLength(10);
    expect(top[0]).toEqual(earlier);
    expect(top[9].seconds).toBe(12);
    expect(compactScores([...items, earlier], now)).toEqual(top);
    expect(validScores([null, {}, run(-2, 2026, 10, 28), earlier])).toEqual([earlier]);
  });
});
