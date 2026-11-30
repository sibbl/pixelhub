import { KartMessageType, audioGainForDistance, tileDistance, type Position } from '@pixelhub/shared';
import type { Client, Room } from 'colyseus';

const HORN_RADIUS_TILES = 8;
const HORN_COOLDOWN_MS = 600;

export function registerKartHorns(
  room: Room,
  playerInRoom: (sessionId: string) => (Position & { readonly kartId: number }) | undefined,
): void {
  const lastHonk = new WeakMap<Client, number>();
  room.onMessage(KartMessageType.Honk, (client) => {
    const driver = playerInRoom(client.sessionId);
    if (!driver?.kartId) return;
    const now = Date.now();
    if (now - (lastHonk.get(client) ?? -Infinity) < HORN_COOLDOWN_MS) return;
    lastHonk.set(client, now);

    for (const listener of room.clients) {
      const player = playerInRoom(listener.sessionId);
      if (!player) continue;
      listener.send(KartMessageType.HonkFlash, client.sessionId);
      const gain = audioGainForDistance(tileDistance(driver, player), HORN_RADIUS_TILES);
      if (gain > 0) listener.send(KartMessageType.Honk, gain);
    }
  });
}
