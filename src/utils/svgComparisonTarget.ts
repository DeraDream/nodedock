/** Temporary test case: only this exact public asset and its boarding style. */
export function isSvgComparisonTarget(uri: string): boolean {
  try {
    const url = new URL(uri);
    return (
      url.protocol === 'https:' &&
      url.hostname.toLowerCase() === 'agent-api.nodeseek.org' &&
      url.pathname === '/open/server/5a4ba41d2b8c.svg' &&
      url.searchParams.get('style') === 'boarding' &&
      !url.username &&
      !url.password &&
      !url.port
    );
  } catch {
    return false;
  }
}
