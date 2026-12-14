/** Throw this from services/controllers; the error handler turns it into a clean JSON response. */
export class AppError extends Error {
    constructor(
        public readonly status: number,
        public readonly code: string,
        message: string,
        public readonly details?: unknown,
    ) {
        super(message);
    }
    static badRequest(message: string, details?: unknown) {
        return new AppError(400, 'BAD_REQUEST', message, details);
    }
    static unauthorized(message = 'Please sign in to continue.') {
        return new AppError(401, 'UNAUTHORIZED', message);
    }
    static forbidden(message = 'You do not have permission to do that.') {
        return new AppError(403, 'FORBIDDEN', message);
    }
    static notFound(message = 'We could not find that.') {
        return new AppError(404, 'NOT_FOUND', message);
    }
    static conflict(message: string) {
        return new AppError(409, 'CONFLICT', message);
    }
}