import type { CourseId } from './courses';
import type { Period, Score } from './scores';

export const KART_ROOM_NAME = 'kart';

export const KartMessageType = {
  Input: 'input',
  Mount: 'mount',
  Start: 'start',
  Leaderboard: 'leaderboard',
} as const;

export type KartMessageTypeValue = (typeof KartMessageType)[keyof typeof KartMessageType];

export type KartPhase = 'lobby' | 'countdown' | 'race' | 'podium';

export type RaceStanding = Readonly<{
  id: string;
  name: string;
  seconds: number;
}>;

export type KartPlayer = Readonly<{
  id: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  boost: number;
  lift: number;
  lap: number;
  gate: number;
  mounted: boolean;
  finished: boolean;
  finishSeconds: number;
}>;

export type KartSnapshot = Readonly<{
  phase: KartPhase;
  host: string;
  countdown: number;
  elapsed: number;
  drivers: readonly KartPlayer[];
  podium: readonly RaceStanding[];
  canStart: boolean;
}>;

export type RankedKartScore = Readonly<Score & { name: string }>;
export type KartBoards = Readonly<Record<Period, readonly RankedKartScore[]>>;

export type KartLobbyRoomSummary = Readonly<{
  course: CourseId;
  players: number;
  racers: number;
  phase: KartPhase;
}>;

export type KartLobbyStatus = Readonly<{
  totalPlayers: number;
  rooms: readonly KartLobbyRoomSummary[];
}>;
