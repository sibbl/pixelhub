import { afterEach, expect, it, vi } from 'vitest';
import { connectionRetry } from '../src/net/retry';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('waits offline, wakes once on network return and cancels on leaving the map', () => {
  vi.useFakeTimers();
  const active = new AbortController();
  const retry = connectionRetry(active.signal);
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const attempt = vi.fn();
  retry.schedule(attempt);
  vi.advanceTimersByTime(20000);
  expect(attempt).not.toHaveBeenCalled();
  online.mockReturnValue(true);
  window.dispatchEvent(new Event('online'));
  window.dispatchEvent(new Event('online'));
  expect(attempt).toHaveBeenCalledTimes(1);
  retry.schedule(attempt);
  retry.schedule(attempt);
  vi.runAllTimers();
  expect(attempt).toHaveBeenCalledTimes(2);
  retry.schedule(attempt);
  active.abort();
  window.dispatchEvent(new Event('online'));
  vi.runAllTimers();
  expect(attempt).toHaveBeenCalledTimes(2);
});
