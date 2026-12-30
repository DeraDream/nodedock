import type { Member } from '@/api/types';
import type { MemberProfileDetail } from '@/utils/accountParsers';

/** Merge a single account/getInfo response with the space page's avatar and other metadata. */
export function mergeMemberProfileDetail(
  base: Member,
  detail: MemberProfileDetail,
  options: { includeReadme: boolean; avatarBaseUrl: string },
): Member {
  return {
    ...base,
    id: detail.uid,
    username: detail.username || base.username,
    avatar: base.avatar ?? `${options.avatarBaseUrl}/avatar/${detail.uid}.png`,
    bio: detail.bio || base.bio,
    readme: options.includeReadme ? detail.readme : base.readme,
    badges: [...new Set([...(base.badges ?? []), ...(detail.badges ?? [])])],
    collectionCount: detail.collectionCount ?? base.collectionCount,
    created: detail.created ?? base.created,
    rank: detail.rank ?? base.rank,
    coin: detail.coin ?? base.coin,
    stardust: detail.stardust ?? base.stardust,
    nPost: detail.nPost ?? base.nPost,
    nComment: detail.nComment ?? base.nComment,
    follows: detail.follows ?? base.follows,
    fans: detail.fans ?? base.fans,
  };
}
