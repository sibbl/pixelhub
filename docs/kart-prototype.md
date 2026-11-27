# Harbor Loop: local time trial
Run `pnpm install --frozen-lockfile` with the repository's pinned pnpm, then
`pnpm --filter @pixelhub/client dev --host 127.0.0.1`. At the PixelHub join
screen select **Try Harbor Loop**, or navigate directly to `/kart.html`.
The prototype does not need the Colyseus server or a LiveKit account.

Drive with WASD, arrows or the touch controls. Practice freely, or start a
two-lap time trial. Go over mint-colored boost strips and around cones.
The sound button mutes the synthesised engine and cues for countdown, start,
boost and finish. The best valid time is stored in this browser.

This slice validates track readability, driving and audio. No networking,
podium, spectator mode, shared times or office-world kart entities are
implemented. A multiplayer follow-up should move race timing, collision and
gate validation into a Colyseus room; clients send input, not positions or
times. All course graphics and audio are generated in code.
