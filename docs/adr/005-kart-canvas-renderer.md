# ADR-005: Lightweight Canvas 2D Renderer for Grand Prix Arcade Lab

- **Status:** Accepted
- **Date:** 2026-11-29
- **Context:** Extends [ADR-001](./001-technology-stack.md) for the standalone Grand Prix kart prototype (`/kart.html`).

## Context

ADR-001 selected Phaser 3 for the main virtual office scene (`index.html`), where tilemaps, sprite animations, and camera smoothing justify the ~1.2 MB Phaser chunk. The Grand Prix kart mini-game runs on a separate entry page (`kart.html`) with fixed 640×400 procedural pixel circuits, no external sprite sheets, and a local-only offline time-trial mode in addition to Colyseus multiplayer.

## Decision

Render the Grand Prix circuits on a lightweight HTML5 Canvas 2D surface (`client/src/kart/renderer.ts`, `courseArt.ts`, `emberHarborArt.ts`) backed by the same `@pixelhub/shared` deterministic physics (`shared/src/kart/simulation.ts`), Colyseus `@colyseus/schema` room (`KartRoom` / `KartState`), and shared touch joystick (`client/src/ui/touchControls.ts`).

- Track backgrounds are pre-rendered once per course selection onto an offscreen 640×400 canvas (`trackLayer`) and blitted each frame.
- All physics, collision, ramp jumps, checkpoint ordering, and scoring remain pure TypeScript in `@pixelhub/shared` and are executed identically in solo mode, client prediction, and server authority (`KartRace`).
- The main office world continues to use Phaser 3 unchanged.

## Consequences

- **Bundle size & load time:** `/kart.html` ships a ~35 kB JS bundle without loading the ~1.2 MB Phaser chunk, making solo play and mobile Tailscale loading instant.
- **Zero visual asset pipeline:** All track tiles, landmarks, animations, and Web Audio cues are generated in code.
- **Trade-off:** Grand Prix maintains a small custom Canvas 2D draw module (~220 lines) separate from Phaser's scene lifecycle; if future arcade mini-games require complex scrolling tilemaps or sprite atlases, they should default back to Phaser 3 per ADR-001.
