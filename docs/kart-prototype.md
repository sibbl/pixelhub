# PixelHub Grand Prix: local prototype
Run `pnpm install --frozen-lockfile` with the repository's pinned pnpm, then
`pnpm --filter @pixelhub/client dev --host 127.0.0.1`. Select **Try Harbor Loop**
from the join screen, **Grand Prix** from the office sidebar, or open `/kart.html`.
You do not need Colyseus or LiveKit to race.

- **Harbor Loop:** the original harbor circuit.
- **Ember Keep:** a castle circuit with a lava moat and bends.
- **Seaside Sprint:** a beach circuit with a coastal S-bend and an infield chicane.

Pick a circuit. Walk along the marked path from Entry to the Grandstand
or follow it to Grid / Start at the bottom of each course. WASD, arrow keys, or the on-screen controls work
for walking and driving. Press X or use Mount kart when close to the grid.
Practice freely, or start a timed two-lap run. Each lap requires passing the marked checkpoints in order. Grass, ash and sand slow the kart; water, lava and large scenery block it. Finish to visit the podium and start a rematch. The fastest ten valid finishes per local calendar week, month, year and all time are shown separately for each course in this browser. The sound toggle controls the
synthesised engine and the countdown, start, boost and finish cues.

This is a solo prototype. The grandstands and spectator entrances are part
of the playable map, but there are no networked spectators, shared
leaderboard, or multiplayer yet. The art and audio are original and
generated in code.

## Multiplayer
Start the usual PixelHub backend and client together (`pnpm dev`). Pick
the same track in at least two browsers and enter a driver name, then select
**Join race room**. Walk to the grid and press X. The host starts once at
least two drivers are staged; up to eight can race. Others can walk to
the grandstand, including players who arrive mid-race.

The room owns movement, ordered checkpoint validation, elapsed time and
the top three places. A race goes to the podium when all finish or the
finish window expires. The host can select **Rematch** from the podium.
Shared top tens are calculated per course and server calendar week
(Monday start), month, year and lifetime, and retained in one server-side
JSON file. Set `PIXELHUB_KART_SCORES_FILE` to choose a writable persistent
location. The solo board is separate and stays in the browser. The
bundled Mac preview is bound to loopback; use separate browser tabs on
the same Mac to try multiplayer without making the room public.
