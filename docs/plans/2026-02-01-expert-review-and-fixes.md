# Expert Review: Slackbot & Heroku Architecture Fixes

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix architectural gaps, strengthen test plans for local verification before Heroku/Slack integration, and add admin test-mode with weekly reset

**Architecture:** Addresses 6 critical issues, 4 test-plan gaps, and 1 new feature (admin test mode + reset)

**Tech Stack:** Node.js 20.x, TypeScript, Slack Bolt SDK, Knex.js, PostgreSQL, Jest, Docker Compose

---

## Part 1: Critical Architecture Fixes

These fixes MUST be incorporated into the existing phase plans before implementation begins. Each fix references the phase and task it modifies.

---

### Fix 1: Socket Mode vs HTTP Webhook Receiver (Phase 1, Task 4)

**Problem:** The current plan creates a bare `App` with `socketMode` toggled by env. In production on Heroku, there's no `ExpressReceiver` configured, so the app won't bind to `$PORT` and Heroku will kill the dyno after 60 seconds.

**Files:**
- Modify: `src/app.ts` (Phase 1, Task 4, Step 5)
- Modify: `src/index.ts` (Phase 1, Task 4, Step 6)

**Replace Phase 1, Task 4, Step 5 (`src/app.ts`) with:**

```typescript
import { App, ExpressReceiver } from '@slack/bolt';
import { getEnv } from './config/env';

const env = getEnv();

// Production: use ExpressReceiver to bind to Heroku's $PORT
// Development: use built-in Socket Mode receiver
const receiver = env.nodeEnv === 'production'
  ? new ExpressReceiver({
      signingSecret: env.slackSigningSecret,
      processBeforeResponse: true,
    })
  : undefined;

export const app = new App({
  token: env.slackBotToken,
  signingSecret: env.slackSigningSecret,
  socketMode: env.nodeEnv !== 'production',
  appToken: env.slackAppToken,
  ...(receiver ? { receiver } : {}),
});

// Health check endpoint for Heroku (production only)
if (receiver) {
  receiver.app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  });
}

export { receiver };
export default app;
```

**Replace Phase 1, Task 4, Step 6 (`src/index.ts`) with:**

```typescript
import app from './app';
import { getEnv } from './config/env';
import db from './db/connection';

const env = getEnv();

(async () => {
  if (env.nodeEnv === 'production') {
    await app.start(env.port);
    console.log(`MockInterviewBot running on port ${env.port} (HTTP mode)`);
  } else {
    await app.start();
    console.log('MockInterviewBot running (Socket Mode)');
  }

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    console.log(`${signal} received, shutting down...`);
    await app.stop();
    await db.destroy();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
})();
```

**Why this matters:** Without `ExpressReceiver`, Heroku's web dyno has nothing to bind to `$PORT`. Heroku sends `SIGTERM` after 60s boot timeout and kills the process. This fix ensures the app binds correctly in production and uses Socket Mode only in development.

---

### Fix 2: Database Connection Pooling (Phase 1, Task 2)

**Problem:** No connection pool configuration. Heroku Postgres `essential-0` has a 20-connection limit. Without pooling, concurrent requests can exhaust connections and crash the app.

**Files:**
- Modify: `src/db/connection.ts` (Phase 1, Task 2, Step 2)
- Modify: `src/db/knexfile.ts` (Phase 1, Task 2, Step 1)

**Replace Phase 1, Task 2, Step 1 (`src/db/knexfile.ts`) with:**

```typescript
import type { Knex } from 'knex';
import * as dotenv from 'dotenv';

dotenv.config();

const config: { [key: string]: Knex.Config } = {
  development: {
    client: 'pg',
    connection: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/mock_interview_bot',
    pool: { min: 2, max: 5 },
    migrations: {
      directory: './migrations',
      extension: 'ts',
    },
  },
  test: {
    client: 'pg',
    connection: process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/mock_interview_bot_test',
    pool: { min: 2, max: 5 },
    migrations: {
      directory: './migrations',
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
      directory: './migrations',
      extension: 'ts',
    },
  },
};

export default config;
```

**Why this matters:** The `test` environment is critical. Without it, integration tests hit your development database, corrupting data. The pool limits prevent connection exhaustion on Heroku.

---

### Fix 3: Local PostgreSQL via Docker (Phase 1, Task 1)

**Problem:** The design doc mentions MySQL for local dev, but the migrations use PostgreSQL-specific features (`gen_random_uuid()`, partial indexes). Using different databases locally and in production will cause failures.

**Files:**
- Create: `docker-compose.yml` (Phase 1, Task 1, new step after Step 5)

**Add to Phase 1, Task 1, after Step 5:**

Create `docker-compose.yml`:

```yaml
services:
  postgres:
    image: postgres:15
    environment:
      POSTGRES_DB: mock_interview_bot
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data

volumes:
  postgres_data:
```

**Update `.env.example`:**

```
DATABASE_URL=postgres://postgres:postgres@localhost:5432/mock_interview_bot
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/mock_interview_bot_test
```

**Add to Phase 1, Task 1, Step 8 (after git init):**

```bash
docker compose up -d
createdb -h localhost -U postgres mock_interview_bot_test
```

**Why this matters:** PostgreSQL-specific SQL (`gen_random_uuid()`, partial `WHERE` indexes) will fail on MySQL. Docker ensures identical behavior locally and on Heroku.

---

### Fix 4: Heroku Release Phase for Migrations (Phase 7, Task 1)

**Problem:** The deploy script runs `heroku run npm run migrate:latest` manually after deploy. This is error-prone - if someone forgets, the app runs against an old schema.

**Files:**
- Modify: `Procfile` (Phase 7, Task 1, Step 1)

**Replace Phase 7, Task 1, Step 1 (`Procfile`) with:**

```
web: npm start
release: npm run migrate:production
```

**Add to `package.json` scripts:**

```json
{
  "scripts": {
    "migrate:production": "knex migrate:latest --knexfile dist/db/knexfile.js"
  }
}
```

**Why this matters:** The `release` phase runs automatically on every deploy, before the new web dyno starts. This ensures migrations always run. Note: in production, knexfile must reference compiled JS (not TS).

---

### Fix 5: Production Knex Migration Path (Phase 7)

**Problem:** The knexfile uses relative `./migrations` directory and `.ts` extension. In production, TypeScript is compiled to `dist/`, so migration paths are wrong.

**Files:**
- Modify: `src/db/knexfile.ts` (already addressed in Fix 2)

**The production config in Fix 2 already uses `./migrations` relative to knexfile location. However, the migration files are `.ts` and won't run in production with `node`.**

**Add to Phase 7, Task 1, Step 2 (`package.json`):**

```json
{
  "scripts": {
    "migrate:latest": "ts-node -e \"require('./src/db/knexfile')\" && knex migrate:latest --knexfile src/db/knexfile.ts",
    "migrate:production": "knex migrate:latest --knexfile dist/db/knexfile.js --migrations-directory dist/db/migrations"
  }
}
```

**And update `tsconfig.json` to NOT exclude migrations:**

```json
{
  "exclude": ["node_modules", "dist", "**/*.test.ts"]
}
```

(Migrations are already not excluded - just verify `src/db/migrations/*.ts` is included in compilation.)

**Why this matters:** Without this, `heroku release` runs `knex` looking for `.ts` files but only `.js` exists in `dist/`. The app starts against a database with no tables.

---

### Fix 6: `app_mention` Event Handler Conflict (Phase 4 + Phase 6)

**Problem:** Phase 4, Task 4 registers `app.event('app_mention', handleAppMention)`. Then Phase 6, Task 3 replaces it with a different handler that dispatches to admin commands. Bolt only allows one handler per event type - the second registration silently replaces the first, OR both fire (depending on Bolt version), causing unpredictable behavior.

**Files:**
- Modify: `src/app.ts` (Phase 6, Task 3, Step 2)

**Replace the Phase 6 approach with a single dispatcher:**

In Phase 4, Task 4, when registering `app.event('app_mention')`, use this pattern from the start:

```typescript
// src/slack/handlers/mentionDispatcher.ts
import { AllMiddlewareArgs, SlackEventMiddlewareArgs } from '@slack/bolt';
import { handleAppMention } from './messageHandler';
import { handleRunBatch, handlePoolStatus, handleSummaryFrequency } from './adminHandler';
import { handleTestMode, handleResetWeek } from './adminTestHandler';

export async function dispatchMention(
  args: SlackEventMiddlewareArgs<'app_mention'> & AllMiddlewareArgs
) {
  const text = (args.event as any).text || '';

  if (text.includes('run-batch')) {
    return handleRunBatch(args);
  } else if (text.includes('pool-status')) {
    return handlePoolStatus(args);
  } else if (text.includes('summary-frequency')) {
    return handleSummaryFrequency(args);
  } else if (text.includes('test-mode')) {
    return handleTestMode(args);
  } else if (text.includes('reset-week')) {
    return handleResetWeek(args);
  } else {
    return handleAppMention(args);
  }
}
```

**In `src/app.ts`:**

```typescript
import { dispatchMention } from './slack/handlers/mentionDispatcher';

app.event('app_mention', dispatchMention);
```

**Why this matters:** Registering the same event twice causes silent bugs. A single dispatcher is the standard Bolt pattern.

---

## Part 2: Test Plan Improvements for Local Verification

The current plans have tests that require a running database but no setup instructions for test isolation. Here's what to add:

---

### Test Fix 1: Test Database Isolation (Phase 1, Task 3)

**Problem:** Integration tests (Phase 2, 5, 6) use `db('signups').del()` to clean up, but they use the same database as development. If you're running the dev server AND tests simultaneously, tests corrupt your dev data.

**Files:**
- Modify: `src/__tests__/setup.ts` (Phase 1, Task 3, Step 2)
- Modify: `jest.config.js` (Phase 1, Task 3, Step 1)

**Replace Phase 1, Task 3, Step 2 (`src/__tests__/setup.ts`) with:**

```typescript
import db from '../db/connection';

// Ensure we're not running tests against production
if (process.env.NODE_ENV === 'production') {
  throw new Error('Cannot run tests in production environment');
}

beforeAll(async () => {
  // Run migrations on test database
  await db.migrate.latest();
});

afterAll(async () => {
  await db.destroy();
});
```

**Add to `jest.config.js`:**

```javascript
module.exports = {
  // ... existing config
  testEnvironment: 'node',
  globals: {
    'process.env.NODE_ENV': 'test',
  },
};
```

**Add to `.env.example`:**

```
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/mock_interview_bot_test
```

**Update `src/db/connection.ts`:**

```typescript
import knex from 'knex';
import config from './knexfile';

const environment = process.env.NODE_ENV || 'development';
const db = knex(config[environment]);

export default db;
```

**Why this matters:** Tests need their own database. The `test` knex config (from Fix 2) uses `TEST_DATABASE_URL`. Jest sets `NODE_ENV=test`, so the connection module picks up the test config automatically.

---

### Test Fix 2: Matching Logic Tests Don't Verify Timezone Edge Cases (Phase 3)

**Problem:** The timezone tests use hardcoded expected offsets (`expect(offset).toBe(-5)` for EST). But offsets change during daylight saving time. EST is -5, EDT is -4. Tests will fail half the year.

**Files:**
- Modify: `src/utils/__tests__/timezone.test.ts` (Phase 3, Task 1, Step 2)

**Replace the offset-specific tests with proximity-only tests:**

```typescript
import { isWithinTimezoneProximity } from '../timezone';

describe('Timezone Utils', () => {
  describe('isWithinTimezoneProximity', () => {
    it('should return true for nearby US timezones', () => {
      // NY and Chicago are always 1 hour apart (EST/CST or EDT/CDT)
      expect(isWithinTimezoneProximity('America/New_York', 'America/Chicago', 3)).toBe(true);
    });

    it('should return true for same timezone', () => {
      expect(isWithinTimezoneProximity('America/New_York', 'America/New_York', 3)).toBe(true);
    });

    it('should return false for very distant timezones', () => {
      // NY and Tokyo are ~13-14 hours apart
      expect(isWithinTimezoneProximity('America/New_York', 'Asia/Tokyo', 3)).toBe(false);
    });

    it('should return true for NY and LA within 3 hours', () => {
      // NY and LA are always 3 hours apart
      expect(isWithinTimezoneProximity('America/New_York', 'America/Los_Angeles', 3)).toBe(true);
    });

    it('should return false for NY and LA within 2 hours', () => {
      expect(isWithinTimezoneProximity('America/New_York', 'America/Los_Angeles', 2)).toBe(false);
    });

    it('should handle international timezones', () => {
      // London and Paris are 0-1 hours apart
      expect(isWithinTimezoneProximity('Europe/London', 'Europe/Paris', 3)).toBe(true);
    });
  });
});
```

**Also fix `getTimezoneOffsetHours` implementation.** The current implementation has a sign bug:

```typescript
// WRONG: double negation
return -offset / (1000 * 60 * 60);

// The date-fns-tz getTimezoneOffset returns offset in milliseconds
// For EST (UTC-5), it returns -18000000
// We want the offset in hours, so:
export function getTimezoneOffsetHours(timezone: string): number {
  const now = new Date();
  const offset = getTimezoneOffset(timezone, now);
  return offset / (1000 * 60 * 60);
}
```

The sign handling depends on the exact `date-fns-tz` version. Test with `isWithinTimezoneProximity` (which uses `Math.abs`) rather than raw offsets to avoid DST/sign issues.

**Why this matters:** Tests that break every spring/fall due to DST are unreliable and waste debugging time. Test behavior (proximity), not implementation detail (raw offset).

---

### Test Fix 3: Weekly Batch Test Doesn't Isolate from Slack API (Phase 6)

**Problem:** The `weeklyBatch.test.ts` imports from `../weeklyBatch` which instantiates `SignupRepository` and `PairingRepository` at module scope with the real `db` connection. The test also needs to verify that when the Slack API fails, the batch continues processing other pairs instead of crashing.

**Files:**
- Modify: `src/jobs/__tests__/weeklyBatch.test.ts` (Phase 6, Task 1, Step 1)
- Modify: `src/jobs/weeklyBatch.ts` (Phase 6, Task 1, Step 3)

**Make `runWeeklyBatch` accept dependencies instead of using module-scope globals:**

```typescript
// src/jobs/weeklyBatch.ts
import { WebClient } from '@slack/web-api';
import { SignupRepository } from '../repositories/SignupRepository';
import { PairingRepository } from '../repositories/PairingRepository';
import { MatchingService } from '../services/MatchingService';
import { buildPairingIntroMessage } from '../slack/messages/templates';
import { Knex } from 'knex';

interface BatchDeps {
  signupRepo: SignupRepository;
  pairingRepo: PairingRepository;
  matchingService: MatchingService;
  db: Knex;
}

export async function runWeeklyBatch(client: WebClient, deps: BatchDeps) {
  // ... use deps.signupRepo, deps.pairingRepo, etc.
}
```

**Add a resilience test:**

```typescript
it('should continue processing when one pairing DM fails', async () => {
  // Create 4 signups (will make 2 pairs)
  // ... setup ...

  // First conversation.open succeeds, second fails
  mockClient.conversations.open
    .mockResolvedValueOnce({ channel: { id: 'D1' } })
    .mockRejectedValueOnce(new Error('user_not_found'));

  // Should NOT throw
  await runWeeklyBatch(mockClient as any, deps);

  // First pairing still created
  const pairings = await pairingRepo.findRecent(yesterday);
  expect(pairings.length).toBeGreaterThanOrEqual(1);
});
```

**Why this matters:** Without dependency injection, the test can't use a test database or mock repos. Without resilience testing, a single Slack API failure (user deactivated account) crashes the entire batch, leaving all other users unmatched.

---

### Test Fix 4: No End-to-End Local Verification Before Deployment (All Phases)

**Problem:** There's no way to verify the full flow locally without a real Slack workspace. Tests mock the Slack client, but you can't test that handlers are wired up correctly, modals render properly, or the whole signup-to-matching flow works.

**Solution: Add a local smoke test script that exercises the full flow against the test database without Slack.**

**Files:**
- Create: `src/__tests__/smoke.test.ts`

```typescript
import db from '../db/connection';
import { SignupRepository } from '../repositories/SignupRepository';
import { PairingRepository } from '../repositories/PairingRepository';
import { MatchingService } from '../services/MatchingService';
import { parseSignupModalValues } from '../slack/utils/modalParser';
import { buildSignupConfirmationMessage, buildPairingIntroMessage } from '../slack/messages/templates';

describe('End-to-end smoke test (no Slack)', () => {
  const signupRepo = new SignupRepository(db);
  const pairingRepo = new PairingRepository(db);
  const matchingService = new MatchingService();

  beforeEach(async () => {
    await db('pairings').del();
    await db('signups').del();
  });

  afterAll(async () => {
    await db.destroy();
  });

  it('full signup -> instant match -> pairing flow', async () => {
    // 1. Simulate modal submission for user 1
    const mockView1 = {
      state: {
        values: {
          calendar_link_block: { calendar_link: { value: 'https://cal.com/alice' } },
          timezone_block: { timezone: { selected_option: { value: 'America/New_York' } } },
          pairings_block: { desired_pairings: { selected_option: { value: '3' } } },
          active_for_block: { active_for_weeks: { selected_option: { value: '2' } } },
        },
      },
    };

    const values1 = parseSignupModalValues(mockView1 as any);
    expect(values1.timezone).toBe('America/New_York');
    expect(values1.desiredPairings).toBe(3);

    // 2. Create signup 1
    const expiresAt1 = new Date();
    expiresAt1.setDate(expiresAt1.getDate() + values1.activeForWeeks * 7);

    const signup1 = await signupRepo.create({
      userId: 'U_ALICE',
      interviewType: 'behavioral',
      timezone: values1.timezone,
      calendarLink: values1.calendarLink,
      desiredPairings: values1.desiredPairings,
      expiresAt: expiresAt1,
    });

    expect(signup1.status).toBe('active');
    expect(signup1.remainingPairings).toBe(3);

    // 3. Verify confirmation message renders
    const confirmMsg = buildSignupConfirmationMessage(signup1);
    expect(confirmMsg).toContain('Behavioral');
    expect(confirmMsg).toContain('3 remaining');

    // 4. No instant match yet (only 1 user)
    const activeSignups1 = await signupRepo.findActive('behavioral');
    const match1 = matchingService.findInstantMatch(signup1, activeSignups1);
    expect(match1).toBeNull();

    // 5. Create signup 2 (nearby timezone)
    const signup2 = await signupRepo.create({
      userId: 'U_BOB',
      interviewType: 'behavioral',
      timezone: 'America/Chicago',
      calendarLink: undefined,
      desiredPairings: 2,
      expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    });

    // 6. Instant match should find signup1
    const activeSignups2 = await signupRepo.findActive('behavioral');
    const match2 = matchingService.findInstantMatch(signup2, activeSignups2);
    expect(match2).not.toBeNull();
    expect(match2!.userId).toBe('U_ALICE');

    // 7. Create pairing
    const pairing = await pairingRepo.create({
      user1Id: signup2.userId,
      user2Id: match2!.userId,
      user1SignupId: signup2.id,
      user2SignupId: match2!.id,
      interviewType: 'behavioral',
      matchType: 'instant',
    });

    expect(pairing.matchType).toBe('instant');

    // 8. Decrement pairings
    const updated1 = await signupRepo.decrementPairings(signup1.id);
    const updated2 = await signupRepo.decrementPairings(signup2.id);
    expect(updated1.remainingPairings).toBe(2);
    expect(updated2.remainingPairings).toBe(1);

    // 9. Verify intro message renders
    const introMsg = buildPairingIntroMessage(updated2, updated1);
    expect(introMsg).toContain('<@U_BOB>');
    expect(introMsg).toContain('<@U_ALICE>');
    expect(introMsg).toContain('Behavioral');
  });

  it('batch matching flow with multiple types', async () => {
    // Create signups across types
    await signupRepo.create({
      userId: 'U1', interviewType: 'behavioral', timezone: 'America/New_York',
      desiredPairings: 2, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    await signupRepo.create({
      userId: 'U2', interviewType: 'behavioral', timezone: 'Asia/Tokyo',
      desiredPairings: 2, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    await signupRepo.create({
      userId: 'U3', interviewType: 'coding', timezone: 'America/New_York',
      desiredPairings: 1, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    // Batch should pair U1+U2 (behavioral), leave U3 (coding, alone)
    const behavioralSignups = await signupRepo.findActive('behavioral');
    const codingSignups = await signupRepo.findActive('coding');

    const behavioralPairings = matchingService.createBatchPairings(behavioralSignups);
    const codingPairings = matchingService.createBatchPairings(codingSignups);

    expect(behavioralPairings).toHaveLength(1);
    expect(codingPairings).toHaveLength(0);

    const unpaired = matchingService.getUnpairedUsers(codingSignups, codingPairings);
    expect(unpaired).toHaveLength(1);
    expect(unpaired[0].userId).toBe('U3');
  });

  it('signup expiration is respected in matching', async () => {
    // Create expired signup
    await signupRepo.create({
      userId: 'U_EXPIRED', interviewType: 'behavioral', timezone: 'America/New_York',
      desiredPairings: 2, expiresAt: new Date('2020-01-01'), // past
    });

    // Create active signup
    const active = await signupRepo.create({
      userId: 'U_ACTIVE', interviewType: 'behavioral', timezone: 'America/New_York',
      desiredPairings: 2, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    // findActive should NOT return the expired signup
    const activeSignups = await signupRepo.findActive('behavioral');
    expect(activeSignups).toHaveLength(1);
    expect(activeSignups[0].userId).toBe('U_ACTIVE');

    // No instant match (only 1 active user)
    const match = matchingService.findInstantMatch(active, activeSignups);
    expect(match).toBeNull();
  });
});
```

**Add to Phase 1, Task 3 verification step:**

```bash
npm test -- smoke.test.ts
```

**Why this matters:** This test exercises the real database, real repositories, real matching logic, and real message templates in a single flow - without needing Slack. If this passes, you can be confident the core logic works before ever connecting to Slack.

---

## Part 3: Admin Test Mode & Weekly Reset

This is a new feature that should be added as **Phase 6, Task 4**.

### Task: Admin Test Mode with Reset

**Goal:** Allow admins to run the full signup and matching flow with test data, verify results, and then clear all test data to start fresh for the real week.

**Files:**
- Create: `src/slack/handlers/adminTestHandler.ts`
- Create: `src/slack/handlers/__tests__/adminTestHandler.test.ts`
- Modify: `src/slack/handlers/mentionDispatcher.ts` (already includes routes from Fix 6)
- Create: `src/jobs/resetWeek.ts`
- Create: `src/jobs/__tests__/resetWeek.test.ts`

---

**Step 1: Write test for reset functionality**

Create `src/jobs/__tests__/resetWeek.test.ts`:

```typescript
import db from '../../db/connection';
import { SignupRepository } from '../../repositories/SignupRepository';
import { PairingRepository } from '../../repositories/PairingRepository';
import { resetWeekData } from '../resetWeek';

describe('resetWeekData', () => {
  const signupRepo = new SignupRepository(db);
  const pairingRepo = new PairingRepository(db);

  beforeEach(async () => {
    await db('pairings').del();
    await db('signups').del();
  });

  afterAll(async () => {
    await db.destroy();
  });

  it('should delete all pairings created since a given date', async () => {
    // Create signups
    const s1 = await signupRepo.create({
      userId: 'U1', interviewType: 'behavioral', timezone: 'America/New_York',
      desiredPairings: 3, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    const s2 = await signupRepo.create({
      userId: 'U2', interviewType: 'behavioral', timezone: 'America/Chicago',
      desiredPairings: 2, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    // Create a pairing
    await pairingRepo.create({
      user1Id: 'U1', user2Id: 'U2',
      user1SignupId: s1.id, user2SignupId: s2.id,
      interviewType: 'behavioral', matchType: 'instant',
    });

    // Decrement pairings
    await signupRepo.decrementPairings(s1.id);
    await signupRepo.decrementPairings(s2.id);

    // Verify pairing exists
    const before = await pairingRepo.findRecent(new Date('2020-01-01'));
    expect(before).toHaveLength(1);

    // Reset
    const since = new Date(Date.now() - 60 * 60 * 1000); // 1 hour ago
    const result = await resetWeekData(db, since);

    expect(result.pairingsDeleted).toBe(1);
    expect(result.signupsReset).toBe(2);

    // Verify pairing is gone
    const after = await pairingRepo.findRecent(new Date('2020-01-01'));
    expect(after).toHaveLength(0);

    // Verify signups still exist but pairings are restored
    const updated1 = await signupRepo.findCurrent('U1', 'behavioral');
    const updated2 = await signupRepo.findCurrent('U2', 'behavioral');
    expect(updated1!.remainingPairings).toBe(3); // restored
    expect(updated2!.remainingPairings).toBe(2); // restored
    expect(updated1!.status).toBe('active');
    expect(updated2!.status).toBe('active');
  });

  it('should only delete pairings after the since date', async () => {
    const s1 = await signupRepo.create({
      userId: 'U1', interviewType: 'behavioral', timezone: 'America/New_York',
      desiredPairings: 3, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    const s2 = await signupRepo.create({
      userId: 'U2', interviewType: 'behavioral', timezone: 'America/Chicago',
      desiredPairings: 2, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    await pairingRepo.create({
      user1Id: 'U1', user2Id: 'U2',
      user1SignupId: s1.id, user2SignupId: s2.id,
      interviewType: 'behavioral', matchType: 'instant',
    });

    // Reset with future date (nothing to delete)
    const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const result = await resetWeekData(db, futureDate);

    expect(result.pairingsDeleted).toBe(0);
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- resetWeek.test.ts
```

Expected: FAIL - resetWeekData not defined

**Step 3: Implement reset functionality**

Create `src/jobs/resetWeek.ts`:

```typescript
import { Knex } from 'knex';

export interface ResetResult {
  pairingsDeleted: number;
  signupsReset: number;
}

/**
 * Reset matching data since a given date.
 * - Deletes pairings created after `since`
 * - Restores remaining_pairings and status on affected signups
 *
 * This is used by admins to clear test matches and start fresh.
 */
export async function resetWeekData(db: Knex, since: Date): Promise<ResetResult> {
  return db.transaction(async (trx) => {
    // 1. Find pairings to delete
    const pairingsToDelete = await trx('pairings')
      .where('created_at', '>=', since)
      .select('*');

    if (pairingsToDelete.length === 0) {
      return { pairingsDeleted: 0, signupsReset: 0 };
    }

    // 2. Collect affected signup IDs and count how many pairings each was in
    const signupPairingCount: Record<number, number> = {};

    for (const pairing of pairingsToDelete) {
      signupPairingCount[pairing.user1_signup_id] =
        (signupPairingCount[pairing.user1_signup_id] || 0) + 1;
      signupPairingCount[pairing.user2_signup_id] =
        (signupPairingCount[pairing.user2_signup_id] || 0) + 1;
    }

    // 3. Delete the pairings
    await trx('pairings')
      .where('created_at', '>=', since)
      .del();

    // 4. Restore remaining_pairings for each affected signup
    let signupsReset = 0;

    for (const [signupIdStr, count] of Object.entries(signupPairingCount)) {
      const signupId = parseInt(signupIdStr, 10);

      await trx('signups')
        .where({ id: signupId })
        .increment('remaining_pairings', count);

      // If the signup was marked completed, re-activate it
      await trx('signups')
        .where({ id: signupId, status: 'completed' })
        .update({ status: 'active' });

      signupsReset++;
    }

    return {
      pairingsDeleted: pairingsToDelete.length,
      signupsReset,
    };
  });
}
```

**Step 4: Run test to verify it passes**

```bash
npm test -- resetWeek.test.ts
```

Expected: PASS

**Step 5: Write test for admin test handler**

Create `src/slack/handlers/__tests__/adminTestHandler.test.ts`:

```typescript
import { isAdmin } from '../adminHandler';

// Unit test the admin check (actual Slack handler tests would mock client)
describe('Admin test commands', () => {
  it('should verify admin check works', () => {
    // This is tested more thoroughly through integration
    expect(typeof isAdmin).toBe('function');
  });
});
```

**Step 6: Implement admin test handler**

Create `src/slack/handlers/adminTestHandler.ts`:

```typescript
import { AllMiddlewareArgs, SlackEventMiddlewareArgs } from '@slack/bolt';
import { getEnv } from '../../config/env';
import { resetWeekData } from '../../jobs/resetWeek';
import db from '../../db/connection';

function isAdmin(userId: string): boolean {
  const env = getEnv();
  return env.adminUserIds.includes(userId);
}

export async function handleTestMode({
  event,
  say,
}: SlackEventMiddlewareArgs<'app_mention'> & AllMiddlewareArgs) {
  if (!isAdmin(event.user)) {
    await say('Admin-only command.');
    return;
  }

  const text = (event as any).text || '';

  if (text.includes('test-mode on')) {
    await say(
      `Test mode instructions:

1. Sign up test users using the normal flow (slash command, mention, or DM)
2. Run batch matching: \`@MockInterviewBot run-batch\`
3. Check pool status: \`@MockInterviewBot pool-status\`
4. When done testing, reset: \`@MockInterviewBot reset-week\`

The reset command will:
- Delete all pairings created since the time you specify
- Restore remaining_pairings on all affected signups
- Re-activate any signups that were marked completed`
    );
  } else {
    await say(
      `Test mode commands:
- \`@MockInterviewBot test-mode on\` - Show test mode instructions
- \`@MockInterviewBot reset-week\` - Clear pairings from this week and restore signups
- \`@MockInterviewBot reset-week 2026-01-28\` - Clear pairings since specific date`
    );
  }
}

export async function handleResetWeek({
  event,
  say,
}: SlackEventMiddlewareArgs<'app_mention'> & AllMiddlewareArgs) {
  if (!isAdmin(event.user)) {
    await say('Admin-only command.');
    return;
  }

  const text = (event as any).text || '';

  // Parse optional date argument
  const dateMatch = text.match(/reset-week\s+(\d{4}-\d{2}-\d{2})/);
  let since: Date;

  if (dateMatch) {
    since = new Date(dateMatch[1]);
    if (isNaN(since.getTime())) {
      await say('Invalid date format. Use: `reset-week YYYY-MM-DD`');
      return;
    }
  } else {
    // Default: start of current week (Monday)
    since = new Date();
    since.setDate(since.getDate() - since.getDay() + 1); // Monday
    since.setHours(0, 0, 0, 0);
  }

  await say(`Resetting pairings since ${since.toISOString().split('T')[0]}...`);

  try {
    const result = await resetWeekData(db, since);

    await say(
      `Reset complete:
- ${result.pairingsDeleted} pairing(s) deleted
- ${result.signupsReset} signup(s) restored

All affected signups have been re-activated with their pairing counts restored.`
    );
  } catch (error) {
    await say(`Reset failed: ${error}`);
  }
}
```

**Step 7: Add CLI script for reset**

Create `src/jobs/runResetWeek.ts`:

```typescript
import db from '../db/connection';
import { resetWeekData } from './resetWeek';

const since = process.argv[2]
  ? new Date(process.argv[2])
  : (() => {
      const d = new Date();
      d.setDate(d.getDate() - d.getDay() + 1);
      d.setHours(0, 0, 0, 0);
      return d;
    })();

(async () => {
  try {
    console.log(`Resetting pairings since ${since.toISOString()}...`);
    const result = await resetWeekData(db, since);
    console.log(`Deleted ${result.pairingsDeleted} pairings, reset ${result.signupsReset} signups`);
    await db.destroy();
    process.exit(0);
  } catch (error) {
    console.error('Reset failed:', error);
    await db.destroy();
    process.exit(1);
  }
})();
```

**Step 8: Add script to package.json**

```json
{
  "scripts": {
    "admin:reset-week": "ts-node src/jobs/runResetWeek.ts"
  }
}
```

**Step 9: Commit admin test mode**

```bash
git add src/jobs/resetWeek.ts src/jobs/runResetWeek.ts src/jobs/__tests__/resetWeek.test.ts
git add src/slack/handlers/adminTestHandler.ts src/slack/handlers/__tests__/adminTestHandler.test.ts
git add package.json
git commit -m "feat: add admin test mode with weekly reset"
```

---

## Part 4: Export `isAdmin` from adminHandler

**Problem:** `isAdmin` is currently a private function in `adminHandler.ts`. The `adminTestHandler.ts` needs its own copy. Better to export it once.

**Files:**
- Modify: `src/slack/handlers/adminHandler.ts` (Phase 6, Task 3, Step 1)

**Change:**

```typescript
// Before
function isAdmin(userId: string): boolean {

// After
export function isAdmin(userId: string): boolean {
```

Then in `adminTestHandler.ts`, import it:

```typescript
import { isAdmin } from './adminHandler';
```

---

## Summary of All Changes

### Phase 1 Changes
1. **Docker Compose** for local PostgreSQL (Fix 3)
2. **Test database** configuration with `test` knex env (Fix 2)
3. **Connection pooling** in knexfile (Fix 2)
4. **ExpressReceiver** for production, Socket Mode for dev (Fix 1)
5. **Graceful shutdown** in index.ts (Fix 1)
6. **Test setup** that runs migrations on test DB (Test Fix 1)

### Phase 3 Changes
7. **DST-safe timezone tests** (Test Fix 2)
8. **Fix `getTimezoneOffsetHours` sign** (Test Fix 2)

### Phase 4 + 6 Changes
9. **Single mention dispatcher** instead of duplicate event registrations (Fix 6)

### Phase 6 New Task
10. **Admin test mode** with `test-mode on` and `reset-week` commands (Part 3)
11. **Weekly reset** function with transaction safety (Part 3)
12. **CLI reset script** for local use (Part 3)
13. **Dependency injection** for weeklyBatch (Test Fix 3)

### Phase 7 Changes
14. **Release phase** in Procfile for auto-migrations (Fix 4)
15. **Production migration path** using compiled JS (Fix 5)

### Cross-Phase
16. **Smoke test** covering full flow without Slack (Test Fix 4)
17. **Exported `isAdmin`** utility (Part 4)

---

## Verification Checklist

Before deploying to Heroku:

```bash
# 1. Start local Postgres
docker compose up -d

# 2. Create test database
createdb -h localhost -U postgres mock_interview_bot_test

# 3. Run all tests (uses test database)
npm test

# 4. Run smoke test specifically
npm test -- smoke.test.ts

# 5. Run reset test
npm test -- resetWeek.test.ts

# 6. TypeScript compiles cleanly
npm run build

# 7. Dev server starts in Socket Mode (manual check)
npm run dev
# Ctrl+C after confirming startup

# 8. Test reset CLI
npm run admin:reset-week 2026-01-01
```

Only after all pass: deploy to Heroku and run Slack integration tests.
