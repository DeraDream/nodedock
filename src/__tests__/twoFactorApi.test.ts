import { changeTwoFactor, fetchTwoFactorStatus } from '@/api/account';
import { requestNodeSeekJson } from '@/api/client';

jest.mock('@/api/client', () => {
  const actual = jest.requireActual('@/api/client');
  return { ...actual, requestNodeSeekJson: jest.fn() };
});

const request = jest.mocked(requestNodeSeekJson);

describe('two-factor account API', () => {
  beforeEach(() => request.mockReset());

  it('reads enabled and disabled states without guessing', async () => {
    request.mockResolvedValueOnce({ success: true, enabled: true });
    await expect(fetchTwoFactorStatus()).resolves.toBe(true);
    expect(request).toHaveBeenCalledWith(
      '/api/account/otp-status',
      expect.objectContaining({ refererPath: '/setting' }),
    );
    request.mockResolvedValueOnce({ success: true, enabled: false });
    await expect(fetchTwoFactorStatus()).resolves.toBe(false);
    request.mockResolvedValueOnce({ success: true });
    await expect(fetchTwoFactorStatus()).rejects.toThrow();
  });

  it('sends a single create or remove request with the provided password', async () => {
    request.mockResolvedValueOnce({
      success: true,
      secret: 'TESTSECRET',
      uri: 'otpauth://totp/test?secret=TESTSECRET',
    });
    await expect(changeTwoFactor('create', 'test-password')).resolves.toEqual({
      secret: 'TESTSECRET',
      uri: 'otpauth://totp/test?secret=TESTSECRET',
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenLastCalledWith(
      '/api/account/otp',
      expect.objectContaining({
        method: 'POST',
        body: { action: 'create', password: 'test-password' },
      }),
    );
    request.mockResolvedValueOnce({ success: true });
    await changeTwoFactor('remove', 'test-password');
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith(
      '/api/account/otp',
      expect.objectContaining({
        method: 'POST',
        body: { action: 'remove', password: 'test-password' },
      }),
    );
  });

  it('does not retry a failed write', async () => {
    request.mockRejectedValueOnce(new Error('network error'));
    await expect(changeTwoFactor('create', 'test-password')).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
  });
});
