// The only module that talks to Gemini. To switch AI provider, replace this file or point the
// generator at another module with --provider=<path> (see docs/daily-content.md).
//
// A provider is any object with:
//   generateDay({ date, recent, previousErrors, quotes, categories }) => Promise<{ languages: { en, he } }>
//   reviewDay({ date, bundle }) => Promise<{ approved: boolean, problems: string[], replaceQuotes: number[] }>
// `recent` is { quotes: string[], factTitles: string[] } to avoid repeating, `previousErrors` lists why the
// previous attempt for this date was rejected (may be empty), `quotes` are today's 3 sourced quotes
// ({ text, author, source }) and `categories` the topics of the 5 facts, in order.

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

export const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    approved: { type: 'boolean' },
    problems: { type: 'array', items: { type: 'string' } },
    replaceQuotes: { type: 'array', items: { type: 'integer' } },
  },
  required: ['approved', 'problems', 'replaceQuotes'],
};

const SYSTEM_PROMPT = `You are the editor of Knowlio, a daily knowledge app for all ages. Each day you write one page of content in English and Hebrew.

You are given today's 3 quotes. They are sourced quotes from Wikiquote and are fixed: never change, shorten or replace the English wording or the author.

For EACH language block write exactly:
1. quoteOfTheDay: the 3 given quotes in the given order, each one string formatted "Quote text - Author Name" (a space, a hyphen, a space; no quotation marks around the quote). In "en" copy the English text exactly.
2. whoWereThey: 3 entries {name, bio}, one per quote author, in the same order. "name" must be exactly the author name used in that language's quote. "bio" is 20-45 words of verifiable facts: who they were, when they lived, what they are known for.
3. interestingKnowledge: 5 entries {title, text}, one per given category, in the given order. "title" is short (up to 8 words). "text" is one paragraph of 40-60 words with verifiable facts only; no myths, invented numbers or vague claims.

Language rules:
- The "en" block is written in English and contains no Hebrew.
- The "he" block is written in natural, idiomatic modern Hebrew, as a native writer would phrase it, not a literal translation, and without niqqud (vowel points). It presents the same three people, the same three quotes and the same five facts as the English block. For each quote use its established Hebrew translation when one exists; otherwise translate it faithfully. Write author names in Hebrew script with their common Hebrew spelling, and spell each name the same way in the quote and in the biography.

Content rules: suitable for all ages. No current politics or politicians, no contested religious claims, no graphic violence, no medical advice.

Style rules: plain text only, no markdown, HTML, emojis or line breaks inside strings. Never reuse a fact title, or cover the same fact as one in the "already used" list you are given.`;

const REVIEW_PROMPT = `You are the fact checker of Knowlio, a daily knowledge app for all ages. You receive one day of content in English ("en") and Hebrew ("he") as JSON. Review it strictly and return a verdict.

Check:
1. Facts: every statement in interestingKnowledge and whoWereThey is accurate and verifiable (dates, numbers, names, records). Flag anything false, exaggerated, mythical or doubtful.
2. Quotes: each English quote is attributed to the right person, and whoWereThey describes that same person, in the same order. Each Hebrew quote faithfully renders the English quote.
3. Hebrew: natural, grammatical modern Hebrew, without niqqud; each name is spelled the same way everywhere in the Hebrew block; the Hebrew block covers the same people, quotes and facts as the English block.
4. Sensitive content: nothing about current politics or politicians, no contested religious claims, no graphic violence, no medical advice; everything suits all ages.

Return JSON: "approved" is true only when there are no problems. "problems" lists each problem as one short, specific, actionable sentence naming the language and field (for example "he: interestingKnowledge[2] says ... but ..."). "replaceQuotes" lists the indexes (0-2) of quotes that are themselves unsuitable (sensitive, misattributed or meaningless without context) and must be swapped for another quote; leave it empty when only the wording around a quote needs fixing.`;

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

export function buildReviewPrompt({ date, bundle }) {
  const view = JSON.parse(JSON.stringify({ date, languages: bundle.languages }));
  for (const content of Object.values(view.languages)) delete content.quoteSources;
  return `Review the Knowlio page for ${date}:\n\n${JSON.stringify(view, null, 2)}`;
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
    generateDay(request) {
      return generateJson({ system: SYSTEM_PROMPT, prompt: buildUserPrompt(request), schema: RESPONSE_SCHEMA, temperature: 0.9 });
    },
    reviewDay(request) {
      return generateJson({ system: REVIEW_PROMPT, prompt: buildReviewPrompt(request), schema: REVIEW_SCHEMA, temperature: 0.1 });
    },
  };
}

export function createProviderFromEnv(env = process.env) {
  return createGeminiProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || DEFAULT_MODEL });
}
