import { defineConfig } from 'vitest/config';

// Settings for the automatic tests of the server.
export default defineConfig({
    test: {
        // Test files run one after the other instead of at the same time. Our database tests all use
        // the same test database and empty it before every test, so two of them running together
        // would delete each other's data in the middle of a test.
        fileParallelism: false,
    },
});