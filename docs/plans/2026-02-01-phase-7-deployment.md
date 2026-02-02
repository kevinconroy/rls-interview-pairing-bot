# Phase 7: Deployment and Documentation Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Prepare the application for Heroku deployment with automatic migrations, and update documentation

**Architecture:** Heroku-ready configuration with release phase for auto-migrations, ExpressReceiver for HTTP mode, Homebrew PostgreSQL for local dev

**Tech Stack:** Heroku, PostgreSQL, Heroku Scheduler

> **Expert Review Fixes Applied:**
> - **Fix 4:** Heroku release phase for automatic migrations (no manual `heroku run` needed)
> - **Fix 5:** Production migration path using compiled JS (`dist/db/knexfile.js`)
> - **README:** Removed MySQL references (PostgreSQL only, matching production)
> - **Deploy script:** Removed manual migration step (release phase handles it)
> - **Setup script:** Updated next-steps to reflect automatic migrations
> - **CLAUDE.md:** Added Homebrew Postgres setup, admin test mode, reset-week commands
> - **app.json:** Added `formation` for release phase visibility

---

## Task 1: Heroku Configuration

**Files:**
- Create: `Procfile`
- Create: `app.json`
- Modify: `package.json`

**Step 1: Create Procfile with release phase**

> **Fix 4 (Expert Review):** The `release` phase runs automatically on every deploy, before the new web dyno starts. This ensures migrations always run without anyone having to remember `heroku run npm run migrate:latest`.

Create `Procfile`:

```
web: npm start
release: npm run migrate:production
```

**Step 2: Update build scripts**

> **Fix 5 (Expert Review):** In production, TypeScript is compiled to `dist/`. The knexfile and migrations must be referenced as compiled JS, not `.ts` files. The `migrate:production` script points to `dist/db/knexfile.js` with `--migrations-directory dist/db/migrations`.

Edit `package.json` to ensure production build and correct migration paths:

```json
{
  "scripts": {
    "build": "tsc",
    "start": "node dist/index.js",
    "heroku-postbuild": "npm run build",
    "migrate:latest": "knex migrate:latest --knexfile src/db/knexfile.ts",
    "migrate:rollback": "knex migrate:rollback --knexfile src/db/knexfile.ts",
    "migrate:make": "knex migrate:make --knexfile src/db/knexfile.ts",
    "migrate:production": "knex migrate:latest --knexfile dist/db/knexfile.js --migrations-directory dist/db/migrations"
  },
  "engines": {
    "node": "20.x",
    "npm": "10.x"
  }
}
```

**Important:** The `migrate:production` script is what the Procfile `release` phase calls. It uses the compiled JS knexfile and compiled migrations from `dist/`. The `heroku-postbuild` step runs `tsc` first, so `dist/` exists before the release phase runs.

**Step 3: Verify tsconfig includes migrations**

Ensure `tsconfig.json` does NOT exclude migrations from compilation:

```json
{
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "**/*.test.ts"]
}
```

The migrations live in `src/db/migrations/` and will compile to `dist/db/migrations/`. Verify this with:

```bash
npm run build
ls dist/db/migrations/
```

Expected: `.js` files for each migration.

**Step 4: Create app.json for Heroku**

Create `app.json`:

```json
{
  "name": "mock-interview-bot",
  "description": "Slack bot for pairing RLS community members for mock interviews",
  "repository": "https://github.com/your-org/mock-interview-bot",
  "keywords": ["slack", "bot", "interviews"],
  "formation": {
    "web": {
      "quantity": 1,
      "size": "basic"
    }
  },
  "env": {
    "SLACK_BOT_TOKEN": {
      "description": "Slack Bot User OAuth Token (xoxb-...)",
      "required": true
    },
    "SLACK_SIGNING_SECRET": {
      "description": "Slack App Signing Secret",
      "required": true
    },
    "SLACK_APP_TOKEN": {
      "description": "Slack App-Level Token for Socket Mode (xapp-...) - not needed in production",
      "required": false
    },
    "ADMIN_USER_IDS": {
      "description": "Comma-separated list of admin Slack user IDs",
      "required": true
    },
    "SUMMARY_FREQUENCY": {
      "description": "How often to send admin summaries (daily, weekly, off)",
      "value": "daily",
      "required": false
    },
    "SUMMARY_TIME": {
      "description": "Time to send summaries (HH:MM in ET)",
      "value": "09:00",
      "required": false
    },
    "CHANNEL_CONFIG": {
      "description": "JSON mapping of channel IDs to interview types",
      "value": "{\"C123ABC\":\"behavioral\",\"C456DEF\":\"coding\",\"C789GHI\":\"system-design\"}",
      "required": true
    },
    "NODE_ENV": {
      "description": "Node environment",
      "value": "production"
    }
  },
  "addons": [
    "heroku-postgresql:essential-0",
    "scheduler:standard"
  ],
  "buildpacks": [
    {
      "url": "heroku/nodejs"
    }
  ]
}
```

**Step 5: Verify knexfile production config matches Phase 1**

The knexfile was already updated in Phase 1 with connection pooling, SSL, and the `test` environment (Fix 2). Verify the production config includes:

```typescript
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
```

> **Note:** The `extension: 'ts'` in the knexfile config is for the _source_ migrations. In production, the `migrate:production` script overrides this with `--migrations-directory dist/db/migrations`, which contains compiled `.js` files. Knex will find and run the `.js` files in that directory.

**Step 6: Commit Heroku config**

```bash
git add Procfile app.json package.json tsconfig.json
git commit -m "feat: add Heroku deployment configuration with release phase"
```

---

## Task 2: Deployment Scripts

**Files:**
- Create: `scripts/deploy.sh`
- Create: `scripts/setup-heroku.sh`

**Step 1: Create setup script**

Create `scripts/setup-heroku.sh`:

```bash
#!/bin/bash

set -e

echo "Setting up Heroku app for MockInterviewBot..."

# Check if heroku CLI is installed
if ! command -v heroku &> /dev/null; then
    echo "Error: Heroku CLI not installed. Install from https://devcenter.heroku.com/articles/heroku-cli"
    exit 1
fi

# Create app (or use existing)
read -p "Enter Heroku app name (or press enter for auto-generated): " APP_NAME

if [ -z "$APP_NAME" ]; then
    heroku create
else
    heroku create "$APP_NAME"
fi

# Add PostgreSQL
echo "Adding PostgreSQL addon..."
heroku addons:create heroku-postgresql:essential-0

# Add Scheduler
echo "Adding Scheduler addon..."
heroku addons:create scheduler:standard

# Set environment variables
echo ""
echo "Setting environment variables..."
read -p "Enter SLACK_BOT_TOKEN: " SLACK_BOT_TOKEN
read -p "Enter SLACK_SIGNING_SECRET: " SLACK_SIGNING_SECRET
read -p "Enter ADMIN_USER_IDS (comma-separated): " ADMIN_USER_IDS
read -p "Enter CHANNEL_CONFIG (JSON): " CHANNEL_CONFIG

heroku config:set \
  SLACK_BOT_TOKEN="$SLACK_BOT_TOKEN" \
  SLACK_SIGNING_SECRET="$SLACK_SIGNING_SECRET" \
  ADMIN_USER_IDS="$ADMIN_USER_IDS" \
  CHANNEL_CONFIG="$CHANNEL_CONFIG" \
  NODE_ENV=production \
  SUMMARY_FREQUENCY=daily

echo ""
echo "Heroku app configured!"
echo ""
echo "Next steps:"
echo "1. Deploy: git push heroku main"
echo "   (Migrations run automatically via release phase - no manual step needed)"
echo "2. Verify: heroku logs --tail (look for 'Running release command')"
echo "3. Configure Heroku Scheduler jobs:"
echo "   - Daily summary: 9am ET -> npm run cron:daily-summary"
echo "   - Weekly batch: Thu 12pm ET -> npm run cron:weekly-batch"
echo "   - Weekly summary: Thu 12:15pm ET -> npm run cron:weekly-summary"
echo "4. Open scheduler dashboard: heroku addons:open scheduler"
```

**Step 2: Make script executable**

```bash
chmod +x scripts/setup-heroku.sh
```

**Step 3: Create deploy script**

> **Fix 4 Applied:** The deploy script no longer runs `heroku run npm run migrate:latest` manually. The Procfile `release` phase handles migrations automatically on every deploy. The script just verifies the deploy succeeded.

Create `scripts/deploy.sh`:

```bash
#!/bin/bash

set -e

echo "Deploying to Heroku..."

# Ensure we're on main branch
BRANCH=$(git branch --show-current)
if [ "$BRANCH" != "main" ]; then
    echo "Warning: Not on main branch. Currently on: $BRANCH"
    read -p "Continue anyway? (y/n) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        exit 1
    fi
fi

# Run tests
echo "Running tests..."
npm test

# Build locally to catch compile errors before deploying
echo "Building..."
npm run build

# Verify migrations compile to dist/
if [ ! -d "dist/db/migrations" ]; then
    echo "Error: dist/db/migrations/ not found. Check tsconfig.json includes src/db/migrations."
    exit 1
fi

# Deploy
echo "Pushing to Heroku..."
git push heroku main

# Release phase runs automatically (Procfile: release: npm run migrate:production)
# Wait a moment and check release logs
echo ""
echo "Deploy pushed. Migrations run automatically via release phase."
echo ""
echo "Verify with: heroku releases"
echo "Check logs: heroku logs --tail"
echo ""
echo "If release phase failed, check: heroku releases:output"
```

**Step 4: Make deploy script executable**

```bash
chmod +x scripts/deploy.sh
```

**Step 5: Commit scripts**

```bash
git add scripts/
git commit -m "feat: add deployment and setup scripts"
```

---

## Task 3: Update Documentation

**Files:**
- Modify: `README.md`
- Update: `CLAUDE.md`

**Step 1: Update README with deployment instructions**

> **Expert Review Fix:** Removed MySQL references. This project uses PostgreSQL everywhere (local via Homebrew, production on Heroku). MySQL is not supported because the migrations use PostgreSQL-specific features (`gen_random_uuid()`, partial indexes).

Modify `README.md`:

```markdown
# MockInterviewBot

Slack bot for pairing RLS community members for mock interviews.

## Features

- **Multi-type support**: Behavioral, Coding, System Design interviews
- **Instant matching**: Pairs users immediately when timezones align (within 3 hours)
- **Weekly batching**: Falls back to weekly matching every Thursday at noon ET
- **Over-limit pairing**: Allows users to opt into 1 extra pairing
- **Admin controls**: Manual batch triggering, pool status, summary frequency
- **Admin test mode**: Run test matches and reset with `@MockInterviewBot test-mode` and `reset-week`
- **DM-based**: All interactions via DM to minimize channel spam

## Local Development Setup

### Prerequisites

- Node.js 20.x
- PostgreSQL 15 (`brew install postgresql@15` on macOS)
- Slack workspace with bot configured

### Installation

1. Clone the repository:
   ```bash
   git clone <repo-url>
   cd mock-interview-bot
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start PostgreSQL and create databases:
   ```bash
   brew services start postgresql@15
   createdb mock_interview_bot
   createdb mock_interview_bot_test
   ```

4. Configure environment:
   ```bash
   cp .env.example .env
   # Edit .env with your Slack credentials
   ```

5. Run migrations:
   ```bash
   npm run migrate:latest
   ```

6. Start development server:
   ```bash
   npm run dev
   ```

### Testing

Run tests:
```bash
npm test
```

Run smoke test (full flow without Slack):
```bash
npm test -- smoke.test.ts
```

Watch mode:
```bash
npm run test:watch
```

### Admin Test Mode (Local)

Reset all pairings from this week:
```bash
npm run admin:reset-week
```

Reset pairings since a specific date:
```bash
npm run admin:reset-week 2026-01-28
```

## Deployment

### Heroku Setup

1. Run setup script:
   ```bash
   ./scripts/setup-heroku.sh
   ```

2. Deploy:
   ```bash
   ./scripts/deploy.sh
   ```

   Migrations run automatically via Heroku's release phase - no manual step needed.

3. Configure Heroku Scheduler jobs:
   ```bash
   heroku addons:open scheduler
   ```

   Add these jobs:
   - **Daily summary**: Every day at 9:00 AM (ET) -> `npm run cron:daily-summary`
   - **Weekly batch**: Every Thursday at 12:00 PM (ET) -> `npm run cron:weekly-batch`
   - **Weekly summary**: Every Thursday at 12:15 PM (ET) -> `npm run cron:weekly-summary`

### Manual Deployment

```bash
# Create Heroku app
heroku create mock-interview-bot

# Add addons
heroku addons:create heroku-postgresql:essential-0
heroku addons:create scheduler:standard

# Set environment variables
heroku config:set SLACK_BOT_TOKEN=xoxb-...
heroku config:set SLACK_SIGNING_SECRET=...
heroku config:set ADMIN_USER_IDS=U123,U456
heroku config:set CHANNEL_CONFIG='{"C123":"behavioral","C456":"coding"}'
heroku config:set NODE_ENV=production

# Deploy (migrations run automatically via release phase)
git push heroku main

# Verify release phase ran
heroku releases
heroku logs --tail
```

## Slack App Configuration

### Required Scopes

Bot Token Scopes:
- `app_mentions:read` - Listen for mentions
- `channels:history` - Read channel messages
- `chat:write` - Send messages
- `commands` - Handle slash commands
- `conversations.open` - Create DMs
- `im:history` - Read DM messages
- `users:read` - Get user info (timezone)

### Event Subscriptions

- `app_mention` - When bot is mentioned
- `message.im` - Direct messages to bot

### Slash Commands

- `/mock-interview` - Opens signup modal

### Socket Mode vs HTTP

- **Local development:** Enable Socket Mode. Generate an App-Level Token (xapp-...). Set `SLACK_APP_TOKEN` in `.env`.
- **Production (Heroku):** Uses ExpressReceiver (HTTP mode). Configure Request URL to `https://your-app.herokuapp.com/slack/events`.

## Usage

### User Commands

**Sign up for interviews:**
- `/mock-interview` in a configured channel
- `@MockInterviewBot signup` in a channel
- Send any DM to the bot

**Manage signup:**
- `edit` - Update your signup details
- `cancel` - Remove yourself from the pool
- `status` - Check your current signup

### Admin Commands

**Pool status:**
```
@MockInterviewBot pool-status
```

**Manual batch matching:**
```
@MockInterviewBot run-batch
```

**Change summary frequency:**
```
@MockInterviewBot summary-frequency [daily|weekly|off]
```

**Test mode (show instructions):**
```
@MockInterviewBot test-mode on
```

**Reset pairings for the week:**
```
@MockInterviewBot reset-week
@MockInterviewBot reset-week 2026-01-28
```

## Architecture

See `docs/plans/2026-02-01-mock-interview-bot-design.md` for detailed architecture and design decisions.

### Key Components

- **Repositories**: Data access layer for signups and pairings
- **Services**: Business logic (matching algorithm, timezone utils)
- **Handlers**: Slack event and command handlers (single mention dispatcher)
- **Jobs**: Scheduled tasks (batch matching, summaries, reset)

## License

MIT
```

**Step 2: Update CLAUDE.md**

Modify `CLAUDE.md`:

```markdown
# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

MockInterviewBot is a Slack bot that pairs RLS community members for mock interviews. It supports multiple interview types (Behavioral, Coding, System Design) with instant matching based on timezone proximity and weekly batch fallback.

## Development Commands

### Building and Running

```bash
brew services start postgresql@15  # Start local PostgreSQL (if not running)
npm run dev                        # Start development server (Socket Mode)
npm run build                      # Compile TypeScript
npm start                          # Run production build
npm run lint                       # Type-check without compiling
```

### Database

```bash
npm run migrate:latest        # Run all pending migrations (dev/test)
npm run migrate:rollback      # Rollback last migration
npm run migrate:make          # Create new migration
npm run migrate:production    # Run migrations using compiled JS (Heroku release phase)
```

### Testing

```bash
npm test                      # Run all tests (uses test database)
npm test -- <file>            # Run specific test file
npm test -- smoke.test.ts     # Full flow smoke test (no Slack needed)
npm run test:watch            # Watch mode
```

### Cron Jobs

```bash
npm run cron:daily-summary    # Run daily admin summary
npm run cron:weekly-batch     # Run weekly batch matching
npm run cron:weekly-summary   # Run weekly admin summary
```

### Admin Commands (CLI)

```bash
npm run admin:reset-week              # Reset pairings from this week
npm run admin:reset-week 2026-01-28   # Reset pairings since specific date
```

## Architecture

### Repository Pattern

All database access goes through repositories:
- `SignupRepository` - CRUD operations for signups
- `PairingRepository` - CRUD operations for pairings

Repositories use Knex query builder and return typed domain objects.

### Matching Logic

`MatchingService` implements two matching strategies:

1. **Instant matching**: On signup, searches active signups for same interview type within 3-hour timezone proximity. First match wins.

2. **Batch matching**: Runs weekly (Thursday noon ET). Sorts active signups by created_at (FIFO) and greedily pairs first with second, third with fourth, etc. Ignores timezone.

### Slack Interactions

- **Slash commands**: `/mock-interview` -> opens modal
- **Mentions**: `@MockInterviewBot` -> dispatched via `mentionDispatcher.ts`
- **DMs**: Any message -> sends interview type selection buttons
- **Modals**: Block Kit forms for signup with validation
- **Actions**: Button clicks for edit/cancel/confirm operations

### Mention Dispatcher

All `app_mention` events go through a single `dispatchMention()` handler in `src/slack/handlers/mentionDispatcher.ts`. This routes to the appropriate handler based on the mention text (admin commands, user signup, etc.). Never register a second `app.event('app_mention')` handler - add new routes to the dispatcher instead.

### Message Flow

1. User triggers signup (slash command, mention, or DM)
2. Bot opens modal with auto-detected timezone
3. On submit:
   - Check for existing active signup (archive if found)
   - Create signup in database
   - Check for instant match
   - If match: create group DM, send intro, decrement both
   - If no match: send confirmation DM to user
4. Weekly batch (if no instant match):
   - Query all active signups by type
   - Create pairings FIFO
   - Send group DM intros (continue on failure for individual pairs)
   - Notify unpaired users

### Database Schema

**signups table**:
- Composite unique key: `(user_id, interview_type, signup_id)`
- Active signup has `signup_id = "CURRENT"`
- Historical signups have `signup_id = <timestamp>`
- Index on `(status, interview_type, expires_at)` for matching queries

**pairings table**:
- Foreign keys to both signups
- `match_type` tracks instant vs batch
- `conversation_id` stores Slack group DM ID

### Configuration

Environment variables (see `.env.example`):
- `DATABASE_URL`: PostgreSQL connection string (dev)
- `TEST_DATABASE_URL`: Separate PostgreSQL database for tests
- `CHANNEL_CONFIG`: JSON mapping channel IDs to interview types
- `ADMIN_USER_IDS`: Comma-separated Slack user IDs for admin commands
- `SUMMARY_FREQUENCY`: daily, weekly, or off

Channel config example:
```json
{"C123ABC":"behavioral","C456DEF":"coding","C789GHI":"system-design"}
```

## Testing Philosophy

- Unit tests for pure functions (matching logic, timezone utils)
- Integration tests for repositories (use separate test database via `TEST_DATABASE_URL`)
- Mock Slack client for handler tests
- Dependency injection for batch jobs (testable without real Slack client)
- DST-safe timezone tests (test proximity behavior, not raw UTC offsets)
- Smoke test covering full signup-to-matching flow without Slack
- Test-driven development: write failing test, implement, verify pass, commit

## Common Tasks

### Adding a new interview type

1. Add to admin's `CHANNEL_CONFIG` env var
2. No code changes needed (dynamically supported)

### Changing matching algorithm

Edit `src/services/MatchingService.ts`:
- `findInstantMatch()` for instant logic
- `createBatchPairings()` for batch logic

### Adding new mention commands

Add a new route in `src/slack/handlers/mentionDispatcher.ts`. Do NOT register a second `app.event('app_mention')`.

### Adding new DM commands

1. Add message pattern in `src/app.ts`
2. Create handler in `src/slack/handlers/dmCommandHandler.ts`
3. Follow existing edit/cancel/status pattern

### Debugging scheduled jobs

Run locally:
```bash
npm run cron:weekly-batch   # Test batch matching
npm run cron:daily-summary  # Test summary generation
```

Check Heroku logs:
```bash
heroku logs --tail --source scheduler
```

## Deployment

See `README.md` for full deployment instructions. Key points:

- Heroku requires `NODE_ENV=production` and `DATABASE_URL` (auto-set by addon)
- Migrations run automatically via Heroku release phase (`Procfile`)
- The release phase uses `migrate:production` which points to compiled JS in `dist/`
- Configure Scheduler addon for cron jobs (not in code)
- Socket Mode only for local dev; production uses ExpressReceiver (HTTP mode)
- Connection pooling is configured (max 10 for Heroku essential-0's 20-connection limit)

## Design Documents

Full design and implementation plans in `docs/plans/`:
- `2026-02-01-mock-interview-bot-design.md` - Overall architecture
- `2026-02-01-expert-review-and-fixes.md` - Expert review with architecture fixes
- `2026-02-01-phase-*.md` - Step-by-step implementation plans
```

**Step 3: Commit documentation updates**

```bash
git add README.md CLAUDE.md
git commit -m "docs: update README and CLAUDE.md with deployment instructions"
```

---

## Verification

1. **TypeScript compiles and migrations are in dist/:**
   ```bash
   npm run build
   ls dist/db/migrations/
   ```
   Expected: `.js` files for each migration.

2. **All tests pass:**
   ```bash
   npm test
   ```

3. **Smoke test passes:**
   ```bash
   npm test -- smoke.test.ts
   ```

4. **Reset script works:**
   ```bash
   npm run admin:reset-week 2026-01-01
   ```

5. **Production migration command works locally (dry run):**
   ```bash
   npm run build
   DATABASE_URL=postgres://localhost:5432/mock_interview_bot NODE_ENV=production npm run migrate:production
   ```

6. **Deployment scripts are executable:**
   ```bash
   ls -la scripts/deploy.sh scripts/setup-heroku.sh
   ```

## Pre-Deploy Checklist

Before the first Heroku deploy:

- [ ] All tests pass locally (`npm test`)
- [ ] Smoke test passes (`npm test -- smoke.test.ts`)
- [ ] TypeScript compiles cleanly (`npm run build`)
- [ ] Migrations compile to `dist/db/migrations/`
- [ ] `migrate:production` works against local PostgreSQL
- [ ] Dev server starts in Socket Mode (`npm run dev`, then Ctrl+C)
- [ ] Admin reset works locally (`npm run admin:reset-week 2026-01-01`)
- [ ] Heroku app is created with PostgreSQL and Scheduler addons
- [ ] All environment variables are set on Heroku
- [ ] Slack app Request URL is configured for production

## Final Steps

1. Create GitHub repository and push code
2. Run `./scripts/setup-heroku.sh`
3. Deploy: `git push heroku main`
4. Verify release phase ran: `heroku releases`
5. Check logs: `heroku logs --tail`
6. Configure Scheduler jobs: `heroku addons:open scheduler`
7. Set Slack app Request URL to `https://your-app.herokuapp.com/slack/events`
8. Test admin commands in production Slack workspace
9. Run `@MockInterviewBot test-mode on` to verify, then `@MockInterviewBot reset-week` to clean up

---

**Phase 7 complete.** The application is ready for Heroku deployment with automatic migrations, proper production configuration, and comprehensive documentation.
