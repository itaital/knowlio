import fs from 'node:fs';
import path from 'node:path';
import { isDateKey } from './content.mjs';

export const DEFAULT_CONTENT_DIR = 'public/content';

const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;

export function listDayDates(contentDir) {
  if (!fs.existsSync(contentDir)) return [];
  return fs
    .readdirSync(contentDir)
    .map((name) => DAY_FILE.exec(name)?.[1])
    .filter((date) => date && isDateKey(date))
    .sort();
}

export function dayFilePath(contentDir, date) {
  return path.join(contentDir, `${date}.json`);
}

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

// Reads every day file. Files that cannot be parsed come back as { date, error }.
export function readDays(contentDir) {
  return listDayDates(contentDir).map((date) => {
    try {
      return { date, bundle: readJson(dayFilePath(contentDir, date)) };
    } catch (error) {
      return { date, bundle: null, error: error.message };
    }
  });
}

// Windows can briefly lock a file (antivirus, indexer), so retry the rename a few times.
function renameWithRetry(from, to) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      if (attempt >= 6 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) {
        fs.rmSync(from, { force: true });
        throw error;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 * attempt);
    }
  }
}

function writeFileAtomic(file, text) {
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, text, 'utf8');
  renameWithRetry(temp, file);
}

export function formatJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function writeIndex(contentDir) {
  fs.mkdirSync(contentDir, { recursive: true });
  const dates = listDayDates(contentDir);
  writeFileAtomic(path.join(contentDir, 'index.json'), formatJson(dates));
  return dates;
}

// A day file is only ever written whole, then the index is rebuilt from the files on disk.
export function writeDay(contentDir, bundle) {
  fs.mkdirSync(contentDir, { recursive: true });
  writeFileAtomic(dayFilePath(contentDir, bundle.date), formatJson(bundle));
  writeIndex(contentDir);
}
