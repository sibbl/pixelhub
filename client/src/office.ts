import Phaser from 'phaser';
import {
  MessageType,
  KartMessageType,
  computeAudioPeers,
  isInKartArcadeZone,
  type AudioTokenPayload,
  type ChatBroadcast,
  type ChatError,
  type CourseId,
  type KartOfficeEvent,
  type Position,
} from '@pixelhub/shared';
import type { Room } from 'colyseus.js';
import { VoiceManager } from './audio/voiceManager';
import { WorldScene } from './game/WorldScene';
import { MAP_ZOOM } from './game/mapViewport';
import { playOfficeHorn, unlockKartAudio } from './kart/kartAudio';
import { joinWorld } from './net/connection';
import { connectionRetry, requiresLogin, showLoginLink } from './net/retry';
import { playersOf } from './net/roomState';
import { setupChatPanel } from './ui/chatPanel';
import { setupKartHorn } from './ui/kartHorn';
import { setupKartOverlay, setupOfficeKartEntrance } from './ui/kartOverlay';
import { setupTouchControls } from './ui/touchControls';
import { setupVoiceControls } from './ui/voiceControls';

const NEARBY_REFRESH_MS = 300;

export async function enterOffice(playerName: string): Promise<void> {
  let room = await joinWorld(playerName);
  const office = new AbortController();
  const available = (): boolean => !office.signal.aborted && room.connection.isOpen;
  let color: string | undefined;
  const kartButton = document.querySelector<HTMLButtonElement>('#office-kart')!;
  const hornButton = document.querySelector<HTMLButtonElement>('#office-honk')!;
  const scene = new WorldScene(room, kartButton, hornButton);
  const touchControls = setupTouchControls(unlockKartAudio);
  const kartOverlay = setupKartOverlay(touchControls);
  scene.setTouchInputSource(touchControls.read);

  setupKartHorn(document.body, hornButton, () => { if (available()) room.send(KartMessageType.Honk); }, office.signal);
  kartButton.addEventListener('click', () => scene.useOfficeKart(), { signal: office.signal });
  const openTrack = (course?: CourseId, roomId?: string): void => {
    if (!available()) return;
    kartOverlay.open({ name: playerName, course, roomId, officeAvailable: available }, (open) => {
      touchControls.reset();
      scene.setInputPaused(open || !available());
      if (available()) room.send(MessageType.KartPresence, open);
    });
  };
  const enterBusiest = setupOfficeKartEntrance(openTrack, office.signal);
  let invitation: KartOfficeEvent | undefined;
  const enterPortal = (): void => {
    if (invitation) {
      openTrack(invitation.course, invitation.roomId);
      invitation = undefined;
    } else {
      enterBusiest();
    }
  };
  scene.setArcadeEntryListener(enterPortal);

  const parent = document.getElementById('game');
  if (!parent) {
    throw new Error('Missing required element #game');
  }
  const viewSize = (): { width: number; height: number } => ({
    width: Math.max(160, Math.floor(parent.clientWidth / MAP_ZOOM)),
    height: Math.max(120, Math.floor(parent.clientHeight / MAP_ZOOM)),
  });

  const initial = viewSize();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    banner: false,
    backgroundColor: '#17131d',
    pixelArt: true,
    render: { powerPreference: 'high-performance' },
    scale: {
      mode: Phaser.Scale.NONE,
      zoom: MAP_ZOOM,
      width: initial.width,
      height: initial.height,
    },
    scene,
  });

  let resizeQueued = false;
  window.addEventListener('resize', () => {
    if (resizeQueued) {
      return;
    }
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      const next = viewSize();
      game.scale.resize(next.width, next.height);
    });
  });

  const chat = setupChatPanel({
    onSend: (text) => room.send(MessageType.Chat, { text }),
  });
  chat.show();

  const notice = document.getElementById('world-connection')!;
  const retry = connectionRetry(office.signal);
  const bindVoice = setupVoice(() => available() ? room : undefined, scene, office.signal);
  async function recover(): Promise<void> {
    let next: Room;
    try {
      next = await joinWorld(playerName, room, color);
    } catch (error) {
      if (requiresLogin(error)) showLoginLink(notice);
      else retry.schedule(recover);
      return;
    }
    if (office.signal.aborted) { void next.leave(); return; }
    const newSeat = next.sessionId !== room.sessionId;
    room = next;
    bindRoom();
    scene.replaceRoom(next);
    scene.setInputPaused(kartOverlay.isOpen());
    if (kartOverlay.isOpen() && newSeat) room.send(MessageType.ToKartPortal);
    room.send(MessageType.KartPresence, kartOverlay.isOpen());
    notice.hidden = true;
    chat.setConnected(true);
  }

  function bindRoom(): void {
    const current = room;
    bindVoice(current);
    current.onStateChange.once(() => {
      const me = playersOf(current).get(current.sessionId);
      if (me && room === current) {
        color = me.color;
        retry.reset();
      }
    });
    current.onMessage(KartMessageType.Honk, (gain: number) => {
      if (!office.signal.aborted && !kartOverlay.isOpen()) playOfficeHorn(gain);
    });
    current.onMessage(KartMessageType.HonkFlash, (id: string) => {
      if (!office.signal.aborted && !kartOverlay.isOpen()) scene.flashHornFor(id);
    });
    current.onMessage(MessageType.Chat, (message: ChatBroadcast) => {
      chat.addMessage(message, message.senderId === room.sessionId);
      scene.showBubbleFor(message.senderId, message.text);
    });
    current.onMessage(MessageType.ChatError, (error: ChatError) => {
      chat.addSystem(error.reason);
    });
    current.onMessage(MessageType.KartEvent, (event: KartOfficeEvent) => {
      chat.addKartEvent(event, () => {
        if (!available() || !room.state?.players) return;
        const player = playersOf(room).get(room.sessionId);
        if (!player || office.signal.aborted || kartOverlay.isOpen()) return;
        invitation = event;
        if (isInKartArcadeZone(player)) enterPortal();
        else room.send(MessageType.ToKartPortal);
      });
    });
    current.onError((_code, message) => {
      chat.addSystem(`Connection error: ${message ?? 'unknown'}`);
    });
    current.onLeave(() => {
      if (office.signal.aborted || room !== current) return;
      invitation = undefined;
      if (!kartOverlay.isOpen()) touchControls.reset();
      scene.setInputPaused(true);
      chat.setConnected(false);
      notice.textContent = 'Reconnecting to the office…';
      notice.hidden = false;
      retry.schedule(recover);
    });
  }
  bindRoom();
  const nearby = window.setInterval(() => {
    chat.setNearby(available() ? scene.getNearbyNames() : []);
  }, NEARBY_REFRESH_MS);
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    office.abort();
    window.clearInterval(nearby);
    kartOverlay.close();
    if (room.connection.isOpen) void room.leave();
  });
}

/** Remembers the player's voice choice across page refreshes. */
const VOICE_PREF_KEY = 'pixelhub-voice';

function setupVoice(current: () => Room | undefined, scene: WorldScene, signal: AbortSignal): (room: Room) => void {
  const applySpeakingStates = (): void => {
    const speaking = new Set<string>();
    voice.getPeerStates().forEach((view, identity) => {
      if (view.speaking) {
        speaking.add(identity);
      }
    });
    const room = current();
    if (room && voice.getLocalState().speaking) {
      speaking.add(room.sessionId);
    }
    scene.applySpeaking(speaking);
  };

  const controls = setupVoiceControls({
    onToggle: () => {
      void voice.toggle();
    },
  });
  const voice = new VoiceManager({
    onStatusChanged: (status, detail) => {
      controls.setStatus(status, detail);
      if (status === 'live' || status === 'muted') {
        localStorage.setItem(VOICE_PREF_KEY, status);
      }
    },
    onPeersChanged: applySpeakingStates,
  });

  const timer = window.setInterval(() => {
    const room = current();
    if (!room?.state?.players || !voice.available) {
      return;
    }
    const players = playersOf(room);
    const localPlayer = players.get(room.sessionId);
    if (!localPlayer) {
      return;
    }
    const listener: Position = { x: localPlayer.x, y: localPlayer.y };
    const peers: Array<readonly [string, Position]> = [];
    players.forEach((player, sessionId) => {
      if (sessionId !== room.sessionId) {
        peers.push([sessionId, { x: player.x, y: player.y }] as const);
      }
    });
    voice.applyProximity(computeAudioPeers(listener, peers));
    applySpeakingStates();
  }, NEARBY_REFRESH_MS);
  signal.addEventListener('abort', () => window.clearInterval(timer), { once: true });
  return (room) => {
    room.onMessage(MessageType.AudioToken, (payload: AudioTokenPayload) => {
      voice.setCredentials(payload);
      controls.show();
      controls.setStatus('off');
      // Rejoin voice automatically when the player had it on before a refresh.
      // The mic permission dialog only reappears if the browser was told to
      // allow it one time only.
      const pref = localStorage.getItem(VOICE_PREF_KEY);
      if (pref === 'live' || pref === 'muted') {
        void voice.restore(pref);
      }
    });
    room.onLeave(() => {
      document.getElementById('voice')?.classList.add('hidden');
      void voice.disconnect();
    });
  };
}
