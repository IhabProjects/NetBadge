// Expo default config, plus one web-only alias (see src/theme/reanimated-web.tsx).
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const shim = path.resolve(__dirname, 'src/theme/reanimated-web.tsx');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && moduleName === 'react-native-reanimated' && context.originModulePath !== shim && !context.originModulePath.includes('node_modules')) {
    return { type: 'sourceFile', filePath: shim };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
