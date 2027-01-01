/**
 * Type-aware rules for published library code, on top of `library.js`. They need
 * `parserOptions.project` in the package's own config.
 *
 * Two levels, by what a violation costs:
 * - "error": a bug that reaches a user (a promise nobody awaits, a switch that misses a case, a
 *   thrown value that is not an `Error`, an object printed as "[object Object]").
 * - "warn": a hole in the types (`any` and what flows out of it, a `!` assertion). These are the backlog.
 *   A package caps their count with `--max-warnings` in its lint script and lowers the cap as it
 *   fixes them, so the count can only go down. It turns a rule into an error once its count is zero.
 *
 * Tests are exempt: mocks and deliberately wrong inputs need the escapes these rules remove.
 *
 * @type {import("eslint").Linter.Config}
 */
module.exports = {
  plugins: ['@typescript-eslint'],
  overrides: [
    {
      files: ['*.ts'],
      excludedFiles: ['**/test/**', '**/*.test.ts', '**/test-utils.ts', '**/type-tests/**', '**/api-surface/**'],
      rules: {
        '@typescript-eslint/no-floating-promises': 'error',
        '@typescript-eslint/no-misused-promises': 'error',
        '@typescript-eslint/await-thenable': 'error',
        '@typescript-eslint/switch-exhaustiveness-check': 'error',
        '@typescript-eslint/ban-ts-comment': ['error', { 'ts-expect-error': 'allow-with-description' }],
        '@typescript-eslint/no-throw-literal': 'error',
        '@typescript-eslint/no-base-to-string': 'error',

        '@typescript-eslint/no-non-null-assertion': 'warn',
        '@typescript-eslint/no-explicit-any': 'warn',
        '@typescript-eslint/no-unsafe-assignment': 'warn',
        '@typescript-eslint/no-unsafe-member-access': 'warn',
        '@typescript-eslint/no-unsafe-call': 'warn',
        '@typescript-eslint/no-unsafe-return': 'warn',
        '@typescript-eslint/no-unsafe-argument': 'warn',
      },
    },
  ],
};
