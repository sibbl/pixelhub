import { COLYSEUS_PATH, ROOM_NAME } from '@pixelhub/shared';
import { Client, type Room } from 'colyseus.js';
import { lostSeat } from './retry';

// Private to this page and shared only with its office and track connections.
export const kartPass = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Same-origin Colyseus endpoint: ws(s)://<host>/colyseus. In dev, Vite
 * proxies it; in production, nginx proxies it to the server service.
 */
export function buildEndpoint(loc: Pick<Location, 'protocol' | 'host'> = window.location): string {
  const scheme = loc.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${loc.host}${COLYSEUS_PATH}`;
}

export async function joinWorld(name: string, previous?: Pick<Room, 'roomId' | 'reconnectionToken'>, color?: string): Promise<Room> {
  const client = new Client(buildEndpoint());
  const options = { name, kartPass, color };
  if (previous) {
    try {
      return await client.reconnect(previous.reconnectionToken);
    } catch (error) {
      if (!lostSeat(error)) throw error;
    }
    try {
      return await client.joinById(previous.roomId, options);
    } catch (error) {
      if (!lostSeat(error)) throw error;
    }
  }
  return client.joinOrCreate(ROOM_NAME, options);
}
