/// <reference types="vite/client" />
import {
  IDLE_INPUT,
  KART_LAPS,
  KartMessageType,
  atGrid,
  computeFinishSeconds,
  courses,
  inputsEqual,
  stepKartDrive,
  stepKartWalk,
  type Course,
  type KartBoards,
  type KartDriveState,
  type KartSnapshot,
  type MovementInput,
  type Period,
  type Score,
} from '@pixelhub/shared';
import type { Room } from 'colyseus.js';
import { readSavedDriverName, saveDriverName } from '../ui/kartOverlay';
import { setupTouchControls } from '../ui/touchControls';
import { formatRaceTime } from './canvasDraw';
import { paintCourse } from './courseArt';
import { createKartAudio, type KartAudio } from './kartAudio';
import {
  KartOnlinePredictor,
  connectKartRoom,
  deriveOnlineHudState,
  parseKartLaunchParams,
  type LocalKartPhase,
  type RemoteKartState,
} from './onlineClient';
import { paintKartFrame } from './renderer';
import {
  appendLocalScore,
  readBestTime,
  readLocalScores,
  renderScoreboard,
  saveBestTime,
} from './storage';

const canvas = document.querySelector<HTMLCanvasElement>('#track')!;
const ctx = canvas.getContext('2d')!;
const raceButton = document.querySelector<HTMLButtonElement>('#race')!;
const muteButton = document.querySelector<HTMLButtonElement>('#mute')!;
const statusText = document.querySelector<HTMLElement>('#status')!;
const modeLabel = document.querySelector<HTMLElement>('#mode-label');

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

const predictor = new KartOnlinePredictor();
let room: Room<RemoteKartState> | undefined;
let onlineSnapshot: KartSnapshot | undefined;
let serverScores: KartBoards | undefined;
let lastSentInput: MovementInput = IDLE_INPUT;
let joining = false;
let connectionGeneration = 0;
let previousCountdown = 0;
let nameForRoom = '';

const initialDriveState = (target: Course): KartDriveState => ({
  x: target.approach[0].x,
  y: target.approach[0].y,
  angle: 0,
  boost: 0,
  lift: 0,
  flight: undefined,
  lap: 0,
  gate: 0,
});

let period: Period = 'week';
let course: Course = courses[0];
let audio: KartAudio | undefined;
let drive: KartDriveState = initialDriveState(course);
let elapsed = 0;
let countdown = 0;
let lastCount = 0;
let blockedFlash = 0;
let best = readBestTime(course);
let localScores: Score[] = readLocalScores(course);
let muted = false;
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
  if (!room || inputsEqual(input, lastSentInput)) return;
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
    const hud = deriveOnlineHudState(onlineSnapshot, room.sessionId, isNearGrid);
    if (!hud) return;
    raceButton.disabled = hud.buttonDisabled;
    raceButton.firstChild!.textContent = hud.buttonLabel;
    statusText.textContent = hud.statusText;
    onlineStatus.textContent = hud.onlineSummary;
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
          ? `Lap ${drive.lap + 1} of ${KART_LAPS}`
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
  drive = initialDriveState(next);
  elapsed = 0;
  blockedFlash = 0;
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
  predictor.reset();
  if (previous) void previous.leave();
  onlineButton.textContent = 'Join race room';
  onlineButton.disabled = false;
  onlineName.disabled = false;
  onlineStatus.textContent = 'Solo practice';
  if (modeLabel) modeLabel.textContent = 'LOCAL TIME TRIAL';
  renderScores();
}

function applySnapshot(snapshot: KartSnapshot): void {
  if (!room) return;
  const me = snapshot.drivers.find((driver) => driver.id === room?.sessionId);
  if (!me) return;

  const previousPhase = onlineSnapshot?.phase;
  const wasBoosting = drive.boost > 0;
  onlineSnapshot = snapshot;
  predictor.reconcile(snapshot, room.sessionId);

  drive = {
    x: me.x,
    y: me.y,
    angle: me.angle,
    boost: me.boost,
    lift: me.lift,
    flight: undefined,
    lap: me.lap,
    gate: me.gate,
  };
  countdown = snapshot.countdown;
  elapsed = snapshot.elapsed;
  isNearGrid = atGrid(course, me.x, me.y);

  const hud = deriveOnlineHudState(snapshot, room.sessionId, isNearGrid);
  if (hud) phase = hud.phase;

  if (!wasBoosting && me.boost > 0) audio?.cue('boost');
  if (snapshot.phase === 'countdown' && countdown !== previousCountdown) {
    audio?.cue('tick');
    previousCountdown = countdown;
  }
  if (previousPhase === 'countdown' && snapshot.phase === 'race') audio?.cue('go');
  if (previousPhase === 'race' && snapshot.phase === 'podium') audio?.cue('finish');

  const input = readDrivingInput();
  const moving = (input.left !== input.right || input.up !== input.down) && me.mounted && snapshot.phase === 'race';
  audio?.drive(
    moving ? (me.boost > 0 ? 1 : 0.6) : 0,
    moving ? 0.8 : 0,
    me.mounted && (snapshot.phase === 'race' || snapshot.phase === 'countdown') && !me.finished,
  );
  updateStatus();
}

async function joinOnline(): Promise<void> {
  const generation = ++connectionGeneration;
  const expectedCourse = course.id;
  joining = true;
  onlineButton.disabled = true;
  onlineStatus.textContent = 'Connecting…';

  let connectedRoom: Room<RemoteKartState> | undefined;
  const result = await connectKartRoom(expectedCourse, nameForRoom, {
    onSnapshot: (snapshot) => {
      if (room && room === connectedRoom) applySnapshot(snapshot);
    },
    onLeaderboard: (boards) => {
      if (room && room === connectedRoom) {
        serverScores = boards;
        renderScores();
      }
    },
    onLeave: () => {
      if (room && room === connectedRoom) {
        leaveOnline();
        enterCourse(course);
        onlineStatus.textContent = 'Connection closed; solo practice.';
      }
    },
  });

  if (!result.ok) {
    if (generation === connectionGeneration) {
      joining = false;
      onlineButton.disabled = false;
      onlineStatus.textContent = result.message;
    }
    return;
  }

  connectedRoom = result.room;
  if (generation !== connectionGeneration || course.id !== expectedCourse) {
    await connectedRoom.leave();
    return;
  }

  room = connectedRoom;
  lastSentInput = IDLE_INPUT;
  predictor.reset();
  joining = false;
  previousCountdown = 0;
  keys.clear();
  touch.reset();
  onlineButton.disabled = false;
  onlineButton.textContent = 'Leave race room';
  onlineName.disabled = true;
  onlineStatus.textContent = 'Finding the other drivers…';
  saveDriverName(nameForRoom);
  if (modeLabel) modeLabel.textContent = 'MULTIPLAYER RACE';
  canvas.focus({ preventScroll: true });
  renderScores();
}

function resetSolo(nextPhase: 'countdown' | 'practice'): void {
  drive = {
    x: course.grid.x,
    y: course.grid.y,
    angle: 0,
    boost: 0,
    lift: 0,
    flight: undefined,
    lap: 0,
    gate: 0,
  };
  blockedFlash = 0;
  elapsed = 0;
  countdown = 3;
  lastCount = 3;
  phase = nextPhase;
  audio?.drive(0, 0, true);
  if (nextPhase === 'countdown') audio?.cue('tick');
  updateStatus();
}

function stepSolo(dt: number): void {
  const input = readDrivingInput();
  blockedFlash = Math.max(0, blockedFlash - dt);

  if (phase === 'walk') {
    const nextPos = stepKartWalk(course, drive, input, dt);
    drive = { ...drive, x: nextPos.x, y: nextPos.y };
    const near = atGrid(course, drive.x, drive.y);
    if (near !== isNearGrid) {
      isNearGrid = near;
      updateStatus();
    }
    return;
  }

  const result = stepKartDrive(course, drive, input, dt, phase === 'race');
  drive = result.state;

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
  audio?.drive(!result.moved ? 0.1 : drive.boost > 0 ? 1 : 0.6, 0.8, true);

  if (phase === 'race' && result.crossedLap) {
    if (drive.lap === KART_LAPS) {
      elapsed = computeFinishSeconds(elapsed, dt, result.finishFraction);
      phase = 'finish';
      drive = { ...drive, x: course.podium.x, y: course.podium.y };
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

  let renderedSnapshot = onlineSnapshot;
  if (room) {
    const input = readDrivingInput();
    syncOnlineInput(input);
    if (onlineSnapshot) {
      renderedSnapshot = predictor.advance(course, onlineSnapshot, room.sessionId, input, dt);
      const predictedMe = renderedSnapshot.drivers.find((driver) => driver.id === room?.sessionId);
      if (predictedMe) {
        drive = { ...drive, x: predictedMe.x, y: predictedMe.y, angle: predictedMe.angle, lift: predictedMe.lift };
        const near = atGrid(course, predictedMe.x, predictedMe.y);
        if (near !== isNearGrid) {
          isNearGrid = near;
          updateStatus();
        }
      }
    }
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
    drive,
    blockedFlash,
    countdown,
    elapsed,
    best,
    isNearGrid,
    onlineSessionId: room?.sessionId,
    snapshot: renderedSnapshot,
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

const launch = parseKartLaunchParams(window.location.search);
if (launch.embedded) {
  document.body.classList.add('embedded');
}
const initialCourse = courses.find((candidate) => candidate.id === launch.course) ?? course;
const initialDriverName = launch.name ?? readSavedDriverName();
if (initialDriverName) {
  onlineName.value = initialDriverName;
  nameForRoom = initialDriverName;
}

enterCourse(initialCourse);
if (launch.autojoin && nameForRoom.trim()) {
  void joinOnline();
}
requestAnimationFrame(frameLoop);
