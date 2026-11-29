import {
  COLYSEUS_PATH,
  courses,
  type CourseId,
  type KartLobbyStatus,
} from '@pixelhub/shared';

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

export interface KartLaunchOptions {
  readonly name?: string;
  readonly course?: CourseId;
  readonly autojoin?: boolean;
  readonly embedded?: boolean;
}

export function buildKartLaunchUrl(options: KartLaunchOptions): string {
  const params = new URLSearchParams();
  const trimmedName = options.name?.trim();
  if (trimmedName) params.set('name', trimmedName);
  if (options.course) params.set('course', options.course);
  if (options.autojoin) params.set('autojoin', '1');
  if (options.embedded) params.set('embedded', '1');
  const query = params.toString();
  return query ? `/kart.html?${query}` : '/kart.html';
}

export function formatKartLobbySummary(status: KartLobbyStatus): string {
  if (status.totalPlayers <= 0 || !status.rooms.length) {
    return 'Open track · Join multiplayer';
  }
  const busiest = [...status.rooms].sort((a, b) => b.players - a.players)[0];
  const courseName =
    courses.find((course) => course.id === busiest.course)?.name ?? busiest.course;
  const activeCount = busiest.phase === 'race' ? busiest.racers : status.totalPlayers;
  const verb = busiest.phase === 'race' ? 'racing' : 'online';
  return `${activeCount} ${verb} · ${courseName}`;
}

export interface KartOverlayController {
  open(course?: CourseId): void;
  close(): void;
  setInArcadeZone(inZone: boolean): void;
  isOpen(): boolean;
}

interface KartOverlayOptions {
  readonly playerName: string;
  readonly onOpenChange: (open: boolean) => void;
}

export function setupKartOverlay({
  playerName,
  onOpenChange,
}: KartOverlayOptions): KartOverlayController {
  const overlay = document.getElementById('kart-overlay');
  const frame = document.getElementById('kart-frame') as HTMLIFrameElement | null;
  const closeButton = document.getElementById('kart-close');
  const launchButton = document.getElementById('arcade-launch');
  const liveStatus = document.getElementById('arcade-live-status');
  const zonePrompt = document.getElementById('arcade-prompt');
  const zonePlayButton = document.getElementById('arcade-prompt-play');

  let opened = false;
  let inArcadeZone = false;
  let latestActiveCourse: CourseId | undefined;

  const updatePromptVisibility = (): void => {
    if (!zonePrompt) return;
    zonePrompt.classList.toggle('hidden', !inArcadeZone || opened);
  };

  const open = (course?: CourseId): void => {
    if (!overlay || !frame) {
      window.location.assign(
        buildKartLaunchUrl({ name: playerName, course: course ?? latestActiveCourse, autojoin: true }),
      );
      return;
    }
    opened = true;
    frame.src = buildKartLaunchUrl({
      name: playerName,
      course: course ?? latestActiveCourse,
      autojoin: true,
      embedded: true,
    });
    overlay.classList.remove('hidden');
    updatePromptVisibility();
    onOpenChange(true);
  };

  const close = (): void => {
    if (!opened) return;
    opened = false;
    if (overlay) overlay.classList.add('hidden');
    if (frame) frame.src = 'about:blank';
    updatePromptVisibility();
    onOpenChange(false);
  };

  const refreshStatus = async (): Promise<void> => {
    if (!liveStatus) return;
    try {
      const response = await fetch(`${COLYSEUS_PATH}/kart/status`, { cache: 'no-store' });
      if (!response.ok) return;
      const status = (await response.json()) as KartLobbyStatus;
      liveStatus.textContent = formatKartLobbySummary(status);
      const busiest = [...status.rooms].sort((a, b) => b.players - a.players)[0];
      latestActiveCourse = busiest?.players ? busiest.course : undefined;
    } catch {
      /* Status indicator is best-effort. */
    }
  };

  launchButton?.addEventListener('click', () => open());
  zonePlayButton?.addEventListener('click', () => open());
  closeButton?.addEventListener('click', () => close());

  window.addEventListener('keydown', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
    if (event.key === 'Escape' && opened) {
      event.preventDefault();
      close();
    } else if ((event.key === 'e' || event.key === 'E') && inArcadeZone && !opened && !event.repeat) {
      event.preventDefault();
      open();
    }
  });

  void refreshStatus();
  window.setInterval(() => {
    if (!opened) void refreshStatus();
  }, STATUS_POLL_MS);

  return {
    open,
    close,
    setInArcadeZone(inZone: boolean): void {
      inArcadeZone = inZone;
      updatePromptVisibility();
    },
    isOpen: () => opened,
  };
}
