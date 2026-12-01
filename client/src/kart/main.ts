import {
  IDLE_INPUT, KartMessageType, atGrid, atOfficeExit, courses, inputsEqual, trackStationAt,
  type Course, type KartBoards, type KartSnapshot, type MovementInput, type Period, type TrackStation,
} from '@pixelhub/shared';
import type { Room } from 'colyseus.js';
import { connectionRetry, showLoginLink } from '../net/retry';
import { isMapTarget, saveDriverName, type KartLaunch } from '../ui/kartOverlay';
import type { TouchControls } from '../ui/touchControls';
import { fitMapViewport, followMapPoint } from '../game/mapViewport';
import { setupKartHorn } from '../ui/kartHorn';
import { courseMap } from './courseArt';
import { navigateChoices, showCourseChoices } from './coursePicker';
import { GhostRecorder, ghostAt, readGhost, saveGhost } from './ghost';
import { KartTrails } from './trails';
import { createKartAudio, type KartAudio } from './kartAudio';
import {
  KartOnlinePredictor, connectKartRoom, deriveOnlineHudState, type LocalKartPhase, type RemoteKartState,
} from './onlineClient';
import { paintKartFrame } from './renderer';
import { setupRaceHud } from './raceHud';
import { HORN_FLASH_MS } from './hornFlash';
import { appendLocalScore, readBestTime, readLocalScores, renderScoreboard, saveBestTime } from './storage';

export function startKartSession(root: HTMLElement, launch: KartLaunch, onExit: () => void, touch: TouchControls): () => void {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const retry = connectionRetry(signal);
  const canvas = root.querySelector<HTMLCanvasElement>('#track')!;
  const ctx = canvas.getContext('2d')!;
  const raceButton = root.querySelector<HTMLButtonElement>('#race')!;
  const raceLabel = raceButton.querySelector('span')!;
  const menu = root.querySelector<HTMLDetailsElement>('#kart-menu')!;
  const watchButton = root.querySelector<HTMLButtonElement>('#watch-heat')!;
  const raceHud = setupRaceHud(root);
  const panels = {
    grid: root.querySelector<HTMLDialogElement>('#grid-lobby')!,
    scores: root.querySelector<HTMLDialogElement>('#kart-board')!,
    tracks: root.querySelector<HTMLDialogElement>('#track-picker')!,
  };
  const roster = root.querySelector<HTMLUListElement>('#grid-drivers')!;
  const startButton = root.querySelector<HTMLButtonElement>('#start-heat')!;
  const leaveGrid = root.querySelector<HTMLButtonElement>('#leave-grid')!;
  const dismountButton = root.querySelector<HTMLButtonElement>('#dismount')!;
  const hornButton = root.querySelector<HTMLButtonElement>('#track-honk')!;
  const muteButton = root.querySelector<HTMLButtonElement>('#mute')!;
  const reconnect = root.querySelector<HTMLButtonElement>('#online-connect')!;
  const connection = root.querySelector<HTMLElement>('#kart-connection')!;
  const statusText = root.querySelector<HTMLElement>('#status')!;
  const picker = root.querySelector<HTMLElement>('#courses')!;
  const scoreboard = {
    list: root.querySelector<HTMLOListElement>('#scores')!,
    empty: root.querySelector<HTMLElement>('#board-empty')!,
    heading: root.querySelector<HTMLElement>('#board-course')!,
  };
  const periodButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-period]')];
  const boardSource = root.querySelector<HTMLSelectElement>('#board-source')!;
  let course = courses.find((option) => option.id === launch.course) ?? courses[0];
  let trackLayer = courseMap(course);
  const resizeView = (): void => {
    const view = fitMapViewport({ width: root.clientWidth, height: root.clientHeight }, trackLayer);
    if (canvas.width !== view.width || canvas.height !== view.height) {
      canvas.width = view.width;
      canvas.height = view.height;
    }
    ctx.imageSmoothingEnabled = false;
  };
  let resizePending = true;
  // Resizing clears the canvas. Apply the new size in the same frame that repaints it.
  const observer = new ResizeObserver(() => { resizePending = true; });
  observer.observe(root);

  const trails = new KartTrails();
  const honks = new Map<string, number>();
  const predictor = new KartOnlinePredictor();
  const keys = new Set<string>();
  let period: Period = 'week';
  let room: Room<RemoteKartState> | undefined;
  let snapshot: KartSnapshot | undefined;
  let serverScores: KartBoards | undefined;
  let localScores = readLocalScores(course);
  let generation = 0;
  let lastInput = IDLE_INPUT;
  let ghost = readGhost(course.id, launch.name);
  let recorder: GhostRecorder | undefined;
  let audio: KartAudio | undefined;
  let muted = false;
  let phase: LocalKartPhase = 'walk';
  let hud: ReturnType<typeof deriveOnlineHudState>;
  let panel: keyof typeof panels | undefined;
  let station: TrackStation | undefined;
  let watchedDriver: string | undefined;
  let rosterKey = '';
  let frameId = 0;
  let frameAt = performance.now();
  let celebrationAt: number | undefined;

  function ensureAudio(): void {
    try {
      audio ??= createKartAudio();
      audio.mute(muted);
      void audio.resume().catch(() => {});
    } catch { /* Audio is optional. */ }
  }

  function readInput(): MovementInput {
    if (panel || menu.open) return IDLE_INPUT;
    const stick = touch.read();
    return {
      left: stick.left || keys.has('ArrowLeft') || keys.has('a'),
      right: stick.right || keys.has('ArrowRight') || keys.has('d'),
      up: stick.up || keys.has('ArrowUp') || keys.has('w'),
      down: stick.down || keys.has('ArrowDown') || keys.has('s'),
    };
  }

  function sendInput(input: MovementInput): void {
    if (!room || !snapshot || inputsEqual(input, lastInput)) return;
    room.send(KartMessageType.Input, input);
    lastInput = input;
  }

  function clearInput(): void {
    keys.clear();
    touch.reset();
    sendInput(IDLE_INPUT);
  }

  function closePanel(): void {
    if (!panel) return;
    panels[panel].close();
    panel = undefined;
    canvas.focus({ preventScroll: true });
  }

  function openPanel(which: keyof typeof panels): void {
    if (panel === which) return;
    closePanel();
    menu.open = false;
    clearInput();
    panel = which;
    panels[which].showModal();
    if (which === 'scores') room?.send(KartMessageType.Leaderboard);
    if (which === 'tracks') showCourseChoices(picker, course, (choice) => {
      if (choice === course) closePanel();
      else void enterCourse(choice);
    });
  }

  function renderScores(): void {
    boardSource.hidden = !room;
    renderScoreboard(scoreboard, course, period, localScores, Boolean(room) && boardSource.value === 'server', serverScores);
  }

  function reset(message: string): void {
    celebrationAt = undefined;
    snapshot = undefined;
    hud = undefined;
    recorder = undefined;
    serverScores = undefined;
    lastInput = IDLE_INPUT;
    phase = 'walk';
    closePanel();
    menu.open = false;
    watchedDriver = undefined;
    watchButton.hidden = true;
    station = undefined;
    rosterKey = '';
    clearInput();
    trails.clear();
    honks.clear();
    predictor.reset();
    audio?.drive(0, 0, false);
    raceButton.hidden = true;
    dismountButton.hidden = true;
    hornButton.hidden = true;
    statusText.textContent = message;
    connection.hidden = !message;
    raceHud.reset();
    renderScores();
  }

  function applySnapshot(next: KartSnapshot): void {
    if (!room) return;
    const id = room.sessionId;
    const me = next.drivers.find((p) => p.id === id);
    if (!me) return;
    if (atOfficeExit(course, me)) { onExit(); return; }
    if (!snapshot) retry.reset();
    const previous = snapshot;
    const previousMe = previous?.drivers.find((p) => p.id === id);
    snapshot = next;
    if (previousMe?.mounted && me.finished && !me.mounted) clearInput();
    predictor.reconcile(next, room.sessionId);
    const near = atGrid(course, me.x, me.y);
    hud = deriveOnlineHudState(next, me.id, near)!;
    phase = hud.phase;
    if (!connection.hidden) {
      connection.hidden = true;
      statusText.textContent = '';
    }
    raceHud.update(next, me);
    if (previous?.phase !== next.phase) {
      trails.clear();
      if (next.phase === 'race') {
        audio?.cue('go');
        recorder = next.heatSize === 1 && me.mounted ? new GhostRecorder(previousMe ?? me) : undefined;
      }
      celebrationAt = undefined;
      if (previous?.phase === 'race' && next.phase === 'podium' && next.podium.length) {
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) celebrationAt = performance.now();
        audio?.cue('finish');
      }
    }
    if (next.phase === 'race' && me.mounted) recorder?.record(next.elapsed, me);
    if (next.phase === 'podium' && recorder) {
      const finish = next.podium.find((p) => p.id === me.id);
      if (finish && next.heatSize === 1) {
        if (!ghost || finish.seconds < ghost.seconds) {
          ghost = saveGhost(course.id, launch.name, recorder.finish(finish.seconds, {
            x: finish.x, y: finish.y, angle: previousMe?.angle ?? 0, lift: 0,
          }));
        }
        localScores = appendLocalScore(course, localScores, finish.seconds);
        const browserBest = readBestTime(course);
        if (!browserBest || finish.seconds < browserBest) saveBestTime(course, finish.seconds);
        renderScores();
      }
      recorder = undefined;
    }
    if (!me.mounted) recorder = undefined;
    if (next.phase === 'countdown' && next.countdown <= 3 && next.countdown !== previous?.countdown) audio?.cue('tick');
    if (me.boost > 0 && !previousMe?.boost) audio?.cue('boost');
    const moving = !inputsEqual(IDLE_INPUT, readInput()) && phase === 'race';
    audio?.drive(moving ? (me.boost ? 1 : 0.6) : 0, moving ? 0.8 : 0, me.mounted && !me.finished);

    station = !me.mounted ? trackStationAt(course, me) : undefined;
    if (me.mounted && next.canStart) {
      const drivers = next.drivers.filter((driver) => driver.mounted);
      const key = JSON.stringify(drivers.map((driver) => [driver.id, driver.name]));
      if (key !== rosterKey) {
        rosterKey = key;
        roster.replaceChildren(...drivers.map((driver) => {
          const item = document.createElement('li');
          item.textContent = driver.name;
          return item;
        }));
      }
      openPanel('grid');
    } else if (panel && panel !== station) closePanel();
    const racers = next.drivers.filter((driver) => driver.mounted && !driver.finished);
    watchButton.hidden = me.mounted || next.phase !== 'race' || !racers.length;
    if (watchButton.hidden) watchedDriver = undefined;
    else if (watchedDriver && !racers.some((driver) => driver.id === watchedDriver)) watchedDriver = racers[0].id;
    watchButton.textContent = watchedDriver ? 'Back to my avatar' : 'Watch race';
    raceButton.hidden = Boolean(watchedDriver) || (!hud.action && !station);
    const caption = station === 'scores' ? 'High Scores' : station === 'tracks' ? 'Switch track' : hud.buttonLabel;
    if (raceLabel.textContent !== caption) raceLabel.textContent = caption;
    dismountButton.hidden = !me.mounted;
    hornButton.hidden = !me.mounted;
    dismountButton.textContent = next.phase === 'countdown' ? 'Watch instead' : 'Leave kart';
  }

  function enterCourse(next: Course, roomId?: string): void {
    ++generation;
    retry.reset();
    const previous = room;
    room = undefined;
    if (previous) void previous.leave();
    course = next;
    localScores = readLocalScores(course);
    ghost = readGhost(course.id, launch.name);
    reset('Connecting to the track…');
    reconnect.hidden = true;
    trackLayer = courseMap(course);
    canvas.setAttribute('aria-label', course.name + ' racetrack');
    root.querySelector('#kart-title')!.textContent = course.name;
    void connect(roomId ? { roomId, invitation: true } : undefined);
  }

  async function connect(target?: { roomId: string; invitation: boolean }): Promise<void> {
    if (launch.officeAvailable && !launch.officeAvailable()) {
      reset('Reconnecting to the track…');
      retry.schedule(() => void connect(target));
      return;
    }
    const attempt = ++generation;
    let earlySnapshot: KartSnapshot | undefined;
    let closed = false;
    const result = await connectKartRoom(course.id, launch.name, {
      onSnapshot: (state) => {
        if (attempt !== generation) return;
        if (room) applySnapshot(state);
        else earlySnapshot = state;
      },
      onLeaderboard: (boards) => {
        if (attempt !== generation) return;
        serverScores = boards;
        renderScores();
      },
      onHonk: (gain) => {
        if (attempt === generation && !closed && !muted) audio?.honk(gain);
      },
      onHonkFlash: (id) => {
        if (attempt === generation && !closed) honks.set(id, performance.now());
      },
      onLeave: () => {
        closed = true;
        if (attempt !== generation) return;
        const roomId = room?.roomId ?? target?.roomId;
        room = undefined;
        reset('Reconnecting to the track…');
        retry.schedule(() => void connect(roomId ? { roomId, invitation: false } : undefined));
      },
    }, target);
    if (attempt !== generation) {
      if (result.ok && !closed) void result.room.leave();
      return;
    }
    if (!result.ok) {
      reset(result.message);
      if (result.recovery === 'retry') retry.schedule(() => void connect(target));
      if (result.recovery === 'login') showLoginLink(statusText);
      if (result.recovery === 'choose') {
        reconnect.textContent = 'Find open grid';
        reconnect.hidden = false;
      }
      return;
    }
    if (closed) return;
    room = result.room;
    saveDriverName(launch.name);
    if (earlySnapshot) applySnapshot(earlySnapshot);
    renderScores();
    if (!panel && !menu.open && isMapTarget(root, document.activeElement)) {
      canvas.focus({ preventScroll: true });
    }
  }

  function frameLoop(now: number): void {
    if (resizePending) {
      resizeView();
      resizePending = false;
    }
    const dt = Math.min(0.035, (now - frameAt) / 1000);
    frameAt = now;
    const input = readInput();
    sendInput(input);
    const rendered = room && snapshot ? predictor.advance(course, snapshot, room.sessionId, input, dt) : undefined;
    const me = rendered?.drivers.find((p) => p.id === room?.sessionId);
    if (watchedDriver && !inputsEqual(input, IDLE_INPUT)) watchedDriver = undefined;
    const focus = (watchedDriver && rendered?.drivers.find((p) => p.id === watchedDriver)) || me || course.approach[0];
    const camera = followMapPoint(canvas, trackLayer, focus);
    ctx.setTransform(1, 0, 0, 1, -camera.x, -camera.y);
    for (const [id, at] of honks) if (now - at >= HORN_FLASH_MS) honks.delete(id);
    paintKartFrame(ctx, {
      course, trackLayer, trails, frameAt, honks, celebrationAt,
      ghost: ghost && phase === 'race' && snapshot?.heatSize === 1 ? ghostAt(ghost, snapshot.elapsed) : undefined,
      onlineSessionId: room?.sessionId, snapshot: rendered,
    });
    if (!raceButton.hidden && me) {
      raceButton.style.left = (me.x - camera.x) / canvas.width * 100 + '%';
      raceButton.style.top = (me.y - camera.y - 14) / canvas.height * 100 + '%';
    }
    frameId = requestAnimationFrame(frameLoop);
  }

  for (const button of periodButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.period === period));
    button.addEventListener('click', () => {
      period = button.dataset.period as Period;
      for (const option of periodButtons) option.setAttribute('aria-pressed', String(option === button));
      room?.send(KartMessageType.Leaderboard);
      renderScores();
    }, { signal });
  }
  boardSource.value = 'server';
  boardSource.addEventListener('change', renderScores, { signal });

  picker.addEventListener('keydown', navigateChoices, { signal });
  root.querySelector<HTMLElement>('#periods')!.addEventListener('keydown', navigateChoices, { signal });
  reconnect.addEventListener('click', () => { void enterCourse(course); }, { signal });
  menu.addEventListener('toggle', () => { if (menu.open) clearInput(); }, { signal });
  watchButton.addEventListener('click', () => {
    watchedDriver = watchedDriver ? undefined : snapshot?.drivers.find((driver) => driver.mounted && !driver.finished)?.id;
    menu.open = false;
    canvas.focus({ preventScroll: true });
  }, { signal });

  function act(): void {
    if (!room || panel || menu.open || watchedDriver) return;
    ensureAudio();
    if (station) { openPanel(station); return; }
    if (!hud?.action) return;
    room.send(hud.action);
    canvas.focus({ preventScroll: true });
  }
  const steering = new Set(['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || menu.open ||
        !isMapTarget(root, event.target)) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (panel) {
      if (key === 'Enter' && event.repeat) event.preventDefault();
      else if (panel === 'grid' && key === 'Enter' && event.target !== leaveGrid) {
        event.preventDefault();
        startButton.click();
      }
      return;
    }
    if (steering.has(key)) {
      event.preventDefault();
      if (phase !== 'walk' && !keys.has(key) && !event.repeat) ensureAudio();
      if (!event.repeat || keys.has(key)) keys.add(key);
    } else if ((key === 'x' || (key === 'Enter' && !station && event.target === canvas)) && !event.repeat) {
      event.preventDefault();
      if (key === 'x' && !dismountButton.hidden) dismountButton.click();
      else act();
    }
  }, { signal });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
  }, { signal });
  window.addEventListener('blur', clearInput, { signal });
  document.addEventListener('focusin', (event) => {
    if (!isMapTarget(root, event.target)) clearInput();
  }, { signal });
  raceButton.addEventListener('click', act, { signal });
  setupKartHorn(document.body, hornButton, () => { if (!panel) room?.send(KartMessageType.Honk); }, signal);
  startButton.addEventListener('click', () => {
    if (panel === 'grid' && snapshot?.canStart) {
      ensureAudio();
      room?.send(KartMessageType.Start);
    }
  }, { signal });
  leaveGrid.addEventListener('click', () => room?.send(KartMessageType.Dismount), { signal });
  for (const dialog of Object.values(panels)) {
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (panel === 'grid') room?.send(KartMessageType.Dismount);
      else closePanel();
    }, { signal });
    dialog.querySelector('[data-close-panel]')?.addEventListener('click', closePanel, { signal });
  }
  dismountButton.addEventListener('click', () => {
    clearInput();
    menu.open = false;
    room?.send(KartMessageType.Dismount);
    canvas.focus({ preventScroll: true });
  }, { signal });
  muteButton.addEventListener('click', () => {
    muted = !muted;
    ensureAudio();
    muteButton.setAttribute('aria-pressed', String(muted));
    muteButton.textContent = muted ? 'Unmute sound' : 'Mute sound';
  }, { signal });

  muteButton.setAttribute('aria-pressed', 'false');
  muteButton.textContent = 'Mute sound';
  reconnect.textContent = 'Reconnect';
  ensureAudio();
  void enterCourse(course, launch.roomId);
  frameId = requestAnimationFrame(frameLoop);
  return () => {
    ++generation;
    lifetime.abort();
    observer.disconnect();
    picker.replaceChildren();
    cancelAnimationFrame(frameId);
    sendInput(IDLE_INPUT);
    const previous = room;
    room = undefined;
    reset('');
    reconnect.hidden = true;
    if (previous) void previous.leave();
    audio?.dispose();
  };
}
