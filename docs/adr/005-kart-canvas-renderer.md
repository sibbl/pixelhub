# ADR-005: Lightweight Canvas 2D Renderer for Grand Prix Arcade Lab

- **Status:** Accepted
- **Date:** 2026-11-29
- Extends the office rendering decision in [ADR-001](./001-technology-stack.md).

## Context

ADR-001 selected Phaser 3 for the main virtual office scene, where tilemaps, sprite animations, and camera smoothing justify the engine chunk. Grand Prix uses fixed 640×400 procedural pixel circuits and runs solo and group heats in the same Colyseus room. The office portal opens the track canvas inside the app.

## Decision

Render the Grand Prix circuits on a lightweight HTML5 Canvas 2D surface (`client/src/kart/renderer.ts`, `courseArt.ts`, `emberHarborArt.ts`) backed by the same `@pixelhub/shared` deterministic physics (`shared/src/kart/simulation.ts`), Colyseus `@colyseus/schema` room (`KartRoom` / `KartState`), and shared touch joystick (`client/src/ui/touchControls.ts`).

- Track backgrounds are pre-rendered once per course selection onto an offscreen 640×400 canvas. A camera follows the player in the office map viewport, using the office pixel scale and cropping to the available space. Countdown, lap and time are anchored to the screen.
- All physics, collision, ramp jumps, checkpoint ordering, and scoring remain pure TypeScript in `@pixelhub/shared` and use the same rules in solo and group heats. The client predicts motion and the server (`KartRace`) validates finishes.
- The office keeps its Phaser scene and world room connection while the track is open. Leaving the track releases its animation loop, input listeners, audio and kart room.

## Consequences

- The app loads the kart session when a track opens and loads Phaser when a player enters the office. Circuit switching joins a room filtered by course and keeps each player's office connection.
- **Zero visual asset pipeline:** All track tiles, landmarks, animations, and Web Audio cues are generated in code.
- **Trade-off:** Grand Prix maintains a small custom Canvas 2D draw module (~220 lines) separate from Phaser's scene lifecycle; if future arcade mini-games require complex scrolling tilemaps or sprite atlases, they should default back to Phaser 3 per ADR-001.
