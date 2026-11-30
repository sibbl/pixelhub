import { unlockKartAudio } from '../kart/kartAudio';

export function setupKartHorn(
  root: HTMLElement, button: HTMLButtonElement, honk: () => void, signal: AbortSignal,
): void {
  const press = (): void => {
    if (button.hidden || button.disabled) return;
    unlockKartAudio();
    honk();
  };

  // A second finger can honk while the first stays on the joystick.
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    press();
  }, { signal });
  button.addEventListener('click', (event) => {
    if (event.detail === 0) press(); // Keyboard and assistive-technology activation.
  }, { signal });
  root.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
        event.key.toLowerCase() !== 'h' || button.hidden ||
        (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select')))) return;
    event.preventDefault();
    press();
  }, { signal });
}
