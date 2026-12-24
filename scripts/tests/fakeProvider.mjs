// Offline stand-in for Gemini, used by the CLI end-to-end test: node scripts/generateDailyContent.mjs --provider=...
import { makeBundle } from './fixtures.mjs';

export function createProvider() {
  return {
    name: 'fake',
    async generateDay({ date }) {
      return { languages: makeBundle(date, `fake${date.replaceAll('-', '')}`).languages };
    },
  };
}
