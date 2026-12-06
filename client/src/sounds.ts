let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freqs: number[], duration = 0.08, volume = 0.06): void {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  freqs.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + i * duration);
    gain.gain.setValueAtTime(0.0001, now + i * duration);
    gain.gain.exponentialRampToValueAtTime(volume, now + i * duration + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (i + 1) * duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * duration);
    osc.stop(now + (i + 1) * duration + 0.01);
  });
}

export const sounds = {
  join: () => playTone([440, 587.33], 0.075, 0.055),
  leave: () => playTone([523.25, 349.23], 0.075, 0.055),
  mute: () => playTone([320], 0.055, 0.045),
  unmute: () => playTone([480], 0.055, 0.045),
  notify: () => playTone([659.25, 880], 0.085, 0.06),
};

export type BuiltinSoundId =
  | 'airhorn'
  | 'rimshot'
  | 'sad'
  | 'pop'
  | 'laser'
  | 'victory';

export interface BuiltinSound {
  id: BuiltinSoundId;
  name: string;
  emoji: string;
}

export const BUILTIN_SOUNDS: BuiltinSound[] = [
  { id: 'airhorn', name: 'Havalı Korna', emoji: '📯' },
  { id: 'rimshot', name: 'Ba-Dum-Tss', emoji: '🥁' },
  { id: 'sad', name: 'Üzgün Trombon', emoji: '🎺' },
  { id: 'pop', name: 'Pop!', emoji: '🫧' },
  { id: 'laser', name: 'Lazer', emoji: '🔫' },
  { id: 'victory', name: 'Zafer', emoji: '🏆' },
];

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export function playBuiltinSound(id: string, volume0to1 = 0.7): void {
  const ctx = getCtx();
  if (!ctx) return;

  const vol = Math.max(0.001, Math.min(1, volume0to1)) * 0.35;
  const now = ctx.currentTime;

  switch (id as BuiltinSoundId) {
    case 'airhorn': {
      // Classic triple-oscillator sawtooth airhorn chord
      const freqs = [392, 493.88, 587.33];
      for (const f of freqs) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f * 0.96, now);
        osc.frequency.linearRampToValueAtTime(f, now + 0.05);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(vol * 0.35, now + 0.03);
        gain.gain.setValueAtTime(vol * 0.32, now + 0.48);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.68);
      }
      break;
    }

    case 'rimshot': {
      // Ba-dum (2 tom hits) + Tss (filtered noise cymbal)
      const hits = [
        { start: 0, startFreq: 190, endFreq: 105 },
        { start: 0.16, startFreq: 145, endFreq: 75 },
      ];
      for (const h of hits) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(h.startFreq, now + h.start);
        osc.frequency.exponentialRampToValueAtTime(h.endFreq, now + h.start + 0.12);
        gain.gain.setValueAtTime(vol * 0.9, now + h.start);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + h.start + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + h.start);
        osc.stop(now + h.start + 0.15);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = createNoiseBuffer(ctx, 0.38);
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(5500, now + 0.32);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now + 0.32);
      gain.gain.linearRampToValueAtTime(vol * 0.55, now + 0.34);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now + 0.32);
      noise.stop(now + 0.7);
      break;
    }

    case 'sad': {
      // Wah-wah-wah-waaaah descending trombone
      const notes = [
        { start: 0, dur: 0.24, freq: 311.13 },
        { start: 0.27, dur: 0.24, freq: 293.66 },
        { start: 0.54, dur: 0.24, freq: 277.18 },
        { start: 0.81, dur: 0.55, freq: 261.63, slideTo: 246.94 },
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(900, now + n.start);
        osc.frequency.setValueAtTime(n.freq, now + n.start);
        if (n.slideTo) {
          osc.frequency.linearRampToValueAtTime(n.slideTo, now + n.start + n.dur);
        }
        gain.gain.setValueAtTime(0.0001, now + n.start);
        gain.gain.linearRampToValueAtTime(vol * 0.65, now + n.start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.dur + 0.02);
      }
      break;
    }

    case 'pop': {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(820, now + 0.075);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
      break;
    }

    case 'laser': {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.24);
      gain.gain.setValueAtTime(vol * 0.6, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.27);
      break;
    }

    case 'victory': {
      // Bright C-E-G-C fanfare
      const notes = [
        { start: 0, dur: 0.11, freq: 523.25 },
        { start: 0.11, dur: 0.11, freq: 659.25 },
        { start: 0.22, dur: 0.11, freq: 783.99 },
        { start: 0.34, dur: 0.36, freq: 1046.5 },
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, now + n.start);
        gain.gain.setValueAtTime(0.0001, now + n.start);
        gain.gain.linearRampToValueAtTime(vol * 0.75, now + n.start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.dur + 0.02);
      }
      break;
    }

    default:
      break;
  }
}
