/**
 * The game host's voice. Only plays lines recorded ahead of time
 * (tools/narrate); anything not recorded is silently skipped.
 */
export class Narrator {
  onSpeaking: (speaking: boolean) => void = () => undefined;
  private current: HTMLAudioElement | null = null;
  private token = 0;

  stop(): void {
    this.token += 1;
    this.current?.pause();
    this.current = null;
    this.onSpeaking(false);
  }

  /** Play a recorded line, interrupting any previous one. Resolves when finished. */
  speak(text: string): Promise<void> {
    this.stop();
    const token = this.token;
    return new Promise<void>((resolve) => {
      const el = new Audio(narrationUrl(text));
      this.current = el;
      const finish = (): void => {
        if (token === this.token) this.onSpeaking(false);
        resolve();
      };
      el.onplaying = () => {
        if (token === this.token) this.onSpeaking(true);
      };
      el.onended = finish;
      el.onerror = finish; // not recorded: stay quiet
      el.play().catch(finish);
    });
  }
}

export function narrationUrl(text: string): string {
  return `/api/narration?text=${encodeURIComponent(text)}`;
}
