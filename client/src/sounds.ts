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

// ─── Table Game & Kıraathane Cafe Synthesized SFX ─────────────────────────────

export type TableSfxKind =
  | 'tile_pickup'
  | 'tile_clack'
  | 'tile_draw'
  | 'tile_discard'
  | 'tile_open'
  | 'tile_layoff'
  | 'cafe_order'
  | 'cafe_consume';

export interface TableSfxEvent {
  tableId: 'okey101' | 'uno';
  kind: TableSfxKind;
  itemId?: string;
  byUserId?: number;
}

function jitter(base: number, spread = 0.06): number {
  return base * (1 + (Math.random() * 2 - 1) * spread);
}

function scheduleTileClack(ctx: AudioContext, at: number, intensity = 1): void {
  const pitch = jitter(1, 0.075);

  // 1. Sharp Bakelite/acrylic impact click (bandpass noise burst)
  const clickNoise = ctx.createBufferSource();
  clickNoise.buffer = createNoiseBuffer(ctx, 0.025);
  const clickFilter = ctx.createBiquadFilter();
  clickFilter.type = 'bandpass';
  clickFilter.frequency.setValueAtTime(3200 * pitch, at);
  clickFilter.Q.setValueAtTime(2.4, at);
  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(0.0001, at);
  clickGain.gain.linearRampToValueAtTime(0.18 * intensity, at + 0.0015);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.02);
  clickNoise.connect(clickFilter);
  clickFilter.connect(clickGain);
  clickGain.connect(ctx.destination);
  clickNoise.start(at);
  clickNoise.stop(at + 0.024);

  // 2. Hard high-mid tile tap transient
  const tapOsc = ctx.createOscillator();
  const tapGain = ctx.createGain();
  tapOsc.type = 'triangle';
  tapOsc.frequency.setValueAtTime(1650 * pitch, at);
  tapOsc.frequency.exponentialRampToValueAtTime(880 * pitch, at + 0.022);
  tapGain.gain.setValueAtTime(0.0001, at);
  tapGain.gain.linearRampToValueAtTime(0.1 * intensity, at + 0.0015);
  tapGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.024);
  tapOsc.connect(tapGain);
  tapGain.connect(ctx.destination);
  tapOsc.start(at);
  tapOsc.stop(at + 0.028);

  // 3. Warm wooden rack body resonance (350-650Hz)
  const woodOsc = ctx.createOscillator();
  const woodGain = ctx.createGain();
  woodOsc.type = 'triangle';
  woodOsc.frequency.setValueAtTime(530 * pitch, at);
  woodOsc.frequency.exponentialRampToValueAtTime(360 * pitch, at + 0.044);
  woodGain.gain.setValueAtTime(0.0001, at);
  woodGain.gain.linearRampToValueAtTime(0.14 * intensity, at + 0.002);
  woodGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.048);
  woodOsc.connect(woodGain);
  woodGain.connect(ctx.destination);
  woodOsc.start(at);
  woodOsc.stop(at + 0.054);
}

function playTilePickup(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const pitch = jitter(1, 0.07);

  // Soft acrylic/wood lift tick
  const noise = ctx.createBufferSource();
  noise.buffer = createNoiseBuffer(ctx, 0.026);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(2400 * pitch, now);
  filter.Q.setValueAtTime(2.2, now);
  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, now);
  nGain.gain.linearRampToValueAtTime(0.075, now + 0.002);
  nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
  noise.connect(filter);
  filter.connect(nGain);
  nGain.connect(ctx.destination);
  noise.start(now);
  noise.stop(now + 0.026);

  const woodOsc = ctx.createOscillator();
  const woodGain = ctx.createGain();
  woodOsc.type = 'sine';
  woodOsc.frequency.setValueAtTime(620 * pitch, now);
  woodOsc.frequency.exponentialRampToValueAtTime(390 * pitch, now + 0.028);
  woodGain.gain.setValueAtTime(0.0001, now);
  woodGain.gain.linearRampToValueAtTime(0.06, now + 0.002);
  woodGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
  woodOsc.connect(woodGain);
  woodGain.connect(ctx.destination);
  woodOsc.start(now);
  woodOsc.stop(now + 0.034);
}

function playTileClack(): void {
  const ctx = getCtx();
  if (!ctx) return;
  scheduleTileClack(ctx, ctx.currentTime, 1);
}

function playTileDraw(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Brief sliding friction across felt/wood
  const slide = ctx.createBufferSource();
  slide.buffer = createNoiseBuffer(ctx, 0.085);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1350, now);
  filter.frequency.linearRampToValueAtTime(2300, now + 0.075);
  filter.Q.setValueAtTime(1.8, now);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.055, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
  slide.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  slide.start(now);
  slide.stop(now + 0.085);

  // Light tile click at the end of the slide
  scheduleTileClack(ctx, now + 0.055, 0.72);
}

function playTileDiscard(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const pitch = jitter(1, 0.06);

  // Primary "tak" table drop
  const clickNoise = ctx.createBufferSource();
  clickNoise.buffer = createNoiseBuffer(ctx, 0.03);
  const clickFilter = ctx.createBiquadFilter();
  clickFilter.type = 'bandpass';
  clickFilter.frequency.setValueAtTime(2600 * pitch, now);
  clickFilter.Q.setValueAtTime(2.0, now);
  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(0.0001, now);
  clickGain.gain.linearRampToValueAtTime(0.16, now + 0.002);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
  clickNoise.connect(clickFilter);
  clickFilter.connect(clickGain);
  clickGain.connect(ctx.destination);
  clickNoise.start(now);
  clickNoise.stop(now + 0.03);

  const bodyOsc = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  bodyOsc.type = 'triangle';
  bodyOsc.frequency.setValueAtTime(430 * pitch, now);
  bodyOsc.frequency.exponentialRampToValueAtTime(235 * pitch, now + 0.058);
  bodyGain.gain.setValueAtTime(0.0001, now);
  bodyGain.gain.linearRampToValueAtTime(0.17, now + 0.0025);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.062);
  bodyOsc.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  bodyOsc.start(now);
  bodyOsc.stop(now + 0.068);

  // Secondary micro-bounce "tok"
  const bounceAt = now + 0.052;
  const bounceOsc = ctx.createOscillator();
  const bounceGain = ctx.createGain();
  bounceOsc.type = 'triangle';
  bounceOsc.frequency.setValueAtTime(365 * pitch, bounceAt);
  bounceOsc.frequency.exponentialRampToValueAtTime(215 * pitch, bounceAt + 0.044);
  bounceGain.gain.setValueAtTime(0.0001, bounceAt);
  bounceGain.gain.linearRampToValueAtTime(0.095, bounceAt + 0.002);
  bounceGain.gain.exponentialRampToValueAtTime(0.0001, bounceAt + 0.046);
  bounceOsc.connect(bounceGain);
  bounceGain.connect(ctx.destination);
  bounceOsc.start(bounceAt);
  bounceOsc.stop(bounceAt + 0.052);

  const bounceNoise = ctx.createBufferSource();
  bounceNoise.buffer = createNoiseBuffer(ctx, 0.018);
  const bounceFilter = ctx.createBiquadFilter();
  bounceFilter.type = 'bandpass';
  bounceFilter.frequency.setValueAtTime(2150 * pitch, bounceAt);
  bounceFilter.Q.setValueAtTime(2.2, bounceAt);
  const bnGain = ctx.createGain();
  bnGain.gain.setValueAtTime(0.0001, bounceAt);
  bnGain.gain.linearRampToValueAtTime(0.075, bounceAt + 0.0015);
  bnGain.gain.exponentialRampToValueAtTime(0.0001, bounceAt + 0.016);
  bounceNoise.connect(bounceFilter);
  bounceFilter.connect(bnGain);
  bnGain.connect(ctx.destination);
  bounceNoise.start(bounceAt);
  bounceNoise.stop(bounceAt + 0.018);
}

function playTileOpen(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const hits = [
    { offset: 0, intensity: 0.85 },
    { offset: 0.044, intensity: 0.95 },
    { offset: 0.088, intensity: 1.0 },
    { offset: 0.135, intensity: 1.08 },
  ];
  for (const h of hits) {
    scheduleTileClack(ctx, now + h.offset, h.intensity);
  }
}

function playTileLayoff(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  scheduleTileClack(ctx, now, 0.85);
  scheduleTileClack(ctx, now + 0.058, 1.05);
}

function playCafeOrder(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const pitch = jitter(1, 0.03);

  // Porcelain saucer / glass clink ("çın!")
  const partials = [
    { freq: 1460 * pitch, type: 'sine' as OscillatorType, gain: 0.045, dur: 0.14 },
    { freq: 2860 * pitch, type: 'sine' as OscillatorType, gain: 0.09, dur: 0.28 },
    { freq: 4310 * pitch, type: 'triangle' as OscillatorType, gain: 0.045, dur: 0.2 },
  ];
  for (const p of partials) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = p.type;
    osc.frequency.setValueAtTime(p.freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(p.gain, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + p.dur + 0.015);
  }

  // Crisp saucer contact tap
  const tap = ctx.createBufferSource();
  tap.buffer = createNoiseBuffer(ctx, 0.014);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(3800, now);
  const tGain = ctx.createGain();
  tGain.gain.setValueAtTime(0.0001, now);
  tGain.gain.linearRampToValueAtTime(0.07, now + 0.001);
  tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.012);
  tap.connect(hp);
  hp.connect(tGain);
  tGain.connect(ctx.destination);
  tap.start(now);
  tap.stop(now + 0.014);
}

function playCafeTeaSip(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Phase 1 (0s - 0.55s): Turkish tea glass spoon-stirring chimes
  const chimes = [
    { t: 0.0, freq: 2740, overtone: 3560, gain: 0.062 },
    { t: 0.11, freq: 3080, overtone: 3780, gain: 0.068 },
    { t: 0.215, freq: 2890, overtone: 3640, gain: 0.065 },
    { t: 0.33, freq: 3260, overtone: 3820, gain: 0.07 },
    { t: 0.44, freq: 2960, overtone: 3690, gain: 0.058 },
  ];
  for (const c of chimes) {
    const start = now + c.t;
    const j = jitter(1, 0.025);

    const primary = ctx.createOscillator();
    const pGain = ctx.createGain();
    primary.type = 'sine';
    primary.frequency.setValueAtTime(c.freq * j, start);
    pGain.gain.setValueAtTime(0.0001, start);
    pGain.gain.linearRampToValueAtTime(c.gain, start + 0.002);
    pGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.088);
    primary.connect(pGain);
    pGain.connect(ctx.destination);
    primary.start(start);
    primary.stop(start + 0.095);

    const secondary = ctx.createOscillator();
    const sGain = ctx.createGain();
    secondary.type = 'triangle';
    secondary.frequency.setValueAtTime(c.overtone * j, start);
    sGain.gain.setValueAtTime(0.0001, start);
    sGain.gain.linearRampToValueAtTime(c.gain * 0.42, start + 0.0015);
    sGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.055);
    secondary.connect(sGain);
    sGain.connect(ctx.destination);
    secondary.start(start);
    secondary.stop(start + 0.062);
  }

  // Phase 2 (~0.58s - 1.15s): Warm sipping sound + subtle airy slurp texture
  const sipStart = now + 0.58;
  const sipDur = 0.57;

  const sipNoise = ctx.createBufferSource();
  sipNoise.buffer = createNoiseBuffer(ctx, sipDur + 0.03);
  const sipFilter = ctx.createBiquadFilter();
  sipFilter.type = 'bandpass';
  sipFilter.Q.setValueAtTime(3.0, sipStart);
  sipFilter.frequency.setValueAtTime(600, sipStart);
  sipFilter.frequency.exponentialRampToValueAtTime(1400, sipStart + 0.28);
  sipFilter.frequency.exponentialRampToValueAtTime(700, sipStart + sipDur);
  const sipGain = ctx.createGain();
  sipGain.gain.setValueAtTime(0.0001, sipStart);
  sipGain.gain.linearRampToValueAtTime(0.11, sipStart + 0.09);
  sipGain.gain.linearRampToValueAtTime(0.125, sipStart + 0.3);
  sipGain.gain.exponentialRampToValueAtTime(0.0001, sipStart + sipDur);
  sipNoise.connect(sipFilter);
  sipFilter.connect(sipGain);
  sipGain.connect(ctx.destination);
  sipNoise.start(sipStart);
  sipNoise.stop(sipStart + sipDur + 0.02);

  // Subtle airy slurp overtone
  const slurpNoise = ctx.createBufferSource();
  slurpNoise.buffer = createNoiseBuffer(ctx, sipDur);
  const slurpFilter = ctx.createBiquadFilter();
  slurpFilter.type = 'bandpass';
  slurpFilter.Q.setValueAtTime(5.2, sipStart);
  slurpFilter.frequency.setValueAtTime(1150, sipStart);
  slurpFilter.frequency.exponentialRampToValueAtTime(2250, sipStart + 0.26);
  slurpFilter.frequency.exponentialRampToValueAtTime(1250, sipStart + sipDur - 0.04);
  const slurpGain = ctx.createGain();
  slurpGain.gain.setValueAtTime(0.0001, sipStart);
  slurpGain.gain.linearRampToValueAtTime(0.05, sipStart + 0.11);
  slurpGain.gain.linearRampToValueAtTime(0.06, sipStart + 0.28);
  slurpGain.gain.exponentialRampToValueAtTime(0.0001, sipStart + sipDur - 0.03);
  slurpNoise.connect(slurpFilter);
  slurpFilter.connect(slurpGain);
  slurpGain.connect(ctx.destination);
  slurpNoise.start(sipStart);
  slurpNoise.stop(sipStart + sipDur);
}

function playCafeDrinkSip(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Light refreshing glass clink
  const clink = ctx.createOscillator();
  const cGain = ctx.createGain();
  clink.type = 'sine';
  clink.frequency.setValueAtTime(jitter(2350, 0.03), now);
  cGain.gain.setValueAtTime(0.0001, now);
  cGain.gain.linearRampToValueAtTime(0.055, now + 0.002);
  cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
  clink.connect(cGain);
  cGain.connect(ctx.destination);
  clink.start(now);
  clink.stop(now + 0.12);

  // Gentle sip noise sweep
  const sipStart = now + 0.09;
  const sipDur = 0.36;
  const sipNoise = ctx.createBufferSource();
  sipNoise.buffer = createNoiseBuffer(ctx, sipDur + 0.02);
  const sipFilter = ctx.createBiquadFilter();
  sipFilter.type = 'bandpass';
  sipFilter.Q.setValueAtTime(2.6, sipStart);
  sipFilter.frequency.setValueAtTime(480, sipStart);
  sipFilter.frequency.exponentialRampToValueAtTime(980, sipStart + 0.17);
  sipFilter.frequency.exponentialRampToValueAtTime(520, sipStart + sipDur);
  const sipGain = ctx.createGain();
  sipGain.gain.setValueAtTime(0.0001, sipStart);
  sipGain.gain.linearRampToValueAtTime(0.085, sipStart + 0.07);
  sipGain.gain.exponentialRampToValueAtTime(0.0001, sipStart + sipDur);
  sipNoise.connect(sipFilter);
  sipFilter.connect(sipGain);
  sipGain.connect(ctx.destination);
  sipNoise.start(sipStart);
  sipNoise.stop(sipStart + sipDur + 0.015);

  // Soft gulp resonance
  const gulpAt = now + 0.32;
  const gulpOsc = ctx.createOscillator();
  const gulpGain = ctx.createGain();
  gulpOsc.type = 'sine';
  gulpOsc.frequency.setValueAtTime(250, gulpAt);
  gulpOsc.frequency.exponentialRampToValueAtTime(140, gulpAt + 0.095);
  gulpGain.gain.setValueAtTime(0.0001, gulpAt);
  gulpGain.gain.linearRampToValueAtTime(0.055, gulpAt + 0.018);
  gulpGain.gain.exponentialRampToValueAtTime(0.0001, gulpAt + 0.1);
  gulpOsc.connect(gulpGain);
  gulpGain.connect(ctx.destination);
  gulpOsc.start(gulpAt);
  gulpOsc.stop(gulpAt + 0.11);
}

function playCafeEatBite(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Crispy toast crunch bursts
  const bursts = [
    { offset: 0, dur: 0.06, hp: 1900, bp: 3400, gain: 0.12 },
    { offset: 0.062, dur: 0.055, hp: 2300, bp: 3900, gain: 0.14 },
    { offset: 0.125, dur: 0.065, hp: 2050, bp: 3500, gain: 0.11 },
    { offset: 0.195, dur: 0.048, hp: 2600, bp: 4200, gain: 0.085 },
  ];
  for (const b of bursts) {
    const start = now + b.offset;
    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, b.dur + 0.01);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(jitter(b.hp, 0.08), start);

    const bp = ctx.createBiquadFilter();
    bp.type = 'peaking';
    bp.frequency.setValueAtTime(jitter(b.bp, 0.08), start);
    bp.Q.setValueAtTime(1.8, start);
    bp.gain.setValueAtTime(5, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(b.gain, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + b.dur);

    noise.connect(hp);
    hp.connect(bp);
    bp.connect(gain);
    gain.connect(ctx.destination);
    noise.start(start);
    noise.stop(start + b.dur + 0.008);
  }
}

export const gameSounds = {
  tilePickup: playTilePickup,
  tileClack: playTileClack,
  tileDraw: playTileDraw,
  tileDiscard: playTileDiscard,
  tileOpen: playTileOpen,
  tileLayoff: playTileLayoff,
  cafeOrder: playCafeOrder,
  cafeTeaSip: playCafeTeaSip,
  cafeDrinkSip: playCafeDrinkSip,
  cafeEatBite: playCafeEatBite,
  playTableSfx(evt: TableSfxEvent): void {
    switch (evt.kind) {
      case 'tile_pickup':
        playTilePickup();
        break;
      case 'tile_clack':
        playTileClack();
        break;
      case 'tile_draw':
        playTileDraw();
        break;
      case 'tile_discard':
        playTileDiscard();
        break;
      case 'tile_open':
        playTileOpen();
        break;
      case 'tile_layoff':
        playTileLayoff();
        break;
      case 'cafe_order':
        playCafeOrder();
        break;
      case 'cafe_consume':
        if (evt.itemId === 'tost') {
          playCafeEatBite();
        } else if (evt.itemId === 'su' || evt.itemId === 'beypazari') {
          playCafeDrinkSip();
        } else {
          playCafeTeaSip();
        }
        break;
      default:
        break;
    }
  },
};
