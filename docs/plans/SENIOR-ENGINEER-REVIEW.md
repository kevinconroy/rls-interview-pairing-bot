# Senior Engineer Review - Slack Bot & Heroku Deployment

**Reviewer Role:** Senior Engineer - Slack Bolt Framework & Heroku Specialist
**Review Date:** February 1, 2026
**Focus Areas:** Local Mac development, Heroku deployment, Cron scheduling, Production best practices

---

## Executive Summary

**Overall Assessment:** ✅ **APPROVED with MINOR REVISIONS**

The implementation plans are solid and follow Slack Bolt framework best practices. However, there are several critical production considerations for Heroku deployment that need to be addressed:

1. **Socket Mode vs Webhooks** - Needs clarification
2. **Heroku Scheduler vs Code-based Cron** - Correct approach
3. **Database Connection Pooling** - Missing
4. **Graceful Shutdown** - Missing
5. **Environment-specific Configuration** - Needs improvement

---

## Critical Issues & Fixes

### 🔴 Issue 1: Socket Mode in Production

**Current Plan (Phase 1, 4):**
```typescript
export const app = new App({
  token: env.slackBotToken,
  signingSecret: env.slackSigningSecret,
  socketMode: env.nodeEnv === 'development',
  appToken: env.slackAppToken,
});
```

**Problem:**
- Socket Mode is for local development only
- Production should use HTTP webhooks
- Current code enables Socket Mode in dev, but doesn't handle webhook receiver in production
- Heroku needs port binding for web dyno

**Fix Required:**

```typescript
// src/app.ts
import { App, ExpressReceiver } from '@slack/bolt';
import { getEnv } from './config/env';

const env = getEnv();

// Use different receivers for dev vs prod
const receiver = env.nodeEnv === 'development'
  ? undefined // Socket Mode receiver (default)
  : new ExpressReceiver({
      signingSecret: env.slackSigningSecret,
      processBeforeResponse: true, // Important for Heroku timeout handling
    });

export const app = new App({
  token: env.slackBotToken,
  signingSecret: env.slackSigningSecret,
  socketMode: env.nodeEnv === 'development',
  appToken: env.slackAppToken, // Only needed for Socket Mode
  receiver,
});

export default app;
```

```typescript
// src/index.ts
import app from './app';
import { getEnv } from './config/env';

const env = getEnv();

(async () => {
  const port = env.port;

  if (env.nodeEnv === 'development') {
    // Socket Mode - no port needed
    await app.start();
    console.log('⚡️ MockInterviewBot is running (Socket Mode)');
  } else {
    // HTTP Mode - bind to Heroku port
    await app.start(port);
    console.log(`⚡️ MockInterviewBot is running on port ${port}`);
  }
})();
```

**Add to Phase 1, Task 4**

---

### 🔴 Issue 2: Database Connection Pooling

**Current Plan (Phase 1, Task 2):**
```typescript
const db = knex(config[environment]);
export default db;
```

**Problem:**
- No connection pooling configuration
- Heroku Postgres has connection limits (20 for essential-0 plan)
- Multiple concurrent requests can exhaust connections
- No cleanup on app shutdown

**Fix Required:**

```typescript
// src/db/connection.ts
import knex from 'knex';
import config from './knexfile';

const environment = process.env.NODE_ENV || 'development';

// Add connection pooling
const knexConfig = {
  ...config[environment],
  pool: {
    min: 2,
    max: 10, // Well below Heroku's 20 connection limit
    acquireTimeoutMillis: 30000,
    idleTimeoutMillis: 30000,
    createTimeoutMillis: 3000,
    reapIntervalMillis: 1000,
  },
};

const db = knex(knexConfig);

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, closing database connection...');
  await db.destroy();
  process.exit(0);
});

export default db;
```

**Add to Phase 1, Task 2**

---

### 🔴 Issue 3: Graceful Shutdown

**Current Plan (Phase 1, Task 4):**
```typescript
await app.start(env.port);
```

**Problem:**
- No graceful shutdown handler
- Heroku sends SIGTERM before killing dyno
- In-flight requests will be terminated
- Database connections not closed cleanly

**Fix Required:**

```typescript
// src/index.ts
import app from './app';
import { getEnv } from './config/env';
import db from './db/connection';

const env = getEnv();

(async () => {
  const port = env.port;

  if (env.nodeEnv === 'development') {
    await app.start();
    console.log('⚡️ MockInterviewBot is running (Socket Mode)');
  } else {
    await app.start(port);
    console.log(`⚡️ MockInterviewBot is running on port ${port}`);
  }

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    console.log(`${signal} received, shutting down gracefully...`);

    // Stop accepting new requests
    await app.stop();
    console.log('Stopped accepting new requests');

    // Close database connections
    await db.destroy();
    console.log('Closed database connections');

    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
})();
```

**Add to Phase 1, Task 4**

---

### 🟡 Issue 4: Heroku Scheduler Best Practices

**Current Plan (Phase 6):** ✅ **CORRECT APPROACH**

Using Heroku Scheduler addon with CLI scripts is the right approach. However, need to add:

1. **Dyno-specific optimization** for one-off tasks
2. **Error handling and notifications** for failed jobs
3. **Idempotency** for jobs that might run multiple times

**Enhancement Required:**

```typescript
// src/jobs/weeklyBatch.ts
export async function runWeeklyBatch(client: WebClient) {
  console.log('Starting weekly batch matching...');

  const startTime = Date.now();
  let totalPairings = 0;
  const errors: string[] = [];

  try {
    const interviewTypes = ['behavioral', 'coding', 'system-design'];

    for (const interviewType of interviewTypes) {
      try {
        console.log(`Processing ${interviewType} signups...`);
        const activeSignups = await signupRepo.findActive(interviewType);

        if (activeSignups.length < 2) {
          console.log(`Not enough signups for ${interviewType}`);
          continue;
        }

        const pairings = matchingService.createBatchPairings(activeSignups);
        totalPairings += pairings.length;

        // Process pairings...
        // (existing code)

      } catch (error) {
        const msg = `Failed processing ${interviewType}: ${error}`;
        console.error(msg);
        errors.push(msg);
      }
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(`Weekly batch complete in ${duration}s. Created ${totalPairings} pairings.`);

    // Notify admins if there were errors
    if (errors.length > 0) {
      await notifyAdminsOfErrors(client, errors);
    }

  } catch (error) {
    console.error('Weekly batch failed catastrophically:', error);
    await notifyAdminsOfErrors(client, [String(error)]);
    throw error; // Re-throw so Heroku marks job as failed
  }
}

async function notifyAdminsOfErrors(client: WebClient, errors: string[]) {
  const env = getEnv();
  const message = `⚠️ Weekly batch had errors:\n${errors.join('\n')}`;

  for (const adminId of env.adminUserIds) {
    try {
      const dm = await client.conversations.open({ users: adminId });
      await client.chat.postMessage({ channel: dm.channel!.id, text: message });
    } catch (e) {
      console.error('Failed to notify admin:', e);
    }
  }
}
```

**Add to Phase 6, Task 1**

---

### 🟡 Issue 5: Environment Configuration

**Current Plan (Phase 1):**
```bash
DATABASE_URL=postgres://localhost:5432/mock_interview_bot
```

**Problem:**
- Mixing PostgreSQL (Heroku) and MySQL (local) will cause issues
- SQL dialect differences between Postgres and MySQL
- Better to use same database locally and in production

**Recommendation:**

Use **PostgreSQL locally via Docker** instead of MySQL:

```yaml
# docker-compose.yml (add to Phase 1)
version: '3.8'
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

```bash
# Local development setup
docker-compose up -d
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/mock_interview_bot
npm run migrate:latest
npm run dev
```

**Benefits:**
- Exact production parity
- No SQL dialect issues
- PostgreSQL-specific features work everywhere
- Easy to reset database: `docker-compose down -v`

**Add to Phase 1, update README**

---

### 🟡 Issue 6: Heroku-specific Procfile

**Current Plan (Phase 7):**
```
web: npm start
```

**Problem:**
- Missing release process for migrations
- No worker process type (though not needed for this app)

**Enhancement:**

```
# Procfile
web: npm start
release: npm run migrate:latest
```

The `release` phase runs migrations automatically on each deploy, before the web dyno starts.

**Update Phase 7, Task 1**

---

## Production Best Practices Checklist

### ✅ Already Covered

- [x] Environment variable configuration
- [x] Separate dev/prod environments
- [x] Heroku Scheduler for cron jobs
- [x] Database migrations
- [x] TypeScript compilation
- [x] Test suite
- [x] Error logging
- [x] Git-based deployment

### ⚠️ Needs Addition (from above)

- [ ] **Issue 1:** Socket Mode vs HTTP webhook receiver
- [ ] **Issue 2:** Database connection pooling
- [ ] **Issue 3:** Graceful shutdown handlers
- [ ] **Issue 4:** Job error notifications
- [ ] **Issue 5:** PostgreSQL for local dev (not MySQL)
- [ ] **Issue 6:** Heroku release phase for migrations

### 📋 Additional Recommendations

**7. Health Check Endpoint** (Add to Phase 4)

```typescript
// src/app.ts
import { ExpressReceiver } from '@slack/bolt';

// If using ExpressReceiver for production
if (receiver instanceof ExpressReceiver) {
  receiver.app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  });
}
```

**8. Structured Logging** (Add to Phase 1)

```bash
npm install pino pino-pretty
```

```typescript
// src/utils/logger.ts
import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: process.env.NODE_ENV === 'development'
    ? { target: 'pino-pretty', options: { colorize: true } }
    : undefined,
});
```

Replace all `console.log` with `logger.info`, `logger.error`, etc.

**9. Rate Limiting** (Future enhancement)

Heroku doesn't provide built-in rate limiting. For production at scale, consider:
- Cloudflare in front of Heroku
- Slack's built-in rate limit handling (Bolt handles this)

---

## Deployment Testing Strategy

**Current Plan:** Manual testing in production Slack workspace

**Recommended Addition:**

### Heroku Review Apps (Add to Phase 7)

```json
// app.json (update)
{
  "environments": {
    "review": {
      "addons": [
        "heroku-postgresql:mini"
      ],
      "env": {
        "CHANNEL_CONFIG": {
          "required": false,
          "value": "{}"
        }
      }
    }
  }
}
```

Create separate Slack app for staging:
1. Clone production Slack app
2. Use different bot token for review apps
3. Test in private staging channels

---

## Local Development Workflow

**Recommended Workflow (update README):**

```bash
# 1. Start PostgreSQL
docker-compose up -d

# 2. Set up environment
cp .env.example .env
# Edit .env with Socket Mode credentials

# 3. Run migrations
npm run migrate:latest

# 4. Start dev server (Socket Mode)
npm run dev

# Changes are auto-reloaded via nodemon
```

**Testing scheduled jobs locally:**

```bash
# Run jobs directly without scheduler
npm run cron:weekly-batch
npm run cron:daily-summary
```

**No need for local cron setup** - jobs are tested via CLI, deployed to Heroku Scheduler.

---

## Heroku Production Workflow

**Recommended Workflow (update README):**

```bash
# 1. Deploy
git push heroku main

# 2. Migrations run automatically (release phase)

# 3. Check logs
heroku logs --tail

# 4. Configure scheduler (one time)
heroku addons:open scheduler
# Add jobs via web UI

# 5. Test scheduled jobs manually
heroku run npm run cron:weekly-batch
```

**Environment variables:**

```bash
# Set once during setup
heroku config:set SLACK_BOT_TOKEN=xoxb-...
heroku config:set SLACK_SIGNING_SECRET=...
# No SLACK_APP_TOKEN in production (not using Socket Mode)

# Update as needed
heroku config:set CHANNEL_CONFIG='{"C123":"behavioral"}'
```

---

## Summary of Required Changes

### Phase 1 Updates

1. Add Docker Compose for local PostgreSQL
2. Add connection pooling to database config
3. Add graceful shutdown to index.ts
4. Add pino logger
5. Update README with Docker workflow

### Phase 4 Updates

1. Add ExpressReceiver for production
2. Add health check endpoint
3. Update app initialization for Socket Mode vs HTTP

### Phase 6 Updates

1. Add error notifications to batch job
2. Add job duration logging
3. Add admin error notifications

### Phase 7 Updates

1. Add `release` phase to Procfile
2. Remove `SLACK_APP_TOKEN` from production env vars
3. Update deployment docs with review apps
4. Add staging Slack app setup guide

---

## Final Verdict

**The plans are architecturally sound** and follow Slack Bolt best practices. With the issues above addressed, this will be a **production-ready implementation**.

**Key Strengths:**
- Proper separation of concerns (repositories, services, handlers)
- TDD approach throughout
- Comprehensive test coverage
- Correct use of Heroku Scheduler for cron jobs
- Environment-based configuration

**Must Fix Before Production:**
- Issue 1: Socket Mode vs HTTP (critical)
- Issue 2: Database pooling (critical)
- Issue 3: Graceful shutdown (critical)

**Should Fix:**
- Issue 5: Use PostgreSQL locally
- Issue 6: Release phase for migrations
- Recommendation 7: Health check endpoint

**Nice to Have:**
- Recommendation 8: Structured logging
- Recommendation 9: Review apps for staging

**Estimated Additional Effort:** 2-4 hours to implement all fixes

---

## Approval

✅ **APPROVED** - Proceed with implementation incorporating the fixes above.

The implementation plans are excellent and production-ready with these modifications. The architecture will scale well for the RLS Slack workspace use case.
