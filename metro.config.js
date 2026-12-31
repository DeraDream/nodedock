const { getDefaultConfig } = require('expo/metro-config');

// Bundle the same release notes maintained in CHANGELOG.md for offline use.
require('./scripts/generate-release-notes.cjs');

const config = getDefaultConfig(__dirname);
const originalGetTransformOptions = config.transformer?.getTransformOptions;

config.transformer = {
  ...config.transformer,
  getTransformOptions: async (entryPoints, options, getDependenciesOf) => {
    const base = originalGetTransformOptions
      ? await originalGetTransformOptions(entryPoints, options, getDependenciesOf)
      : {};
    return {
      ...base,
      transform: {
        ...base?.transform,
        inlineRequires: options?.platform !== 'web',
      },
    };
  },
};

module.exports = config;
