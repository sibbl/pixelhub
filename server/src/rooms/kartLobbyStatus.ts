import type { KartLobbyRoomSummary, KartLobbyStatus } from '@pixelhub/shared';

const activeRooms = new Map<string, KartLobbyRoomSummary>();

export function updateKartLobbyRoom(roomId: string, summary: KartLobbyRoomSummary): void {
  activeRooms.set(roomId, summary);
}

export function removeKartLobbyRoom(roomId: string): void {
  activeRooms.delete(roomId);
}

export function getKartLobbyStatus(): KartLobbyStatus {
  const rooms = [...activeRooms.values()];
  const totalPlayers = rooms.reduce((sum, room) => sum + room.players, 0);
  return { totalPlayers, rooms };
}
