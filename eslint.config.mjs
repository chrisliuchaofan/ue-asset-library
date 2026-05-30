import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

/**
 * Lenient baseline (Phase 0). Goal: land linting without a wall of errors.
 *
 * Several patterns are intentional per CLAUDE.md and must NOT be hard errors:
 *  - `as any` casts for Supabase insert/update/rpc (constraints 6, 7)
 *  - manually-maintained `lib/supabase/types.ts`
 *
 * Tighten these from "warn" -> "error" incrementally in later phases.
 */
const eslintConfig = [
  {
    ignores: [
      '.next/**',
      'out/**',
      'build/**',
      'coverage/**',
      'node_modules/**',
      'backend-api/**',
      'scripts/**',
      'public/**',
      'data/**',
      'next-env.d.ts',
      'lib/supabase/types.ts',
    ],
  },
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      '@typescript-eslint/no-empty-object-type': 'warn',
      '@typescript-eslint/ban-ts-comment': 'warn',
      'react-hooks/exhaustive-deps': 'warn',
      'react/no-unescaped-entities': 'off',
      '@next/next/no-img-element': 'warn',
      'prefer-const': 'warn',
      // Nudge new code toward lib/logger (incremental; existing 816 calls are warnings, not errors).
      // console.warn / console.error are allowed (logger keeps error in prod).
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      // React Compiler analysis rules (eslint-plugin-react-hooks v7, pulled in by
      // next/core-web-vitals). Their deep dataflow pass is catastrophically slow on
      // the large components/ files (a single 2.9k-line file hung the whole lint).
      // Disabled for the Phase 0 baseline; revisit (incrementally, as warnings) after
      // the giant components are split in Phase 4. The classic rules-of-hooks and
      // exhaustive-deps stay on (exhaustive-deps demoted to 'warn' above).
      'react-hooks/static-components': 'off',
      'react-hooks/use-memo': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
      'react-hooks/incompatible-library': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/globals': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/error-boundaries': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/set-state-in-render': 'off',
      'react-hooks/unsupported-syntax': 'off',
      'react-hooks/config': 'off',
      'react-hooks/gating': 'off',
      // Pre-existing violations across the codebase. Demoted to 'warn' so the Phase 0
      // baseline is green and the pre-commit hook never blocks on issues a developer
      // didn't introduce. Re-promote to 'error' once the existing offenders are fixed.
      // NOTE: rules-of-hooks catches real bugs (conditional hooks) — clean up and
      // restore to 'error' as a priority in a later phase.
      'react-hooks/rules-of-hooks': 'warn',
      '@typescript-eslint/no-require-imports': 'warn',
      '@next/next/no-html-link-for-pages': 'warn',
    },
  },
];

export default eslintConfig;
