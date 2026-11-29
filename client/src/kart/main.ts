/// <reference types="vite/client" />
import {
  IDLE_INPUT,
  KART_LAPS,
  KART_ROOM_NAME,
  KartMessageType,
  atGrid,
  courses,
  kartInputsEqual,
  stepKartDrive,
  stepKartWalk,
  type Course,
  type KartBoards,
  type KartFlight,
  type KartPhase,
  type KartPlayer,
  type KartSnapshot,
  type MovementInput,
  type Period,
  type RaceStanding,
  type Score,
} from '@pixelhub/shared';
import { Client, type Room } from 'colyseus.js';
import { buildEndpoint } from '../net/connection';
import { setupTouchControls } from '../ui/touchControls';
import { formatRaceTime } from './canvasDraw';
import { paintCourse } from './courseArt';
import { createKartAudio, type KartAudio } from './kartAudio';
import { paintKartFrame, type LocalKartPhase } from './renderer';
import {
  appendLocalScore,
  readBestTime,
  readLocalScores,
  renderScoreboard,
  saveBestTime,
} from './storage';

interface RemoteKartState {
  readonly phase: KartPhase;
  readonly host: string;
  readonly countdown: number;
  readonly elapsed: number;
  readonly canStart: boolean;
  readonly drivers?: { forEach(cb: (driver: KartPlayer) => void): void };
  readonly podium?: { forEach(cb: (standing: RaceStanding) => void): void };
}

function snapshotFromRoomState(state: RemoteKartState): KartSnapshot {
  const drivers: KartPlayer[] = [];
  state.drivers?.forEach((driver) => {
    drivers.push({
      id: driver.id,
      name: driver.name,
      x: driver.x,
      y: driver.y,
      angle: driver.angle,
      boost: driver.boost,
      lift: driver.lift,
      lap: driver.lap,
      gate: driver.gate,
      mounted: driver.mounted,
      finished: driver.finished,
    });
  });
  const podium: RaceStanding[] = [];
  state.podium?.forEach((standing) => {
    podium.push({
      id: standing.id,
      name: standing.name,
      seconds: standing.seconds,
    });
  });
  return {
    phase: state.phase,
    host: state.host,
    countdown: state.countdown,
    elapsed: state.elapsed,
    canStart: state.canStart,
    drivers,
    podium,
  };
}

const canvas = document.querySelector<HTMLCanvasElement>('#track')!;
const ctx = canvas.getContext('2d')!;
const raceButton = document.querySelector<HTMLButtonElement>('#race')!;
const muteButton = document.querySelector<HTMLButtonElement>('#mute')!;
const statusText = document.querySelector<HTMLElement>('#status')!;

const trackLayer = document.createElement('canvas');
trackLayer.width = 640;
trackLayer.height = 400;
const trackCtx = trackLayer.getContext('2d')!;
ctx.imageSmoothingEnabled = false;

const keys = new Set<string>();
const touch = setupTouchControls(ensureAudio);

const onlineForm = document.querySelector<HTMLFormElement>('#online')!;
const onlineName = document.querySelector<HTMLInputElement>('#driver-name')!;
const onlineButton = document.querySelector<HTMLButtonElement>('#online-connect')!;
const onlineStatus = document.querySelector<HTMLElement>('#online-status')!;

const picker = document.querySelector<HTMLElement>('#courses')!;
const courseHeading = document.querySelector<HTMLElement>('#course-name')!;
const scoreboardElements = {
  list: document.querySelector<HTMLOListElement>('#scores')!,
  empty: document.querySelector<HTMLElement>('#board-empty')!,
  heading: document.querySelector<HTMLElement>('#board-course')!,
};
const periodButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-period]')];

let room: Room<RemoteKartState> | undefined;
let onlineSnapshot: KartSnapshot | undefined;
let serverScores: KartBoards | undefined;
let lastSentInput: MovementInput = IDLE_INPUT;
let joining = false;
let connectionGeneration = 0;
let previousCountdown = 0;
let nameForRoom = '';

let period: Period = 'week';
let course: Course = courses[0];
let audio: KartAudio | undefined;
let x = course.approach[0].x;
let y = course.approach[0].y;
let angle = 0;
let boost = 0;
let elapsed = 0;
let countdown = 0;
let lastCount = 0;
let blockedFlash = 0;
let checkpoints = 0;
let laps = 0;
let best = readBestTime(course);
let localScores: Score[] = readLocalScores(course);
let muted = false;
let flight: KartFlight | undefined;
let lift = 0;
let phase: LocalKartPhase = 'walk';
let frameAt = performance.now();
let isNearGrid = false;

function readDrivingInput(): MovementInput {
  const stick = touch.read();
  return {
    left: stick.left || keys.has('ArrowLeft') || keys.has('a'),
    right: stick.right || keys.has('ArrowRight') || keys.has('d'),
    up: stick.up || keys.has('ArrowUp') || keys.has('w'),
    down: stick.down || keys.has('ArrowDown') || keys.has('s'),
  };
}

function syncOnlineInput(input: MovementInput): void {
  if (!room || kartInputsEqual(input, lastSentInput)) return;
  room.send(KartMessageType.Input, input);
  lastSentInput = input;
}

function ensureAudio(): void {
  try {
    audio ??= createKartAudio();
    audio.mute(muted);
    void audio.resume().catch(() => {});
  } catch {
    /* Game remains playable without Web Audio. */
  }
}

function renderScores(): void {
  renderScoreboard(scoreboardElements, course, period, localScores, Boolean(room), serverScores);
}

function updateStatus(): void {
  if (room && onlineSnapshot) {
    const me = onlineSnapshot.drivers.find((driver) => driver.id === room?.sessionId);
    if (!me) return;
    const isHost = onlineSnapshot.host === me.id;
    const canMount =
      !me.mounted && isNearGrid && (onlineSnapshot.phase === 'lobby' || onlineSnapshot.phase === 'podium');
    raceButton.disabled = !(canMount || (isHost && onlineSnapshot.canStart));
    raceButton.firstChild!.textContent =
      isHost && onlineSnapshot.canStart
        ? onlineSnapshot.phase === 'podium'
          ? 'Rematch '
          : 'Start multiplayer '
        : !me.mounted
          ? 'Mount kart '
          : onlineSnapshot.phase === 'lobby'
            ? 'Waiting for host '
            : 'Race running ';
    statusText.textContent = !me.mounted
      ? 'Follow the marked path to the grid.'
      : onlineSnapshot.phase === 'lobby' && !onlineSnapshot.canStart
        ? 'Waiting for a second driver to mount.'
        : `Multiplayer ${onlineSnapshot.phase}`;
    return;
  }

  const message =
    phase === 'walk'
      ? isNearGrid
        ? 'Press X to mount your kart.'
        : 'Follow the marked path to the grid.'
      : phase === 'finish'
        ? `Race complete. Time: ${formatRaceTime(elapsed)}`
        : phase === 'race'
          ? `Lap ${laps + 1} of ${KART_LAPS}`
          : phase === 'countdown'
            ? 'Get ready'
            : 'Practice. Start a time trial when ready.';
  statusText.textContent = message;
  raceButton.disabled = phase === 'walk' && !isNearGrid;
  raceButton.firstChild!.textContent =
    phase === 'walk'
      ? 'Mount kart '
      : phase === 'finish'
        ? 'Race again '
        : phase === 'countdown' || phase === 'race'
          ? 'Restart race '
          : 'Start time trial ';
}

function enterCourse(next: Course): void {
  course = next;
  best = readBestTime(next);
  localScores = readLocalScores(next);
  phase = 'walk';
  x = course.approach[0].x;
  y = course.approach[0].y;
  elapsed = 0;
  laps = 0;
  boost = 0;
  flight = undefined;
  lift = 0;
  checkpoints = 0;
  keys.clear();
  touch.reset();
  audio?.drive(0, 0, false);
  isNearGrid = false;
  paintCourse(trackCtx, course);
  courseHeading.textContent = course.name.toUpperCase();
  canvas.setAttribute('aria-label', `${course.name} racetrack`);
  document.documentElement.style.setProperty('--course-accent', course.accent);
  for (const button of picker.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.course === course.id));
  }
  renderScores();
  updateStatus();
}

function leaveOnline(): void {
  connectionGeneration += 1;
  joining = false;
  const previous = room;
  room = undefined;
  onlineSnapshot = undefined;
  serverScores = undefined;
  lastSentInput = IDLE_INPUT;
  if (previous) void previous.leave();
  onlineButton.textContent = 'Join race room';
  onlineButton.disabled = false;
  onlineName.disabled = false;
  onlineStatus.textContent = 'Solo practice';
  renderScores();
}

function applySnapshot(snapshot: KartSnapshot): void {
  const me = snapshot.drivers.find((driver) => driver.id === room?.sessionId);
  if (!me) return;
  const previousPhase = onlineSnapshot?.phase;
  onlineSnapshot = snapshot;
  const wasBoosting = boost > 0;
  x = me.x;
  y = me.y;
  angle = me.angle;
  boost = me.boost;
  lift = me.lift ?? 0;
  laps = me.lap;
  checkpoints = me.gate;
  countdown = snapshot.countdown;
  elapsed = snapshot.elapsed;
  isNearGrid = atGrid(course, x, y);
  phase =
    snapshot.phase === 'podium'
      ? 'finish'
      : snapshot.phase === 'countdown' && me.mounted
        ? 'countdown'
        : snapshot.phase === 'race' && me.mounted
          ? 'race'
          : me.mounted
            ? 'practice'
            : 'walk';

  if (!wasBoosting && boost > 0) audio?.cue('boost');
  if (snapshot.phase === 'countdown' && countdown !== previousCountdown) {
    audio?.cue('tick');
    previousCountdown = countdown;
  }
  if (previousPhase === 'countdown' && snapshot.phase === 'race') audio?.cue('go');
  if (previousPhase === 'race' && snapshot.phase === 'podium') audio?.cue('finish');

  const input = readDrivingInput();
  const moving = (input.left !== input.right || input.up !== input.down) && me.mounted && snapshot.phase === 'race';
  audio?.drive(moving ? (boost > 0 ? 1 : 0.6) : 0, moving ? 0.8 : 0, me.mounted && snapshot.phase === 'race' && !me.finished);

  const racers = snapshot.drivers.filter((driver) => driver.mounted).length;
  const detail =
    snapshot.phase === 'lobby'
      ? `${racers}/8 on grid`
      : snapshot.phase === 'podium'
        ? 'Podium'
        : `${racers} racing`;
  onlineStatus.textContent = `${snapshot.drivers.length} online · ${detail}`;
  updateStatus();
}

async function joinOnline(): Promise<void> {
  const name = nameForRoom.trim();
  if (!name) return;
  const generation = ++connectionGeneration;
  const expectedCourse = course.id;
  joining = true;
  onlineButton.disabled = true;
  onlineStatus.textContent = 'Connecting…';
  try {
    const nextRoom = await new Client(buildEndpoint()).joinOrCreate<RemoteKartState>(KART_ROOM_NAME, {
      name,
      course: expectedCourse,
    });
    if (generation !== connectionGeneration || course.id !== expectedCourse) {
      await nextRoom.leave();
      return;
    }
    room = nextRoom;
    lastSentInput = IDLE_INPUT;
    joining = false;
    previousCountdown = 0;
    keys.clear();
    touch.reset();
    onlineButton.disabled = false;
    onlineButton.textContent = 'Leave race room';
    onlineName.disabled = true;
    onlineStatus.textContent = 'Finding the other drivers…';

    nextRoom.onStateChange((state: RemoteKartState) => {
      if (room === nextRoom) applySnapshot(snapshotFromRoomState(state));
    });
    nextRoom.onMessage(KartMessageType.Leaderboard, (boards: KartBoards) => {
      if (room === nextRoom) {
        serverScores = boards;
        renderScores();
      }
    });
    nextRoom.onLeave(() => {
      if (room === nextRoom) {
        leaveOnline();
        enterCourse(course);
        onlineStatus.textContent = 'Connection closed; solo practice.';
      }
    });
    nextRoom.send(KartMessageType.Leaderboard);
    canvas.focus({ preventScroll: true });
    renderScores();
  } catch {
    if (generation === connectionGeneration) {
      joining = false;
      onlineButton.disabled = false;
      onlineStatus.textContent = 'Race server unavailable; solo practice.';
    }
  }
}

function resetSolo(nextPhase: 'countdown' | 'practice'): void {
  x = course.grid.x;
  y = course.grid.y;
  angle = 0;
  boost = 0;
  flight = undefined;
  lift = 0;
  blockedFlash = 0;
  checkpoints = 0;
  laps = 0;
  elapsed = 0;
  countdown = 3;
  lastCount = 3;
  phase = nextPhase;
  if (nextPhase === 'countdown') audio?.cue('tick');
  updateStatus();
}

function stepSolo(dt: number): void {
  const input = readDrivingInput();
  blockedFlash = Math.max(0, blockedFlash - dt);

  if (phase === 'walk') {
    const nextPos = stepKartWalk(course, { x, y }, input, dt);
    x = nextPos.x;
    y = nextPos.y;
    const near = atGrid(course, x, y);
    if (near !== isNearGrid) {
      isNearGrid = near;
      updateStatus();
    }
    return;
  }

  const result = stepKartDrive(
    course,
    { x, y, angle, boost, lift, flight, lap: laps, gate: checkpoints },
    input,
    dt,
    phase === 'race',
  );
  ({ x, y, angle, boost, lift, flight, lap: laps, gate: checkpoints } = result.state);

  if (result.airborne) {
    if (result.launched) audio?.cue('boost');
    audio?.drive(0.7, 0.8, true);
    return;
  }
  if (!input.left && !input.right && !input.up && !input.down) {
    audio?.drive(0, 0, phase === 'race' || phase === 'practice');
    return;
  }
  if (result.blocked) blockedFlash = 0.12;
  if (result.boostTriggered) audio?.cue('boost');
  audio?.drive(!result.moved ? 0.1 : boost > 0 ? 1 : 0.6, 0.8, true);

  if (phase === 'race' && result.crossedLap) {
    if (laps === KART_LAPS) {
      const fraction = result.finishFraction ?? 1;
      elapsed = Math.max(0.001, elapsed - dt * (1 - fraction));
      phase = 'finish';
      x = course.podium.x;
      y = course.podium.y;
      localScores = appendLocalScore(course, localScores, elapsed);
      if (!best || elapsed < best) {
        best = elapsed;
        saveBestTime(course, best);
      }
      renderScores();
      audio?.drive(0, 0, false);
      audio?.cue('finish');
    }
    updateStatus();
  }
}

function frameLoop(now: number): void {
  const priorFrame = frameAt;
  const dt = Math.min(0.035, (now - frameAt) / 1000);
  frameAt = now;

  if (room) {
    syncOnlineInput(readDrivingInput());
  } else {
    if (phase === 'countdown') {
      countdown -= dt;
      const nextCount = Math.ceil(countdown);
      if (countdown <= 0) {
        phase = 'race';
        audio?.cue('go');
        updateStatus();
      } else if (nextCount < lastCount) {
        lastCount = nextCount;
        audio?.cue('tick');
      }
    }
    if (phase === 'race') {
      elapsed += Math.max(0, (now - priorFrame) / 1000);
    }
    if (phase === 'walk' || phase === 'practice' || phase === 'race') {
      stepSolo(dt);
    }
  }

  paintKartFrame(ctx, {
    course,
    trackLayer,
    frameAt,
    phase,
    x,
    y,
    angle,
    boost,
    lift,
    blockedFlash,
    laps,
    checkpoints,
    countdown,
    elapsed,
    best,
    isNearGrid,
    onlineSessionId: room?.sessionId,
    snapshot: onlineSnapshot,
  });
  requestAnimationFrame(frameLoop);
}

for (const button of periodButtons) {
  button.addEventListener('click', () => {
    period = button.dataset.period as Period;
    for (const option of periodButtons) {
      option.setAttribute('aria-pressed', String(option === button));
    }
    if (room) room.send(KartMessageType.Leaderboard);
    renderScores();
  });
}

for (const option of courses) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.course = option.id;
  button.setAttribute('aria-label', option.name);
  button.append(option.name);
  const tag = document.createElement('small');
  tag.textContent = option.theme;
  button.append(tag);
  button.addEventListener('click', () => {
    if (course !== option) {
      const wasOnline = Boolean(room) || joining;
      leaveOnline();
      enterCourse(option);
      if (wasOnline) void joinOnline();
    }
    canvas.focus({ preventScroll: true });
  });
  picker.append(button);
}

onlineForm.addEventListener('submit', (event) => {
  event.preventDefault();
  ensureAudio();
  if (room) {
    leaveOnline();
    enterCourse(course);
    return;
  }
  nameForRoom = onlineName.value;
  if (!joining) void joinOnline();
});

const normalizeKey = (key: string): string => (key.length === 1 ? key.toLowerCase() : key);
const steeringKeys = new Set(['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

function triggerAction(preferMount = false): void {
  if (room) {
    if (!onlineSnapshot) return;
    const me = onlineSnapshot.drivers.find((driver) => driver.id === room?.sessionId);
    if (!me) return;
    ensureAudio();
    if (preferMount && !me.mounted && isNearGrid) room.send(KartMessageType.Mount);
    else if (onlineSnapshot.host === me.id && onlineSnapshot.canStart) room.send(KartMessageType.Start);
    else if (!me.mounted && isNearGrid) room.send(KartMessageType.Mount);
    return;
  }
  if (phase === 'walk' && !isNearGrid) return;
  ensureAudio();
  keys.clear();
  resetSolo(phase === 'walk' ? 'practice' : 'countdown');
  canvas.focus({ preventScroll: true });
}

window.addEventListener('keydown', (event) => {
  const key = normalizeKey(event.key);
  if (
    !(event.target instanceof HTMLInputElement) &&
    steeringKeys.has(key) &&
    !(event.metaKey || event.ctrlKey || event.altKey)
  ) {
    event.preventDefault();
    if (phase !== 'walk' && !keys.has(key)) ensureAudio();
    keys.add(key);
  }
  if (
    (key === 'x' || (key === 'Enter' && !(event.target instanceof HTMLButtonElement))) &&
    !event.repeat &&
    !(event.target instanceof HTMLInputElement)
  ) {
    event.preventDefault();
    triggerAction(key === 'x');
  }
});

window.addEventListener('keyup', (event) => {
  keys.delete(normalizeKey(event.key));
});

window.addEventListener('blur', () => {
  keys.clear();
  syncOnlineInput(IDLE_INPUT);
});

raceButton.addEventListener('click', () => triggerAction());

muteButton.addEventListener('click', () => {
  muted = !muted;
  ensureAudio();
  muteButton.setAttribute('aria-pressed', String(muted));
  muteButton.textContent = muted ? '♩ Sound off' : '♫ Sound on';
});

window.addEventListener(
  'pagehide',
  () => {
    audio?.dispose();
    if (room) void room.leave();
  },
  { once: true },
);

enterCourse(course);
requestAnimationFrame(frameLoop);
