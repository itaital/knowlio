import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateDays, validateIndex } from './lib/content.mjs';
import { DEFAULT_CONTENT_DIR, listDayDates, readDays, readJson } from './lib/contentStore.mjs';

// Validates public/content: every day file, the repeat rules across days, and index.json.
export function validateContentDir(contentDir) {
  const errors = [];
  const days = readDays(contentDir);

  for (const day of days.filter((entry) => entry.error)) {
    errors.push(`${day.date}: cannot read ${day.date}.json (${day.error})`);
  }
  errors.push(...validateDays(days.filter((entry) => !entry.error)));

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
  const dirArg = process.argv.slice(2).find((arg) => arg.startsWith('--dir='));
  const contentDir = dirArg ? dirArg.slice('--dir='.length) : DEFAULT_CONTENT_DIR;
  const { errors, dayCount } = validateContentDir(contentDir);

  if (errors.length) {
    for (const error of errors) console.error(`Content validation failed: ${error}`);
    process.exit(1);
  }
  console.log(`Content validation passed (${dayCount} day${dayCount === 1 ? '' : 's'} in ${contentDir}).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
