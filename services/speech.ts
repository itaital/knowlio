import { useSyncExternalStore } from 'react';
import type { LanguageCode } from '../i18n/languages';

// Reads text aloud with the voices the device already has (the Web Speech API): no service is
// called, nothing leaves the device, and it works offline wherever the device voice does.

// Chrome cuts an utterance off after about 15 seconds and Android refuses very long ones, so text is
// spoken in short pieces, one utterance at a time.
export const MAX_CHUNK_LENGTH = 180;
// Chrome can ignore a speak() that follows a cancel() too closely.
const RESTART_DELAY_MS = 80;
// Some browsers fill the voice list without ever firing "voiceschanged".
const VOICE_POLL_MS = 500;
const VOICE_POLL_LIMIT = 10;
// Android Chrome sometimes never fires "end" for an utterance. Past this time the piece is skipped,
// and after MAX_STALLS in a row the device is taken to be broken and the reading stops.
const STALL_BASE_MS = 8_000;
const STALL_PER_CHAR_MS = 150;
const MAX_STALLS = 2;

function getSynth(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return null;
  return window.speechSynthesis ?? null;
}

// "he" for "he-IL", for Android's "he_IL" and for the old Hebrew code "iw".
function baseLanguage(tag: string): string {
  const base = tag.toLowerCase().split(/[-_]/)[0];
  return base === 'iw' ? 'he' : base;
}

function languageTag(tag: string): string {
  return tag.replace('_', '-').replace(/^iw(?=-|$)/i, 'he');
}

function deviceLanguageTags(): string[] {
  const tags = navigator.languages?.length ? navigator.languages : [navigator.language];
  return tags.filter(Boolean).map((tag) => languageTag(tag).toLowerCase());
}

// The best voice for a language: one that works offline, then one in the device's own language
// variant (en-GB before en-US on a British phone), then the system default. Network voices need
// a connection and are skipped while offline.
export function pickVoice(
  voices: readonly SpeechSynthesisVoice[],
  language: LanguageCode,
  { online = true, preferred = [] }: { online?: boolean; preferred?: readonly string[] } = {},
): SpeechSynthesisVoice | null {
  const ranked = voices
    .filter((voice) => baseLanguage(voice.lang) === language && (voice.localService || online))
    .map((voice, index) => {
      const variant = preferred.indexOf(languageTag(voice.lang).toLowerCase());
      return { voice, rank: [voice.localService ? 0 : 1, variant >= 0 ? variant : preferred.length, voice.default ? 0 : 1, index] };
    })
    .sort((a, b) => a.rank.reduce((difference, value, position) => difference || value - b.rank[position], 0));
  return ranked[0]?.voice ?? null;
}

function usableVoice(language: LanguageCode): SpeechSynthesisVoice | null {
  const synth = getSynth();
  return synth ? pickVoice(synth.getVoices(), language, { online: navigator.onLine, preferred: deviceLanguageTags() }) : null;
}

export function canSpeak(language: LanguageCode): boolean {
  return usableVoice(language) !== null;
}

// Voices load late (Chrome fires "voiceschanged" when they are ready) and network voices come and
// go with the connection, so what canSpeak() answers can change while the page is open.
export function subscribeVoices(onChange: () => void): () => void {
  const synth = getSynth();
  if (!synth) return () => {};
  synth.addEventListener('voiceschanged', onChange);
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);

  let polls = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const poll = () => {
    if (synth.getVoices().length > 0 || polls >= VOICE_POLL_LIMIT) return;
    polls++;
    timer = setTimeout(() => {
      onChange();
      poll();
    }, VOICE_POLL_MS);
  };
  poll();

  return () => {
    clearTimeout(timer);
    synth.removeEventListener('voiceschanged', onChange);
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

// Chrome only starts loading its voices on the first call. Asking now means the list is usually
// ready by the time the first page is drawn, so the Listen button does not pop in late.
getSynth()?.getVoices();

export function useCanSpeak(language: LanguageCode): boolean {
  return useSyncExternalStore(subscribeVoices, () => canSpeak(language), () => false);
}

// Sentences end at . ! ? … (plus closing quotes or brackets) followed by a space, so "3.14" stays whole.
const SENTENCE_END = /[.!?…]+["'”’)\]״]*\s+/g;
const CLAUSE_END = /[,;:]\s+/g;

// Cuts the text after every match, keeping the delimiter with the piece before it.
function splitAfter(text: string, pattern: RegExp): string[] {
  const pieces: string[] = [];
  let start = 0;
  for (const match of text.matchAll(pattern)) {
    const end = match.index + match[0].length;
    pieces.push(text.slice(start, end).trim());
    start = end;
  }
  pieces.push(text.slice(start).trim());
  return pieces.filter(Boolean);
}

// Puts neighbouring pieces back together while they fit.
function pack(pieces: string[], maxLength: number): string[] {
  const chunks: string[] = [];
  for (const piece of pieces) {
    const last = chunks.at(-1);
    if (last !== undefined && last.length + 1 + piece.length <= maxLength) chunks[chunks.length - 1] = `${last} ${piece}`;
    else chunks.push(piece);
  }
  return chunks;
}

// A sentence that is too long is cut at its commas, then at its words, and a word that is too long
// is cut wherever it falls.
function fit(sentence: string, maxLength: number): string[] {
  if (sentence.length <= maxLength) return [sentence];
  const clauses = splitAfter(sentence, CLAUSE_END);
  if (clauses.length > 1) return pack(clauses.flatMap((clause) => fit(clause, maxLength)), maxLength);
  const words = sentence.split(' ');
  if (words.length > 1) return pack(words.flatMap((word) => fit(word, maxLength)), maxLength);
  return Array.from({ length: Math.ceil(sentence.length / maxLength) }, (_, index) => sentence.slice(index * maxLength, (index + 1) * maxLength));
}

// Text in pieces of at most maxLength characters, cut at sentence ends where possible.
export function splitIntoChunks(text: string, maxLength = MAX_CHUNK_LENGTH): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  return pack(splitAfter(clean, SENTENCE_END).flatMap((sentence) => fit(sentence, maxLength)), maxLength);
}

interface Reading {
  chunks: string[];
  index: number;
  voice: SpeechSynthesisVoice;
  // Chrome and Safari can garbage-collect an utterance that is still being spoken, and then its "end"
  // never arrives. Keeping it here keeps it alive. Only the current utterance's events count.
  utterance: SpeechSynthesisUtterance | null;
  timer: ReturnType<typeof setTimeout> | undefined;
  stalls: number;
}

// There is one reading at a time.
let reading: Reading | null = null;
const speakingListeners = new Set<() => void>();

export function isSpeaking(): boolean {
  return reading !== null;
}

export function subscribeSpeaking(onChange: () => void): () => void {
  speakingListeners.add(onChange);
  return () => {
    speakingListeners.delete(onChange);
  };
}

export function useIsSpeaking(): boolean {
  return useSyncExternalStore(subscribeSpeaking, isSpeaking, () => false);
}

function notifySpeaking(): void {
  speakingListeners.forEach((listener) => listener());
}

function finish(current: Reading): void {
  if (reading !== current) return;
  clearTimeout(current.timer);
  reading = null;
  window.removeEventListener('pagehide', stop);
  notifySpeaking();
}

// Ends the reading and silences the device. Returns whether there was a reading to end.
function halt(): boolean {
  const current = reading;
  if (!current) return false;
  current.utterance = null;
  finish(current);
  getSynth()?.cancel();
  return true;
}

function speakChunk(current: Reading): void {
  const synth = getSynth();
  const text = current.chunks[current.index];
  if (reading !== current) return;
  if (!synth || text === undefined) return finish(current);

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = current.voice;
  // Android picks its engine by the language tag, not by the voice.
  utterance.lang = languageTag(current.voice.lang);
  const isCurrent = () => reading === current && current.utterance === utterance;
  utterance.onend = () => {
    if (!isCurrent()) return;
    clearTimeout(current.timer);
    current.stalls = 0;
    current.index++;
    if (current.index < current.chunks.length) speakChunk(current);
    else finish(current);
  };
  // Cancelling (ours or another page's) also reports an error; ours was dropped above by isCurrent().
  utterance.onerror = () => {
    if (isCurrent()) finish(current);
  };
  current.utterance = utterance;
  current.timer = setTimeout(() => skipStalled(current, utterance), STALL_BASE_MS + text.length * STALL_PER_CHAR_MS);
  try {
    synth.speak(utterance);
  } catch (error) {
    console.error('Could not read aloud', error);
    finish(current);
  }
}

function skipStalled(current: Reading, utterance: SpeechSynthesisUtterance): void {
  if (reading !== current || current.utterance !== utterance) return;
  current.stalls++;
  if (current.stalls >= MAX_STALLS) {
    halt();
    return;
  }
  current.utterance = null;
  getSynth()?.cancel();
  current.index++;
  if (current.index >= current.chunks.length) return finish(current);
  current.timer = setTimeout(() => speakChunk(current), RESTART_DELAY_MS);
}

// Reads the segments in the voice of the language, one short utterance after the other, replacing a
// reading in progress. Each segment is followed by a pause. Returns false when there is nothing to
// read or no voice to read it with.
export function speak(segments: readonly string[], language: LanguageCode): boolean {
  const synth = getSynth();
  const voice = usableVoice(language);
  const chunks = segments.flatMap((segment) => splitIntoChunks(segment));
  if (!synth || !voice || chunks.length === 0) return false;

  const replaced = halt();
  const current: Reading = { chunks, index: 0, voice, utterance: null, timer: undefined, stalls: 0 };
  reading = current;
  // Chrome keeps speaking across a reload, so a page that is left must silence the device.
  window.addEventListener('pagehide', stop);
  notifySpeaking();

  if (replaced || synth.speaking || synth.pending) {
    // Speech that is still going (the reading just replaced, or one from before a reload) is cancelled,
    // and the new reading starts a moment later because Chrome can drop a speak() that comes right after.
    if (!replaced) synth.cancel();
    current.timer = setTimeout(() => speakChunk(current), RESTART_DELAY_MS);
  } else {
    speakChunk(current);
  }
  return reading === current;
}

export function stop(): void {
  halt();
}
