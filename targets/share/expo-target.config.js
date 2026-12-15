/**
 * iOS 分享扩展：在系统分享面板里选「NodeDock」，把 NodeSeek 链接交给主 App 打开。
 * 由 @bacons/apple-targets 在 `npx expo prebuild -p ios` 时生成 Xcode target。
 * 扩展只把链接转成 nodedock://open?url=... 再打开主 App，不需要 App Group。
 *
 * @type {import('@bacons/apple-targets/app.plugin').ConfigFunction}
 */
module.exports = () => ({
  type: 'share',
  name: 'NodeDockShare',
  displayName: 'NodeDock',
  bundleIdentifier: '.share',
  deploymentTarget: '16.0',
  frameworks: ['UIKit', 'UniformTypeIdentifiers'],
});
