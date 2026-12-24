import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { hasQualityRules, validateDays, validateIndex } from './lib/content.mjs';
import { DEFAULT_CONTENT_DIR, listDayDates, readDays, readJson } from './lib/contentStore.mjs';
import { validateQualityDays } from './lib/qualityRules.mjs';
import { DEFAULT_BANK_PATH, loadQuoteBank, validateBankData } from './lib/quoteBank.mjs';

// Validates public/content: every day file, the repeat rules across days, and index.json. Days written by
// the current generator (contentVersion 2) are also checked against the quote bank and the variety rules.
export function validateContentDir(contentDir, { bankPath = DEFAULT_BANK_PATH } = {}) {
  const errors = [];
  const days = readDays(contentDir);

  for (const day of days.filter((entry) => entry.error)) {
    errors.push(`${day.date}: cannot read ${day.date}.json (${day.error})`);
  }
  const readable = days.filter((entry) => !entry.error);
  errors.push(...validateDays(readable));

  if (readable.some((day) => hasQualityRules(day.bundle))) {
    let bank;
    try {
      bank = loadQuoteBank(bankPath);
      errors.push(...validateBankData(bank).map((error) => `${bankPath}: ${error}`));
    } catch (error) {
      errors.push(`${bankPath}: cannot read the quote bank (${error.message})`);
    }
    errors.push(...validateQualityDays(readable, { bank }));
  }

  const indexFile = path.join(contentDir, 'index.json');
  if (!fs.existsSync(indexFile)) {
    errors.push('index.json: file is missing');
  } else {
    try {
      errors.push(...validateIndex(readJson(indexFile), listDayDates(contentDir)));
    } catch (error) {
      errors.push(`index.json: cannot read (${error.message})`);
    }
  }

  return { errors, dayCount: days.length };
}

function main() {
  const option = (name) => process.argv.slice(2).find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const contentDir = option('dir') ?? DEFAULT_CONTENT_DIR;
  const { errors, dayCount } = validateContentDir(contentDir, { bankPath: option('bank') ?? DEFAULT_BANK_PATH });

  if (errors.length) {
    for (const error of errors) console.error(`Content validation failed: ${error}`);
    process.exit(1);
  }
  console.log(`Content validation passed (${dayCount} day${dayCount === 1 ? '' : 's'} in ${contentDir}).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
