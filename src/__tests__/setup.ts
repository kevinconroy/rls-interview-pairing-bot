import db from '../db/connection';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Cannot run tests in production environment');
}

beforeAll(async () => {
  await db.migrate.latest();
});

afterAll(async () => {
  await db.destroy();
});
