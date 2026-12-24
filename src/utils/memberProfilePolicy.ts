import type { Member } from '@/api/types';

/**
 * 校验缓存/查询到的当前账号资料是否归属于当前活跃用户名，
 * 避免账号切换或退出过程中短暂暴露上一个账号的头像与资料。
 */
export function matchMemberForUsername(
  member: Member | undefined,
  activeUsername?: string,
): Member | undefined {
  if (!member) {
    return undefined;
  }
  if (
    activeUsername &&
    member.username &&
    member.username.toLowerCase() !== activeUsername.toLowerCase()
  ) {
    return undefined;
  }
  return member;
}

/**
 * 首页顶部仅用于展示头像时，若本地已缓存可用头像则跳过冷启动全量资料请求；
 * 当本地无可用头像缓存时按需拉取补全。
 */
export function shouldFetchCurrentMemberForHome(localAvatar?: string): boolean {
  return !localAvatar?.trim();
}

/**
 * 若当前会话头像带有换头像后的时间戳版本号（`?v=...`），而后续页面观测到同路径无版本号头像（`/avatar/{uid}.png`），
 * 保留带版本号的 URL，防止旧缓存头像回退覆盖新头像。
 */
const LOCAL_AVATAR_PROTECTION_MS = 12 * 60 * 60 * 1000;

export function preserveVersionedAvatarUrl(
  prevAvatar?: string,
  observedAvatar?: string,
  nowMs = Date.now(),
): string | undefined {
  if (!observedAvatar) return prevAvatar;
  if (!prevAvatar) return observedAvatar;

  if (prevAvatar.startsWith('file:')) {
    const localMatch = prevAvatar.match(/avatar-(\d+)-(\d+)\.png$/i);
    const remoteMatch = observedAvatar.match(/\/avatar\/(\d+)\.png(?:$|[?#])/i);
    if (localMatch && remoteMatch && localMatch[1] === remoteMatch[1]) {
      const stamp = Number(localMatch[2]);
      if (Number.isFinite(stamp) && nowMs - stamp < LOCAL_AVATAR_PROTECTION_MS) {
        return prevAvatar;
      }
    }
    return observedAvatar;
  }

  if (!prevAvatar.includes('?v=')) return observedAvatar;
  const prevBase = prevAvatar.split('?')[0];
  const observedBase = observedAvatar.split('?')[0];
  return prevBase === observedBase ? prevAvatar : observedAvatar;
}
