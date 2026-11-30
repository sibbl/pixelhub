import {
  COLYSEUS_PATH,
  courses,
  type CourseId,
  type KartLobbyStatus,
} from '@pixelhub/shared';
import type { TouchControls } from './touchControls';

const DRIVER_NAME_KEY = 'pixelhub.driverName';
const STATUS_POLL_MS = 5000;

export function readSavedDriverName(): string {
  try {
    return localStorage.getItem(DRIVER_NAME_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveDriverName(name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  try {
    localStorage.setItem(DRIVER_NAME_KEY, trimmed);
  } catch {
    /* Storage may be unavailable. */
  }
}

export function formatKartLobbySummary(status: KartLobbyStatus): string {
  if (status.totalPlayers <= 0 || !status.rooms.length) {
    return 'Open track · Race or watch';
  }
  const busiest = [...status.rooms].sort((a, b) => b.players - a.players)[0];
  const courseName =
    courses.find((course) => course.id === busiest.course)?.name ?? busiest.course;
  const activeCount = busiest.phase === 'race' ? busiest.racers : status.totalPlayers;
  const verb = busiest.phase === 'race' ? 'racing' : 'online';
  return `${activeCount} ${verb} · ${courseName}`;
}

export interface KartLaunch {
  readonly name: string;
  readonly course?: CourseId;
  readonly roomId?: string;
  readonly officeAvailable?: () => boolean;
}

export interface KartOverlayController {
  open(launch: KartLaunch, onOpenChange?: (open: boolean) => void): void;
  close(): void;
  isOpen(): boolean;
}

export function isMapTarget(viewport: HTMLElement, target: EventTarget | null): boolean {
  return target === document.body || target === viewport.parentElement || (target instanceof Node && viewport.contains(target));
}

export function setupKartOverlay(touch: TouchControls): KartOverlayController {
  const viewport = document.getElementById('kart-overlay')!;
  const canvas = viewport.querySelector<HTMLCanvasElement>('#track')!;
  const menu = viewport.querySelector<HTMLDetailsElement>('#kart-menu')!;
  const connection = viewport.querySelector<HTMLElement>('#kart-connection')!;
  const status = connection.querySelector<HTMLElement>('#status')!;
  let active: AbortController | undefined;
  let dispose: (() => void) | undefined;
  let notify: ((open: boolean) => void) | undefined;

  const close = (): void => {
    if (!active) return;
    active.abort();
    active = undefined;
    dispose?.();
    dispose = undefined;
    menu.open = false;
    viewport.hidden = true;
    document.body.classList.remove('embedded');
    notify?.(false);
    notify = undefined;
    document.getElementById('game')?.focus({ preventScroll: true });
  };
  viewport.querySelector('#kart-close')!.addEventListener('click', close);

  return {
    open(launch, onOpenChange) {
      if (active) return;
      const session = new AbortController();
      active = session;
      notify = onOpenChange;
      document.body.classList.add('embedded');
      viewport.hidden = false;
      connection.hidden = false;
      status.textContent = 'Loading track…';
      canvas.focus({ preventScroll: true });
      notify?.(true);
      const { signal } = session;
      window.addEventListener('pagehide', close, { signal });
      const dismissMenu = (event: Event): void => {
        if (menu.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
      };
      document.addEventListener('pointerdown', dismissMenu, { signal });
      // Safari can focus the map between pointerup and click on a menu button.
      document.addEventListener('keyup', (event) => {
        if (event.key === 'Tab') dismissMenu(event);
      }, { signal });
      document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || !(event.target instanceof Element) ||
            event.target.closest('dialog[open]') || !isMapTarget(viewport, event.target)) return;
        event.preventDefault();
        if (event.repeat) return;
        if (menu.open) {
          menu.open = false;
          canvas.focus({ preventScroll: true });
        } else close();
      }, { signal });
      void import('../kart/main').then(({ startKartSession }) => {
        if (active === session) dispose = startKartSession(viewport, launch, close, touch);
      }).catch(() => {
        if (active === session) status.textContent = 'Could not load the track. Return to the office and try again.';
      });
    },
    close,
    isOpen: () => Boolean(active),
  };
}

/** Selects the busiest circuit when someone steps onto the office mat. */
export function setupOfficeKartEntrance(
  open: (course?: CourseId) => void,
  signal: AbortSignal,
): () => void {
  const liveStatus = document.getElementById('arcade-live-status')!;
  let activeCourse: CourseId | undefined;
  const enter = (): void => open(activeCourse);

  const refresh = async (): Promise<void> => {
    try {
      const response = await fetch(`${COLYSEUS_PATH}/kart/status`, { cache: 'no-store', signal });
      if (!response.ok || signal.aborted) return;
      const status: KartLobbyStatus = await response.json();
      liveStatus.textContent = formatKartLobbySummary(status);
      const busiest = [...status.rooms].sort((a, b) => b.players - a.players)[0];
      activeCourse = busiest?.players ? busiest.course : undefined;
    } catch {
      /* The entrance works without a lobby summary. */
    }
  };
  void refresh();
  const timer = window.setInterval(refresh, STATUS_POLL_MS);
  signal.addEventListener('abort', () => window.clearInterval(timer), { once: true });
  return enter;
}
