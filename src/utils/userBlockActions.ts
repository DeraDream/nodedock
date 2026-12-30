import {
  addServerBlockedMember,
  removeServerBlockedMember,
  type ServerBlockedMember,
} from '@/api/account';

export function findServerBlockedMember(list: readonly ServerBlockedMember[], username: string) {
  const name = username.trim().toLowerCase();
  return list.find((item) => item.block_member_name.trim().toLowerCase() === name);
}

/** The add endpoint takes a name; the delete endpoint takes the ID returned by the list. */
export async function toggleServerBlock(username: string, existing?: ServerBlockedMember) {
  if (existing) {
    await removeServerBlockedMember(existing.block_member_id);
    return 'removed' as const;
  }
  await addServerBlockedMember(username.trim());
  return 'added' as const;
}
