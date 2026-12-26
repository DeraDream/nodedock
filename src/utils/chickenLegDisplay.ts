export function chickenLegDisplay(
  count: number | undefined,
  givenByMe: boolean,
): { label: string; active: boolean } {
  const safeCount =
    typeof count === 'number' && Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  return { label: safeCount > 0 ? String(safeCount) : givenByMe ? '' : '鸡腿', active: givenByMe };
}
