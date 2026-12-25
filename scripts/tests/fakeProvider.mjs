// Offline stand-in for Gemini, used by the CLI end-to-end test: node scripts/generateDailyContent.mjs --provider=...
import { fakeAnswer } from './fixtures.mjs';

export function createProvider() {
  return {
    name: 'fake',
    async generateDay(request) {
      return fakeAnswer(request);
    },
    async reviseDay(request) {
      return fakeAnswer(request);
    },
    async reviewDay() {
      return { approved: true, problems: [], replaceQuotes: [], fixes: [] };
    },
  };
}
