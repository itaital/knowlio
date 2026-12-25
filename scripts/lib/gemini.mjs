// The only module that talks to Gemini. To switch AI provider, replace this file or point the
// generator at another module with --provider=<path> (see docs/daily-content.md).
//
// A provider is any object with:
//   generateDay({ date, recent, previousErrors, quotes, categories }) => Promise<{ languages: { en, he } }>
//   reviewDay({ date, bundle, previousProblems }) =>
//     Promise<{ approved, problems: string[], replaceQuotes: number[], fixes: [{ path, value }] }>
//   reviseDay({ date, draft, problems, quotes, categories }) => Promise<{ languages: { en, he } }>   (optional)
// `recent` is { quotes: string[], factTitles: string[] } to avoid repeating, `previousErrors` lists why the
// previous attempt for this date was rejected (may be empty), `quotes` are today's 3 sourced quotes
// ({ text, author, source }) and `categories` the topics of the 5 facts, in order.
//
// Errors thrown by a provider may carry `transient: true` (temporary outage or rate limit, worth trying the
// same step again later) or `quotaExhausted: true` (daily quota used up; the run should stop).

export const DEFAULT_MODEL = 'gemini-helium';
const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta/models';
const SERVER_STATUS = new Set([500, 502, 503, 504]);

// Minimum time between the starts of two requests. Each call already takes 1-4 minutes, so this only
// matters for quick answers; it keeps the run below 3 requests per minute.
export const MIN_INTERVAL_MS = 20_000;
// 429 per-minute limits: wait the server's retryDelay (or 60 s) and retry, up to this many times per call.
export const MAX_RATE_LIMIT_RETRIES = 6;
export const DEFAULT_RETRY_DELAY_MS = 60_000;
// 5xx and network errors: exponential backoff with jitter, 20 s, 40 s, 80 s, 160 s, 300 s (capped).
export const MAX_SERVER_RETRIES = 5;
export const SERVER_BACKOFF_BASE_MS = 20_000;
export const SERVER_BACKOFF_MAX_MS = 300_000;

const languageSchema = {
  type: 'object',
  properties: {
    quoteOfTheDay: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3 },
    whoWereThey: {
      type: 'array',
      minItems: 3,
      maxItems: 3,
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, bio: { type: 'string' } },
        required: ['name', 'bio'],
      },
    },
    interestingKnowledge: {
      type: 'array',
      minItems: 5,
      maxItems: 5,
      items: {
        type: 'object',
        properties: { title: { type: 'string' }, text: { type: 'string' } },
        required: ['title', 'text'],
      },
    },
  },
  required: ['quoteOfTheDay', 'whoWereThey', 'interestingKnowledge'],
};

export const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    languages: {
      type: 'object',
      properties: { en: languageSchema, he: languageSchema },
      required: ['en', 'he'],
    },
  },
  required: ['languages'],
};

export const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    approved: { type: 'boolean' },
    problems: { type: 'array', items: { type: 'string' } },
    replaceQuotes: { type: 'array', items: { type: 'integer' } },
    fixes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { path: { type: 'string' }, value: { type: 'string' } },
        required: ['path', 'value'],
      },
    },
  },
  required: ['approved', 'problems', 'replaceQuotes', 'fixes'],
};

const SYSTEM_PROMPT = `You are the editor of Knowlio, a daily knowledge app for all ages. Each day you write one page of content in English and Hebrew.

You are given today's 3 quotes. They are sourced quotes from Wikiquote and are fixed: never change, shorten or replace the English wording or the author.

For EACH language block write exactly:
1. quoteOfTheDay: the 3 given quotes in the given order, each one string formatted "Quote text - Author Name" (a space, a hyphen, a space; no quotation marks around the quote). In "en" copy the English text exactly.
2. whoWereThey: 3 entries {name, bio}, one per quote author, in the same order. "name" must be exactly the author name used in that language's quote. "bio" is 20-45 words of verifiable facts: who they were, when they lived, what they are known for.
3. interestingKnowledge: 5 entries {title, text}, one per given category, in the given order. "title" is short (up to 8 words). "text" is one paragraph of 40-60 words with verifiable facts only; no myths, invented numbers or vague claims.

Accuracy rules: state numbers, dates and places precisely (for example "surface freshwater", "professional premiere"). Avoid "only", "first", "largest" and similar superlatives unless they are undisputed; otherwise qualify them ("one of the", "the first recorded").

Language rules:
- The "en" block is written in English and contains no Hebrew.
- The "he" block is written in natural, idiomatic modern Hebrew, as a native writer would phrase it, not a literal translation or calque, with correct gender and number agreement, and without niqqud (vowel points). It presents the same three people, the same three quotes and the same five facts as the English block. For each quote use its established Hebrew translation when one exists; otherwise translate it faithfully, keeping its tense and meaning. Write author names in Hebrew script with their common Hebrew spelling, and spell each name the same way in the quote and in the biography. Use standard Hebrew terms (for example "המים המתוקים העיליים", "מתכת מותכת", "הרשת העולמית").

Content rules: suitable for all ages. No current politics or politicians, no contested religious claims, no graphic violence, no medical advice.

Style rules: plain text only, no markdown, HTML, emojis or line breaks inside strings. Never reuse a fact title, or cover the same fact as one in the "already used" list you are given.`;

const REVISE_PROMPT = `${SYSTEM_PROMPT}

You are now revising an existing draft. Fix exactly the listed problems and keep every other field word for word. Return the whole corrected page.`;

const REVIEW_PROMPT = `You are the fact checker of Knowlio, a daily knowledge app for all ages. You receive one day of content in English ("en") and Hebrew ("he") as JSON. Review it strictly and return a verdict.

Check:
1. Facts: every statement in interestingKnowledge and whoWereThey is accurate and verifiable (dates, numbers, names, places, records). Flag anything false, exaggerated, mythical or doubtful. Flag "only", "first", "largest" and other superlatives that are contested or depend on definitions (for example "the only continent in all four hemispheres", which Asia and Oceania arguably share).
2. Quotes: each English quote is attributed to the right person, and whoWereThey describes that same person, in the same order. Each Hebrew quote faithfully renders the English quote (meaning and tense).
3. Hebrew: natural, grammatical modern Hebrew (no calques, correct gender and number agreement, standard terms), without niqqud; each name is spelled the same way everywhere in the Hebrew block; the Hebrew block covers the same people, quotes and facts as the English block.
4. Sensitive content: nothing about current politics or politicians, no contested religious claims, no graphic violence, no medical advice; everything suits all ages.

Return JSON:
- "approved": true only when there are no problems.
- "problems": each problem as one short, specific sentence naming the language and field (for example "he: interestingKnowledge[2].text says ... but ...").
- "fixes": for every problem you can fix by rewriting a field, one fix {path, value} with the complete corrected field. Paths: "en.whoWereThey[i].bio", "he.whoWereThey[i].name", "he.whoWereThey[i].bio", "he.quoteOfTheDay[i]" (the whole "Quote - Author" string), "en.interestingKnowledge[i].title", "en.interestingKnowledge[i].text" and the same for "he". When a fact changes, fix both languages. Keep fact texts at 40-60 words and biographies at 20-45 words. The English quotes and English names come from a sourced quote bank and cannot be changed.
- "replaceQuotes": the indexes (0-2) of English quotes that are themselves unsuitable (sensitive, misattributed, a poor translation, or meaningless without context) and must be swapped for another quote; leave it empty when only the Hebrew wording around a quote needs fixing.

Report real errors only, not stylistic preferences.`;

export function buildUserPrompt({ date, recent, previousErrors = [], quotes = [], categories = [] }) {
  const lines = [`Write the Knowlio page for ${date}.`];

  if (quotes.length) {
    lines.push('', "Today's quotes (fixed, in this order):");
    lines.push(...quotes.map((quote, index) => `${index + 1}. "${quote.text}" - ${quote.author} (source: ${quote.source})`));
  }
  if (categories.length) {
    lines.push('', `Fact categories, one fact each, in this order: ${categories.join(', ')}.`);
  }
  if (recent?.factTitles?.length) {
    lines.push('', 'Already used fact titles (do not reuse these or cover the same fact):');
    lines.push(...recent.factTitles.map((title) => `- ${title}`));
  }
  if (!quotes.length && recent?.quotes?.length) {
    lines.push('', 'Already used quotes (do not reuse these quotes; prefer authors not seen recently):');
    lines.push(...recent.quotes.map((quote) => `- ${quote}`));
  }
  if (previousErrors.length) {
    lines.push('', 'Your previous attempt was rejected. Fix every one of these problems:');
    lines.push(...previousErrors.slice(0, 20).map((error) => `- ${error}`));
  }
  return lines.join('\n');
}

function pageView(bundle) {
  const view = JSON.parse(JSON.stringify({ languages: bundle.languages }));
  for (const content of Object.values(view.languages)) {
    delete content.quoteSources;
    for (const fact of content.interestingKnowledge ?? []) delete fact.category;
  }
  return view;
}

export function buildReviseUserPrompt({ date, draft, problems = [], quotes = [], categories = [] }) {
  const lines = [`Revise the Knowlio page for ${date}.`, '', 'Problems to fix (change nothing else):'];
  lines.push(...problems.slice(0, 25).map((problem) => `- ${problem}`));
  if (quotes.length) {
    lines.push('', "Today's quotes (fixed, in this order):");
    lines.push(...quotes.map((quote, index) => `${index + 1}. "${quote.text}" - ${quote.author} (source: ${quote.source})`));
  }
  if (categories.length) lines.push('', `Fact categories, in order: ${categories.join(', ')}.`);
  lines.push('', 'Current draft:', JSON.stringify(pageView(draft), null, 2));
  return lines.join('\n');
}

export function buildReviewPrompt({ date, bundle, previousProblems = [] }) {
  const lines = [`Review the Knowlio page for ${date}:`, '', JSON.stringify(pageView(bundle), null, 2)];
  if (previousProblems.length) {
    lines.push('', 'An earlier review of this page found these problems, which have since been corrected. Check that they are fixed:');
    lines.push(...previousProblems.slice(0, 25).map((problem) => `- ${problem}`));
  }
  return lines.join('\n');
}

function extractJson(text) {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(trimmed);
}

function parseDurationMs(value) {
  const match = /^(\d+(?:\.\d+)?)s$/.exec(String(value ?? '').trim());
  return match ? Math.ceil(Number(match[1]) * 1000) : undefined;
}

// Reads a Google API error body: { error: { code, status, message, details: [QuotaFailure, RetryInfo, ...] } }.
export function parseGeminiError(status, bodyText) {
  let body;
  try {
    body = JSON.parse(bodyText);
  } catch {
    body = undefined;
  }
  const error = body?.error ?? {};
  const details = Array.isArray(error.details) ? error.details : [];
  const violations = details.flatMap((detail) => (Array.isArray(detail?.violations) ? detail.violations : []));
  const quotaIds = violations.map((violation) => violation.quotaId).filter(Boolean);
  const quotaValues = violations.map((violation) => violation.quotaValue).filter(Boolean);
  const retryDelayMs = details.map((detail) => parseDurationMs(detail?.retryDelay)).find((ms) => ms !== undefined);
  const message = String(error.message ?? bodyText ?? '').split(/\n|(?<=\.)\s/)[0].slice(0, 160);
  return {
    status,
    reason: error.status,
    message,
    quotaIds,
    quotaValues,
    retryDelayMs,
    daily: quotaIds.some((id) => /per ?day/i.test(id)),
  };
}

export function describeGeminiError(info) {
  const parts = [`HTTP ${info.status}`];
  if (info.reason) parts.push(info.reason);
  if (info.quotaIds.length) parts.push(`quotaId=${info.quotaIds.join(',')}`);
  if (info.quotaValues.length) parts.push(`quotaValue=${info.quotaValues.join(',')}`);
  if (info.retryDelayMs !== undefined) parts.push(`retryDelay=${Math.round(info.retryDelayMs / 1000)}s`);
  return `${parts.join(' ')}: ${info.message}`;
}

export function createGeminiProvider({
  apiKey,
  model = DEFAULT_MODEL,
  fetchImpl = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
  random = Math.random,
  log = (message) => console.log(message),
  minIntervalMs = MIN_INTERVAL_MS,
  maxRateLimitRetries = MAX_RATE_LIMIT_RETRIES,
  maxServerRetries = MAX_SERVER_RETRIES,
  defaultRetryDelayMs = DEFAULT_RETRY_DELAY_MS,
  serverBackoffBaseMs = SERVER_BACKOFF_BASE_MS,
  serverBackoffMaxMs = SERVER_BACKOFF_MAX_MS,
} = {}) {
  if (!apiKey) throw new Error('GEMINI_API_KEY is not set');
  let lastStart = -Infinity;
  const stats = { requests: 0, rateLimited: 0, serverErrors: 0 };

  async function pace() {
    const wait = lastStart + minIntervalMs - now();
    if (wait > 0) await sleep(wait);
    lastStart = now();
  }

  async function post(body) {
    let rateLimited = 0;
    let serverErrors = 0;
    for (;;) {
      await pace();
      stats.requests += 1;
      let info;
      try {
        const response = await fetchImpl(`${API_ROOT}/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify(body),
        });
        if (response.ok) return await response.json();
        info = parseGeminiError(response.status, await response.text());
      } catch (error) {
        info = { status: 'network', reason: error.code, message: error.message, quotaIds: [], quotaValues: [], daily: false };
      }
      const description = describeGeminiError(info);

      if (info.status === 429) {
        stats.rateLimited += 1;
        if (info.daily) throw Object.assign(new Error(`Gemini daily quota exhausted (${description})`), { quotaExhausted: true });
        rateLimited += 1;
        if (rateLimited > maxRateLimitRetries) {
          throw Object.assign(new Error(`Gemini still rate limited after ${maxRateLimitRetries} waits (${description})`), { transient: true });
        }
        const wait = (info.retryDelayMs ?? defaultRetryDelayMs) + Math.round(random() * 5000);
        log(`  Gemini ${description}; waiting ${Math.round(wait / 1000)} s (rate limit ${rateLimited}/${maxRateLimitRetries})`);
        await sleep(wait);
        continue;
      }
      if (info.status === 'network' || SERVER_STATUS.has(info.status)) {
        stats.serverErrors += 1;
        serverErrors += 1;
        if (serverErrors > maxServerRetries) {
          throw Object.assign(new Error(`Gemini unavailable after ${maxServerRetries} retries (${description})`), { transient: true });
        }
        const cap = Math.min(serverBackoffMaxMs, serverBackoffBaseMs * 2 ** (serverErrors - 1));
        const wait = Math.round(cap / 2 + random() * (cap / 2));
        log(`  Gemini ${description}; retrying in ${Math.round(wait / 1000)} s (${serverErrors}/${maxServerRetries})`);
        await sleep(wait);
        continue;
      }
      throw new Error(`Gemini request failed (${description})`);
    }
  }

  async function generateJson({ system, prompt, schema, temperature }) {
    const data = await post({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, temperature },
    });

    const candidate = data?.candidates?.[0];
    const text = (candidate?.content?.parts ?? [])
      .map((part) => part.text ?? '')
      .join('');
    if (!text) {
      const reason = candidate?.finishReason ?? data?.promptFeedback?.blockReason ?? 'no candidates';
      throw new Error(`Gemini returned no content (${reason})`);
    }
    if (candidate.finishReason && candidate.finishReason !== 'STOP') {
      throw new Error(`Gemini stopped early (${candidate.finishReason})`);
    }
    try {
      return extractJson(text);
    } catch (error) {
      throw new Error(`Gemini returned invalid JSON (${error.message})`);
    }
  }

  return {
    name: `gemini:${model}`,
    stats,
    generateDay(request) {
      return generateJson({ system: SYSTEM_PROMPT, prompt: buildUserPrompt(request), schema: RESPONSE_SCHEMA, temperature: 0.9 });
    },
    reviseDay(request) {
      return generateJson({ system: REVISE_PROMPT, prompt: buildReviseUserPrompt(request), schema: RESPONSE_SCHEMA, temperature: 0.3 });
    },
    reviewDay(request) {
      return generateJson({ system: REVIEW_PROMPT, prompt: buildReviewPrompt(request), schema: REVIEW_SCHEMA, temperature: 0.1 });
    },
  };
}

export function createProviderFromEnv(env = process.env) {
  return createGeminiProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || DEFAULT_MODEL });
}
