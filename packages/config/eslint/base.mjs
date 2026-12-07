import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

/** Create shared ESLint flat config for Tallyo TypeScript packages and apps. */
export function createEslintConfig(...extraConfigs) {
  return tseslint.config(
    {
      ignores: [
        'dist/**',
        'build/**',
        '.next/**',
        '.expo/**',
        '.turbo/**',
        'out/**',
        'coverage/**',
      ],
    },
    js.configs.recommended,
    ...tseslint.configs.strict,
    {
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/consistent-type-imports': [
          'error',
          { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
        ],
      },
    },
    ...extraConfigs,
    eslintConfigPrettier,
  );
}
