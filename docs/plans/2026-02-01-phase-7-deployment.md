# Phase 7: Deployment and Documentation Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Prepare the application for Heroku deployment and update documentation

**Architecture:** Heroku-ready configuration, Procfile, environment setup

**Tech Stack:** Heroku, PostgreSQL, Heroku Scheduler

---

## Task 1: Heroku Configuration

**Files:**
- Create: `Procfile`
- Create: `.buildpacks`
- Create: `app.json`
- Modify: `package.json`

**Step 1: Create Procfile**

Create `Procfile`:

```
web: npm start
```

**Step 2: Update build script**

Edit `package.json` to ensure production build:

```json
{
  "scripts": {
    "build": "tsc",
    "start": "node dist/index.js",
    "heroku-postbuild": "npm run build"
  },
  "engines": {
    "node": "20.x",
    "npm": "10.x"
  }
}
```

**Step 3: Create app.json for Heroku**

Create `app.json`:

```json
{
  "name": "mock-interview-bot",
  "description": "Slack bot for pairing RLS community members for mock interviews",
  "repository": "https://github.com/your-org/mock-interview-bot",
  "keywords": ["slack", "bot", "interviews"],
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
      "description": "Slack App-Level Token for Socket Mode (xapp-...)",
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

**Step 4: Update database connection for production**

Modify `src/db/knexfile.ts` to handle Heroku DATABASE_URL:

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
    connection: {
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false }, // Required for Heroku Postgres
    },
    migrations: {
      directory: './migrations',
      extension: 'ts',
    },
  },
};

export default config;
```

**Step 5: Commit Heroku config**

```bash
git add Procfile app.json package.json src/db/knexfile.ts
git commit -m "feat: add Heroku deployment configuration"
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
echo "✅ Heroku app configured!"
echo ""
echo "Next steps:"
echo "1. Deploy: git push heroku main"
echo "2. Run migrations: heroku run npm run migrate:latest"
echo "3. Configure Heroku Scheduler jobs:"
echo "   - Daily summary: 9am ET → npm run cron:daily-summary"
echo "   - Weekly batch: Thu 12pm ET → npm run cron:weekly-batch"
echo "   - Weekly summary: Thu 12:15pm ET → npm run cron:weekly-summary"
echo "4. Open scheduler dashboard: heroku addons:open scheduler"
```

**Step 2: Make script executable**

```bash
chmod +x scripts/setup-heroku.sh
```

**Step 3: Create deploy script**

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

# Build
echo "Building..."
npm run build

# Deploy
echo "Deploying to Heroku..."
git push heroku main

# Run migrations
echo "Running migrations..."
heroku run npm run migrate:latest

echo ""
echo "✅ Deployment complete!"
echo ""
echo "Check logs: heroku logs --tail"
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

Modify `README.md`:

```markdown
# MockInterviewBot

Slack bot for pairing RLS community members for mock interviews.

## Features

- **Multi-type support**: Behavioral, Coding, System Design interviews
- **Instant matching**: Pairs users immediately when timezones align (±3 hours)
- **Weekly batching**: Falls back to weekly matching every Thursday at noon ET
- **Over-limit pairing**: Allows users to opt into 1 extra pairing
- **Admin controls**: Manual batch triggering, pool status, summary frequency
- **DM-based**: All interactions via DM to minimize channel spam

## Local Development Setup

### Prerequisites

- Node.js 20.x
- PostgreSQL (or MySQL for local dev)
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

3. Set up database:
   ```bash
   # PostgreSQL
   createdb mock_interview_bot

   # MySQL
   mysql -u root -e "CREATE DATABASE mock_interview_bot"
   ```

4. Configure environment:
   ```bash
   cp .env.example .env
   # Edit .env with your Slack credentials and database URL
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

Watch mode:
```bash
npm run test:watch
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

3. Configure Heroku Scheduler jobs:
   ```bash
   heroku addons:open scheduler
   ```

   Add these jobs:
   - **Daily summary**: Every day at 9:00 AM (ET) → `npm run cron:daily-summary`
   - **Weekly batch**: Every Thursday at 12:00 PM (ET) → `npm run cron:weekly-batch`
   - **Weekly summary**: Every Thursday at 12:15 PM (ET) → `npm run cron:weekly-summary`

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

# Deploy
git push heroku main

# Run migrations
heroku run npm run migrate:latest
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

### Socket Mode

For local development, enable Socket Mode and generate an App-Level Token.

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

## Architecture

See `docs/plans/2026-02-01-mock-interview-bot-design.md` for detailed architecture and design decisions.

### Key Components

- **Repositories**: Data access layer for signups and pairings
- **Services**: Business logic (matching algorithm, timezone utils)
- **Handlers**: Slack event and command handlers
- **Jobs**: Scheduled tasks (batch matching, summaries)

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
npm run dev              # Start development server (Socket Mode)
npm run build            # Compile TypeScript
npm start                # Run production build
npm run lint             # Type-check without compiling
```

### Database

```bash
npm run migrate:latest   # Run all pending migrations
npm run migrate:rollback # Rollback last migration
npm run migrate:make     # Create new migration
```

### Testing

```bash
npm test                 # Run all tests
npm test -- <file>       # Run specific test file
npm run test:watch       # Watch mode
```

### Cron Jobs

```bash
npm run cron:daily-summary   # Run daily admin summary
npm run cron:weekly-batch    # Run weekly batch matching
npm run cron:weekly-summary  # Run weekly admin summary
```

## Architecture

### Repository Pattern

All database access goes through repositories:
- `SignupRepository` - CRUD operations for signups
- `PairingRepository` - CRUD operations for pairings

Repositories use Knex query builder and return typed domain objects.

### Matching Logic

`MatchingService` implements two matching strategies:

1. **Instant matching**: On signup, searches active signups for same interview type within ±3 hour timezone proximity. First match wins.

2. **Batch matching**: Runs weekly (Thursday noon ET). Sorts active signups by created_at (FIFO) and greedily pairs first with second, third with fourth, etc. Ignores timezone.

### Slack Interactions

- **Slash commands**: `/mock-interview` → opens modal
- **Mentions**: `@MockInterviewBot` → sends button to open modal
- **DMs**: Any message → sends interview type selection buttons
- **Modals**: Block Kit forms for signup with validation
- **Actions**: Button clicks for edit/cancel/confirm operations

### Message Flow

1. User triggers signup (slash command, mention, or DM)
2. Bot opens modal with auto-detected timezone
3. On submit:
   - Create signup in database
   - Check for instant match
   - If match: create group DM, send intro, decrement both
   - If no match: send confirmation DM to user
4. Weekly batch (if no instant match):
   - Query all active signups by type
   - Create pairings FIFO
   - Send group DM intros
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
- `CHANNEL_CONFIG`: JSON mapping channel IDs to interview types
- `ADMIN_USER_IDS`: Comma-separated Slack user IDs for admin commands
- `SUMMARY_FREQUENCY`: daily, weekly, or off

Channel config example:
```json
{"C123ABC":"behavioral","C456DEF":"coding","C789GHI":"system-design"}
```

## Testing Philosophy

- Unit tests for pure functions (matching logic, timezone utils)
- Integration tests for repositories (use real database, cleanup in beforeEach)
- Mock Slack client for handler tests
- Test-driven development: write failing test, implement, verify pass, commit

## Common Tasks

### Adding a new interview type

1. Add to admin's `CHANNEL_CONFIG` env var
2. No code changes needed (dynamically supported)

### Changing matching algorithm

Edit `src/services/MatchingService.ts`:
- `findInstantMatch()` for instant logic
- `createBatchPairings()` for batch logic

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
- Run migrations after deploy: `heroku run npm run migrate:latest`
- Configure Scheduler addon for cron jobs (not in code)
- Socket Mode only for local dev; production uses webhook mode

## Design Documents

Full design and implementation plans in `docs/plans/`:
- `2026-02-01-mock-interview-bot-design.md` - Overall architecture
- `2026-02-01-phase-*.md` - Step-by-step implementation plans
```

**Step 3: Commit documentation updates**

```bash
git add README.md CLAUDE.md
git commit -m "docs: update README and CLAUDE.md with deployment instructions"
```

---

## Verification

1. **TypeScript compiles:**
   ```bash
   npm run build
   ```

2. **All tests pass:**
   ```bash
   npm test
   ```

3. **Deployment scripts work:**
   ```bash
   # Test setup script (don't run to completion)
   ./scripts/setup-heroku.sh
   ```

## Final Steps

1. Initialize git repository (if not already done)
2. Create GitHub repository
3. Push to GitHub
4. Run Heroku setup script
5. Deploy to Heroku
6. Configure Scheduler jobs
7. Test in production Slack workspace

---

**Implementation Complete!** All 7 phases provide step-by-step instructions for building the MockInterviewBot from scratch to production deployment.
