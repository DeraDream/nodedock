import { prepareStardustTransfer, sendStardustTransfer } from '@/api/stardustTransfer';
import { requestNodeSeekJson } from '@/api/client';
import {
  fetchNodeSeekJsonViaWebView,
  isNodeSeekWebActionHostMounted,
} from '@/services/nodeseekWebActionBridge';

jest.mock('@/api/client', () => ({ requestNodeSeekJson: jest.fn() }));
jest.mock('@/api/web', () => ({ ensureCsrfToken: jest.fn(async () => 'csrf') }));
jest.mock('@/services/nodeseekWebActionBridge', () => ({
  fetchNodeSeekJsonViaWebView: jest.fn(),
  isNodeSeekWebActionHostMounted: jest.fn(() => false),
}));

beforeEach(() => {
  jest.mocked(requestNodeSeekJson).mockReset();
  jest.mocked(fetchNodeSeekJsonViaWebView).mockReset();
  jest.mocked(isNodeSeekWebActionHostMounted).mockReturnValue(false);
});

it('verifies the fixed receiver ID and requires an explicit successful response and name', async () => {
  jest.mocked(requestNodeSeekJson).mockResolvedValueOnce({ success: true, receiver_name: 'alice' });
  await expect(prepareStardustTransfer(123, 456)).resolves.toBe('alice');
  expect(requestNodeSeekJson).toHaveBeenCalledWith(
    '/api/stardust/payment-prepare',
    expect.objectContaining({
      method: 'POST',
      body: { receiver_id: 123, origin: 'https://www.nodeseek.com' },
    }),
  );
  jest.mocked(requestNodeSeekJson).mockResolvedValueOnce({ success: true });
  await expect(prepareStardustTransfer(123, 456)).rejects.toThrow();
});

it('sends a normal transfer once, without ref_id, and distinguishes confirmed results', async () => {
  jest.mocked(requestNodeSeekJson).mockResolvedValueOnce({ success: true });
  await expect(sendStardustTransfer(123, 10, 456)).resolves.toEqual({ status: 'success' });
  expect(requestNodeSeekJson).toHaveBeenCalledTimes(1);
  expect(requestNodeSeekJson).toHaveBeenCalledWith(
    '/api/stardust/send',
    expect.objectContaining({
      method: 'POST',
      body: { member_id: 123, diff: 10 },
    }),
  );
  jest.mocked(requestNodeSeekJson).mockResolvedValueOnce({ success: false, message: '余额不足' });
  await expect(sendStardustTransfer(123, 10, 456)).resolves.toEqual({
    status: 'rejected',
    message: '余额不足',
  });
  jest.mocked(requestNodeSeekJson).mockResolvedValueOnce({});
  await expect(sendStardustTransfer(123, 10, 456)).resolves.toEqual({ status: 'unknown' });
});

it('does not retry an ambiguous network error and rejects invalid values before sending', async () => {
  jest.mocked(requestNodeSeekJson).mockRejectedValueOnce(new Error('timeout'));
  await expect(sendStardustTransfer(123, 10, 456)).rejects.toThrow('timeout');
  expect(requestNodeSeekJson).toHaveBeenCalledTimes(1);
  await expect(sendStardustTransfer(123, -1, 456)).rejects.toThrow();
  await expect(sendStardustTransfer(123, 1.5, 456)).rejects.toThrow();
  expect(requestNodeSeekJson).toHaveBeenCalledTimes(1);
});

it('uses the member profile as the request context for user-card transfers', async () => {
  jest.mocked(requestNodeSeekJson).mockResolvedValueOnce({ success: true, receiver_name: 'alice' });
  await expect(prepareStardustTransfer(123)).resolves.toBe('alice');
  expect(requestNodeSeekJson).toHaveBeenCalledWith(
    '/api/stardust/payment-prepare',
    expect.objectContaining({ refererPath: '/space/123' }),
  );
  jest.mocked(isNodeSeekWebActionHostMounted).mockReturnValue(true);
  jest.mocked(fetchNodeSeekJsonViaWebView).mockResolvedValueOnce({ success: true });
  await expect(sendStardustTransfer(123, 5)).resolves.toEqual({ status: 'success' });
  expect(fetchNodeSeekJsonViaWebView).toHaveBeenCalledWith(
    expect.objectContaining({ pagePath: '/space/123' }),
  );
});

it('uses the authenticated bridge without a second fallback request', async () => {
  jest.mocked(isNodeSeekWebActionHostMounted).mockReturnValue(true);
  jest.mocked(fetchNodeSeekJsonViaWebView).mockResolvedValueOnce({ success: true });
  await expect(sendStardustTransfer(123, 10, 456)).resolves.toEqual({ status: 'success' });
  expect(fetchNodeSeekJsonViaWebView).toHaveBeenCalledWith(
    expect.objectContaining({
      apiPath: '/api/stardust/send',
      method: 'POST',
      body: { member_id: 123, diff: 10 },
    }),
  );
  expect(requestNodeSeekJson).not.toHaveBeenCalled();
});
