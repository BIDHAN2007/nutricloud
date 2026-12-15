{
  "displayName": "NutriCloud API Jest preset",
  "testEnvironment": "node",
  "rootDir": "../..",
  "moduleFileExtensions": ["js", "json", "ts"],
  "testMatch": ["**/*.spec.ts", "**/*.test.ts"],
  "transform": {
    "^.+\\.ts$": [
      "ts-jest",
      { "tsconfig": { "module": "commonjs", "esModuleInterop": true, "target": "es2022", "experimentalDecorators": true, "emitDecoratorMetadata": true, "skipLibCheck": true } }
    ]
  },
  "moduleNameMapper": {
    "^@nutricloud/shared$": "<rootDir>/packages/shared/src/index.ts",
    "^@nutricloud/database$": "<rootDir>/packages/database/src/index.ts",
    "^@nutricloud/database/client$": "<rootDir>/packages/database/src/client.ts"
  },
  "testTimeout": 30000,
  "clearMocks": true
}
