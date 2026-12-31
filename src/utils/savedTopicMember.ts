import type { TopicSummary } from '@/api/types';

function validUid(uid: unknown): uid is number {
  return typeof uid === 'number' && Number.isSafeInteger(uid) && uid > 0;
}

/** 仅在作者一致时补全 UID，避免帖子数据变化时把其他人的 UID 写给当前作者。 */
export function fillSavedTopicMember<T extends TopicSummary>(saved: T, source: TopicSummary): T {
  if (saved.id !== source.id || !source.member || !validUid(source.member.id)) return saved;
  if (!saved.member) return { ...saved, member: source.member };
  if (
    validUid(saved.member.id) ||
    saved.member.username.trim().toLowerCase() !== source.member.username.trim().toLowerCase()
  )
    return saved;
  return { ...saved, member: { ...saved.member, id: source.member.id } };
}
