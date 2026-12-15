module.exports = {
  rootDir: '../..',
  testEnvironment: 'node',
  moduleFileExtensions: ['js', 'json', 'ts'],
  testMatch: ['<rootDir>/apps/api/test/**/*.spec.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: { module: 'commonjs', esModuleInterop: true, target: 'es2022', experimentalDecorators: true, emitDecoratorMetadata: true, skipLibCheck: true } }],
  },
  moduleNameMapper: {
    '^@nutricloud/shared$': '<rootDir>/packages/shared/dist/index.js',
    '^@nutricloud/mcp-tools$': '<rootDir>/packages/mcp-tools/dist/index.js',
    '^@nutricloud/database$': '<rootDir>/packages/database/dist/index.js',
    '^@nutricloud/database/client$': '<rootDir>/packages/database/dist/client.js',
  },
  testTimeout: 30000,
};
