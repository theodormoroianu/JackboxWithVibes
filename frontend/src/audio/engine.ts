import {
  playSynthSfx,
  Synth,
  SynthMusic,
  type MusicSlot,
  type SfxSlot,
} from "./synth";
import { Narrator } from "./narrator";

export type HostLines = Record<string, Record<string, string[]> | undefined>;

export interface AudioSettings {
  music: boolean;
  sfx: boolean;
  voice: boolean;
}

const SETTINGS_KEY = "partybox.audio";
const MUSIC_VOLUME = 0.5;
const DUCKED_VOLUME = 0.14;

function loadSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw)
      return {
        music: true,
        sfx: true,
        voice: true,
        ...(JSON.parse(raw) as object),
      };
  } catch {
    /* ignore */
  }
  return { music: true, sfx: true, voice: true };
}

interface MusicPlayer {
  start(): void;
  stop(): void;
}

const FADE_S = 0.6;

/** A music file routed through WebAudio so it can be faded and ducked. */
class FileMusic implements MusicPlayer {
  private readonly el: HTMLAudioElement;
  private readonly gain: GainNode;

  constructor(
    private readonly ctx: AudioContext,
    out: AudioNode,
    url: string,
  ) {
    this.el = new Audio(url);
    this.el.loop = true;
    this.el.crossOrigin = "anonymous";
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    ctx.createMediaElementSource(this.el).connect(this.gain).connect(out);
  }

  start(): void {
    this.el.currentTime = 0;
    this.gain.gain.setTargetAtTime(1, this.ctx.currentTime, FADE_S / 3);
    void this.el.play().catch(() => undefined);
  }

  stop(): void {
    this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, FADE_S / 3);
    setTimeout(() => {
      this.el.pause();
    }, FADE_S * 1500);
  }
}

/**
 * Everything that makes noise on the shared display: music, effects and the
 * narrator. Custom files in /sounds/<slot>.<ext> override built-in sounds.
 */
export class AudioEngine {
  settings: AudioSettings = loadSettings();
  readonly narrator = new Narrator();
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private synth: Synth | null = null;
  private musicSynth: Synth | null = null;
  private filesBus: GainNode | null = null;
  private filePlayers = new Map<string, FileMusic>();
  private custom: Record<string, string> = {};
  private hostLines: HostLines = {};
  private currentSlot: MusicSlot | null = null;
  private current: MusicPlayer | null = null;
  private listeners = new Set<() => void>();

  get unlocked(): boolean {
    return this.ctx?.state === "running";
  }

  /** Must be called from a user gesture (browsers block autoplay). */
  async unlock(): Promise<void> {
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.sfxBus = ctx.createGain();
      this.sfxBus.connect(ctx.destination);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = MUSIC_VOLUME;
      this.musicBus.connect(ctx.destination);
      // A touch of filtering keeps the synth music mellow under the voice.
      const warmth = ctx.createBiquadFilter();
      warmth.type = "lowpass";
      warmth.frequency.value = 4200;
      warmth.connect(this.musicBus);
      this.filesBus = ctx.createGain();
      this.filesBus.connect(this.musicBus);
      this.synth = new Synth(ctx, this.sfxBus);
      this.musicSynth = new Synth(ctx, warmth);
      this.narrator.onSpeaking = (speaking) => {
        this.duck(speaking);
      };
      await Promise.all([this.loadCustom(), this.loadHostLines()]);
    }
    await this.ctx.resume();
    const wanted = this.currentSlot;
    this.currentSlot = null;
    this.music(wanted);
    this.emit();
  }

  private async loadHostLines(): Promise<void> {
    try {
      const res = await fetch("/api/host-lines");
      if (res.ok) this.hostLines = (await res.json()) as HostLines;
    } catch {
      this.hostLines = {};
    }
  }

  private async loadCustom(): Promise<void> {
    try {
      const res = await fetch("/api/sounds");
      if (res.ok) this.custom = (await res.json()) as Record<string, string>;
    } catch {
      this.custom = {};
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    this.listeners.forEach((l) => {
      l();
    });
  }

  update(patch: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...patch };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    if (patch.music !== undefined) {
      const slot = this.currentSlot;
      this.current?.stop();
      this.current = null;
      this.currentSlot = null;
      this.music(slot);
    }
    if (patch.voice === false) this.narrator.stop();
    this.emit();
  }

  sfx(slot: SfxSlot): void {
    if (!this.settings.sfx || !this.synth || !this.unlocked) return;
    const url = this.custom[slot];
    if (url) {
      const el = new Audio(url);
      void el.play().catch(() => undefined);
    } else {
      playSynthSfx(this.synth, slot);
    }
  }

  /** Switch the background loop; null for silence. Same slot keeps playing. */
  music(slot: MusicSlot | null): void {
    if (slot === this.currentSlot) return;
    this.current?.stop();
    this.current = null;
    this.currentSlot = slot;
    if (!slot || !this.settings.music || !this.musicSynth || !this.unlocked)
      return;
    this.current = this.playerFor(slot, this.musicSynth);
    this.current.start();
  }

  private playerFor(slot: MusicSlot, synth: Synth): MusicPlayer {
    const url = this.custom[slot];
    if (!url || !this.ctx || !this.filesBus) return new SynthMusic(synth, slot);
    // One media element per track: WebAudio allows only one source per element.
    let player = this.filePlayers.get(slot);
    if (!player) {
      player = new FileMusic(this.ctx, this.filesBus, url);
      this.filePlayers.set(slot, player);
    }
    return player;
  }

  /** Say one of the host's pre-recorded lines for `game`/`key` (see backend/data/host.json). */
  host(
    game: string,
    key: string,
    rng: () => number = Math.random,
  ): Promise<void> {
    const variants = this.hostLines[game]?.[key] ?? [];
    const line = variants[Math.floor(rng() * variants.length)];
    return line ? this.say(line) : Promise.resolve();
  }

  say(text: string): Promise<void> {
    if (!this.settings.voice || !this.unlocked) return Promise.resolve();
    return this.narrator.speak(text);
  }

  private duck(speaking: boolean): void {
    if (!this.ctx || !this.musicBus) return;
    const target = speaking ? DUCKED_VOLUME : MUSIC_VOLUME;
    this.musicBus.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
  }
}
