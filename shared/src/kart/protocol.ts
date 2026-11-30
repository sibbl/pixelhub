import type { CourseId } from './courses';
import type { Period, Score } from './scores';

export const KART_ROOM_NAME = 'kart';

export const KartMessageType = {
  Input: 'input',
  /** Both rooms accept a horn press and reply to each listener with its playback gain. */
  Honk: 'honk',
  HonkFlash: 'honk-flash',
  Mount: 'mount',
  Enroll: 'enroll',
  Dismount: 'dismount',
  Start: 'start',
  Leaderboard: 'leaderboard',
} as const;

export type KartMessageTypeValue = (typeof KartMessageType)[keyof typeof KartMessageType];

export type KartPhase = 'lobby' | 'countdown' | 'race' | 'podium';

export type RaceStanding = Readonly<{
  id: string;
  name: string;
  color: string;
  seconds: number;
  x: number;
  y: number;
}>;

export type ParkedKart = Readonly<{
  id: number;
  x: number;
  y: number;
  angle: number;
}>;

export type KartPlayer = Readonly<{
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  angle: number;
  boost: number;
  lift: number;
  lap: number;
  gate: number;
  mounted: boolean;
  kartId: number;
  drafting: boolean;
  queued: boolean;
  finished: boolean;
  finishSeconds: number;
}>;

export type KartSnapshot = Readonly<{
  phase: KartPhase;
  heatSize: number;
  countdown: number;
  elapsed: number;
  drivers: readonly KartPlayer[];
  parked: readonly ParkedKart[];
  podium: readonly RaceStanding[];
  canStart: boolean;
}>;

export type RankedKartScore = Readonly<Score & { name: string }>;
export type KartBoards = Readonly<Record<Period, readonly RankedKartScore[]>>;

export type KartInvitation = Readonly<{ course: CourseId; roomId: string }>;
export type KartOfficeEvent = KartInvitation & (
  | Readonly<{ kind: 'start' }>
  | Readonly<{ kind: 'record'; name: string; seconds: number }>
);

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
