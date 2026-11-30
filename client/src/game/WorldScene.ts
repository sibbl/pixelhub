import Phaser from 'phaser';
import {
  IDLE_INPUT,
  KART_ARCADE_ZONE,
  KART_PICKUP_RADIUS,
  OFFICE_KART_BAYS,
  MessageType,
  PROXIMITY_RADIUS,
  TILE_SIZE,
  createWorldMap,
  inputsEqual,
  isInKartArcadeZone,
  isWithinProximity,
  officeKartObstacles,
  stepPlayer,
  type MovementInput,
  type Position,
} from '@pixelhub/shared';
import type { Room } from 'colyseus.js';
import { parkedOf, playersOf, type RemotePlayerState } from '../net/roomState';
import { PlayerSprite } from './PlayerSprite';
import { TEXTURE_WORLD, createAvatarTextures, createWorldTexture, officeKartTexture } from './textures';

interface TrackedPlayer {
  readonly state: RemotePlayerState;
  readonly sprite: PlayerSprite;
  target: Position;
  readonly isLocal: boolean;
}

export class WorldScene extends Phaser.Scene {
  private room: Room;
  private ready = false;
  private readonly map = createWorldMap();
  private readonly players = new Map<string, TrackedPlayer>();
  private readonly parkedSprites = new Map<string, Phaser.GameObjects.Image>();
  private pickup: number | undefined;
  private keys: Record<string, Phaser.Input.Keyboard.Key> = {};
  private lastSent: MovementInput = IDLE_INPUT;
  private predicted: Position | null = null;
  private touchInput: (() => MovementInput) | null = null;
  private inputPaused = false;
  private inArcadeZone = false;
  private onArcadeEntry: (() => void) | null = null;

  constructor(room: Room, private readonly kartButton: HTMLButtonElement, private readonly hornButton: HTMLButtonElement) {
    super('world');
    this.room = room;
  }

  /** Wires an on-screen joystick (or any external source) into movement input. */
  setTouchInputSource(source: () => MovementInput): void {
    this.touchInput = source;
  }

  /** Pauses world movement input (for example while the in-app Grand Prix overlay is open). */
  setInputPaused(paused: boolean): void {
    this.inputPaused = paused;
    if (paused) this.kartButton.hidden = this.hornButton.hidden = true;
    if (!paused) {
      const local = this.players.get(this.room.sessionId);
      this.inArcadeZone = Boolean(local && isInKartArcadeZone(local.target));
    }
    if (this.input?.keyboard) {
      this.input.keyboard.resetKeys();
      this.input.keyboard.enabled = !paused;
    }
    if (paused && !inputsEqual(IDLE_INPUT, this.lastSent)) {
      if (this.room.connection.isOpen) this.room.send(MessageType.Input, IDLE_INPUT);
      this.lastSent = IDLE_INPUT;
    }
  }

  setArcadeEntryListener(listener: () => void): void {
    this.onArcadeEntry = listener;
  }

  create(): void {
    createWorldTexture(this, this.map);
    createAvatarTextures(this);
    this.add.image(0, 0, TEXTURE_WORLD).setOrigin(0, 0);
    const middleBay = OFFICE_KART_BAYS[1];
    this.add.text(middleBay.x, middleBay.y - 24, 'PARKING', {
      fontFamily: 'ui-monospace, monospace', fontSize: '9px', fontStyle: 'bold',
      color: '#ffe2a3', backgroundColor: '#302c35', padding: { x: 4, y: 2 },
    }).setOrigin(0.5).setDepth(5);

    const arcadeCenterX = (KART_ARCADE_ZONE.x + KART_ARCADE_ZONE.w / 2) * TILE_SIZE;
    const arcadeTopY = KART_ARCADE_ZONE.y * TILE_SIZE - 9;
    this.add
      .text(arcadeCenterX, arcadeTopY, 'GRAND PRIX', {
        fontFamily: 'ui-monospace, monospace',
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#dfff78',
        backgroundColor: '#182431',
        padding: { x: 4, y: 2 },
      })
      .setOrigin(0.5, 0.5)
      .setDepth(5);

    const worldW = this.map.width * TILE_SIZE;
    const worldH = this.map.height * TILE_SIZE;
    this.cameras.main.setBounds(0, 0, worldW, worldH);
    this.cameras.main.setBackgroundColor('#17131d');
    this.cameras.main.setRoundPixels(true);

    const keyboard = this.input.keyboard;
    if (keyboard) {
      // Keep browser defaults (e.g. arrows inside the chat input) working.
      keyboard.disableGlobalCapture();
      keyboard.on('keydown-X', (event: KeyboardEvent) => {
        if (!event.repeat && !(document.activeElement instanceof HTMLInputElement)) this.useOfficeKart();
      });
      this.keys = keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT') as Record<
        string,
        Phaser.Input.Keyboard.Key
      >;
    }

    this.ready = true;
    this.bindPlayers(this.room);
  }

  replaceRoom(room: Room): void {
    this.room = room;
    this.predicted = null;
    this.lastSent = IDLE_INPUT;
    this.pickup = undefined;
    if (!this.ready) return;
    this.cameras.main.stopFollow();
    this.players.forEach(({ sprite }) => sprite.destroy());
    this.players.clear();
    this.parkedSprites.forEach((sprite) => sprite.destroy());
    this.parkedSprites.clear();
    this.bindPlayers(room);
  }

  private bindPlayers(room: Room): void {
    if (this.room !== room || !room.connection.isOpen) return;
    if (!room.state?.players) {
      room.onStateChange.once(() => this.bindPlayers(room));
      return;
    }
    const players = playersOf(room);
    players.onAdd((player, sessionId) => this.addPlayer(player, sessionId));
    players.onRemove((_player, sessionId) => this.removePlayer(sessionId));
  }

  update(time: number, dtMs: number): void {
    if (!this.room.connection.isOpen || !this.room.state?.parked) return;
    this.updateParkedKarts();
    const input = this.readInput();
    if (!inputsEqual(input, this.lastSent)) {
      this.room.send(MessageType.Input, input);
      this.lastSent = input;
    }

    const localMoving = input.up || input.down || input.left || input.right;
    const smoothing = 1 - Math.exp(-dtMs * 0.012);
    this.players.forEach((tracked) => {
      tracked.sprite.setKart(tracked.state.kartId, tracked.state.kartAngle);
      if (tracked.isLocal) {
        this.updateLocal(tracked, input, dtMs);
        tracked.sprite.updateWalk(time, localMoving);
      } else {
        const distX = tracked.target.x - tracked.sprite.x;
        const distY = tracked.target.y - tracked.sprite.y;
        const moving = distX * distX + distY * distY > 1;
        const x = Phaser.Math.Linear(tracked.sprite.x, tracked.target.x, smoothing);
        const y = Phaser.Math.Linear(tracked.sprite.y, tracked.target.y, smoothing);
        tracked.sprite.setPosition(x, y);
        tracked.sprite.updateWalk(time, moving);
      }
    });
  }

  useOfficeKart(): void {
    const me = this.players.get(this.room.sessionId)?.state;
    if (!me || this.inputPaused || me.inGrandPrix || this.kartButton.disabled) return;
    if (me.kartId) this.room.send(MessageType.ParkKart, me.kartId);
    else if (this.pickup !== undefined) this.room.send(MessageType.TakeKart, this.pickup);
  }

  private updateParkedKarts(): void {
    const parked = parkedOf(this.room);
    const me = this.players.get(this.room.sessionId)?.state;
    let nearest = KART_PICKUP_RADIUS;
    this.pickup = undefined;
    parked.forEach((kart, key) => {
      let sprite = this.parkedSprites.get(key);
      if (!sprite) {
        sprite = this.add.image(kart.x, kart.y, officeKartTexture(this, kart.id));
        this.parkedSprites.set(key, sprite);
      }
      sprite.setPosition(kart.x, kart.y).setRotation(kart.angle).setDepth(kart.y - 1);
      if (!me) return;
      const distance = Math.hypot(me.x - kart.x, me.y - kart.y);
      if (distance <= nearest) {
        nearest = distance;
        this.pickup = kart.id;
      }
    });
    for (const [key, sprite] of this.parkedSprites) {
      if (!parked.has(key)) {
        sprite.destroy();
        this.parkedSprites.delete(key);
      }
    }
    if (me && this.pickup === undefined && OFFICE_KART_BAYS.some((bay) => Math.hypot(bay.x - me.x, bay.y - me.y) <= KART_PICKUP_RADIUS)) {
      this.pickup = 0;
    }
    this.kartButton.hidden = !me || this.inputPaused || (!me.kartId && this.pickup === undefined);
    this.hornButton.hidden = this.inputPaused || !me?.kartId || me.inGrandPrix;
    this.kartButton.disabled = !me?.kartId && this.pickup === 0 && !this.room.state.canDeliverKart;
    const caption = me?.kartId ? 'Park kart #' + me.kartId
      : this.pickup ? 'Drive kart #' + this.pickup
      : this.kartButton.disabled ? 'Waiting for a kart' : 'Call a kart';
    if (this.kartButton.textContent !== caption) this.kartButton.textContent = caption;
  }

  /** Names of other players within chat proximity of the local player. */
  getNearbyNames(): readonly string[] {
    const local = this.players.get(this.room.sessionId);
    if (!local) {
      return [];
    }
    const names: string[] = [];
    playersOf(this.room).forEach((player, sessionId) => {
      if (sessionId === this.room.sessionId || player.inGrandPrix) {
        return;
      }
      if (isWithinProximity(local.target, { x: player.x, y: player.y }, PROXIMITY_RADIUS)) {
        names.push(player.name);
      }
    });
    return names;
  }

  showBubbleFor(sessionId: string, text: string): void {
    this.players.get(sessionId)?.sprite.showBubble(text);
  }

  flashHornFor(sessionId: string): void {
    this.players.get(sessionId)?.sprite.flashHorn();
  }

  /** Applies voice speaking indicators; keys are sessionIds (identities). */
  applySpeaking(speaking: ReadonlySet<string>): void {
    this.players.forEach((tracked, sessionId) => {
      tracked.sprite.setSpeaking(speaking.has(sessionId));
    });
  }

  private updateLocal(tracked: TrackedPlayer, input: MovementInput, dtMs: number): void {
    const current = this.predicted ?? tracked.target;
    const obstacles = officeKartObstacles(tracked.state.kartId, playersOf(this.room).values(), parkedOf(this.room).values());
    const stepped = stepPlayer(this.map, current, input, dtMs, tracked.state.kartId > 0, obstacles);
    // Gentle server correction keeps prediction honest without rubber-banding.
    const correction = 1 - Math.exp(-dtMs * 0.004);
    this.predicted = {
      x: Phaser.Math.Linear(stepped.x, tracked.target.x, correction),
      y: Phaser.Math.Linear(stepped.y, tracked.target.y, correction),
    };
    tracked.sprite.setPosition(this.predicted.x, this.predicted.y);
    if (this.inputPaused) return;
    // Use the settled office position so returning to the mat cannot re-trigger entry.
    const nextInArcade = isInKartArcadeZone(tracked.target);
    if (nextInArcade !== this.inArcadeZone) {
      this.inArcadeZone = nextInArcade;
      if (nextInArcade) this.onArcadeEntry?.();
    }
  }

  private addPlayer(player: RemotePlayerState, sessionId: string): void {
    const isLocal = sessionId === this.room.sessionId;
    const sprite = new PlayerSprite(this, player.x, player.y, player.name, player.color);
    sprite.container.setVisible(!player.inGrandPrix);
    player.listen('inGrandPrix', (away) => sprite.container.setVisible(!away));
    const tracked: TrackedPlayer = { sprite, state: player, target: { x: player.x, y: player.y }, isLocal };
    this.players.set(sessionId, tracked);

    player.listen('x', (x) => {
      tracked.target = { ...tracked.target, x };
    });
    player.listen('y', (y) => {
      tracked.target = { ...tracked.target, y };
    });

    if (isLocal) {
      this.inArcadeZone = isInKartArcadeZone(player);
      this.predicted = { x: player.x, y: player.y };
      this.cameras.main.startFollow(sprite.container, true, 0.12, 0.12);
    }
  }

  private removePlayer(sessionId: string): void {
    const tracked = this.players.get(sessionId);
    this.players.delete(sessionId);
    tracked?.sprite.fadeOut(() => tracked.sprite.destroy());
  }

  private readInput(): MovementInput {
    if (this.inputPaused) {
      return IDLE_INPUT;
    }
    const active = document.activeElement;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
      return IDLE_INPUT;
    }
    const k = this.keys;
    const down = (name: string): boolean => k[name]?.isDown === true;
    const touch = this.touchInput?.() ?? IDLE_INPUT;
    return {
      up: down('W') || down('UP') || touch.up,
      down: down('S') || down('DOWN') || touch.down,
      left: down('A') || down('LEFT') || touch.left,
      right: down('D') || down('RIGHT') || touch.right,
    };
  }
}
