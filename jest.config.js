module.exports = {
  // Projects configuration for different test types
  projects: [
    // Unit and Integration Tests
    {
      displayName: 'unit-integration',
      preset: 'ts-jest',
      testEnvironment: 'node',
      setupFilesAfterEnv: ['<rootDir>/src/tests/setup.ts'],
      testMatch: [
        '<rootDir>/src/tests/unit/**/*.test.ts',
        '<rootDir>/src/tests/integration/**/*.test.ts'
      ],
      transform: {
        '^.+\\.(ts|tsx)$': 'ts-jest'
      },
      collectCoverageFrom: [
        'src/**/*.ts',
        '!src/tests/**',
        '!src/**/*.d.ts'
      ],
      globals: {
        'ts-jest': {
          tsconfig: 'tsconfig.json'
        }
      },
      moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/src/$1',
        '^@config/(.*)$': '<rootDir>/src/config/$1',
        '^@controllers/(.*)$': '<rootDir>/src/controllers/$1',
        '^@services/(.*)$': '<rootDir>/src/services/$1',
        '^@models/(.*)$': '<rootDir>/src/models/$1',
        '^@middleware/(.*)$': '<rootDir>/src/middleware/$1',
        '^@utils/(.*)$': '<rootDir>/src/utils/$1',
        '^@types/(.*)$': '<rootDir>/src/types/$1',
        '^@dto/(.*)$': '<rootDir>/src/dto/$1'
      }
    },
    // E2E Tests
    {
      displayName: 'e2e',
      preset: 'ts-jest',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/src/tests/e2e/**/*.test.ts'],
      transform: {
        '^.+\\.(ts|tsx)$': 'ts-jest'
      },
      globals: {
        'ts-jest': {
          tsconfig: 'tsconfig.json'
        }
      },
      // Skip setup file for E2E tests as they manage their own MongoDB
      moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/src/$1',
        '^@config/(.*)$': '<rootDir>/src/config/$1',
        '^@controllers/(.*)$': '<rootDir>/src/controllers/$1',
        '^@services/(.*)$': '<rootDir>/src/services/$1',
        '^@models/(.*)$': '<rootDir>/src/models/$1',
        '^@middleware/(.*)$': '<rootDir>/src/middleware/$1',
        '^@utils/(.*)$': '<rootDir>/src/utils/$1',
        '^@types/(.*)$': '<rootDir>/src/types/$1',
        '^@dto/(.*)$': '<rootDir>/src/dto/$1'
      }
    }
  ],
  // Global configuration
  testTimeout: 30000, // Default timeout for all tests
  coverageDirectory: 'coverage',
  coverageReporters: [
    'text',
    'lcov',
    'html'
  ],
  coverageThreshold: {
    global: {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80
    }
  }
};
