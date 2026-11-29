# PixelHub Grand Prix: local prototype
Run `pnpm install --frozen-lockfile` with the repository's pinned pnpm, then
`pnpm --filter @pixelhub/client dev --host 127.0.0.1`. Select **Try Harbor Loop**
from the join screen, **Grand Prix** from the office sidebar, or open `/kart.html`.
You do not need Colyseus or LiveKit to race.

- **Harbor Loop:** the original harbor circuit.
- **Ember Keep:** a fortress circuit with blazing braziers and a lava moat.
- **Seaside Sprint:** a tropical island with a coastal S-bend, lagoon, and two marked water jumps. Line up with the orange ramps on the top straight and hold left to launch; you cannot steer midair.

Pick a circuit. Walk from Entry to Grid / Start on the marked path at the bottom of each course. Start to the right and race counterclockwise. WASD, arrow keys, or the same on-screen joystick as in the office work
for walking and driving. Press X or use Mount kart when close to the grid.
Practice freely, or start a timed two-lap run. Each lap requires passing the marked checkpoints in order. Grass, ash and sand slow the kart; water, lava and large scenery block it. Finish to visit the podium and start a rematch. The fastest ten valid finishes per local calendar week, month, year and all time are shown separately for each course in this browser. The sound toggle controls the
synthesised engine and the countdown, start, boost and finish cues.

The empty grandstands are scenery only, with no access path. The art and audio are original and generated in code.

## Multiplayer
Start the usual PixelHub backend and client together (`pnpm dev`). Pick
the same track in at least two browsers and enter a driver name, then select
**Join race room**. Walk to the grid and press X. The host starts once at
least two drivers are staged; up to eight can race. Others can watch without joining the active race, including players who arrive mid-race.

The room owns movement, ordered checkpoint validation, elapsed time and
the top three places. A race goes to the podium when all finish, the
finish window expires, or a 120-second race safety timeout elapses. The
host can select **Rematch** from the podium.
Shared top tens are calculated per course and server calendar week
(Monday start), month, year and lifetime, and retained in one server-side
JSON file. Set `PIXELHUB_KART_SCORES_FILE` to choose a writable persistent
location. The solo board is separate and stays in the browser. Run
`pnpm preview:kart` to start the loopback preview bound to `127.0.0.1`
(default port `5175`); use separate browser tabs on the same Mac to try
multiplayer without making the room public.
