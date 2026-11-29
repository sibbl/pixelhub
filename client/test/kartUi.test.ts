import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDLE_INPUT, courses, type KartBoards, type KartPlayer, type KartSnapshot } from '@pixelhub/shared';
import { formatRaceTime } from '../src/kart/canvasDraw';
import {
  KartOnlinePredictor,
  connectKartRoom,
  deriveOnlineHudState,
  parseKartLaunchParams,
} from '../src/kart/onlineClient';
import { kartFacingOctant } from '../src/kart/renderer';
import {
  appendLocalScore,
  readBestTime,
  readLocalScores,
  renderScoreboard,
  saveBestTime,
} from '../src/kart/storage';
import {
  buildKartLaunchUrl,
  formatKartLobbySummary,
  readSavedDriverName,
  saveDriverName,
  setupKartOverlay,
} from '../src/ui/kartOverlay';

const harbor = courses[0];

const makeDriver = (overrides: Partial<KartPlayer> = {}): KartPlayer => ({
  id: 'p1',
  name: 'Ada',
  x: harbor.grid.x,
  y: harbor.grid.y,
  angle: 0,
  boost: 0,
  lift: 0,
  lap: 0,
  gate: 0,
  mounted: true,
  finished: false,
  finishSeconds: 0,
  ...overrides,
});

const makeSnapshot = (overrides: Partial<KartSnapshot> = {}): KartSnapshot => ({
  phase: 'lobby',
  host: 'p1',
  countdown: 0,
  elapsed: 0,
  canStart: false,
  drivers: [makeDriver()],
  podium: [],
  ...overrides,
});

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length(): number {
      return store.size;
    },
    clear(): void {
      store.clear();
    },
    getItem(key: string): string | null {
      return store.get(key) ?? null;
    },
    key(index: number): string | null {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    setItem(key: string, value: string): void {
      store.set(key, String(value));
    },
  };
}

describe('kart canvasDraw & storage (jsdom)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('formats centisecond race times consistently', () => {
    expect(formatRaceTime(0)).toBe('0:00.00');
    expect(formatRaceTime(-1)).toBe('0:00.00');
    expect(formatRaceTime(65.439)).toBe('1:05.43');
  });

  it('persists local best time and top scores per course', () => {
    expect(readBestTime(harbor)).toBe(0);
    saveBestTime(harbor, 24.5);
    expect(readBestTime(harbor)).toBe(24.5);

    const now = Date.now();
    const afterFirst = appendLocalScore(harbor, readLocalScores(harbor), 29.1, now);
    const afterSecond = appendLocalScore(harbor, afterFirst, 24.5, now + 100);
    expect(readLocalScores(harbor)).toHaveLength(2);
    expect(afterSecond[0].seconds).toBe(24.5);
  });

  it('renders solo and shared server scoreboards cleanly', () => {
    const list = document.createElement('ol');
    const empty = document.createElement('p');
    const heading = document.createElement('small');
    const elements = { list, empty, heading };
    const now = Date.now();

    renderScoreboard(elements, harbor, 'week', [], false, undefined);
    expect(empty.hidden).toBe(false);
    expect(heading.textContent).toBe('HARBOR LOOP · THIS BROWSER');

    const serverBoards: KartBoards = {
      week: [{ name: 'Ada', seconds: 22.4, finishedAt: now }],
      month: [],
      year: [],
      all: [],
    };
    renderScoreboard(elements, harbor, 'week', [], true, serverBoards);
    expect(empty.hidden).toBe(true);
    expect(heading.textContent).toBe('HARBOR LOOP · SHARED ON THIS SERVER');
    expect(list.querySelector('.score-name')?.textContent).toBe('Ada');
    expect(list.querySelector('.score-time')?.textContent).toBe('0:22.40');
  });
});

describe('online kart HUD state & prediction', () => {
  it('derives distinct HUD states for finished racers, non-host podium, and walking spectators', () => {
    const finishedDuringRace = makeSnapshot({
      phase: 'race',
      drivers: [
        makeDriver({ id: 'p1', finished: true, finishSeconds: 24.12 }),
        makeDriver({ id: 'p2', name: 'Bert', finished: false }),
      ],
    });
    const finishedHud = deriveOnlineHudState(finishedDuringRace, 'p1', false);
    expect(finishedHud?.phase).toBe('finished');
    expect(finishedHud?.buttonLabel).toBe('Finished ');
    expect(finishedHud?.statusText).toContain('Waiting for other drivers');

    const podiumSnapshot = makeSnapshot({
      phase: 'podium',
      host: 'p1',
      canStart: true,
      drivers: [
        makeDriver({ id: 'p1', mounted: true }),
        makeDriver({ id: 'p2', name: 'Bert', mounted: true }),
        makeDriver({ id: 'p3', name: 'Casey', mounted: false }),
      ],
    });
    expect(deriveOnlineHudState(podiumSnapshot, 'p1', false)?.buttonLabel).toBe('Rematch ');
    expect(deriveOnlineHudState(podiumSnapshot, 'p2', false)?.buttonLabel).toBe('Waiting for host ');

    const spectatorHud = deriveOnlineHudState(podiumSnapshot, 'p3', true);
    expect(spectatorHud?.phase).toBe('walk');
    expect(spectatorHud?.buttonLabel).toBe('Mount kart ');
    expect(spectatorHud?.buttonDisabled).toBe(false);
  });

  it('predicts local movement and smoothly interpolates remote drivers', () => {
    const predictor = new KartOnlinePredictor();
    const base = makeSnapshot({
      phase: 'race',
      drivers: [
        makeDriver({ id: 'p1', x: harbor.grid.x, y: harbor.grid.y }),
        makeDriver({ id: 'p2', name: 'Bert', x: harbor.grid.x - 10, y: harbor.grid.y }),
      ],
    });

    predictor.reconcile(base, 'p1');
    const step1 = predictor.advance(harbor, base, 'p1', { ...IDLE_INPUT, right: true }, 0.03);
    const local1 = step1.drivers.find((d) => d.id === 'p1')!;
    expect(local1.x).toBeGreaterThan(harbor.grid.x);

    const movedRemote: KartSnapshot = {
      ...base,
      drivers: [
        base.drivers[0],
        makeDriver({ id: 'p2', name: 'Bert', x: harbor.grid.x, y: harbor.grid.y }),
      ],
    };
    const step2 = predictor.advance(harbor, movedRemote, 'p1', IDLE_INPUT, 0.03);
    const remote2 = step2.drivers.find((d) => d.id === 'p2')!;
    expect(remote2.x).toBeGreaterThan(harbor.grid.x - 10);
    expect(remote2.x).toBeLessThan(harbor.grid.x);

    // Teleport (>40px jump, e.g. podium placement) snaps immediately.
    const teleported: KartSnapshot = {
      ...base,
      phase: 'podium',
      drivers: [
        makeDriver({ id: 'p1', x: harbor.podium.x, y: harbor.podium.y }),
        makeDriver({ id: 'p2', name: 'Bert', x: harbor.podium.x - 18, y: harbor.podium.y }),
      ],
    };
    predictor.reconcile(teleported, 'p1');
    const step3 = predictor.advance(harbor, teleported, 'p1', IDLE_INPUT, 0.03);
    expect(step3.drivers.find((d) => d.id === 'p2')?.x).toBe(harbor.podium.x - 18);
  });

  it('validates display names client-side before attempting a network connection', async () => {
    const callbacks = { onSnapshot: vi.fn(), onLeaderboard: vi.fn(), onLeave: vi.fn() };
    const empty = await connectKartRoom('harbor', '   ', callbacks);
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.message).toMatch(/name/i);

    const tooLong = await connectKartRoom('harbor', 'x'.repeat(30), callbacks);
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.message).toMatch(/20/);
  });

  it('quantizes kart headings to all 8 cardinal and diagonal octants', () => {
    expect(kartFacingOctant(0)).toBe(0); // E
    expect(kartFacingOctant(Math.PI / 4)).toBe(1); // SE
    expect(kartFacingOctant(Math.PI / 2)).toBe(2); // S
    expect(kartFacingOctant((3 * Math.PI) / 4)).toBe(3); // SW
    expect(kartFacingOctant(Math.PI)).toBe(4); // W
    expect(kartFacingOctant((-3 * Math.PI) / 4)).toBe(5); // NW
    expect(kartFacingOctant(-Math.PI / 2)).toBe(6); // N
    expect(kartFacingOctant(-Math.PI / 4)).toBe(7); // NE
  });

  it('parses and builds integrated PixelHub Grand Prix launch params & overlay state', () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    try {
      saveDriverName('  Ada  ');
      expect(readSavedDriverName()).toBe('Ada');

      const url = buildKartLaunchUrl({ name: 'Ada', course: 'seaside', autojoin: true, embedded: true });
      expect(url).toBe('/kart.html?name=Ada&course=seaside&autojoin=1&embedded=1');
      expect(parseKartLaunchParams(url.slice('/kart.html'.length))).toEqual({
        name: 'Ada',
        course: 'seaside',
        autojoin: true,
        embedded: true,
      });
      expect(parseKartLaunchParams('?course=unknown').course).toBeUndefined();

      expect(formatKartLobbySummary({ totalPlayers: 0, rooms: [] })).toContain('Open track');
      expect(
        formatKartLobbySummary({
          totalPlayers: 3,
          rooms: [{ course: 'castle', players: 3, racers: 2, phase: 'race' }],
        }),
      ).toBe('2 racing · Ember Keep');

      document.body.innerHTML = `
        <div id="arcade-prompt" class="hidden"><button id="arcade-prompt-play"></button></div>
        <div id="kart-overlay" class="hidden">
          <button id="kart-close"></button>
          <iframe id="kart-frame" src="about:blank"></iframe>
        </div>
        <button id="arcade-launch"><small id="arcade-live-status"></small></button>
      `;
      const onOpenChange = vi.fn();
      const overlay = setupKartOverlay({ playerName: 'Ada', onOpenChange });

      overlay.setInArcadeZone(true);
      expect(document.getElementById('arcade-prompt')?.classList.contains('hidden')).toBe(false);

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e' }));
      expect(overlay.isOpen()).toBe(true);
      expect(onOpenChange).toHaveBeenLastCalledWith(true);
      expect((document.getElementById('kart-frame') as HTMLIFrameElement).src).toContain(
        'name=Ada&autojoin=1&embedded=1',
      );
      expect(document.getElementById('arcade-prompt')?.classList.contains('hidden')).toBe(true);

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(overlay.isOpen()).toBe(false);
      expect(onOpenChange).toHaveBeenLastCalledWith(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
