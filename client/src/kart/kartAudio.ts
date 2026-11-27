export type KartCue = 'tick' | 'go' | 'boost' | 'finish';
export function createKartAudio() {
  const c = new AudioContext();
  const master = c.createGain(); master.gain.value = .52; master.connect(c.destination);
  const motor = c.createGain(), filter = c.createBiquadFilter();
  motor.gain.value = 0; filter.type = 'lowpass'; filter.frequency.value = 260; filter.Q.value = .6;
  filter.connect(motor); motor.connect(master);
  const base = c.createOscillator(), harmonic = c.createOscillator(), blend = c.createGain();
  base.type = 'sawtooth'; base.frequency.value = 48; base.connect(filter);
  harmonic.type = 'triangle'; harmonic.frequency.value = 97; blend.gain.value = .19;
  harmonic.connect(blend); blend.connect(filter); base.start(); harmonic.start();
  let tap: MediaStreamAudioDestinationNode | undefined, dead = false;
  const ramp = (p: AudioParam, x: number, tau = .055) => {p.cancelScheduledValues(c.currentTime); p.setTargetAtTime(x, c.currentTime, tau);};
  const clamp = (n: number) => Number.isFinite(n) ? Math.max(0,Math.min(1,n)) : 0;
  function tone(from: number, to: number, delay: number, duration: number, amp: number, type: OscillatorType = 'sine') {
    const t = c.currentTime + .012 + delay, osc = c.createOscillator(), env = c.createGain();
    osc.type = type; osc.frequency.setValueAtTime(from, t); osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    env.gain.setValueAtTime(.0001,t); env.gain.exponentialRampToValueAtTime(amp,t + .009);
    env.gain.exponentialRampToValueAtTime(.0001,t + duration); osc.connect(env); env.connect(master);
    osc.onended = () => {osc.disconnect(); env.disconnect();}; osc.start(t); osc.stop(t + duration + .012);
  }
  return {
    resume() { return dead ? Promise.resolve() : c.resume(); },
    drive(speed01: number, throttle01: number, seated = true) {
      if(dead) return; const v = clamp(speed01), a = clamp(throttle01);
      const hz = 48 + 95 * v + 19 * a; ramp(base.frequency,hz); ramp(harmonic.frequency,hz * 2.014);
      ramp(filter.frequency,245 + 740 * v + 330 * a); ramp(motor.gain,seated ? .037 + .043 * a + .025 * v : 0);
    },
    cue(kind: KartCue) {
      if(dead) return;
      if(kind === 'tick') tone(465,465,0,.12,.22,'triangle');
      else if(kind === 'go') {tone(930,930,0,.34,.22,'triangle'); tone(1395,1395,0,.25,.07);}
      else if(kind === 'boost') {tone(160,1120,0,.29,.14,'triangle'); tone(320,1720,.04,.23,.08);}
      else [523.25,659.25,783.99,1046.5].forEach((n,i)=>tone(n,n,i*.105,i===3 ? .42 : .15,.19,'triangle'));
    },
    mute(yes: boolean) { if(!dead) ramp(master.gain,yes ? 0 : .52,.015); },
    capture() { if(dead) throw new Error('Audio disposed'); if(!tap) {tap=c.createMediaStreamDestination(); master.connect(tap);} return tap.stream; },
    dispose() {if(dead) return; dead=true; base.stop(); harmonic.stop(); tap?.stream.getTracks().forEach(t=>t.stop()); master.disconnect(); void c.close().catch(()=>{});}
  };
}
