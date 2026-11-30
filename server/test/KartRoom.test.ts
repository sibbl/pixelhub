import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { Client, type Room } from 'colyseus.js';
import {
  COLYSEUS_PATH,
  KART_LEADERBOARD_RATE_MAX,
  KART_ROOM_NAME,
  KartMessageType,
  MessageType,
  ROOM_NAME,
  type KartBoards,
  type KartOfficeEvent,
} from '@pixelhub/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import appConfig from '../src/app.config';
import { createKartPreviewServer } from '../src/kart-preview';
import { registry } from '../src/metrics';
import { KartRace } from '../src/rooms/KartRace';
import * as kartScores from '../src/rooms/kartScores';
import { getKartLobbyStatus } from '../src/rooms/kartLobbyStatus';
import { createKartScoreStore } from '../src/rooms/kartScores';
import type { KartState } from '../src/rooms/schema/KartState';
import type { WorldState } from '../src/rooms/schema/WorldState';
import { collectMessages, sleep, waitForMessage } from './helpers';

describe('KartRoom integration', () => {
  let colyseus: ColyseusTestServer;

  beforeAll(async () => {
    colyseus = await boot(appConfig);
  });
  afterAll(async () => {
    await colyseus.shutdown();
  });
  afterEach(async () => {
    await colyseus.cleanup();
  });

  it('rejects unknown courses and invalid driver names', async () => {
    await expect(colyseus.createRoom<KartState>(KART_ROOM_NAME, { course: 'invalid' })).rejects.toThrow();
    const room = await colyseus.createRoom<KartState>(KART_ROOM_NAME, { course: 'harbor' });
    await expect(colyseus.connectTo(room, { name: '   ' })).rejects.toThrow();
  });

  it('lets grid drivers honk to nearby karts and spectators in their own race room', async () => {
    const track = await colyseus.createRoom<KartState>(KART_ROOM_NAME, { course: 'harbor' });
    const driver = await colyseus.connectTo(track, { name: 'Driver', joinGrid: true });
    const neighbor = await colyseus.connectTo(track, { name: 'Neighbor', joinGrid: true });
    const spectator = await colyseus.connectTo(track, { name: 'Spectator' });
    const otherTrack = await colyseus.createRoom<KartState>(KART_ROOM_NAME, { course: 'harbor' });
    const otherDriver = await colyseus.connectTo(otherTrack, { name: 'Other', joinGrid: true });
    const received = Promise.all([driver, neighbor, spectator, otherDriver].map((client) =>
      collectMessages<number>(client, KartMessageType.Honk, 200)));
    spectator.send(KartMessageType.Honk);
    driver.send(KartMessageType.Honk);
    const [self, adjacent, watching, elsewhere] = await received;
    expect(self).toEqual([1]);
    expect(adjacent).toEqual([1]);
    expect(watching).toHaveLength(1);
    expect(watching[0]).toBeGreaterThan(0);
    expect(watching[0]).toBeLessThan(1);
    expect(elsewhere).toEqual([]);
  });

  it('hands one checkout across the office and track sockets and only flags a seated driver', async () => {
    const options = { name: 'Alex', kartPass: 'a'.repeat(32) };
    const office = await colyseus.createRoom<WorldState>(ROOM_NAME, {});
    const officeClient = await colyseus.connectTo(office, options);
    const player = office.state.players.get(officeClient.sessionId)!;
    const near = [...office.state.parked.values()].find((kart) => Math.hypot(kart.x - player.x, kart.y - player.y) <= 38)!;
    officeClient.send(MessageType.TakeKart, near.id);
    await vi.waitFor(() => expect(player.kartId).toBe(near.id));
    expect(office.state.parked.has(String(near.id))).toBe(false);
    expect(office.state.parked.size).toBe(5);

    const track = await colyseus.createRoom<KartState>(KART_ROOM_NAME, { course: 'harbor' });
    const trackClient = await colyseus.connectTo(track, { ...options, joinGrid: true });
    trackClient.onMessage(KartMessageType.Leaderboard, () => {});
    const seat = track.state.drivers.get(trackClient.sessionId)!;
    expect(seat.color).toBe(player.color);
    expect(seat).toMatchObject({ kartId: 0, queued: true });
    expect(player.racing).toBe(false);
    officeClient.send(MessageType.KartPresence, true);
    await vi.waitFor(() => expect(player.racing).toBe(true));
    expect(seat.kartId).toBeGreaterThan(0);
    expect(player.kartId).toBe(0);
    trackClient.send(KartMessageType.Dismount);
    await vi.waitFor(() => expect(player.racing).toBe(false));
    expect(player.inGrandPrix).toBe(true);
    expect(track.state.parked.size).toBe(6);
  });

  it('keeps outfits distinct for identical names and sends the same colors to every track observer', async () => {
    const office = await colyseus.createRoom<WorldState>(ROOM_NAME, {});
    const track = await colyseus.createRoom<KartState>(KART_ROOM_NAME, { course: 'castle' });
    const options = ['a', 'b'].map((s) => ({ name: 'Alex', kartPass: s.repeat(32) }));
    const drivers: { kart: Room<KartState>; color: string }[] = [];
    for (const identity of options) {
      const world = await colyseus.connectTo(office, identity);
      const kart = await colyseus.connectTo(track, identity);
      drivers.push({ kart, color: office.state.players.get(world.sessionId)!.color });
    }
    expect(drivers[0].color).not.toBe(drivers[1].color);
    await vi.waitFor(() => {
      for (const { kart } of drivers) for (const peer of drivers) {
        expect(kart.state.drivers.get(peer.kart.sessionId)?.color).toBe(peer.color);
      }
    });
  });

  it('syncs KartState schema, supports input-on-change walking, mounting, and a shared start', async () => {
    const office = await colyseus.createRoom(ROOM_NAME, {});
    const observer = await colyseus.connectTo(office, { name: 'Observer' });
    const room = await colyseus.createRoom<KartState>(KART_ROOM_NAME, { course: 'harbor' });
    const host = await colyseus.connectTo(room, { name: 'Ada' });
    const boardOnJoin = await waitForMessage<KartBoards>(host, KartMessageType.Leaderboard);
    expect(boardOnJoin.week).toBeInstanceOf(Array);

    const challenger = await colyseus.connectTo(room, { name: 'Bert' });
    await room.waitForNextPatch();

    expect(room.state.phase).toBe('lobby');
    expect(room.state.parked.size).toBe(6);
    expect(room.state.drivers.size).toBe(2);
    expect(room.state.canStart).toBe(true);

    const initialY = room.state.drivers.get(host.sessionId)!.y;
    // Send input ONCE (input-on-change) and verify server keeps walking past 300 ms.
    host.send(KartMessageType.Input, { up: true, down: false, left: false, right: false });
    challenger.send(KartMessageType.Input, { up: true, down: false, left: false, right: false });
    await sleep(550);
    await room.waitForNextPatch();

    expect(room.state.drivers.get(host.sessionId)!.y).toBeLessThan(initialY - 25);

    host.send(KartMessageType.Mount);
    challenger.send(KartMessageType.Mount);
    await room.waitForNextPatch();

    expect(room.state.drivers.get(host.sessionId)?.mounted).toBe(true);
    expect(room.state.drivers.get(challenger.sessionId)?.mounted).toBe(true);
    expect(room.state.canStart).toBe(true);

    const invitation = waitForMessage<KartOfficeEvent>(observer, MessageType.KartEvent);
    challenger.send(KartMessageType.Start);
    await room.waitForNextPatch();
    expect(room.state.phase).toBe('countdown');
    expect(room.state.countdown).toBeGreaterThan(0);
    await expect(invitation).resolves.toEqual({ kind: 'start', roomId: room.roomId, course: 'harbor' });

    const metricsOutput = await registry.metrics();
    expect(metricsOutput).toContain('pixelhub_kart_players_connected 2');
    expect(metricsOutput).toContain('pixelhub_kart_races_started_total');

    const lobbyStatus = getKartLobbyStatus();
    expect(lobbyStatus.totalPlayers).toBe(2);
    expect(lobbyStatus.rooms).toContainEqual({
      course: 'harbor',
      players: 2,
      racers: 2,
      phase: 'countdown',
    });
  });

  it('announces a new all-time course record once across the office', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pixelhub-record-'));
    const store = createKartScoreStore(join(dir, 'scores.json'));
    store.recordScores('castle', [{ name: 'Previous', seconds: 29, finishedAt: Date.now() }]);
    const getStore = vi.spyOn(kartScores, 'getDefaultKartScoreStore').mockReturnValue(store);
    try {
      const office = await colyseus.createRoom(ROOM_NAME, {});
      const observer = await colyseus.connectTo(office, { name: 'Observer' });
      const room = await colyseus.createRoom<KartState>(KART_ROOM_NAME, { course: 'castle' });
      const driver = await colyseus.connectTo(room, { name: 'Ada' });
      driver.onMessage(KartMessageType.Leaderboard, () => {});
      const results = collectMessages<KartOfficeEvent>(observer, MessageType.KartEvent, 450);
      const finish = (seconds: number) => [{ id: driver.sessionId, name: 'Ada', color: '#d19a66', seconds, x: 307, y: 350 }];
      const tick = vi.spyOn(KartRace.prototype, 'tick')
        .mockReturnValueOnce(finish(30)).mockReturnValueOnce(finish(29))
        .mockReturnValueOnce(finish(25)).mockReturnValueOnce(finish(25));
      try {
        expect(await results).toEqual([{ kind: 'record', name: 'Ada', seconds: 25, course: 'castle', roomId: room.roomId }]);
      } finally {
        tick.mockRestore();
      }
    } finally {
      getStore.mockRestore();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rate-limits rapid leaderboard refresh requests', async () => {
    const room = await colyseus.createRoom<KartState>(KART_ROOM_NAME, { course: 'harbor' });
    const client = await colyseus.connectTo(room, { name: 'Ada' });
    await waitForMessage<KartBoards>(client, KartMessageType.Leaderboard);

    const collectedPromise = collectMessages<KartBoards>(client, KartMessageType.Leaderboard, 200);
    for (let i = 0; i < KART_LEADERBOARD_RATE_MAX + 4; i++) {
      client.send(KartMessageType.Leaderboard);
    }
    const received = await collectedPromise;
    expect(received.length).toBe(KART_LEADERBOARD_RATE_MAX);
  });
});

describe('kartScores persistence', () => {
  it('records, ranks, and reloads persisted course leaderboards from disk', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pixelhub-kart-scores-'));
    const filePath = join(dir, 'scores.json');
    try {
      const now = new Date(2026, 10, 27, 12);
      const store = createKartScoreStore(filePath);
      const boards = store.recordScores(
        'seaside',
        [
          { name: 'Bert', seconds: 25.4, finishedAt: +now },
          { name: 'Ada', seconds: 22.1, finishedAt: +now },
        ],
        now,
      );
      expect(boards.week.map((entry) => entry.name)).toEqual(['Ada', 'Bert']);

      const reloaded = createKartScoreStore(filePath);
      expect(reloaded.getBoards('seaside', now).all.map((entry) => entry.name)).toEqual(['Ada', 'Bert']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('kart-preview loopback server', () => {
  it('serves /health and handles same-origin /colyseus matchmaking and WebSocket join', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pixelhub-kart-preview-'));
    const preview = createKartPreviewServer(
      { port: 0, siteDir: dir },
      { gracefullyShutdown: false },
    );

    try {
      await preview.server.listen(0, '127.0.0.1');
      const { port } = preview.httpServer.address() as AddressInfo;

      const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
      expect(healthRes.ok).toBe(true);
      expect(await healthRes.json()).toEqual({ status: 'ok', mode: 'local-kart-preview' });

      const client = new Client(`ws://127.0.0.1:${port}${COLYSEUS_PATH}`);
      const office = await client.joinOrCreate(ROOM_NAME, { name: 'Preview' });
      const status = await fetch(`http://127.0.0.1:${port}${COLYSEUS_PATH}/kart/status`);
      expect(status.ok).toBe(true);
      await office.leave();
      const joined = await client.joinOrCreate(KART_ROOM_NAME, { name: 'Preview', course: 'harbor' });
      joined.onMessage(KartMessageType.Leaderboard, () => {});
      const state = await new Promise<KartState>((resolve) => {
        joined.onStateChange.once((next) => resolve(next as KartState));
      });
      expect(state.phase).toBe('lobby');
      expect(state.parked.size).toBe(6);
      await joined.leave();
    } finally {
      await preview.server.gracefullyShutdown(false);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
