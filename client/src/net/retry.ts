/** One pending reconnect per room. Coming back online wakes it immediately. */
export function connectionRetry(signal: AbortSignal) {
  let timer: number | undefined;
  let pending: (() => void) | undefined;
  let delay = 750;
  function now(): void {
    if (!pending || signal.aborted || !navigator.onLine) return;
    window.clearTimeout(timer);
    const attempt = pending;
    pending = undefined;
    attempt();
  }
  function reset(): void {
    window.clearTimeout(timer);
    pending = undefined;
    delay = 750;
  }
  window.addEventListener('online', now, { signal });
  signal.addEventListener('abort', reset, { once: true });
  return {
    schedule(attempt: () => void): void {
      if (signal.aborted) return;
      window.clearTimeout(timer);
      pending = attempt;
      timer = window.setTimeout(now, delay * (0.8 + Math.random() * 0.2));
      delay = Math.min(delay * 2, 15_000);
    },
    reset, now,
  };
}

export function connectionErrorCode(error: unknown): number {
  return typeof error === 'object' && error !== null && 'code' in error ? Number(error.code) : 0;
}

/** Colyseus MATCHMAKE_INVALID_ROOM_ID (removed/full) or MATCHMAKE_EXPIRED. */
export function lostSeat(error: unknown): boolean {
  const code = connectionErrorCode(error);
  return code === 4212 || code === 4214;
}

export function requiresLogin(error: unknown): boolean {
  return [401, 403, 4215].includes(connectionErrorCode(error));
}

export function showLoginLink(status: HTMLElement): void {
  const link = document.createElement('a');
  link.href = '/';
  link.textContent = 'Sign in again';
  status.replaceChildren('Session expired. ', link);
}
