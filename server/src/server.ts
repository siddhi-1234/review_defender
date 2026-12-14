/* Connects to MongoDB (and keeps running in degraded mode if that fails),
 starts listening, and shuts down cleanly on Ctrl+C. */

import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDb, disconnectDb } from './db/connect.js';
import { logger } from './utils/logger.js';

async function main() {
    try {
        await connectDb();
    } catch (err) {
        // Keep the API up so /health can report "degraded"; fix MONGODB_URI and restart.
        logger.error({ err }, 'MongoDB connection failed (API will run in degraded mode)');
    }
    const server = createApp().listen(env.PORT, () => {
        logger.info(`API listening on http://localhost:${env.PORT}/api/v1`);
    });

    const shutdown = async (signal: string) => {
        logger.info(`${signal} received, shutting down`);
        server.close(async () => {
            await disconnectDb().catch(() => undefined);
            process.exit(0);
        });
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();