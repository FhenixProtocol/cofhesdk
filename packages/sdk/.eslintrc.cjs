/** @type {import("eslint").Linter.Config} */
module.exports = {
  extends: ['@cofhe/eslint-config/library', '@cofhe/eslint-config/typescript-strict'],
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: true,
  },
};
