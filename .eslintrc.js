module.exports = {
  // ...existing code...
  extends: [
    // ...existing code...
    '@typescript-eslint/recommended'
  ],
  rules: {
    // ...existing code...
    '@typescript-eslint/no-unused-vars': ['error', {
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
      caughtErrorsIgnorePattern: '^_'
    }],
    'no-unreachable': 'error',
    'no-unused-expressions': 'error',
    'no-unused-labels': 'error',
    '@typescript-eslint/no-unused-expressions': 'error',
    'prefer-const': 'error',
    'no-var': 'error',
    // Session and method-related checks
    '@typescript-eslint/no-unsafe-member-access': 'warn',
    '@typescript-eslint/no-unsafe-call': 'warn',
    '@typescript-eslint/no-unsafe-assignment': 'warn',
    'no-undef': 'error',
    '@typescript-eslint/strict-boolean-expressions': 'off',
    // Check for proper error handling
    'handle-callback-err': 'error',
    'no-throw-literal': 'error',
    // Ensure proper async/await usage
    '@typescript-eslint/await-thenable': 'error',
    '@typescript-eslint/no-floating-promises': 'error',
    // Check for undefined method calls
    '@typescript-eslint/no-unnecessary-condition': 'warn',
    // Additional session-specific checks
    '@typescript-eslint/no-non-null-assertion': 'error',
    '@typescript-eslint/prefer-nullish-coalescing': 'error',
    'dot-notation': 'error',
    'no-prototype-builtins': 'error',
    // Catch potential undefined method calls
    '@typescript-eslint/unbound-method': 'error',
    'consistent-return': 'error'
  },
  overrides: [
    {
      files: ['**/*.ts', '**/*.tsx'],
      rules: {
        // Stricter TypeScript checks for session objects
        '@typescript-eslint/no-explicit-any': 'warn',
        '@typescript-eslint/prefer-optional-chain': 'error',
        // Enforce proper type checking for session objects
        '@typescript-eslint/strict-boolean-expressions': ['error', {
          allowString: false,
          allowNumber: false,
          allowNullableObject: false,
          allowNullableBoolean: false,
          allowNullableString: false,
          allowNullableNumber: false,
          allowAny: false
        }],
        // Require explicit return types for functions that might return session
        '@typescript-eslint/explicit-function-return-type': ['warn', {
          allowExpressions: true,
          allowTypedFunctionExpressions: true
        }]
      }
    }
  ],
  // Add globals for session-related objects
  globals: {
    'session': 'readonly'
  },
  // Parser options to better handle session types
  parserOptions: {
    ecmaVersion: 2020,
    sourceType: 'module',
    project: './tsconfig.json'
  }
};
