/**
 * Sound, kept very small: two soft notes when something major happens. Synthesised in the browser —
 * no audio files — and silent unless the observer turns it on.
 */
let ctx: AudioContext | null = null;

const NOTES: Record<string, [number, number]> = {
  economic: [196, 246.9],
  social: [261.6, 329.6],
  political: [220, 293.7],
  personal: [293.7, 349.2],
  divine: [174.6, 261.6],
};

export function chime(category: string, grave = false) {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const [a, b] = NOTES[category] ?? NOTES.social;
    const t0 = ctx.currentTime;
    (grave ? [b, a] : [a, b]).forEach((hz, i) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = hz;
      const t = t0 + i * 0.16;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.05, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(t);
      osc.stop(t + 1.2);
    });
  } catch {
    /* no audio available: stay silent */
  }
}
