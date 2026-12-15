import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

/**
 * Configuration ESLint (flat config).
 *
 * Le bloc « architecture » applique mécaniquement l'ADR-0003 :
 * le domaine est pur, déterministe et sans dépendance navigateur.
 * Ces règles ne sont pas décoratives : elles font échouer la CI si elles sont violées.
 */
export default tseslint.config(
  {
    ignores: ['.next/**', 'node_modules/**', 'coverage/**', 'next-env.d.ts', 'dist/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
    },
  },
  {
    // ---------------------------------------------------------------------
    // ARCHITECTURE — le domaine ne dépend de rien (ADR-0003)
    // ---------------------------------------------------------------------
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-dom', 'next', 'next/*', '@/ui/*', '@/app/*', '@/engine/*'],
              message:
                "Le domaine ne dépend pas de l'interface ni de Next (ADR-0003). Tout point vers src/domain/, jamais l'inverse.",
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'Pas de DOM dans le domaine (ADR-0003).' },
        { name: 'document', message: 'Pas de DOM dans le domaine (ADR-0003).' },
        { name: 'localStorage', message: 'Pas de stockage dans le domaine (ADR-0003).' },
        { name: 'fetch', message: 'Pas de réseau dans le domaine (ADR-0003).' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Utiliser le PRNG seedé (ADR-0003).' },
        { object: 'Date', property: 'now', message: 'Utiliser le tick courant (ADR-0003).' },
        { object: 'performance', property: 'now', message: 'Utiliser le tick courant (ADR-0003).' },
      ],
    },
  },
)
