import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { LanguageContent } from '../../types';
import { daySpeechSegments } from '../../services/daySpeech';
import { MAX_CHUNK_LENGTH, canSpeak, isSpeaking, pickVoice, speak, splitIntoChunks, stop, subscribeSpeaking, subscribeVoices } from '../../services/speech';
import { type FakeSpeechSynthesis, installFakeSpeech, makeVoice } from './fakeSpeech';
import { makeDay } from './fixtures';

const EN_US = makeVoice({ lang: 'en-US', name: 'English (US)' });
const HE_IL = makeVoice({ lang: 'he-IL', name: 'Hebrew' });

afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  delete (navigator as { onLine?: unknown }).onLine;
});

describe('pickVoice', () => {
  test('only picks a voice of the requested language', () => {
    expect(pickVoice([EN_US, HE_IL], 'he')).toBe(HE_IL);
    expect(pickVoice([EN_US], 'he')).toBeNull();
    expect(pickVoice([], 'en')).toBeNull();
  });

  test('knows the old "iw" and the underscore spellings of Hebrew', () => {
    const legacy = makeVoice({ lang: 'iw_IL' });
    const underscore = makeVoice({ lang: 'he_IL' });
    expect(pickVoice([EN_US, legacy], 'he')).toBe(legacy);
    expect(pickVoice([EN_US, underscore], 'he')).toBe(underscore);
  });

  test('prefers voices that work offline, then the device language, then the default voice', () => {
    const network = makeVoice({ lang: 'en-GB', name: 'Network GB', localService: false });
    const us = makeVoice({ lang: 'en-US', name: 'Local US' });
    const gb = makeVoice({ lang: 'en-GB', name: 'Local GB' });
    const au = makeVoice({ lang: 'en-AU', name: 'Default AU', default: true });

    expect(pickVoice([network, us], 'en', { preferred: ['en-gb'] })).toBe(us);
    expect(pickVoice([network, us, gb], 'en', { preferred: ['en-gb'] })).toBe(gb);
    expect(pickVoice([gb, us], 'en', { preferred: ['en-us', 'en-gb'] })).toBe(us);
    expect(pickVoice([us, gb, au], 'en')).toBe(au);
  });

  test('network voices are only usable while online', () => {
    const network = makeVoice({ lang: 'he-IL', localService: false });
    expect(pickVoice([network], 'he', { online: true })).toBe(network);
    expect(pickVoice([network], 'he', { online: false })).toBeNull();
  });
});

describe('splitIntoChunks', () => {
  test('keeps short text in one chunk and tidies the white space', () => {
    expect(splitIntoChunks('  One.\n Two.   Three.  ')).toEqual(['One. Two. Three.']);
    expect(splitIntoChunks('   ')).toEqual([]);
  });

  test('starts a new chunk at a sentence end when the next sentence does not fit', () => {
    expect(splitIntoChunks('One. Two. Three.', 10)).toEqual(['One. Two.', 'Three.']);
    expect(splitIntoChunks('שלום עולם. מה שלומך? טוב מאוד!', 15)).toEqual(['שלום עולם.', 'מה שלומך?', 'טוב מאוד!']);
  });

  test('splits a long sentence at its commas', () => {
    expect(splitIntoChunks('aaaa bbbb, cccc dddd, eeee ffff, gggg hhhh', 25)).toEqual(['aaaa bbbb, cccc dddd,', 'eeee ffff, gggg hhhh']);
  });

  test('splits a long sentence without punctuation between words, and never loses a word', () => {
    const text = Array.from({ length: 100 }, (_, index) => `word${index}`).join(' ');
    const chunks = splitIntoChunks(text, 50);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 50)).toBe(true);
    expect(chunks.join(' ')).toBe(text);
  });

  test('cuts a word that is longer than a chunk', () => {
    expect(splitIntoChunks('x'.repeat(50), 20)).toEqual(['x'.repeat(20), 'x'.repeat(20), 'x'.repeat(10)]);
  });

  test('does not treat the dot inside a number as the end of a sentence', () => {
    expect(splitIntoChunks('Pi is 3.14 today.', 10)).toEqual(['Pi is 3.14', 'today.']);
  });
});

describe('voices that load late', () => {
  let synth: FakeSpeechSynthesis;
  beforeEach(() => {
    synth = installFakeSpeech();
  });

  test('there is no voice until the device has one for the language', () => {
    expect(canSpeak('en')).toBe(false);
    synth.setVoices([EN_US]);
    expect(canSpeak('en')).toBe(true);
    expect(canSpeak('he')).toBe(false);
  });

  test('tells subscribers when the voices arrive (voiceschanged)', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeVoices(listener);
    expect(listener).not.toHaveBeenCalled();

    synth.setVoices([HE_IL]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(canSpeak('he')).toBe(true);

    unsubscribe();
    synth.setVoices([HE_IL, EN_US]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('finds voices that arrive without any event (some Android and iOS browsers)', () => {
    vi.useFakeTimers();
    const listener = vi.fn();
    const unsubscribe = subscribeVoices(listener);

    synth.voices = [HE_IL];
    vi.advanceTimersByTime(5_000);

    expect(listener).toHaveBeenCalled();
    expect(canSpeak('he')).toBe(true);
    unsubscribe();
  });

  test('stops looking for voices when nobody is listening or after a while', () => {
    vi.useFakeTimers();
    const listener = vi.fn();
    subscribeVoices(listener)();
    vi.advanceTimersByTime(60_000);
    expect(listener).not.toHaveBeenCalled();

    const patient = vi.fn();
    const unsubscribe = subscribeVoices(patient);
    vi.advanceTimersByTime(60_000);
    const calls = patient.mock.calls.length;
    vi.advanceTimersByTime(60_000);
    expect(patient).toHaveBeenCalledTimes(calls);
    unsubscribe();
  });

  test('network voices only count while online, and subscribers hear about connection changes', () => {
    synth.setVoices([makeVoice({ lang: 'he-IL', localService: false })]);
    const listener = vi.fn();
    const unsubscribe = subscribeVoices(listener);
    expect(canSpeak('he')).toBe(true);

    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    window.dispatchEvent(new Event('offline'));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(canSpeak('he')).toBe(false);

    unsubscribe();
  });

  test('a browser without speech synthesis has no voice and reads nothing', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    expect(canSpeak('en')).toBe(false);
    expect(speak(['Hello.'], 'en')).toBe(false);
    expect(isSpeaking()).toBe(false);
    expect(() => subscribeVoices(() => {})()).not.toThrow();
  });
});

describe('speak and stop', () => {
  let synth: FakeSpeechSynthesis;
  beforeEach(() => {
    synth = installFakeSpeech([EN_US, HE_IL]);
  });

  const spokenText = () => synth.spoken.map((utterance) => utterance.text);
  // The device finishes every utterance it is given, until nothing is left to say.
  const finishAll = () => {
    for (let guard = 0; synth.current && guard < 200; guard++) synth.finishCurrent();
  };

  test('reads the segments one at a time, in order, and then is idle again', () => {
    expect(speak(['First segment.', 'Second segment.'], 'en')).toBe(true);
    expect(isSpeaking()).toBe(true);
    expect(spokenText()).toEqual(['First segment.']);

    synth.finishCurrent();
    expect(spokenText()).toEqual(['First segment.', 'Second segment.']);
    expect(isSpeaking()).toBe(true);

    synth.finishCurrent();
    expect(isSpeaking()).toBe(false);
    expect(spokenText()).toHaveLength(2);
  });

  test('speaks with the device voice and its language tag (Android picks the engine by the tag)', () => {
    speak(['שלום.'], 'he');
    expect(synth.spoken[0].voice).toBe(HE_IL);
    expect(synth.spoken[0].lang).toBe('he-IL');
    stop();

    const legacy = makeVoice({ lang: 'iw_IL' });
    synth.voices = [legacy];
    speak(['שלום.'], 'he');
    expect(synth.spoken[1].voice).toBe(legacy);
    expect(synth.spoken[1].lang).toBe('he-IL');
  });

  test('splits long text into short utterances and reads all of it', () => {
    const sentence = 'This is one sentence of the long text that goes on and on.';
    const text = Array(20).fill(sentence).join(' ');
    speak([text], 'en');
    finishAll();

    expect(spokenText().length).toBeGreaterThan(1);
    expect(spokenText().every((chunk) => chunk.length <= MAX_CHUNK_LENGTH)).toBe(true);
    expect(spokenText().join(' ')).toBe(text);
    expect(isSpeaking()).toBe(false);
  });

  test('tells subscribers when reading starts and ends', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeSpeaking(listener);

    speak(['One.'], 'en');
    expect(listener).toHaveBeenCalledTimes(1);
    synth.finishCurrent();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  test('stop() silences the voice and ignores the late events of the old utterance', () => {
    speak(['One.', 'Two.'], 'en');
    const first = synth.current!;

    stop();
    expect(isSpeaking()).toBe(false);
    expect(synth.cancelCalls).toBe(1);

    first.onend?.(new Event('end'));
    expect(spokenText()).toEqual(['One.']);
    expect(isSpeaking()).toBe(false);
  });

  test('stop() leaves the speech engine alone when nothing was started here', () => {
    stop();
    expect(synth.cancelCalls).toBe(0);
  });

  test('does not start without a voice for the language, or with nothing to read', () => {
    synth.voices = [EN_US];
    expect(speak(['שלום.'], 'he')).toBe(false);
    expect(speak(['  ', ''], 'en')).toBe(false);
    expect(isSpeaking()).toBe(false);
    expect(synth.spoken).toHaveLength(0);
  });

  test('waits a moment after cancelling speech left over from an earlier page (Chrome drops a speak() right after a cancel)', () => {
    vi.useFakeTimers();
    synth.speaking = true;

    expect(speak(['One.'], 'en')).toBe(true);
    expect(synth.cancelCalls).toBe(1);
    expect(synth.spoken).toHaveLength(0);
    expect(isSpeaking()).toBe(true);

    vi.advanceTimersByTime(500);
    expect(spokenText()).toEqual(['One.']);
  });

  test('starting again replaces the reading in progress, and the old reading cannot interfere', () => {
    vi.useFakeTimers();
    speak(['Old one.', 'Old two.'], 'en');
    const old = synth.current!;

    speak(['New one.'], 'en');
    expect(spokenText()).toEqual(['Old one.']);
    vi.advanceTimersByTime(500);
    old.onend?.(new Event('end'));

    expect(spokenText()).toEqual(['Old one.', 'New one.']);
    expect(isSpeaking()).toBe(true);
  });

  test('a speech error ends the reading', () => {
    speak(['One.', 'Two.'], 'en');
    synth.failCurrent('synthesis-failed');
    expect(isSpeaking()).toBe(false);
    expect(spokenText()).toEqual(['One.']);
  });

  test('a speak() call that throws ends the reading instead of leaving it stuck', () => {
    vi.spyOn(synth, 'speak').mockImplementation(() => {
      throw new Error('not allowed');
    });
    expect(speak(['One.'], 'en')).toBe(false);
    expect(isSpeaking()).toBe(false);
  });

  test('moves on when the device never reports the end of an utterance', () => {
    vi.useFakeTimers();
    speak(['One.', 'Two.', 'Three.'], 'en');

    vi.advanceTimersToNextTimer();
    vi.advanceTimersToNextTimer();

    expect(spokenText()).toEqual(['One.', 'Two.']);
    expect(isSpeaking()).toBe(true);
  });

  test('gives up when the device stays silent', () => {
    vi.useFakeTimers();
    speak(['One.', 'Two.', 'Three.'], 'en');
    vi.runAllTimers();

    expect(spokenText()).toEqual(['One.', 'Two.']);
    expect(isSpeaking()).toBe(false);
  });

  test('stops when the page is left or reloaded', () => {
    speak(['One.', 'Two.'], 'en');
    window.dispatchEvent(new Event('pagehide'));
    expect(isSpeaking()).toBe(false);
    expect(synth.cancelCalls).toBe(1);
  });
});

describe('the spoken script of a day', () => {
  const DATE = '2026-12-24';
  const day = makeDay(DATE);

  test('English: the date, then quotes with their authors, facts and people, each section with its title', () => {
    expect(daySpeechSegments(day.languages.en, DATE, 'en')).toEqual([
      'Thursday, December 24, 2026.',
      'Quotes of the Day.',
      'Imagination is the discovering faculty (2026-12-24).',
      'Ada Lovelace.',
      'Second quote of 2026-12-24.',
      'Marie Curie.',
      'Interesting Knowledge.',
      'Fact title 2026-12-24.',
      'Fact text for 2026-12-24.',
      'Who Were They.',
      'Person 2026-12-24.',
      'Biography for 2026-12-24.',
    ]);
  });

  test('Hebrew: the Hebrew date, titles and content', () => {
    expect(daySpeechSegments(day.languages.he, DATE, 'he')).toEqual([
      'יום חמישי, 24 בדצמבר 2026.',
      'ציטוטים יומיים.',
      'הדמיון הוא כושר הגילוי (2026-12-24).',
      'עדה לאבלייס.',
      'ציטוט שני של 2026-12-24.',
      'מארי קירי.',
      'פינת הידע.',
      'עובדה 2026-12-24.',
      'טקסט העובדה 2026-12-24.',
      'מי הם היו.',
      'אישיות 2026-12-24.',
      'ביוגרפיה 2026-12-24.',
    ]);
  });

  test('a biography that starts with the name is read as it is, and a quote without an author has no author line', () => {
    const content: LanguageContent = {
      quoteOfTheDay: ['A quote without an author'],
      interestingKnowledge: [],
      whoWereThey: [{ name: 'Leo Tolstoy', bio: 'Leo Tolstoy was a Russian writer.' }],
    };
    expect(daySpeechSegments(content, DATE, 'en')).toEqual([
      'Thursday, December 24, 2026.',
      'Quotes of the Day.',
      'A quote without an author.',
      'Who Were They.',
      'Leo Tolstoy was a Russian writer.',
    ]);
  });

  test('has nothing to read for a day without content', () => {
    expect(daySpeechSegments({ quoteOfTheDay: [], interestingKnowledge: [], whoWereThey: [] }, DATE, 'en')).toEqual([]);
  });
});
