import js from '@eslint/js';
import hooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import ts from 'typescript-eslint';

export default ts.config(
  {
    ignores: ['dist', 'coverage', 'node_modules', 'test-results', 'playwright-report', 'supabase/functions'],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': hooks },
    languageOptions: { globals: globals.browser },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // A domain réteg UI- és tárolófüggetlen marad (ADR-001).
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: ['react*', 'dexie*', '@supabase/*', '@/data/*', '@/ui/*', '@/features/*'] },
      ],
    },
  },
  {
    files: ['tools/**', 'tests/**', '*.config.*', 'src/sw/**'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser, ...globals.serviceworker, __FILES__: 'readonly' },
    },
  },
);
