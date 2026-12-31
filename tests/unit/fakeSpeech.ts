import { vi } from 'vitest';

// A stand-in for the browser's speechSynthesis, behaving like Chrome where it matters: utterances are
// handed over one by one, the test decides when each one ends or fails, and cancel() reports the
// utterances it dropped as "canceled" errors.

export interface VoiceSpec {
  lang: string;
  name?: string;
  localService?: boolean;
  default?: boolean;
}

export function makeVoice({ lang, name = `Voice ${lang}`, localService = true, default: isDefault = false }: VoiceSpec): SpeechSynthesisVoice {
  return { lang, name, localService, default: isDefault, voiceURI: name } as SpeechSynthesisVoice;
}

export class FakeUtterance {
  text: string;
  lang = '';
  voice: SpeechSynthesisVoice | null = null;
  rate = 1;
  pitch = 1;
  volume = 1;
  onstart: ((event: Event) => void) | null = null;
  onend: ((event: Event) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;

  constructor(text = '') {
    this.text = text;
  }
}

export class FakeSpeechSynthesis extends EventTarget {
  voices: SpeechSynthesisVoice[] = [];
  // Every utterance handed to speak(), in order.
  spoken: FakeUtterance[] = [];
  cancelCalls = 0;
  // Settable by a test to pretend that speech from an earlier page is still going.
  speaking = false;
  pending = false;
  private queue: FakeUtterance[] = [];

  getVoices(): SpeechSynthesisVoice[] {
    return [...this.voices];
  }

  speak(utterance: FakeUtterance): void {
    this.spoken.push(utterance);
    this.queue.push(utterance);
    this.refresh();
  }

  cancel(): void {
    this.cancelCalls++;
    const dropped = this.queue;
    this.queue = [];
    this.refresh();
    for (const utterance of dropped) utterance.onerror?.({ error: 'canceled' });
  }

  pause(): void {}

  resume(): void {}

  // The utterance the engine is saying right now.
  get current(): FakeUtterance | undefined {
    return this.queue[0];
  }

  // The engine finished the current utterance.
  finishCurrent(): void {
    const utterance = this.queue.shift();
    this.refresh();
    utterance?.onend?.(new Event('end'));
  }

  failCurrent(error = 'synthesis-failed'): void {
    const utterance = this.queue.shift();
    this.refresh();
    utterance?.onerror?.({ error });
  }

  // The device finished loading its voices.
  setVoices(voices: SpeechSynthesisVoice[]): void {
    this.voices = voices;
    this.dispatchEvent(new Event('voiceschanged'));
  }

  private refresh(): void {
    this.speaking = this.queue.length > 0;
    this.pending = this.queue.length > 1;
  }
}

// Replaces window.speechSynthesis and SpeechSynthesisUtterance; undo with vi.unstubAllGlobals().
export function installFakeSpeech(voices: SpeechSynthesisVoice[] = []): FakeSpeechSynthesis {
  const synth = new FakeSpeechSynthesis();
  synth.voices = voices;
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  return synth;
}
