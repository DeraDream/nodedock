import { addServerBlockedMember, removeServerBlockedMember } from '@/api/account';
import { findServerBlockedMember, toggleServerBlock } from '@/utils/userBlockActions';

jest.mock('@/api/account', () => ({
  addServerBlockedMember: jest.fn(),
  removeServerBlockedMember: jest.fn(),
}));

beforeEach(() => jest.resetAllMocks());

describe('NodeSeek block selection', () => {
  const existing = { block_member_id: 702, block_member_name: 'UserName' };

  it('matches the server list by username without case or surrounding spaces', () => {
    expect(findServerBlockedMember([existing], ' username ')).toEqual(existing);
    expect(findServerBlockedMember([existing], 'another')).toBeUndefined();
  });

  it('adds the current username, not its UID', async () => {
    await expect(toggleServerBlock(' UserName ')).resolves.toBe('added');
    expect(addServerBlockedMember).toHaveBeenCalledWith('UserName');
    expect(removeServerBlockedMember).not.toHaveBeenCalled();
  });

  it('removes the server list UID and leaves local state untouched', async () => {
    await expect(toggleServerBlock('UserName', existing)).resolves.toBe('removed');
    expect(removeServerBlockedMember).toHaveBeenCalledWith(702);
    expect(addServerBlockedMember).not.toHaveBeenCalled();
  });

  it('propagates server errors so the UI does not show success', async () => {
    jest.mocked(addServerBlockedMember).mockRejectedValueOnce(new Error('服务器拒绝'));
    await expect(toggleServerBlock('UserName')).rejects.toThrow('服务器拒绝');
  });
});
