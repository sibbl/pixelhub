import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDLE_INPUT, KartMessageType, courses, type KartBoards, type KartPlayer, type KartSnapshot } from '@pixelhub/shared';
import { formatRaceTime } from '../src/kart/canvasDraw';
import { fitMapViewport, followMapPoint } from '../src/game/mapViewport';
import { setupRaceHud } from '../src/kart/raceHud';
import {
  KartOnlinePredictor,
  connectKartRoom,
  deriveOnlineHudState,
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
  formatKartLobbySummary,
  readSavedDriverName,
  saveDriverName,
  setupKartOverlay,
} from '../src/ui/kartOverlay';

const harbor = courses[0];
const appHtml = readFileSync(resolve(__dirname, '../index.html'), 'utf8');

const makeDriver = (overrides: Partial<KartPlayer> = {}): KartPlayer => ({
  id: 'p1',
  name: 'Ada',
  color: '#d19a66',
  x: harbor.grid.x,
  y: harbor.grid.y,
  angle: 0,
  boost: 0,
  lift: 0,
  lap: 0,
  gate: 0,
  mounted: true,
  kartId: 1,
  drafting: false,
  queued: false,
  finished: false,
  finishSeconds: 0,
  ...overrides,
});

const makeSnapshot = (overrides: Partial<KartSnapshot> = {}): KartSnapshot => ({
  phase: 'lobby',
  heatSize: 0,
  parked: [],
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
  it('derives distinct HUD states for finished racers, an open rematch, and walking spectators', () => {
    const finishedDuringRace = makeSnapshot({
      phase: 'race',
      drivers: [
        makeDriver({ id: 'p1', finished: true, mounted: false, kartId: 0, finishSeconds: 24.12 }),
        makeDriver({ id: 'p2', name: 'Bert', finished: false }),
      ],
    });
    const finishedHud = deriveOnlineHudState(finishedDuringRace, 'p1', false);
    expect(finishedHud?.phase).toBe('finished');
    expect(finishedHud?.buttonLabel).toBe('Finished');

    const podiumSnapshot = makeSnapshot({
      phase: 'podium',
      canStart: true,
      drivers: [
        makeDriver({ id: 'p1', mounted: true }),
        makeDriver({ id: 'p2', name: 'Bert', mounted: true }),
        makeDriver({ id: 'p3', name: 'Casey', mounted: false }),
      ],
    });
    expect(deriveOnlineHudState(podiumSnapshot, 'p1', false)).toMatchObject({ phase: 'grid', action: undefined });
    expect(deriveOnlineHudState(podiumSnapshot, 'p2', false)).toMatchObject({ phase: 'grid', action: undefined });

    const spectatorHud = deriveOnlineHudState(podiumSnapshot, 'p3', true);
    expect(spectatorHud?.phase).toBe('walk');
    expect(spectatorHud?.buttonLabel).toBe('Get in kart');
    expect(spectatorHud?.action).toBe(KartMessageType.Mount);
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
    const callbacks = { onSnapshot: vi.fn(), onLeaderboard: vi.fn(), onHonk: vi.fn(), onHonkFlash: vi.fn(), onLeave: vi.fn() };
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

  it('keeps driver names and formats the live office lobby summary', () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    try {
      saveDriverName('  Ada  ');
      expect(readSavedDriverName()).toBe('Ada');
      expect(formatKartLobbySummary({ totalPlayers: 0, rooms: [] })).toContain('Open track');
      expect(formatKartLobbySummary({
        totalPlayers: 3,
        rooms: [{ course: 'castle', players: 3, racers: 2, phase: 'race' }],
      })).toBe('2 racing · Ember Keep');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shares the office map viewport and chat, including before the kart module has loaded', () => {
    document.body.innerHTML = new DOMParser().parseFromString(appHtml, 'text/html').body.innerHTML;
    const viewport = document.getElementById('kart-overlay')!;
    const track = document.getElementById('track')!;
    const menu = document.querySelector<HTMLDetailsElement>('#kart-menu')!;
    const overlay = setupKartOverlay({ read: () => IDLE_INPUT, reset: vi.fn() });
    const changed = vi.fn();
    const launch = { name: 'Ada', course: 'seaside' } as const;
    overlay.open(launch, changed);
    overlay.open(launch, changed);
    expect(viewport.parentElement?.id).toBe('game');
    expect(viewport.hidden).toBe(false);
    expect(document.body.classList.contains('embedded')).toBe(true);
    expect(changed.mock.calls).toEqual([[true]]);
    menu.open = true;
    track.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(menu.open).toBe(false);
    document.getElementById('chat-input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(overlay.isOpen()).toBe(true);
    menu.open = true;
    document.getElementById('game')!.focus();
    expect(menu.open).toBe(true);
    document.getElementById('kart-close')!.click();
    expect(overlay.isOpen()).toBe(false);
    expect(document.body.classList.contains('embedded')).toBe(false);
    overlay.open(launch, changed);
    track.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(changed.mock.calls).toEqual([[true], [false], [true], [false]]);
    expect(viewport.hidden).toBe(true);
  });
});

describe('full-screen race camera and HUD', () => {
  const world = { width: 640, height: 400 };

  it.each([[320, 568], [844, 390], [1040, 900], [2560, 1080]])('fills a %i × %i map and keeps the driver in view', (width, height) => {
    const view = fitMapViewport({ width, height }, world);
    const zoom = Math.max(2, width / world.width, height / world.height);
    expect(view.width * zoom).toBeGreaterThanOrEqual(width);
    expect(view.height * zoom).toBeGreaterThanOrEqual(height);
    for (const focus of [{ x: 0, y: 0 }, harbor.grid, { x: 639, y: 399 }]) {
      const camera = followMapPoint(view, world, focus);
      expect(camera.x).toBeGreaterThanOrEqual(0);
      expect(camera.y).toBeGreaterThanOrEqual(0);
      expect(camera.x + view.width).toBeLessThanOrEqual(world.width);
      expect(camera.y + view.height).toBeLessThanOrEqual(world.height);
      expect(focus.x).toBeGreaterThanOrEqual(camera.x);
      expect(focus.x).toBeLessThan(camera.x + view.width);
      expect(focus.y).toBeGreaterThanOrEqual(camera.y);
      expect(focus.y).toBeLessThan(camera.y + view.height);
    }
  });

  it('shows the countdown and lap time only for an active driver, then clears them on exit', () => {
    document.body.innerHTML = new DOMParser().parseFromString(appHtml, 'text/html').body.innerHTML;
    const hud = setupRaceHud(document.getElementById('kart-overlay')!);
    const countdown = document.getElementById('race-countdown')!;
    const readout = document.getElementById('race-hud')!;
    const me = makeDriver({ lap: 1 });
    hud.update(makeSnapshot({ phase: 'countdown', countdown: 3 }), me);
    expect(countdown.hidden).toBe(false);
    expect(countdown.textContent).toBe('3');
    hud.update(makeSnapshot({ phase: 'race', elapsed: 12.5 }), me);
    expect(countdown.hidden).toBe(true);
    expect(readout.hidden).toBe(false);
    expect(readout.textContent).toContain('Lap 2/2');
    expect(readout.textContent).toContain('0:12.50');
    hud.update(makeSnapshot({ phase: 'race' }), makeDriver({ mounted: false }));
    expect(readout.hidden).toBe(true);
    hud.reset();
    expect(countdown.hidden).toBe(true);
  });
});
