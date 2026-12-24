// The only module that talks to Gemini. To switch AI provider, replace this file or point the
// generator at another module with --provider=<path> (see docs/daily-content.md).
//
// A provider is any object with:
//   generateDay({ date, recent, previousErrors }) => Promise<{ languages: { en, he } }>
// where `recent` is { quotes: string[], factTitles: string[] } to avoid repeating, and
// `previousErrors` lists why the previous attempt for this date was rejected (may be empty).

export const DEFAULT_MODEL = 'gemini-helium';
const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta/models';
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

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

const SYSTEM_PROMPT = `You are the editor of Knowlio, a daily knowledge app. Each day you write one page of content in English and Hebrew.

For EACH language block write exactly:
1. quoteOfTheDay: 3 quotes, each one string formatted "Quote text - Author Name" (a space, a hyphen, a space; no quotation marks around the quote). Choose well-known quotes with solid, genuine attribution (documented in the author's own writing, speeches or interviews). Never use disputed, apocryphal or commonly misattributed quotes. Use three different authors from different eras and fields.
2. whoWereThey: 3 entries {name, bio}, one per quote author, in the same order. "name" must be exactly the author name used in the quote. "bio" is 20-45 words of verifiable facts: who they were, when they lived, what they are known for.
3. interestingKnowledge: 5 entries {title, text} on varied topics (science, history, nature, space, technology, culture, the human body, language). "title" is short (up to 8 words). "text" is one paragraph of 40-60 words with verifiable facts only; no myths, invented numbers or vague claims.

Language rules:
- The "en" block is written in English and contains no Hebrew.
- The "he" block is written in natural, idiomatic modern Hebrew, as a native writer would phrase it, not a literal translation. It presents the same three people, the same three quotes (use the established Hebrew rendering of each quote where one exists) and the same five facts as the English block. Author names and titles are written in Hebrew script.

Style rules: plain text only, no markdown, HTML, emojis or line breaks inside strings. Never reuse a quote or a fact title from the "already used" lists you are given.`;

export function buildUserPrompt({ date, recent, previousErrors = [] }) {
  const lines = [`Write the Knowlio page for ${date}.`];

  if (recent?.quotes?.length) {
    lines.push('', 'Already used quotes (do not reuse these quotes; prefer authors not seen recently):');
    lines.push(...recent.quotes.map((quote) => `- ${quote}`));
  }
  if (recent?.factTitles?.length) {
    lines.push('', 'Already used fact titles (do not reuse these or cover the same fact):');
    lines.push(...recent.factTitles.map((title) => `- ${title}`));
  }
  if (previousErrors.length) {
    lines.push('', 'Your previous attempt was rejected. Fix every one of these problems:');
    lines.push(...previousErrors.slice(0, 20).map((error) => `- ${error}`));
  }
  return lines.join('\n');
}

function extractJson(text) {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(trimmed);
}

export function createGeminiProvider({
  apiKey,
  model = DEFAULT_MODEL,
  fetchImpl = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  maxHttpAttempts = 4,
  baseDelayMs = 5000,
} = {}) {
  if (!apiKey) throw new Error('GEMINI_API_KEY is not set');

  async function post(body) {
    let lastError;
    for (let attempt = 1; attempt <= maxHttpAttempts; attempt += 1) {
      try {
        const response = await fetchImpl(`${API_ROOT}/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify(body),
        });
        if (response.ok) return await response.json();

        const detail = (await response.text()).slice(0, 300);
        lastError = new Error(`Gemini request failed with HTTP ${response.status}: ${detail}`);
        if (!RETRYABLE_STATUS.has(response.status)) throw Object.assign(lastError, { fatal: true });
      } catch (error) {
        if (error.fatal) throw error;
        lastError = error;
      }
      if (attempt < maxHttpAttempts) await sleep(baseDelayMs * 3 ** (attempt - 1));
    }
    throw lastError;
  }

  return {
    name: `gemini:${model}`,
    async generateDay(request) {
      const data = await post({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: buildUserPrompt(request) }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: RESPONSE_SCHEMA,
          temperature: 0.9,
        },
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
    },
  };
}

export function createProviderFromEnv(env = process.env) {
  return createGeminiProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || DEFAULT_MODEL });
}
