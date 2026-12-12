const eslint = require('@eslint/js');
const tseslint = require('typescript-eslint');

module.exports = tseslint.config(
  { ignores: ['dist', 'coverage'] },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      // A leading underscore marks a parameter an interface requires but this class does not use.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Type-aware rules (e.g. promises that are never awaited) for application code. Tests are left out
    // because they read untyped supertest bodies (res.body) on purpose.
    files: ['src/**/*.ts'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: __dirname } },
    rules: {
      // Off on purpose: in-memory and fixed-price classes implement async interfaces (a database or market feed
      // will await), and `async` turns a throw into a rejected promise, which callers rely on.
      '@typescript-eslint/require-await': 'off',
    },
  },
);
