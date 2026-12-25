export const REPLY_MODE_OPTIONS = [
  { key: 'flat', label: '平铺' },
  { key: 'thread', label: '树状' },
] as const;

export type ReplyDisplayMode = (typeof REPLY_MODE_OPTIONS)[number]['key'];

/** 原引用模式（含早期布尔开关）现在由树状模式承接。 */
export function resolveReplyDisplayMode(saved: string | null | undefined): ReplyDisplayMode {
  return saved === 'thread' || saved === 'quote' || saved === '1' ? 'thread' : 'flat';
}
