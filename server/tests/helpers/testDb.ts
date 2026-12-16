/* It connects the tests to the separate test database, checks the 
name before deleting anything, and empties the test collections 
before each test.
Why we need it: Tests that write data must be fenced off from real 
data. The name check makes a disaster very hard to cause by mistake. */

import mongoose from 'mongoose';
import { env } from '../../src/config/env.js';
import {
    AuditLogModel,
    LocationModel,
    OrganizationModel,
    SessionModel,
    UserModel,
} from '../../src/models/index.js';

// The tests write fake accounts into a database. They must NEVER touch your real data, so they
// always use a separate database called "review_defender_test", never "review_defender".
const TEST_DB_NAME = 'review_defender_test';

// Which MongoDB server to use: TEST_MONGODB_URI if you set it in server/.env (for example your own
// computer's MongoDB), otherwise the same server as MONGODB_URI. The database name is always replaced.
export function testDatabaseUri(): string {
    const uri = new URL(process.env.TEST_MONGODB_URI || env.MONGODB_URI);
    uri.pathname = `/${TEST_DB_NAME}`;
    return uri.toString();
}

// Safety check used before anything is deleted: stop if we are not in the test database.
function assertTestDatabase() {
    if (mongoose.connection.name !== TEST_DB_NAME) {
        throw new Error(`Refusing to run: connected to "${mongoose.connection.name}", not "${TEST_DB_NAME}".`);
    }
}

// Connects to the test database and makes sure the unique indexes (for example "one account per
// email") exist, because several tests depend on them.
export async function connectTestDb() {
    await mongoose.connect(testDatabaseUri(), { serverSelectionTimeoutMS: 15_000 });
    assertTestDatabase();
    await Promise.all([UserModel.init(), SessionModel.init(), OrganizationModel.init(), LocationModel.init()]);
}

// Empties the test collections, so every test starts from a clean state.
export async function clearTestDb() {
    assertTestDatabase();
    await Promise.all([
        UserModel.deleteMany({}),
        OrganizationModel.deleteMany({}),
        SessionModel.deleteMany({}),
        LocationModel.deleteMany({}),
        AuditLogModel.deleteMany({}),
    ]);
}

export async function disconnectTestDb() {
    await mongoose.disconnect();
}