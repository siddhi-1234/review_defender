import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
    level: env.NODE_ENV === 'test' ? 'silent' : env.isProd ? 'info' : 'debug',
    // Never log secrets or personal data.
    redact: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.phone'],
    transport: env.isProd || env.NODE_ENV === 'test' ? undefined : { target: 'pino-pretty' },
});