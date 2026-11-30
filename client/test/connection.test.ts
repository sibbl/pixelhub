import { beforeEach, describe, expect, it, vi } from 'vitest';

const { joinOrCreate, joinById, reconnect, clientEndpoints } = vi.hoisted(() => ({
  joinOrCreate: vi.fn(), joinById: vi.fn(), reconnect: vi.fn(),
  clientEndpoints: [] as string[],
}));

vi.mock('colyseus.js', () => ({
  Client: class {
    constructor(endpoint: string) {
      clientEndpoints.push(endpoint);
    }
    joinOrCreate = joinOrCreate;
    joinById = joinById;
    reconnect = reconnect;
  },
}));

import { buildEndpoint, joinWorld } from '../src/net/connection';

beforeEach(() => {
  vi.resetAllMocks();
  clientEndpoints.length = 0;
});

describe('buildEndpoint', () => {
  it('builds a ws endpoint on the /colyseus path for http origins', () => {
    expect(buildEndpoint({ protocol: 'http:', host: 'example.com' })).toBe(
      'ws://example.com/colyseus',
    );
  });

  it('builds a wss endpoint for https origins', () => {
    expect(buildEndpoint({ protocol: 'https:', host: 'pixelhub.example.com' })).toBe(
      'wss://pixelhub.example.com/colyseus',
    );
  });

  it('keeps a non-default port because host includes it', () => {
    expect(buildEndpoint({ protocol: 'http:', host: 'localhost:5173' })).toBe(
      'ws://localhost:5173/colyseus',
    );
  });

  it('defaults to the current window location', () => {
    expect(buildEndpoint()).toBe(`ws://${window.location.host}/colyseus`);
  });
});

describe('joinWorld', () => {
  it('joins the world room with the given display name over the same-origin endpoint', async () => {
    const fakeRoom = { sessionId: 'abc' };
    joinOrCreate.mockResolvedValue(fakeRoom);

    const room = await joinWorld('Ada');

    expect(clientEndpoints).toEqual([`ws://${window.location.host}/colyseus`]);
    expect(joinOrCreate).toHaveBeenCalledWith('world', { name: 'Ada', kartPass: expect.stringMatching(/^[a-f0-9]{32}$/) });
    expect(room).toBe(fakeRoom);
  });

  it('propagates join failures to the caller', async () => {
    joinOrCreate.mockRejectedValue(new Error('room full'));
    await expect(joinWorld('Ada')).rejects.toThrow('room full');
  });
});

describe('world recovery', () => {
  const seat = { roomId: 'office', reconnectionToken: 'office:token' };
  it('resumes the same seat first', async () => {
    reconnect.mockResolvedValue('original');
    expect(await joinWorld('Ada', seat)).toBe('original');
    expect(reconnect).toHaveBeenCalledWith(seat.reconnectionToken);
    expect(joinById).not.toHaveBeenCalled();
  });
  it('rejoins the office after expiry and finds a fresh world after a restart', async () => {
    reconnect.mockRejectedValue({ code: 4214 });
    joinById.mockRejectedValue({ code: 4212 });
    joinOrCreate.mockResolvedValue('new');
    expect(await joinWorld('Ada', seat, '#d19a66')).toBe('new');
    expect(joinById).toHaveBeenCalledWith('office', expect.objectContaining({ color: '#d19a66' }));
    expect(joinOrCreate).toHaveBeenCalledWith('world', expect.objectContaining({ name: 'Ada', color: '#d19a66' }));
  });
  it('propagates an expired login before attempting another join', async () => {
    reconnect.mockRejectedValue({ code: 401 });
    await expect(joinWorld('Ada', seat)).rejects.toEqual({ code: 401 });
    expect(joinById).not.toHaveBeenCalled();
    expect(joinOrCreate).not.toHaveBeenCalled();
  });
});
