// Connects to MongoDB, tells us whether the connection is up, and can disconnect.

import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export async function connectDb() {
    mongoose.set('strictQuery', true);
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
    logger.info('MongoDB connected');
}

export const isDbConnected = () => mongoose.connection.readyState === 1;
export const disconnectDb = () => mongoose.disconnect();