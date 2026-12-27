import { getDevicePrefs, loadDevicePrefs, setShowUserSignatures } from '@/store/devicePrefs';
import { getPrefItem, setPrefItem, STORAGE_KEYS } from '@/store/storage';

jest.mock('@/store/storage', () => ({
  STORAGE_KEYS: {
    IMAGE_WIFI_ONLY: 'wifi',
    CLIPBOARD_LINK_DETECT: 'clipboard',
    LIST_SWIPE_ACTIONS: 'swipe',
    SILENT_CHALLENGE_VERIFY: 'silent',
    IMAGE_CACHE_LIMIT_MB: 'cache',
    SHOW_PINNED_TOPICS: 'pinned',
    AUTO_MINIMIZE_TAB_BAR: 'tab',
    TELEGRAM_CLIENT: 'telegram',
    SHOW_USER_SIGNATURES: 'signatures',
  },
  getPrefItem: jest.fn(async () => null),
  setPrefItem: jest.fn(async () => {}),
}));

it('defaults to showing signatures and persists the switch', async () => {
  expect(getDevicePrefs().showUserSignatures).toBe(true);
  await loadDevicePrefs();
  expect(getDevicePrefs().showUserSignatures).toBe(true);
  expect(getPrefItem).toHaveBeenCalledWith(STORAGE_KEYS.SHOW_USER_SIGNATURES);
  setShowUserSignatures(false);
  expect(getDevicePrefs().showUserSignatures).toBe(false);
  expect(setPrefItem).toHaveBeenCalledWith(STORAGE_KEYS.SHOW_USER_SIGNATURES, '0');
  setShowUserSignatures(true);
  expect(setPrefItem).toHaveBeenCalledWith(STORAGE_KEYS.SHOW_USER_SIGNATURES, '1');
});
