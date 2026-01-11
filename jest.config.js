module.exports = {
    preset: 'ts-jest',
    testEnvironment: 'node',
    moduleFileExtensions: ['ts', 'js'],
    transform: {
        '^.+\\.ts$': ['ts-jest', {
            tsconfig: 'tsconfig.json',
        }],
    },
    testMatch: ['**/__tests__/**/*.test.ts'],
    moduleNameMapper: {
        '^chalk$': '<rootDir>/__tests__/__mocks__/chalk.js',
    },
    collectCoverageFrom: [
        'src/**/*.ts',
        '!src/index.ts', // Exclude entry point as it is UI heavy
        '!src/types.ts',
        '!**/node_modules/**'
    ],
    coverageReporters: ['text', 'lcov'],
};
