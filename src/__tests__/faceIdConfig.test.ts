import appConfig from '../../app.json';

describe('iOS Face ID configuration', () => {
  it('keeps the usage description enabled in the secure-store plugin', () => {
    const plugin = appConfig.expo.plugins.find(
      (entry) => Array.isArray(entry) && entry[0] === 'expo-secure-store',
    );
    expect(Array.isArray(plugin)).toBe(true);
    const options = (plugin as [string, { faceIDPermission: string }])[1];
    expect(options.faceIDPermission).toBe(appConfig.expo.ios.infoPlist.NSFaceIDUsageDescription);
    expect(options.faceIDPermission).toBeTruthy();
  });
});
