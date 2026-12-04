import fs from 'node:fs';
import path from 'node:path';

const MANUAL_DIR = path.resolve(import.meta.dirname, '..', 'manual');

export interface ManualChapter {
  slug: string;
  title: string;
  markdown: string;
}

const CHAPTER_ORDER = [
  'overview',
  'armory',
  'weapons',
  'ballistics',
  'sensors',
  'stages',
  'radio',
  'scoring',
  'api-rules',
];

export function loadManualChapters(): ManualChapter[] {
  const chapters: ManualChapter[] = [];
  for (const slug of CHAPTER_ORDER) {
    const filePath = path.join(MANUAL_DIR, `${slug}.md`);
    if (!fs.existsSync(filePath)) continue;
    const markdown = fs.readFileSync(filePath, 'utf8');
    const firstLine = markdown.split('\n')[0] ?? slug;
    const title = firstLine.replace(/^#+\s*/, '').trim();
    chapters.push({ slug, title, markdown });
  }
  return chapters;
}

export function getManualChapter(slug: string): ManualChapter | null {
  const safe = slug.replace(/[^a-z0-9-]/gi, '');
  const filePath = path.join(MANUAL_DIR, `${safe}.md`);
  if (!fs.existsSync(filePath)) return null;
  const markdown = fs.readFileSync(filePath, 'utf8');
  const title = (markdown.split('\n')[0] ?? safe).replace(/^#+\s*/, '').trim();
  return { slug: safe, title, markdown };
}
