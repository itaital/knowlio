import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'dist-emulator', 'dev-dist', 'pages-dist', 'node_modules', 'public', '.firebase', '.vitest', 'test-results', '.lighthouseci'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Flags the plain "fetch on mount, then setState" pattern used by Home/History.
      'react-hooks/set-state-in-effect': 'off',
    },
  },
  {
    files: ['service-worker.ts'],
    languageOptions: { globals: globals.serviceworker },
  },
  {
    files: ['**/*.{js,mjs}'],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: globals.node,
    },
    rules: {
      'no-unused-vars': ['error', { args: 'none' }],
      'preserve-caught-error': 'off',
    },
  },
  {
    // NON_LATIN_SCRIPT matches whole Unicode script ranges; combining marks inside them are intended.
    files: ['scripts/lib/wikiquote.mjs'],
    rules: { 'no-misleading-character-class': 'off' },
  },
);
