import type { Knex } from 'knex';
import * as dotenv from 'dotenv';

dotenv.config();

const config: { [key: string]: Knex.Config } = {
  development: {
    client: 'pg',
    connection: process.env.DATABASE_URL || 'postgres://localhost:5432/mock_interview_bot',
    pool: { min: 2, max: 5 },
    migrations: {
      directory: __dirname + '/migrations',
      extension: 'ts',
    },
  },
  test: {
    client: 'pg',
    connection: process.env.TEST_DATABASE_URL || 'postgres://localhost:5432/mock_interview_bot_test',
    pool: { min: 2, max: 5 },
    migrations: {
      directory: __dirname + '/migrations',
      extension: 'ts',
    },
  },
  production: {
    client: 'pg',
    connection: {
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    },
    pool: {
      min: 2,
      max: 10,
      acquireTimeoutMillis: 30000,
      idleTimeoutMillis: 30000,
    },
    migrations: {
      directory: __dirname + '/migrations',
      extension: 'ts',
    },
  },
};

export default config;
