export interface ParsedChipLabel {
  title: string;
  badgeCount: number | null;
}

const TRAILING_COUNT_REGEX = /^(.*?)\s*\((\d+)\)\s*$/;

export function parseCategoryChipLabel(rawLabel: string): ParsedChipLabel {
  const match = rawLabel.match(TRAILING_COUNT_REGEX);
  if (!match) {
    return { title: rawLabel, badgeCount: null };
  }
  const count = Number(match[2]);
  return {
    title: match[1].trim() || rawLabel,
    badgeCount: Number.isFinite(count) && count > 0 ? count : null,
  };
}
