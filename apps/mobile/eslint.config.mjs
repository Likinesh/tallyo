import { createEslintConfig } from '@tallyo/config/eslint';

export default createEslintConfig({
  ignores: ['metro.config.cjs', '.expo-export-check/**'],
});
