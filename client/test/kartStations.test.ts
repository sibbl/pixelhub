import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { IDLE_INPUT, KartMessageType, courses, stationPosition, type KartSnapshot } from '@pixelhub/shared';
import type { Room } from 'colyseus.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startKartSession } from '../src/kart/main';
import { connectKartRoom, type KartRoomCallbacks, type RemoteKartState } from '../src/kart/onlineClient';

vi.mock('../src/kart/onlineClient', async (original) => ({
  ...await original<typeof import('../src/kart/onlineClient')>(), connectKartRoom: vi.fn(),
}));
vi.mock('../src/kart/courseArt', () => ({ courseMap: () => document.createElement('canvas') }));
vi.mock('../src/kart/kartAudio', () => ({ createKartAudio: () => ({
  mute() {}, resume: async () => {}, drive() {}, dispose() {},
}) }));

const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
const harbor = courses[0];
let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('keyboard interaction at circuit stations', () => {
  it('waits for X, keeps all three previews on the picker and returns focus to the map', async () => {
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    const root = document.getElementById('kart-overlay')!;
    root.hidden = false;
    const track = document.getElementById('track')!;
    const scores = root.querySelector<HTMLDialogElement>('#kart-board')!;
    const picker = root.querySelector<HTMLDialogElement>('#track-picker')!;
    const room = { sessionId: 'a', leave: vi.fn(), send: vi.fn() };
    let events!: KartRoomCallbacks;
    vi.mocked(connectKartRoom).mockImplementation(async (_course, _name, callbacks) => {
      events = callbacks;
      return { ok: true, room: room as unknown as Room<RemoteKartState> };
    });
    const arrive = (station: 'scores' | 'tracks') => events.onSnapshot({
      phase: 'lobby', heatSize: 0, countdown: 0, elapsed: 0, canStart: true, parked: [], podium: [],
      drivers: [{ id: 'a', name: 'Ada', color: '#d19a66', ...stationPosition(harbor, station), kartId: 0,
        angle: 0, boost: 0, lift: 0, gate: 0, lap: 0, drafting: false, queued: false, mounted: false, finished: false, finishSeconds: 0 }],
    } satisfies KartSnapshot);
    const press = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    dispose = startKartSession(root, { name: 'Ada' }, vi.fn(), { read: () => IDLE_INPUT, reset: vi.fn() });
    await Promise.resolve();
    track.focus();
    arrive('scores');
    await vi.waitFor(() => expect(root.querySelector('#race span')?.textContent).toBe('High Scores'));
    press('Enter');
    expect(scores.open).toBe(false);
    expect(room.send).not.toHaveBeenCalledWith(KartMessageType.Leaderboard);
    press('x');
    expect(scores.open).toBe(true);
    expect(room.send).toHaveBeenCalledWith(KartMessageType.Leaderboard);
    scores.dispatchEvent(new Event('cancel', { cancelable: true }));
    arrive('scores');
    expect(scores.open).toBe(false);
    expect(document.activeElement).toBe(track);
    arrive('tracks');
    expect(picker.open).toBe(false);
    press('X');
    expect(picker.open).toBe(true);
    expect(picker.querySelectorAll('button canvas')).toHaveLength(3);
    const current = picker.querySelector<HTMLButtonElement>('[aria-current="location"]')!;
    expect(document.activeElement).toBe(current);
    press('ArrowLeft');
    expect(document.activeElement?.textContent).toBe('Seaside Sprint');
    press('Home');
    current.click();
    expect(connectKartRoom).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(track);
    press('x');
    press('ArrowRight');
    (document.activeElement as HTMLButtonElement).click();
    expect(connectKartRoom).toHaveBeenLastCalledWith('castle', 'Ada', expect.any(Object), undefined);
    expect(picker.open).toBe(false);
  });
});
