export type KartCue = 'tick' | 'go' | 'boost' | 'finish';

export interface KartAudio {
  resume(): Promise<void>;
  drive(speed01: number, throttle01: number, seated?: boolean): void;
  cue(kind: KartCue): void;
  mute(muted: boolean): void;
  dispose(): void;
}

export function createKartAudio(): KartAudio {
  const audioCtx = new AudioContext();
  const master = audioCtx.createGain();
  master.gain.value = 0.52;
  master.connect(audioCtx.destination);

  const motor = audioCtx.createGain();
  const filter = audioCtx.createBiquadFilter();
  motor.gain.value = 0;
  filter.type = 'lowpass';
  filter.frequency.value = 260;
  filter.Q.value = 0.6;
  filter.connect(motor);
  motor.connect(master);

  const base = audioCtx.createOscillator();
  const harmonic = audioCtx.createOscillator();
  const blend = audioCtx.createGain();
  base.type = 'sawtooth';
  base.frequency.value = 48;
  base.connect(filter);
  harmonic.type = 'triangle';
  harmonic.frequency.value = 97;
  blend.gain.value = 0.19;
  harmonic.connect(blend);
  blend.connect(filter);
  base.start();
  harmonic.start();

  let disposed = false;

  const ramp = (param: AudioParam, value: number, tau = 0.055): void => {
    param.cancelScheduledValues(audioCtx.currentTime);
    param.setTargetAtTime(value, audioCtx.currentTime, tau);
  };

  const clamp01 = (value: number): number =>
    Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;

  function tone(
    fromHz: number,
    toHz: number,
    delay: number,
    duration: number,
    amplitude: number,
    type: OscillatorType = 'sine',
  ): void {
    const startAt = audioCtx.currentTime + 0.012 + delay;
    const osc = audioCtx.createOscillator();
    const env = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fromHz, startAt);
    osc.frequency.exponentialRampToValueAtTime(toHz, startAt + duration);
    env.gain.setValueAtTime(0.0001, startAt);
    env.gain.exponentialRampToValueAtTime(amplitude, startAt + 0.009);
    env.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    osc.connect(env);
    env.connect(master);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
    osc.start(startAt);
    osc.stop(startAt + duration + 0.012);
  }

  return {
    resume(): Promise<void> {
      return disposed ? Promise.resolve() : audioCtx.resume();
    },
    drive(speed01: number, throttle01: number, seated = true): void {
      if (disposed) return;
      const speed = clamp01(speed01);
      const throttle = clamp01(throttle01);
      const hz = 48 + 95 * speed + 19 * throttle;
      ramp(base.frequency, hz);
      ramp(harmonic.frequency, hz * 2.014);
      ramp(filter.frequency, 245 + 740 * speed + 330 * throttle);
      ramp(motor.gain, seated ? 0.037 + 0.043 * throttle + 0.025 * speed : 0);
    },
    cue(kind: KartCue): void {
      if (disposed) return;
      if (kind === 'tick') {
        tone(465, 465, 0, 0.12, 0.22, 'triangle');
      } else if (kind === 'go') {
        tone(930, 930, 0, 0.34, 0.22, 'triangle');
        tone(1395, 1395, 0, 0.25, 0.07);
      } else if (kind === 'boost') {
        tone(160, 1120, 0, 0.29, 0.14, 'triangle');
        tone(320, 1720, 0.04, 0.23, 0.08);
      } else {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
          tone(freq, freq, index * 0.105, index === 3 ? 0.42 : 0.15, 0.19, 'triangle');
        });
      }
    },
    mute(muted: boolean): void {
      if (!disposed) ramp(master.gain, muted ? 0 : 0.52, 0.015);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      base.stop();
      harmonic.stop();
      master.disconnect();
      void audioCtx.close().catch(() => {});
    },
  };
}
