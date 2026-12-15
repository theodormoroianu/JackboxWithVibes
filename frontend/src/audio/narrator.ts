/**
 * The game host's voice. Uses the backend's Piper voice when installed,
 * otherwise the browser's built-in speech synthesis.
 */
export class Narrator {
  onSpeaking: (speaking: boolean) => void = () => undefined;
  private neural = false;
  private current: HTMLAudioElement | null = null;
  private browserVoice: SpeechSynthesisVoice | null = null;
  private token = 0;

  get usingNeuralVoice(): boolean {
    return this.neural;
  }

  async init(): Promise<void> {
    try {
      const res = await fetch("/api/tts/status");
      if (res.ok) this.neural = ((await res.json()) as { available: boolean }).available;
    } catch {
      this.neural = false;
    }
    if (!this.neural && "speechSynthesis" in window) this.pickBrowserVoice();
  }

  private pickBrowserVoice(): void {
    const choose = (): void => {
      const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
      const preferred = ["Google UK English Male", "Daniel", "Alex", "Google US English"];
      this.browserVoice =
        preferred.map((n) => voices.find((v) => v.name.includes(n))).find(Boolean) ??
        voices[0] ??
        null;
    };
    choose();
    window.speechSynthesis.onvoiceschanged = choose;
  }

  /** Ask the server to prepare lines ahead of time so they play instantly. */
  prefetch(texts: string[], later = false): void {
    const unique = [...new Set(texts.filter((t) => t.trim()))];
    if (!this.neural || unique.length === 0) return;
    void fetch("/api/tts/prefetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts: unique, later }),
    }).catch(() => undefined);
  }

  stop(): void {
    this.token += 1;
    this.current?.pause();
    this.current = null;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    this.onSpeaking(false);
  }

  /** Speak a line, interrupting any previous one. Resolves when finished. */
  speak(text: string): Promise<void> {
    this.stop();
    const token = this.token;
    this.onSpeaking(true);
    const done = (): void => {
      if (token === this.token) this.onSpeaking(false);
    };
    const promise = this.neural ? this.speakNeural(text) : this.speakBrowser(text);
    return promise.finally(done);
  }

  private speakNeural(text: string): Promise<void> {
    return new Promise((resolve) => {
      const el = new Audio(ttsUrl(text));
      this.current = el;
      el.onended = () => {
        resolve();
      };
      el.onerror = () => {
        resolve();
      };
      el.play().catch(() => {
        resolve();
      });
    });
  }

  private speakBrowser(text: string): Promise<void> {
    if (!("speechSynthesis" in window)) return Promise.resolve();
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      if (this.browserVoice) u.voice = this.browserVoice;
      u.rate = 1.08;
      u.pitch = 1.1;
      u.onend = () => {
        resolve();
      };
      u.onerror = () => {
        resolve();
      };
      window.speechSynthesis.speak(u);
    });
  }
}

export function ttsUrl(text: string): string {
  return `/api/tts?text=${encodeURIComponent(text)}`;
}
