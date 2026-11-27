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
