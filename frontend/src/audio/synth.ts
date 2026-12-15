/**
 * Built-in sounds, synthesised with WebAudio so the game works with no audio
 * files at all. Any slot can be overridden by dropping a file into /sounds.
 */

export const SFX_SLOTS = [
  "join",
  "round_intro",
  "category",
  "question",
  "submit",
  "tick",
  "times_up",
  "reveal",
  "fooled",
  "truth",
  "points",
  "scores",
  "winner",
  "like",
  "vote",
  "applause",
] as const;
export type SfxSlot = (typeof SFX_SLOTS)[number];

export const MUSIC_SLOTS = [
  "lobby_music",
  "think_music",
  "reveal_music",
  "results_music",
] as const;
export type MusicSlot = (typeof MUSIC_SLOTS)[number];

export const midiToHz = (note: number): number => 440 * 2 ** ((note - 69) / 12);

interface ToneOptions {
  type?: OscillatorType;
  gain?: number;
  attack?: number;
  release?: number;
  detune?: number;
  slideTo?: number;
}

export class Synth {
  constructor(
    readonly ctx: AudioContext,
    readonly out: AudioNode,
  ) {}

  tone(
    freq: number,
    start: number,
    duration: number,
    opts: ToneOptions = {},
  ): void {
    const {
      type = "sine",
      gain = 0.3,
      attack = 0.005,
      release = 0.08,
      detune = 0,
    } = opts;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (opts.slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        opts.slideTo,
        start + duration,
      );
    }
    osc.detune.value = detune;
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(gain, start + attack);
    amp.gain.setTargetAtTime(0, start + duration, release / 3);
    osc.connect(amp).connect(this.out);
    osc.start(start);
    osc.stop(start + duration + release * 2);
  }

  /** Electric-piano-ish note: sine + soft octave + bell partial. */
  keys(note: number, start: number, duration: number, gain = 0.08): void {
    const f = midiToHz(note);
    this.tone(f, start, duration, { gain, release: 0.4 });
    this.tone(f * 2, start, duration * 0.6, {
      gain: gain * 0.25,
      release: 0.3,
    });
    this.tone(f * 3.5, start, 0.08, { gain: gain * 0.15, release: 0.1 });
  }

  bass(note: number, start: number, duration: number, gain = 0.22): void {
    const f = midiToHz(note);
    this.tone(f, start, duration, { type: "triangle", gain, release: 0.06 });
    this.tone(f * 2, start, 0.05, {
      type: "sine",
      gain: gain * 0.3,
      release: 0.05,
    });
  }

  noise(start: number, duration: number, gain = 0.05, highpass = 6000): void {
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++)
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = highpass;
    const amp = this.ctx.createGain();
    amp.gain.value = gain;
    src.connect(filter).connect(amp).connect(this.out);
    src.start(start);
  }

  arpeggio(
    notes: number[],
    start: number,
    step: number,
    opts: ToneOptions = {},
  ): void {
    notes.forEach((n, i) => {
      this.tone(midiToHz(n), start + i * step, step * 1.6, opts);
    });
  }
}

/** One-shot effects. */
export function playSynthSfx(s: Synth, slot: SfxSlot): void {
  const t = s.ctx.currentTime + 0.01;
  switch (slot) {
    case "join":
      s.arpeggio([72, 76, 79, 84], t, 0.06, { type: "square", gain: 0.06 });
      break;
    case "round_intro":
      s.noise(t, 0.6, 0.06, 2000);
      [60, 64, 67, 72].forEach((n, i) => {
        s.tone(midiToHz(n), t + i * 0.12, 0.5, {
          type: "sawtooth",
          gain: 0.05,
        });
      });
      s.tone(midiToHz(84), t + 0.5, 0.9, {
        type: "square",
        gain: 0.06,
        release: 0.5,
      });
      [72, 76, 79].forEach((n) => {
        s.tone(midiToHz(n), t + 0.5, 0.9, {
          type: "sawtooth",
          gain: 0.04,
          release: 0.5,
        });
      });
      break;
    case "category":
      s.arpeggio([67, 71, 74], t, 0.07, { type: "triangle", gain: 0.12 });
      break;
    case "question":
      s.tone(midiToHz(55), t, 0.25, {
        type: "sawtooth",
        gain: 0.06,
        slideTo: midiToHz(67),
      });
      s.keys(79, t + 0.22, 0.5, 0.12);
      break;
    case "submit":
      s.tone(880, t, 0.06, { type: "square", gain: 0.05 });
      s.tone(1320, t + 0.06, 0.08, { type: "square", gain: 0.05 });
      break;
    case "tick":
      s.tone(1500, t, 0.03, { type: "square", gain: 0.05 });
      s.noise(t, 0.03, 0.03, 4000);
      break;
    case "times_up":
      s.tone(midiToHz(60), t, 0.5, { type: "square", gain: 0.08 });
      s.tone(midiToHz(61), t, 0.5, { type: "square", gain: 0.08 });
      break;
    case "reveal":
      s.noise(t, 0.35, 0.08, 1200);
      s.tone(300, t, 0.3, { type: "sine", gain: 0.1, slideTo: 1200 });
      break;
    case "fooled":
      // Sad slide-trombone "wah wah wahhh".
      [67, 66, 65].forEach((n, i) => {
        s.tone(midiToHz(n - 12), t + i * 0.32, 0.28, {
          type: "sawtooth",
          gain: 0.08,
        });
      });
      s.tone(midiToHz(52), t + 0.96, 0.8, {
        type: "sawtooth",
        gain: 0.08,
        slideTo: midiToHz(50),
        release: 0.3,
      });
      break;
    case "truth":
      s.noise(t, 0.5, 0.05, 5000);
      [72, 76, 79, 84, 88].forEach((n, i) => {
        s.tone(midiToHz(n), t + i * 0.08, 0.9 - i * 0.08, {
          type: "triangle",
          gain: 0.09,
        });
      });
      [60, 64, 67].forEach((n) => {
        s.tone(midiToHz(n), t + 0.4, 0.9, {
          type: "sawtooth",
          gain: 0.035,
          release: 0.6,
        });
      });
      break;
    case "points":
      s.tone(988, t, 0.08, { type: "square", gain: 0.05 });
      s.tone(1319, t + 0.08, 0.25, { type: "square", gain: 0.05 });
      break;
    case "scores":
      for (let i = 0; i < 16; i++)
        s.noise(t + i * 0.05, 0.05, 0.04 + i * 0.003, 800);
      s.tone(midiToHz(48), t + 0.8, 0.5, { type: "triangle", gain: 0.2 });
      s.keys(72, t + 0.8, 0.6, 0.1);
      s.keys(76, t + 0.8, 0.6, 0.1);
      break;
    case "winner": {
      const fanfare: [number, number, number][] = [
        [67, 0, 0.15],
        [67, 0.15, 0.15],
        [67, 0.3, 0.15],
        [72, 0.45, 0.6],
        [70, 1.1, 0.2],
        [72, 1.35, 0.2],
        [76, 1.6, 1.2],
      ];
      fanfare.forEach(([n, at, d]) => {
        s.tone(midiToHz(n), t + at, d, { type: "sawtooth", gain: 0.07 });
        s.tone(midiToHz(n - 12), t + at, d, { type: "square", gain: 0.04 });
      });
      s.noise(t + 1.6, 1.2, 0.05, 3000);
      break;
    }
    case "vote":
      s.tone(660, t, 0.05, { type: "triangle", gain: 0.12 });
      s.tone(990, t + 0.05, 0.08, { type: "triangle", gain: 0.1 });
      break;
    case "applause":
      for (let i = 0; i < 40; i++)
        s.noise(t + Math.random() * 2.5, 0.04, 0.05, 2500);
      break;
    case "like":
      s.tone(1046, t, 0.08, { type: "sine", gain: 0.1, slideTo: 1568 });
      break;
  }
}

/* ------------------------------------------------------------------ music */

interface Chord {
  bass: number[];
  keys: number[];
}

interface Song {
  bpm: number;
  swing: number;
  chords: Chord[];
  brushes: boolean;
  keysPattern: number[];
}

// Lounge-jazz loops: walking bass, comping keys and brushes.
const SONGS: Record<MusicSlot, Song> = {
  lobby_music: {
    bpm: 112,
    swing: 0.62,
    brushes: true,
    keysPattern: [1, 2.5],
    chords: [
      { bass: [41, 45, 48, 50], keys: [64, 67, 69, 72] }, // Fmaj9
      { bass: [50, 48, 46, 45], keys: [65, 69, 72, 74] }, // Dm9
      { bass: [43, 46, 50, 49], keys: [65, 69, 70, 74] }, // Gm9
      { bass: [48, 47, 46, 44], keys: [64, 67, 70, 74] }, // C9
    ],
  },
  think_music: {
    bpm: 96,
    swing: 0.6,
    brushes: true,
    keysPattern: [0, 1.5, 3],
    chords: [
      { bass: [45, 45, 52, 45], keys: [60, 64, 67, 71] }, // Am(maj7)
      { bass: [45, 45, 52, 43], keys: [60, 64, 67, 69] }, // Am6
      { bass: [41, 41, 48, 41], keys: [60, 64, 65, 69] }, // Fmaj7
      { bass: [40, 40, 47, 44], keys: [59, 62, 64, 68] }, // E7
    ],
  },
  reveal_music: {
    bpm: 80,
    swing: 0.6,
    brushes: false,
    keysPattern: [0],
    chords: [
      { bass: [45, 45, 45, 45], keys: [57, 60, 64] },
      { bass: [44, 44, 44, 44], keys: [56, 60, 64] },
    ],
  },
  results_music: {
    bpm: 124,
    swing: 0.58,
    brushes: true,
    keysPattern: [0.5, 1.5, 2.5, 3.5],
    chords: [
      { bass: [48, 52, 55, 57], keys: [64, 67, 69, 72] },
      { bass: [57, 55, 53, 52], keys: [64, 67, 69, 72] },
      { bass: [53, 57, 60, 62], keys: [65, 69, 72, 74] },
      { bass: [55, 53, 52, 50], keys: [65, 67, 71, 74] },
    ],
  },
};

/** Look-ahead scheduler for a looping synthesised song. */
export class SynthMusic {
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextBeat = 0;
  private beat = 0;

  constructor(
    private readonly synth: Synth,
    private readonly slot: MusicSlot,
  ) {}

  start(): void {
    if (this.timer) return;
    this.nextBeat = this.synth.ctx.currentTime + 0.1;
    this.beat = 0;
    this.timer = setInterval(() => {
      this.schedule();
    }, 50);
    this.schedule();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    const song = SONGS[this.slot];
    const beatLen = 60 / song.bpm;
    while (this.nextBeat < this.synth.ctx.currentTime + 0.3) {
      const chord = song.chords[Math.floor(this.beat / 4) % song.chords.length];
      const inBar = this.beat % 4;
      const t = this.nextBeat;
      if (chord) {
        const bassNote = chord.bass[inBar];
        if (bassNote !== undefined) this.synth.bass(bassNote, t, beatLen * 0.8);
        for (const at of song.keysPattern) {
          if (Math.floor(at) === inBar) {
            const offbeat = at % 1 !== 0 ? beatLen * song.swing : 0;
            chord.keys.forEach((n) => {
              this.synth.keys(n, t + offbeat, beatLen * 0.5, 0.035);
            });
          }
        }
      }
      if (song.brushes) {
        this.synth.noise(t, 0.12, inBar % 2 ? 0.035 : 0.02, 5000);
        this.synth.noise(t + beatLen * song.swing, 0.06, 0.015, 7000);
      }
      this.nextBeat += beatLen;
      this.beat += 1;
    }
  }
}
