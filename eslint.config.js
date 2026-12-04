// Lint rules for the whole monorepo. They enforce the engineering principles of
// the plan (section 26): TypeScript strict, no magic values outside named
// constants, no dead code. Tests may use literal fixture values.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

const ALLOWED_LITERAL_NUMBERS = [0, 1, -1];

export default tseslint.config(
  { ignores: ['**/dist/**', '**/build/**', '**/node_modules/**', 'coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      'no-magic-numbers': 'off',
      '@typescript-eslint/no-magic-numbers': [
        'error',
        {
          ignore: ALLOWED_LITERAL_NUMBERS,
          ignoreEnums: true,
          ignoreReadonlyClassProperties: true,
          ignoreTypeIndexes: true,
          ignoreNumericLiteralTypes: true,
          ignoreArrayIndexes: true,
          ignoreDefaultValues: false,
        },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Named constants are declared with `as const` objects and top-level
    // `const NAME = value` lines; those declarations are the one place a
    // literal value may appear.
    files: ['**/constants.ts', '**/*.constants.ts'],
    rules: { '@typescript-eslint/no-magic-numbers': 'off' },
  },
  {
    files: ['**/__tests__/**/*.{ts,tsx}'],
    rules: { '@typescript-eslint/no-magic-numbers': 'off' },
  },
  {
    files: ['scripts/**/*.mjs', 'eslint.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
  },
);
