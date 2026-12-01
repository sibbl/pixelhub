# PixelHub Grand Prix

Run `pnpm install --frozen-lockfile`, then `pnpm preview:kart`. Open `http://127.0.0.1:5175/` for the office and all three circuits. For development, build the shared package with `pnpm --filter @pixelhub/shared build`, then run `pnpm dev`.

## Driving around the office

**Parking** has six marked bays just northwest of the first office spawn. Walk up to a kart and press **X** or tap **Drive kart**. Steer with WASD, the arrow keys or the touch joystick. The number on the button identifies your kart. Press **X** or tap **Park kart** to get out. Anyone nearby can pick it up.

Press **H** or tap **Honk** while seated, in the office or on a circuit. Sound waves flash beside the kart even with sound muted. The horn plays at full volume within 32 world pixels, fades with distance and falls silent at 256 pixels.

The office and all circuits share 50 numbered vehicles. A kart's home bay stays empty while someone drives it. Parking near the bays, disconnecting or entering the portal returns the kart. A kart parked elsewhere stays available there for a 30-second handoff before returning home. When all nearby karts are out, **Call a kart** at a bay checks out another existing vehicle from the reserve or an idle bay in another room. When all 50 are in use, drivers wait for a return.

## Enter the circuit

Walk or drive onto the checkered **Grand Prix** mat directly east of Parking. It opens the busiest circuit, or Harbor Loop when all circuits are empty. Race invitations in office chat take your avatar to the same mat and select the invited room.

You arrive on foot at **Entry**. At the start line, press **X** or tap **Get in kart** to open the **Starting grid** dialog. Its roster updates as people join or leave. Any seated driver can press **Enter** or tap **Start race**.

- Confirmation locks the field and starts a three-second countdown. One seated driver starts a solo race. Up to six start side by side. People on foot can watch.
- Signups after confirmation enter the queue for the next heat. **Leave queue** cancels a signup. If every starter withdraws during the countdown, the lobby reopens and the next group chooses when to start.
- Crossing the finish line checks the kart in and moves the driver to the podium on foot. The top three take the steps, with places four to six in front. You can walk away immediately. When the heat ends, the podium celebrates with confetti and a victory fanfare, and waiting drivers get first choice of karts. An unstarted reservation can pass to a waiting driver after 90 seconds.

The circuit fills the office map area, with the same chat and touch joystick. The camera follows your avatar or kart. To follow another driver while on foot, open **Track options (⋯)** and choose **Watch race**. Moving brings the camera back to you.

Walk or drive down through **Entry** and across the bottom edge to return to the office. Press **X** or choose **Leave kart** in the track options to return to the grid on foot. **Return to office** and **Esc** also leave. Inside a menu or dialog, **Esc** closes it first. Step off the office mat before entering it again.

## Courses and racing

- **Harbor Loop** runs around the harbor, with grass beside the asphalt.
- **Ember Keep** winds around braziers and a lava moat. Ash slows the kart.
- **Seaside Sprint** has sand, a lagoon and two water jumps. Hold left over an orange ramp on the top straight to launch.

From **Entry**, walk left to **High Scores** or right to **Tracks**. Press **X** or tap the prompt to open the station. The picker shows all three circuits side by side and marks your current track. Use **←/→** or **Tab** to focus a choice, **Enter** or **Space** to select it, and **Esc** to close. Switching moves only you. Players on the same circuit share a room while it has space.

On foot you can explore the track and infield. Water, lava and solid scenery block the way. During a race, karts have to steer around people and other karts, including drivers who have already finished. Empty karts clear the circuit when the countdown starts. Their numbered bays reopen for the next grid. Office karts also collide with one another.

Race counterclockwise for two laps. Invisible checkpoints cover the full road and eight pixels of shoulder on either side. Cross them in order and in the racing direction. Drive over arrows for a boost. Following a moving kart closely in the same lane on asphalt gives a slipstream speed bonus. Grass, ash and sand leave tire tracks and debris. Water jumps throw spray at takeoff and landing.

The server validates movement, checkpoints, times and results. A heat ends when all drivers finish or withdraw, or at the two-minute time limit. Disconnecting immediately releases your kart. PixelHub reconnects automatically. The office keeps your place for 12 seconds, then offers a fresh spawn in your outfit. A lost circuit connection returns you to the same course on foot. Mount a kart to enter another heat.

## Presence, ghosts and scores

Your avatar leaves the office map while you're at a circuit. Everyone sees your office shirt color there, including in the kart and on the podium. Office chat announces race starts and new all-time course records. **Join race** on an announcement signs you up for that room or its next available heat. A canceled countdown reuses its existing chat invitation if restarted within ten seconds.

In a solo heat, a translucent ghost replays your fastest recorded solo finish for this driver name and course in this browser. The starting field is fixed when a seated driver confirms. A multiplayer withdrawal leaves the heat classified as multiplayer. Ghosts are visual replays and use zero fleet seats.

**High Scores** shows the ten fastest server times for the calendar week (Monday start), month, year and all time. Select **This browser** to see local solo times, including earlier runs. Server scores persist in a JSON file. Set `PIXELHUB_KART_SCORES_FILE` to choose its location.

## Fleet deployment

The supported deployment runs one Colyseus game-server process. This process owns IDs 1–50 across every office instance and track room. A server restart disconnects the clients and returns those same IDs to the reserve. When deploying this configuration, replace the old game server before bringing the new one online. Concurrent game-server replicas would require a shared transactional fleet authority to preserve the cap across processes.
