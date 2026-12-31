export interface ReleaseNoteItem {
  title: string;
  description: string;
}

export interface ReleaseNoteSection {
  title: string;
  items: ReleaseNoteItem[];
}

export interface ReleaseNotesVersion {
  version: string;
  sections: ReleaseNoteSection[];
}

function plainText(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .trim();
}

/** Keep explicit changelog sections; older uncategorized entries remain under 更新. */
export function parseReleaseNotes(markdown: string): ReleaseNotesVersion[] {
  const versions: ReleaseNotesVersion[] = [];
  let version: ReleaseNotesVersion | undefined;
  let section: ReleaseNoteSection | undefined;
  let lastItem: ReleaseNoteItem | undefined;
  for (const line of markdown.split(/\r?\n/)) {
    const versionMatch = /^##\s+v?(\d+\.\d+\.\d+)(?:\s|$)/.exec(line);
    if (versionMatch) {
      version = { version: versionMatch[1], sections: [] };
      versions.push(version);
      section = undefined;
      lastItem = undefined;
      continue;
    }
    if (/^##\s+/.test(line)) {
      version = undefined;
      section = undefined;
      lastItem = undefined;
      continue;
    }
    if (!version) continue;
    const sectionMatch = /^###\s+(.+?)\s*$/.exec(line);
    if (sectionMatch) {
      section = { title: plainText(sectionMatch[1]), items: [] };
      version.sections.push(section);
      lastItem = undefined;
      continue;
    }
    const itemMatch = /^-\s+(.+)$/.exec(line);
    if (itemMatch) {
      if (!section) {
        section = { title: '更新', items: [] };
        version.sections.push(section);
      }
      const content = itemMatch[1];
      const titleMatch = /^\*\*(.+?)\*\*[：:]?\s*(.*)$/.exec(content);
      lastItem = titleMatch
        ? { title: plainText(titleMatch[1]), description: plainText(titleMatch[2]) }
        : { title: '', description: plainText(content) };
      section.items.push(lastItem);
      continue;
    }
    if (lastItem && /^\s{2,}\S/.test(line)) {
      lastItem.description += `\n${plainText(line.trim())}`;
    }
  }
  return versions
    .map((entry) => ({
      ...entry,
      sections: entry.sections.filter((item) => item.items.length > 0),
    }))
    .filter((entry) => entry.sections.length > 0);
}

export function releaseNotesForVersion(
  entries: ReleaseNotesVersion[],
  current: string,
): ReleaseNotesVersion[] {
  const parse = (value: string) =>
    /^\d+\.\d+\.\d+$/.test(value) ? value.split('.').map(Number) : null;
  const target = parse(current);
  if (!target) return [];
  return entries.filter((entry) => {
    const value = parse(entry.version);
    if (!value) return false;
    for (let index = 0; index < 3; index++) {
      if (value[index] !== target[index]) return value[index] < target[index];
    }
    return true;
  });
}
