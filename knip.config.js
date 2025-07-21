module.exports = {
  entry: ['src/index.ts'],
  project: ['src/**/*.ts'],
  ignore: [
    'src/tests/**',
    'src/test/**',
    '**/*.test.ts',
    '**/*.spec.ts',
    'coverage/**',
    'node_modules/**',
    'dist/**',
    'build/**'
  ]
};
