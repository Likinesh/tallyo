import { createEslintConfig } from '@tallyo/config/eslint';

export default createEslintConfig({
  ignores: ['dist-electron/**'],
});
