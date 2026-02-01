# Phase 1: Project Setup Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Set up the basic project structure, tooling, and database for the MockInterviewBot

**Architecture:** Node.js + TypeScript with Slack Bolt SDK, PostgreSQL database with migrations, testing infrastructure using Jest

**Tech Stack:** Node.js 20.x, TypeScript, Slack Bolt SDK, Knex.js (migrations), pg (PostgreSQL client), Jest

---

## Task 1: Initialize Node.js Project

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `README.md`

**Step 1: Initialize package.json**

```bash
npm init -y
```

Expected: Creates `package.json` with default values

**Step 2: Install core dependencies**

```bash
npm install @slack/bolt dotenv pg knex
npm install -D typescript @types/node @types/pg ts-node nodemon jest @types/jest ts-jest
```

Expected: Dependencies installed, `package-lock.json` created

**Step 3: Create TypeScript configuration**

Create `tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "commonjs",
    "lib": ["ES2022"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "moduleResolution": "node"
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "**/*.test.ts"]
}
```

**Step 4: Create .gitignore**

Create `.gitignore`:

```
node_modules/
dist/
.env
.env.local
*.log
.DS_Store
coverage/
```

**Step 5: Create environment template**

Create `.env.example`:

```
# Slack Configuration
SLACK_BOT_TOKEN=xoxb-your-bot-token
SLACK_SIGNING_SECRET=your-signing-secret
SLACK_APP_TOKEN=xapp-your-app-token

# Database
DATABASE_URL=postgres://localhost:5432/mock_interview_bot

# Admin Configuration
ADMIN_USER_IDS=U123ABC,U456DEF

# Summary Configuration
SUMMARY_FREQUENCY=daily
SUMMARY_TIME=09:00

# Channel Configuration (JSON string)
CHANNEL_CONFIG={"C123ABC":"behavioral","C456DEF":"coding","C789GHI":"system-design"}

# Environment
NODE_ENV=development
PORT=3000
```

**Step 6: Update package.json scripts**

Edit `package.json` to add scripts:

```json
{
  "scripts": {
    "dev": "nodemon --exec ts-node src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "test": "jest",
    "test:watch": "jest --watch",
    "migrate:make": "knex migrate:make --knexfile src/db/knexfile.ts",
    "migrate:latest": "knex migrate:latest --knexfile src/db/knexfile.ts",
    "migrate:rollback": "knex migrate:rollback --knexfile src/db/knexfile.ts",
    "lint": "tsc --noEmit"
  }
}
```

**Step 7: Create basic README**

Create `README.md`:

```markdown
# MockInterviewBot

Slack bot for pairing RLS community members for mock interviews.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Copy environment template:
   ```bash
   cp .env.example .env
   ```

3. Configure `.env` with your Slack credentials and database URL

4. Run database migrations:
   ```bash
   npm run migrate:latest
   ```

5. Start development server:
   ```bash
   npm run dev
   ```

## Testing

Run tests:
```bash
npm test
```

Watch mode:
```bash
npm run test:watch
```

## Deployment

See `docs/plans/2026-02-01-mock-interview-bot-design.md` for deployment instructions.
```

**Step 8: Initialize git repository**

```bash
git init
git add .
git commit -m "chore: initialize project with TypeScript and dependencies"
```

Expected: Git repository initialized with first commit

---

## Task 2: Database Configuration

**Files:**
- Create: `src/db/knexfile.ts`
- Create: `src/db/connection.ts`
- Create: `src/db/migrations/001_create_signups.ts`
- Create: `src/db/migrations/002_create_pairings.ts`

**Step 1: Create Knex configuration**

Create `src/db/knexfile.ts`:

```typescript
import type { Knex } from 'knex';
import * as dotenv from 'dotenv';

dotenv.config();

const config: { [key: string]: Knex.Config } = {
  development: {
    client: 'pg',
    connection: process.env.DATABASE_URL || 'postgres://localhost:5432/mock_interview_bot',
    migrations: {
      directory: './migrations',
      extension: 'ts',
    },
  },
  production: {
    client: 'pg',
    connection: process.env.DATABASE_URL,
    migrations: {
      directory: './migrations',
      extension: 'ts',
    },
  },
};

export default config;
```

**Step 2: Create database connection module**

Create `src/db/connection.ts`:

```typescript
import knex from 'knex';
import config from './knexfile';

const environment = process.env.NODE_ENV || 'development';
const db = knex(config[environment]);

export default db;
```

**Step 3: Create signups table migration**

Create `src/db/migrations/001_create_signups.ts`:

```typescript
import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  return knex.schema.createTable('signups', (table) => {
    table.increments('id').primary();
    table.text('user_id').notNullable();
    table.text('interview_type').notNullable();
    table.text('signup_id').notNullable();
    table.text('calendar_link').nullable();
    table.text('timezone').notNullable();
    table.integer('desired_pairings').notNullable();
    table.integer('remaining_pairings').notNullable();
    table.timestamp('expires_at').notNullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.text('status').notNullable();

    table.unique(['user_id', 'interview_type', 'signup_id']);
    table.index(['status', 'interview_type', 'expires_at'], 'idx_active_signups');
  });
}

export async function down(knex: Knex): Promise<void> {
  return knex.schema.dropTable('signups');
}
```

**Step 4: Create pairings table migration**

Create `src/db/migrations/002_create_pairings.ts`:

```typescript
import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  return knex.schema.createTable('pairings', (table) => {
    table.increments('id').primary();
    table.uuid('pairing_id').notNullable().unique().defaultTo(knex.raw('gen_random_uuid()'));
    table.text('user1_id').notNullable();
    table.text('user2_id').notNullable();
    table.integer('user1_signup_id').references('id').inTable('signups');
    table.integer('user2_signup_id').references('id').inTable('signups');
    table.text('interview_type').notNullable();
    table.text('conversation_id').nullable();
    table.text('match_type').notNullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.raw('NOW()'));

    table.index('created_at', 'idx_recent_pairings');
  });
}

export async function down(knex: Knex): Promise<void> {
  return knex.schema.dropTable('pairings');
}
```

**Step 5: Run migrations**

```bash
npm run migrate:latest
```

Expected: Tables created successfully

**Step 6: Verify migration**

```bash
psql -d mock_interview_bot -c "\dt"
```

Expected: Shows `signups` and `pairings` tables

**Step 7: Commit database setup**

```bash
git add src/db/
git commit -m "feat: add database configuration and migrations"
```

---

## Task 3: Jest Configuration

**Files:**
- Create: `jest.config.js`
- Create: `src/__tests__/setup.ts`

**Step 1: Create Jest configuration**

Create `jest.config.js`:

```javascript
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.test.ts',
    '!src/db/migrations/**',
  ],
  setupFilesAfterEnv: ['<rootDir>/src/__tests__/setup.ts'],
};
```

**Step 2: Create test setup file**

Create `src/__tests__/setup.ts`:

```typescript
// Global test setup
beforeAll(() => {
  // Setup code before all tests
});

afterAll(() => {
  // Cleanup code after all tests
});
```

**Step 3: Create sample test**

Create `src/__tests__/sample.test.ts`:

```typescript
describe('Sample Test', () => {
  it('should pass', () => {
    expect(true).toBe(true);
  });
});
```

**Step 4: Run tests to verify setup**

```bash
npm test
```

Expected: 1 test passes

**Step 5: Commit test configuration**

```bash
git add jest.config.js src/__tests__/
git commit -m "feat: add Jest test configuration"
```

---

## Task 4: Basic Slack Bot Setup

**Files:**
- Create: `src/index.ts`
- Create: `src/config/env.ts`
- Create: `src/app.ts`

**Step 1: Write test for environment configuration**

Create `src/config/__tests__/env.test.ts`:

```typescript
import { getEnv } from '../env';

describe('Environment Configuration', () => {
  it('should load required environment variables', () => {
    const env = getEnv();
    expect(env.slackBotToken).toBeDefined();
    expect(env.slackSigningSecret).toBeDefined();
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- env.test.ts
```

Expected: FAIL - getEnv not defined

**Step 3: Implement environment configuration**

Create `src/config/env.ts`:

```typescript
import * as dotenv from 'dotenv';

dotenv.config();

export interface EnvConfig {
  slackBotToken: string;
  slackSigningSecret: string;
  slackAppToken: string;
  databaseUrl: string;
  adminUserIds: string[];
  summaryFrequency: 'daily' | 'weekly' | 'off';
  summaryTime: string;
  channelConfig: Record<string, string>;
  nodeEnv: string;
  port: number;
}

export function getEnv(): EnvConfig {
  const channelConfig = process.env.CHANNEL_CONFIG
    ? JSON.parse(process.env.CHANNEL_CONFIG)
    : {};

  return {
    slackBotToken: process.env.SLACK_BOT_TOKEN || '',
    slackSigningSecret: process.env.SLACK_SIGNING_SECRET || '',
    slackAppToken: process.env.SLACK_APP_TOKEN || '',
    databaseUrl: process.env.DATABASE_URL || '',
    adminUserIds: process.env.ADMIN_USER_IDS?.split(',') || [],
    summaryFrequency: (process.env.SUMMARY_FREQUENCY as any) || 'daily',
    summaryTime: process.env.SUMMARY_TIME || '09:00',
    channelConfig,
    nodeEnv: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.PORT || '3000', 10),
  };
}
```

**Step 4: Run test to verify it passes**

```bash
npm test -- env.test.ts
```

Expected: PASS

**Step 5: Create Slack app initialization**

Create `src/app.ts`:

```typescript
import { App } from '@slack/bolt';
import { getEnv } from './config/env';

const env = getEnv();

export const app = new App({
  token: env.slackBotToken,
  signingSecret: env.slackSigningSecret,
  socketMode: env.nodeEnv === 'development',
  appToken: env.slackAppToken,
});

export default app;
```

**Step 6: Create main entry point**

Create `src/index.ts`:

```typescript
import app from './app';
import { getEnv } from './config/env';

const env = getEnv();

(async () => {
  await app.start(env.port);
  console.log(`⚡️ MockInterviewBot is running on port ${env.port}`);
})();
```

**Step 7: Test the bot starts**

```bash
npm run dev
```

Expected: Server starts without errors (Ctrl+C to stop)

**Step 8: Commit Slack bot setup**

```bash
git add src/index.ts src/app.ts src/config/
git commit -m "feat: add basic Slack bot setup with environment configuration"
```

---

## Verification

Run all verification steps:

1. **TypeScript compilation:**
   ```bash
   npm run lint
   ```
   Expected: No errors

2. **Tests pass:**
   ```bash
   npm test
   ```
   Expected: All tests pass

3. **Database migrations applied:**
   ```bash
   npm run migrate:latest
   ```
   Expected: Already up to date

4. **Dev server starts:**
   ```bash
   npm run dev
   ```
   Expected: Bot starts successfully

## Next Steps

Continue to Phase 2: Core Data Models and Services
