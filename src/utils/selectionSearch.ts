import { router } from 'expo-router';

/** Open a separate search screen so returning preserves the originating page. */
export function searchSelectedText(text: string): void {
  const query = text.trim().replace(/\s+/g, ' ').slice(0, 100);
  if (!query) return;
  router.push({ pathname: '/selection-search', params: { q: query } });
}
