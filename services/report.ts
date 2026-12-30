import { GITHUB_REPO, REPORT_FORM_URL, SITE_URL } from '../config';
import { type ContentItem, type ItemType, quoted } from './contentItems';

// Values put into the report. Type and language are stable codes (quote/fact/person, en/he)
// so the form responses are easy to filter.
export interface ReportFields {
  date: string;
  language: string;
  type: ItemType;
  text: string;
}

// The pre-filled Google Form link must contain these values (any case) in place of the answers.
export const REPORT_PLACEHOLDERS: Record<string, keyof ReportFields> = {
  DATE: 'date',
  LANGUAGE: 'language',
  TYPE: 'type',
  TEXT: 'text',
};

// Keeps the link well below URL length limits (Hebrew grows 6x when URL-encoded).
export const MAX_REPORT_TEXT = 700;

export function truncateText(text: string, max = MAX_REPORT_TEXT): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function itemReportText(item: ContentItem): string {
  const text = quoted(item.text, item.language);
  if (item.type === 'quote') return item.author ? `${text} - ${item.author}` : text;
  return item.heading ? `${item.heading}: ${item.text}` : item.text;
}

export function reportFields(item: ContentItem): ReportFields {
  return {
    date: item.date,
    language: item.language,
    type: item.type,
    text: truncateText(itemReportText(item)),
  };
}

// The Google Form link with the placeholders replaced, or null when the template is not usable.
export function buildFormReportUrl(template: string, fields: ReportFields): string | null {
  let url: URL;
  try {
    url = new URL(template);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  let replaced = 0;
  for (const [name, value] of [...url.searchParams.entries()]) {
    const field = REPORT_PLACEHOLDERS[value.trim().toUpperCase()];
    if (field) {
      url.searchParams.set(name, fields[field]);
      replaced++;
    }
  }
  return replaced > 0 ? url.href : null;
}

export interface IssueText {
  title: string;
  body: string;
}

export function buildIssueReportUrl(issue: IssueText, repo = GITHUB_REPO): string {
  const url = new URL(`https://github.com/${repo}/issues/new`);
  url.searchParams.set('title', issue.title);
  url.searchParams.set('body', issue.body);
  return url.href;
}

// Link of the reported day, so the maintainer can open it directly.
export function reportPageUrl(fields: ReportFields, siteUrl = SITE_URL): string {
  return `${siteUrl}/?date=${fields.date}&lang=${fields.language}`;
}

// The Google Form when VITE_REPORT_FORM_URL is set and valid, otherwise a pre-filled GitHub issue.
export function buildReportUrl(
  fields: ReportFields,
  issueText: (fields: ReportFields, pageUrl: string) => IssueText,
  formTemplate = REPORT_FORM_URL,
): string {
  const formUrl = formTemplate ? buildFormReportUrl(formTemplate, fields) : null;
  return formUrl ?? buildIssueReportUrl(issueText(fields, reportPageUrl(fields)));
}
