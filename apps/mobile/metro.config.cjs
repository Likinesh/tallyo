const { existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const monorepoRoot = resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [monorepoRoot];
config.resolver.nodeModulesPaths = [
  resolve(projectRoot, 'node_modules'),
  resolve(monorepoRoot, 'node_modules'),
];
config.resolver.unstable_enablePackageExports = true;

const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName.endsWith('.js') && moduleName.startsWith('.')) {
    const baseDir = resolve(context.originModulePath, '..');
    for (const ext of ['.ts', '.tsx', '.js', '.jsx']) {
      const candidate = resolve(baseDir, moduleName.slice(0, -3) + ext);
      if (existsSync(candidate)) {
        return context.resolveRequest(context, candidate, platform);
      }
    }
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
