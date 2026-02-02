# Mock Interview Bot Design

**Date:** February 1, 2026
**Project:** MockInterviewBot for Rands Leadership Slack (RLS)

## Overview

A Slack bot that helps RLS community members sign up for mock interviews and automatically pairs them based on interview type, timezone proximity, and availability. Supports instant matching when compatible candidates are available, with weekly batch matching as a fallback.

## Interview Types

The bot supports multiple interview types, configured per Slack channel:
- **Behavioral** - Behavioral interview practice
- **Coding** - Technical coding interviews
- **System Design** - System design interviews
- Extensible to add more types in the future

Users signing up in a specific channel are automatically registered for that interview type. Matching only occurs within the same interview type.

## User Experience

### Signup Flow

Users can trigger signup via:
- Slash command: `/mock-interview signup`
- Mention: `@MockInterviewBot signup` or just `@MockInterviewBot`
- DM: Any message to the bot

All entry points open a Slack modal with:
- **Calendar Link** (optional text input)
- **Timezone** (dropdown, auto-detected from Slack profile)
- **Number of Pairings** (dropdown: 1-10)
- **Active For** (dropdown: 1-10 weeks)

After signup:
- Bot immediately checks for instant match (timezone within ±3 hours)
- If match found: Creates group DM with both users
- If no match: DMs user confirming signup and explaining they're in the pool

### Management Commands

Users can manage their signup via DM:
- `edit` - Opens modal pre-filled with current signup details
- `cancel` - Removes them from the pool with confirmation
- `status` - Shows current signup details and remaining pairings

If user tries to sign up while already active, bot shows current signup and asks if they want to replace it.

### Pairing Introduction

When matched, bot creates a group DM with both users:

```
👋 Hi @user1 and @user2! You've been matched for a [Behavioral] interview.

@user1:
• Timezone: EST
• Calendar: [link or "Will share directly"]
• 2 pairings remaining

@user2:
• Timezone: CST
• Calendar: [link or "Will share directly"]
• 1 pairing remaining

Coordinate a time that works for you both. Good luck!
```

### Over-Limit Pairing

When matching would exceed a user's desired pairing count by 1, bot DMs them:

```
Hi! We found a potential match for you (@otheruser, [System Design]),
but you've completed your 3 desired pairings.

Would you be open to one more interview?

[Yes, pair me!] [No thanks]
```

Only creates pairing if user confirms.

### Expiration & Re-signup

When a signup expires or reaches completion, bot DMs:

```
Your [Coding] interview signup has expired/completed.

Would you like to sign up again?

[Sign up again] [Not right now]
```

## Matching Algorithm

### Instant Matching

Triggered immediately on signup submission:

1. Save signup to database with `status="active"`
2. Query all active signups for the same interview type
3. Filter for timezone proximity (±3 hours from user's timezone)
4. If match found:
   - Create group DM with both users
   - Share names, calendar links (if provided), timezones, remaining pairings
   - Decrement `remainingPairings` for both users
   - Create pairing record
   - Update status to `completed` if either user hits 0 remaining
5. If no match:
   - DM user confirming signup

### Weekly Batch Matching

Runs every Thursday at 12:00pm Eastern via Heroku Scheduler:

1. Query all active signups (ignore timezone constraint)
2. Sort by `createdAt` (oldest first = FIFO)
3. Greedy matching within each interview type:
   - Pair first two users
   - Decrement both, create group DM, create pairing record
   - Remove from pool if `remainingPairings = 0`
   - Repeat until fewer than 2 users remain
4. DM unpaired users: "No match this week, you're still in the pool"

## Admin Features

### Admin Configuration

Admin users defined via environment variable:
```
ADMIN_USER_IDS=U123ABC,U456DEF,U789GHI
```

### Admin Commands

**Manual Batch Trigger:**
```
@MockInterviewBot run-batch [interview-type]
```

Runs the weekly batch matching for a specific interview type on-demand.

**Pool Status:**
```
@MockInterviewBot pool-status
```

Shows count of active signups per interview type, with oldest/newest signup timestamps.

**Summary Frequency:**
```
@MockInterviewBot summary-frequency [daily|weekly|off]
```

Changes how often admins receive status summaries.

**Add Interview Type (future):**
```
@MockInterviewBot add-type [type-name] [channel-id]
```

Adds a new interview type mapped to a Slack channel.

### Admin Summaries

**Daily Summary (9am ET):**
```
📊 MockInterviewBot Daily Summary - Feb 1, 2026

Pairings Created (last 24 hours): 7
  • Behavioral: 3 pairings (6 people)
  • Coding: 3 pairings (6 people)
  • System Design: 1 pairing (2 people)

Open Signups: 18
  • Behavioral: 5 active
  • Coding: 10 active
  • System Design: 3 active

Expiring Soon (next 48 hours): 4 signups
  • 2 Behavioral, 1 Coding, 1 System Design

[View Details] [Run Manual Batch]
```

**Weekly Summary (Thursday 12:15pm ET, after batch):**
Same format but covers last 7 days and includes batch results.

Frequency controlled by `SUMMARY_FREQUENCY` env var (daily, weekly, or off).

## Architecture

### Tech Stack

- **Runtime:** Node.js 20.x + TypeScript
- **Framework:** Slack Bolt SDK (@slack/bolt)
- **Database:** Heroku Postgres (production), PostgreSQL via Homebrew (local development)
- **Scheduling:** Heroku Scheduler addon
- **Hosting:** Heroku standard dyno

### Database Schema

**Signups Table:**
```sql
CREATE TABLE signups (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  interview_type TEXT NOT NULL,
  signup_id TEXT NOT NULL,  -- "CURRENT" or timestamp for history
  calendar_link TEXT,
  timezone TEXT NOT NULL,
  desired_pairings INTEGER NOT NULL,
  remaining_pairings INTEGER NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL,  -- 'active' | 'completed' | 'expired'

  UNIQUE(user_id, interview_type, signup_id)
);

CREATE INDEX idx_active_signups ON signups(status, interview_type, expires_at)
  WHERE status = 'active';
```

**Pairings Table:**
```sql
CREATE TABLE pairings (
  id SERIAL PRIMARY KEY,
  pairing_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  user1_id TEXT NOT NULL,
  user2_id TEXT NOT NULL,
  user1_signup_id INTEGER REFERENCES signups(id),
  user2_signup_id INTEGER REFERENCES signups(id),
  interview_type TEXT NOT NULL,
  conversation_id TEXT,  -- Slack group DM ID
  match_type TEXT NOT NULL,  -- 'instant' | 'weekly_batch'
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_recent_pairings ON pairings(created_at DESC);
```

### Data Model Details

**Signup History:**
- Active signup: `signup_id = "CURRENT"`
- Historical signups: `signup_id = {timestamp}`
- Query pattern: `WHERE user_id = X AND signup_id = "CURRENT"` for active
- Query pattern: `WHERE user_id = X ORDER BY created_at DESC` for history

**Matching Query:**
- Instant: `WHERE status = 'active' AND interview_type = X AND expires_at > NOW()`
- Filter in-memory for timezone proximity (±3 hours)
- Weekly batch: Same query but no timezone filter

### Channel Configuration

Environment variable maps Slack channels to interview types:
```
CHANNEL_CONFIG={"C123ABC":"behavioral","C456DEF":"coding","C789GHI":"system-design"}
```

When user triggers signup in a channel, bot looks up interview type from this mapping. For DMs, bot asks user to select interview type.

## Error Handling

### Slack API Failures

- **DM creation fails** (user disabled DMs): Log error, mark pairing as `failed`, notify admin in next summary
- **Modal timeout**: Show error message, ask user to retry
- **Rate limiting**: Implement exponential backoff, queue messages

### Data Consistency

- **User deletes account**: Weekly cron job cleans up orphaned signups
- **Duplicate signups** (race condition): Use UNIQUE constraint on `(user_id, interview_type, signup_id)`
- **Pairing created but DM fails**: Store pairing with `conversation_id = NULL`, retry on next batch

### Edge Cases

- **Invalid timezone from Slack profile**: Fall back to manual dropdown selection
- **Missing timezone**: Require manual selection in modal
- **Group DM already exists**: Reuse existing conversation if bot tries to create duplicate
- **Expired signup during matching**: Check expiration before every match attempt
- **User reaches 0 during over-limit flow**: Allow it anyway (they consented)
- **Weekly batch with odd number**: Last user stays in pool, receives "no match this week" DM

## Deployment

### Environment Variables

```
# Slack
SLACK_BOT_TOKEN=xoxb-...
SLACK_SIGNING_SECRET=...
SLACK_APP_TOKEN=xapp-...  # Socket Mode for local dev

# Database
DATABASE_URL=postgres://...  # Auto-set by Heroku

# Configuration
ADMIN_USER_IDS=U123ABC,U456DEF
SUMMARY_FREQUENCY=daily  # daily | weekly | off
SUMMARY_TIME=09:00  # EST
CHANNEL_CONFIG={"C123":"behavioral","C456":"coding","C789":"system-design"}
```

### Heroku Setup

```bash
# Create app
heroku create mock-interview-bot

# Add Postgres
heroku addons:create heroku-postgresql:essential-0

# Add Scheduler
heroku addons:create scheduler:standard

# Deploy (migrations run automatically via release phase)
git push heroku main

# Verify release phase ran
heroku releases

# Configure Heroku Scheduler jobs:
# - Daily summary: 9am ET daily -> npm run cron:daily-summary
# - Weekly batch: Thu 12pm ET -> npm run cron:weekly-batch
# - Weekly summary: Thu 12:15pm ET -> npm run cron:weekly-summary
```

> **Note:** The Procfile includes a `release` phase that runs `npm run migrate:production` automatically on every deploy. No manual `heroku run` needed for migrations.

### Local Development

```bash
# Install and start PostgreSQL
brew install postgresql@15
brew services start postgresql@15
createdb mock_interview_bot
createdb mock_interview_bot_test

# Install dependencies
npm install

# Configure .env
cp .env.example .env
# Edit .env with your Slack credentials (database URLs default to localhost)

# Run migrations
npm run migrate:latest

# Start dev server (Socket Mode)
npm run dev
```

## Testing Strategy

### Unit Tests

- Matching algorithm (timezone proximity, FIFO ordering)
- Expiration logic
- Admin permission checks
- Message template formatting

### Integration Tests

- Slack modal interactions (using Bolt test helpers)
- Database operations (signup CRUD, pairing creation)
- Scheduled job execution

### Manual Testing Checklist

- [ ] Signup via slash command
- [ ] Signup via mention
- [ ] Signup via DM
- [ ] Edit existing signup
- [ ] Cancel signup
- [ ] Instant match (same timezone)
- [ ] Weekly batch match (different timezones)
- [ ] Over-limit confirmation flow
- [ ] Expiration/completion re-signup flow
- [ ] Admin commands (pool status, manual batch)
- [ ] Daily/weekly summaries
- [ ] Multi-type isolation (behavioral vs coding)
- [ ] Admin test mode (`@MockInterviewBot test-mode on`)
- [ ] Admin reset week (`@MockInterviewBot reset-week`)

### Test Data Setup

```sql
INSERT INTO signups (user_id, interview_type, signup_id, timezone, desired_pairings, remaining_pairings, expires_at, status)
VALUES
  ('U001', 'behavioral', 'CURRENT', 'America/New_York', 3, 3, NOW() + INTERVAL '7 days', 'active'),
  ('U002', 'behavioral', 'CURRENT', 'America/Chicago', 2, 2, NOW() + INTERVAL '7 days', 'active'),
  ('U003', 'coding', 'CURRENT', 'America/Los_Angeles', 5, 5, NOW() + INTERVAL '14 days', 'active');
```

### Test Slack Workspace

Create a test Slack workspace for development with test channels for each interview type. Add bot and test with real interactions before deploying to RLS workspace.

## Future Enhancements

- Analytics dashboard showing pairing success rates, average time to match
- User feedback system after interviews complete
- Skill level matching (junior, mid, senior)
- Calendar integration (auto-schedule meetings)
- Reminders for expiring signups
- Interview preparation resources shared when pairing occurs
