import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@tallyo/core', '@tallyo/db', '@tallyo/sync', '@tallyo/ai', '@tallyo/ui'],
  webpack(config) {
    config.resolve.extensionAlias = {
      ...(config.resolve.extensionAlias ?? {}),
      '.js': ['.ts', '.tsx', '.js'],
    };
    return config;
  },
};

export default nextConfig;
