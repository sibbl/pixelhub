import { KART_LAPS, type KartPhase, type KartPlayer, type KartSnapshot } from '@pixelhub/shared';
import { formatRaceTime } from './canvasDraw';

export function setupRaceHud(root: HTMLElement) {
  const hud = root.querySelector<HTMLElement>('#race-hud')!;
  const lap = root.querySelector<HTMLElement>('#race-lap')!;
  const time = root.querySelector<HTMLElement>('#race-time')!;
  const countdown = root.querySelector<HTMLElement>('#race-countdown')!;
  const results = root.querySelector<HTMLElement>('#kart-results')!;
  const podium = results.querySelector<HTMLOListElement>('#podium')!;
  let previousPhase: KartPhase | undefined;
  let resultTimer: number | undefined;

  function reset(): void {
    window.clearTimeout(resultTimer);
    hud.hidden = countdown.hidden = results.hidden = true;
    previousPhase = undefined;
  }

  function update(snapshot: KartSnapshot, me: KartPlayer): void {
    hud.hidden = (!me.mounted && !me.finished) || snapshot.phase !== 'race';
    if (!hud.hidden) {
      const caption = me.finished ? 'Finished' : `Lap ${Math.min(KART_LAPS, me.lap + 1)}/${KART_LAPS}`;
      if (lap.textContent !== caption) lap.textContent = caption;
      time.textContent = formatRaceTime(me.finished ? me.finishSeconds : snapshot.elapsed);
    }
    countdown.hidden = !me.mounted || snapshot.phase !== 'countdown';
    if (!countdown.hidden && countdown.textContent !== String(snapshot.countdown)) {
      countdown.textContent = String(snapshot.countdown);
    }
    if (previousPhase === 'race' && snapshot.phase === 'podium' && snapshot.podium.length) {
      podium.replaceChildren(...snapshot.podium.map((driver) => {
        const item = document.createElement('li');
        item.textContent = driver.name + ' · ' + formatRaceTime(driver.seconds);
        return item;
      }));
      results.hidden = false;
      window.clearTimeout(resultTimer);
      resultTimer = window.setTimeout(() => { results.hidden = true; }, 6000);
    } else if (snapshot.phase !== 'podium' || me.mounted) {
      results.hidden = true;
    }
    previousPhase = snapshot.phase;
  }

  return { update, reset };
}
