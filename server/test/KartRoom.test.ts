import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { Client } from 'colyseus.js';
import {
  COLYSEUS_PATH,
  KART_LEADERBOARD_RATE_MAX,
  KART_ROOM_NAME,
  KartMessageType,
  type KartBoards,
} from '@pixelhub/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import appConfig from '../src/app.config';
import { createKartPreviewServer } from '../src/kart-preview';
import { registry } from '../src/metrics';
import { getKartLobbyStatus } from '../src/rooms/kartLobbyStatus';
import { createKartScoreStore } from '../src/rooms/kartScores';
import type { KartState } from '../src/rooms/schema/KartState';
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

  it('syncs KartState schema, supports input-on-change walking, mounting, and host start', async () => {
    const room = await colyseus.createRoom<KartState>(KART_ROOM_NAME, { course: 'harbor' });
    const host = await colyseus.connectTo(room, { name: 'Ada' });
    const boardOnJoin = await waitForMessage<KartBoards>(host, KartMessageType.Leaderboard);
    expect(boardOnJoin.week).toBeInstanceOf(Array);

    const challenger = await colyseus.connectTo(room, { name: 'Bert' });
    await room.waitForNextPatch();

    expect(room.state.phase).toBe('lobby');
    expect(room.state.host).toBe(host.sessionId);
    expect(room.state.drivers.size).toBe(2);
    expect(room.state.canStart).toBe(false);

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

    // Non-host cannot start the race.
    challenger.send(KartMessageType.Start);
    await room.waitForNextPatch();
    expect(room.state.phase).toBe('lobby');

    // Host starts countdown.
    host.send(KartMessageType.Start);
    await room.waitForNextPatch();
    expect(room.state.phase).toBe('countdown');
    expect(room.state.countdown).toBeGreaterThan(0);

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
      const joined = await client.joinOrCreate(KART_ROOM_NAME, { name: 'Preview', course: 'harbor' });
      joined.onMessage(KartMessageType.Leaderboard, () => {});
      const state = await new Promise<KartState>((resolve) => {
        joined.onStateChange.once((next) => resolve(next as KartState));
      });
      expect(state.phase).toBe('lobby');
      expect(state.host).toBe(joined.sessionId);
      await joined.leave();
    } finally {
      await preview.server.gracefullyShutdown(false);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
