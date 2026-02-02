# Phase 6: Scheduled Jobs, Admin Features, and Test Mode Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Implement weekly batch matching, daily/weekly summaries, admin commands, and admin test mode with weekly reset

**Architecture:** Standalone scripts for cron jobs, admin command handlers with permission checks, dependency-injected batch job for testability, mention dispatcher for routing

**Tech Stack:** TypeScript, existing services and repositories

---

## Task 1: Weekly Batch Job (with Dependency Injection)

**Files:**
- Create: `src/jobs/weeklyBatch.ts`
- Create: `src/jobs/__tests__/weeklyBatch.test.ts`
- Create: `src/jobs/runWeeklyBatch.ts`

> **Note:** The batch job uses dependency injection so tests can provide their own
> database connection and mock Slack client. The CLI script provides real dependencies.

**Step 1: Write test for batch processing**

Create `src/jobs/__tests__/weeklyBatch.test.ts`:

```typescript
import { runWeeklyBatch, BatchDeps } from '../weeklyBatch';
import db from '../../db/connection';
import { SignupRepository } from '../../repositories/SignupRepository';
import { PairingRepository } from '../../repositories/PairingRepository';
import { MatchingService } from '../../services/MatchingService';

const mockClient = {
  conversations: {
    open: jest.fn(),
  },
  chat: {
    postMessage: jest.fn(),
  },
};

describe('Weekly Batch Job', () => {
  const signupRepo = new SignupRepository(db);
  const pairingRepo = new PairingRepository(db);
  const matchingService = new MatchingService();

  const deps: BatchDeps = {
    signupRepo,
    pairingRepo,
    matchingService,
    db,
  };

  beforeEach(async () => {
    await db('pairings').del();
    await db('signups').del();
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await db.destroy();
  });

  it('should pair users and send DMs', async () => {
    // Create 4 signups
    await signupRepo.create({
      userId: 'U1',
      interviewType: 'behavioral',
      timezone: 'America/New_York',
      desiredPairings: 2,
      expiresAt: new Date('2026-02-15'),
    });

    await signupRepo.create({
      userId: 'U2',
      interviewType: 'behavioral',
      timezone: 'Asia/Tokyo',
      desiredPairings: 2,
      expiresAt: new Date('2026-02-15'),
    });

    await signupRepo.create({
      userId: 'U3',
      interviewType: 'behavioral',
      timezone: 'Europe/London',
      desiredPairings: 1,
      expiresAt: new Date('2026-02-15'),
    });

    await signupRepo.create({
      userId: 'U4',
      interviewType: 'coding',
      timezone: 'America/Chicago',
      desiredPairings: 1,
      expiresAt: new Date('2026-02-15'),
    });

    mockClient.conversations.open.mockResolvedValue({
      channel: { id: 'D123' },
    });

    await runWeeklyBatch(mockClient as any, deps);

    // Verify pairings were created
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const pairings = await pairingRepo.findRecent(yesterday);

    expect(pairings).toHaveLength(1); // U1+U2 paired, U3 left unpaired, U4 different type
    expect(pairings[0].matchType).toBe('weekly_batch');

    // Verify group DM was created
    expect(mockClient.conversations.open).toHaveBeenCalled();
    expect(mockClient.chat.postMessage).toHaveBeenCalled();
  });

  it('should continue processing when one pairing DM fails', async () => {
    // Create 4 behavioral signups (will make 2 pairs)
    await signupRepo.create({
      userId: 'U1', interviewType: 'behavioral', timezone: 'America/New_York',
      desiredPairings: 2, expiresAt: new Date('2026-02-15'),
    });
    await signupRepo.create({
      userId: 'U2', interviewType: 'behavioral', timezone: 'Asia/Tokyo',
      desiredPairings: 2, expiresAt: new Date('2026-02-15'),
    });
    await signupRepo.create({
      userId: 'U3', interviewType: 'behavioral', timezone: 'Europe/London',
      desiredPairings: 1, expiresAt: new Date('2026-02-15'),
    });
    await signupRepo.create({
      userId: 'U4', interviewType: 'behavioral', timezone: 'America/Chicago',
      desiredPairings: 1, expiresAt: new Date('2026-02-15'),
    });

    // First conversation.open succeeds, second fails
    mockClient.conversations.open
      .mockResolvedValueOnce({ channel: { id: 'D1' } })
      .mockRejectedValueOnce(new Error('user_not_found'))
      .mockResolvedValue({ channel: { id: 'D2' } }); // For unpaired notification

    // Should NOT throw
    await runWeeklyBatch(mockClient as any, deps);

    // At least the first pairing should be created
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const pairings = await pairingRepo.findRecent(yesterday);
    expect(pairings.length).toBeGreaterThanOrEqual(1);
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- weeklyBatch.test.ts
```

Expected: FAIL - runWeeklyBatch not defined

**Step 3: Implement weekly batch job with dependency injection**

Create `src/jobs/weeklyBatch.ts`:

```typescript
import { WebClient } from '@slack/web-api';
import { Knex } from 'knex';
import { SignupRepository } from '../repositories/SignupRepository';
import { PairingRepository } from '../repositories/PairingRepository';
import { MatchingService } from '../services/MatchingService';
import { buildPairingIntroMessage } from '../slack/messages/templates';

export interface BatchDeps {
  signupRepo: SignupRepository;
  pairingRepo: PairingRepository;
  matchingService: MatchingService;
  db: Knex;
}

export async function runWeeklyBatch(client: WebClient, deps: BatchDeps) {
  const { signupRepo, pairingRepo, matchingService, db } = deps;

  console.log('Starting weekly batch matching...');

  const interviewTypes = ['behavioral', 'coding', 'system-design'];

  for (const interviewType of interviewTypes) {
    console.log(`Processing ${interviewType} signups...`);

    // Get all active signups for this type
    const activeSignups = await signupRepo.findActive(interviewType);

    if (activeSignups.length < 2) {
      console.log(`Not enough signups for ${interviewType} (${activeSignups.length})`);
      continue;
    }

    // Create pairings
    const pairings = matchingService.createBatchPairings(activeSignups);
    console.log(`Created ${pairings.length} pairings for ${interviewType}`);

    // Process each pairing
    for (const pairing of pairings) {
      try {
        // Create pairing record
        const pairingRecord = await pairingRepo.create({
          user1Id: pairing.user1.userId,
          user2Id: pairing.user2.userId,
          user1SignupId: pairing.user1.id,
          user2SignupId: pairing.user2.id,
          interviewType,
          matchType: 'weekly_batch',
        });

        // Decrement pairings
        await signupRepo.decrementPairings(pairing.user1.id);
        await signupRepo.decrementPairings(pairing.user2.id);

        // Get updated signup data
        const user1Updated = await signupRepo.findCurrent(
          pairing.user1.userId,
          interviewType
        );
        const user2Updated = await signupRepo.findCurrent(
          pairing.user2.userId,
          interviewType
        );

        // Create group DM
        const conversation = await client.conversations.open({
          users: [pairing.user1.userId, pairing.user2.userId].join(','),
        });

        // Update pairing with conversation ID
        await db('pairings')
          .where({ id: pairingRecord.id })
          .update({ conversation_id: conversation.channel!.id });

        // Send intro message
        await client.chat.postMessage({
          channel: conversation.channel!.id,
          text: buildPairingIntroMessage(user1Updated!, user2Updated!),
        });

        console.log(`Paired ${pairing.user1.userId} with ${pairing.user2.userId}`);
      } catch (error) {
        console.error('Failed to create pairing:', error);
        // Continue processing remaining pairings
      }
    }

    // Notify unpaired users
    const unpaired = matchingService.getUnpairedUsers(activeSignups, pairings);
    for (const signup of unpaired) {
      try {
        const dmChannel = await client.conversations.open({
          users: signup.userId,
        });

        await client.chat.postMessage({
          channel: dmChannel.channel!.id,
          text: "No match this week, but you're still in the pool. We'll try again next Thursday!",
        });

        console.log(`Notified unpaired user ${signup.userId}`);
      } catch (error) {
        console.error('Failed to notify unpaired user:', error);
      }
    }
  }

  console.log('Weekly batch complete');
}
```

**Step 4: Run test to verify it passes**

```bash
npm test -- weeklyBatch.test.ts
```

Expected: PASS

**Step 5: Create CLI script for batch job**

Create `src/jobs/runWeeklyBatch.ts`:

```typescript
import { WebClient } from '@slack/web-api';
import { getEnv } from '../config/env';
import { runWeeklyBatch } from './weeklyBatch';
import db from '../db/connection';
import { SignupRepository } from '../repositories/SignupRepository';
import { PairingRepository } from '../repositories/PairingRepository';
import { MatchingService } from '../services/MatchingService';

const env = getEnv();
const client = new WebClient(env.slackBotToken);

const deps = {
  signupRepo: new SignupRepository(db),
  pairingRepo: new PairingRepository(db),
  matchingService: new MatchingService(),
  db,
};

(async () => {
  try {
    await runWeeklyBatch(client, deps);
    await db.destroy();
    process.exit(0);
  } catch (error) {
    console.error('Weekly batch failed:', error);
    await db.destroy();
    process.exit(1);
  }
})();
```

**Step 6: Add script to package.json**

Edit `package.json`:

```json
{
  "scripts": {
    "cron:weekly-batch": "ts-node src/jobs/runWeeklyBatch.ts"
  }
}
```

**Step 7: Commit weekly batch job**

```bash
git add src/jobs/ package.json
git commit -m "feat: add weekly batch matching job with dependency injection"
```

---

## Task 2: Admin Summary Job

**Files:**
- Create: `src/jobs/adminSummary.ts`
- Create: `src/jobs/runDailySummary.ts`
- Create: `src/jobs/runWeeklySummary.ts`

**Step 1: Implement summary generation**

Create `src/jobs/adminSummary.ts`:

```typescript
import { WebClient } from '@slack/web-api';
import { getEnv } from '../config/env';
import db from '../db/connection';

export async function generateSummary(
  client: WebClient,
  period: 'daily' | 'weekly'
) {
  const env = getEnv();

  if (env.summaryFrequency === 'off') {
    console.log('Summaries are disabled');
    return;
  }

  if (env.summaryFrequency !== period) {
    console.log(`Summaries set to ${env.summaryFrequency}, skipping ${period}`);
    return;
  }

  const hours = period === 'daily' ? 24 : 168; // 24 hours or 7 days
  const since = new Date();
  since.setHours(since.getHours() - hours);

  // Get pairings created in period
  const pairings = await db('pairings')
    .where('created_at', '>=', since)
    .select('*');

  // Count by interview type
  const pairingsByType: Record<string, number> = {};
  for (const pairing of pairings) {
    pairingsByType[pairing.interview_type] =
      (pairingsByType[pairing.interview_type] || 0) + 1;
  }

  // Get active signups
  const activeSignups = await db('signups')
    .where({ status: 'active', signup_id: 'CURRENT' })
    .where('expires_at', '>', db.fn.now())
    .select('*');

  const signupsByType: Record<string, number> = {};
  for (const signup of activeSignups) {
    signupsByType[signup.interview_type] =
      (signupsByType[signup.interview_type] || 0) + 1;
  }

  // Get expiring soon (next 48 hours)
  const expiringDate = new Date();
  expiringDate.setHours(expiringDate.getHours() + 48);

  const expiring = await db('signups')
    .where({ status: 'active', signup_id: 'CURRENT' })
    .whereBetween('expires_at', [db.fn.now(), expiringDate])
    .select('*');

  const expiringByType: Record<string, number> = {};
  for (const signup of expiring) {
    expiringByType[signup.interview_type] =
      (expiringByType[signup.interview_type] || 0) + 1;
  }

  // Build summary message
  const periodLabel = period === 'daily' ? 'Daily' : 'Weekly';
  const timeframe = period === 'daily' ? 'last 24 hours' : 'last 7 days';

  const pairingLines = Object.entries(pairingsByType)
    .map(([type, count]) => `  - ${formatType(type)}: ${count} pairings (${count * 2} people)`)
    .join('\n');

  const signupLines = Object.entries(signupsByType)
    .map(([type, count]) => `  - ${formatType(type)}: ${count} active`)
    .join('\n');

  const expiringLines = Object.entries(expiringByType)
    .map(([type, count]) => `${count} ${formatType(type)}`)
    .join(', ');

  const totalPairings = pairings.length;
  const totalSignups = activeSignups.length;

  const message = `MockInterviewBot ${periodLabel} Summary - ${new Date().toLocaleDateString()}

Pairings Created (${timeframe}): ${totalPairings}
${pairingLines || '  - None'}

Open Signups: ${totalSignups}
${signupLines || '  - None'}

Expiring Soon (next 48 hours): ${expiring.length}
  - ${expiringLines || 'None'}`;

  // Send to all admins
  for (const adminId of env.adminUserIds) {
    try {
      const dmChannel = await client.conversations.open({
        users: adminId,
      });

      await client.chat.postMessage({
        channel: dmChannel.channel!.id,
        text: message,
      });

      console.log(`Sent summary to ${adminId}`);
    } catch (error) {
      console.error(`Failed to send summary to ${adminId}:`, error);
    }
  }
}

function formatType(type: string): string {
  const typeMap: Record<string, string> = {
    behavioral: 'Behavioral',
    coding: 'Coding',
    'system-design': 'System Design',
  };
  return typeMap[type] || type;
}
```

**Step 2: Create CLI scripts**

Create `src/jobs/runDailySummary.ts`:

```typescript
import { WebClient } from '@slack/web-api';
import { getEnv } from '../config/env';
import { generateSummary } from './adminSummary';
import db from '../db/connection';

const env = getEnv();
const client = new WebClient(env.slackBotToken);

(async () => {
  try {
    await generateSummary(client, 'daily');
    await db.destroy();
    process.exit(0);
  } catch (error) {
    console.error('Daily summary failed:', error);
    await db.destroy();
    process.exit(1);
  }
})();
```

Create `src/jobs/runWeeklySummary.ts`:

```typescript
import { WebClient } from '@slack/web-api';
import { getEnv } from '../config/env';
import { generateSummary } from './adminSummary';
import db from '../db/connection';

const env = getEnv();
const client = new WebClient(env.slackBotToken);

(async () => {
  try {
    await generateSummary(client, 'weekly');
    await db.destroy();
    process.exit(0);
  } catch (error) {
    console.error('Weekly summary failed:', error);
    await db.destroy();
    process.exit(1);
  }
})();
```

**Step 3: Add scripts to package.json**

Edit `package.json`:

```json
{
  "scripts": {
    "cron:daily-summary": "ts-node src/jobs/runDailySummary.ts",
    "cron:weekly-summary": "ts-node src/jobs/runWeeklySummary.ts"
  }
}
```

**Step 4: Commit summary jobs**

```bash
git add src/jobs/ package.json
git commit -m "feat: add daily and weekly summary jobs"
```

---

## Task 3: Admin Commands

**Files:**
- Create: `src/slack/handlers/adminHandler.ts`
- Modify: `src/slack/handlers/mentionDispatcher.ts` (created in Phase 4)

**Step 1: Implement admin command handlers**

Create `src/slack/handlers/adminHandler.ts`:

> **Note:** `isAdmin` is exported so other handlers (like adminTestHandler in Task 4) can reuse it.

```typescript
import { SlackEventMiddlewareArgs, AllMiddlewareArgs } from '@slack/bolt';
import { getEnv } from '../../config/env';
import { runWeeklyBatch } from '../../jobs/weeklyBatch';
import { SignupRepository } from '../../repositories/SignupRepository';
import { PairingRepository } from '../../repositories/PairingRepository';
import { MatchingService } from '../../services/MatchingService';
import db from '../../db/connection';

export function isAdmin(userId: string): boolean {
  const env = getEnv();
  return env.adminUserIds.includes(userId);
}

function formatType(type: string): string {
  const typeMap: Record<string, string> = {
    behavioral: 'Behavioral',
    coding: 'Coding',
    'system-design': 'System Design',
  };
  return typeMap[type] || type;
}

export async function handleRunBatch({
  event,
  client,
  say,
}: SlackEventMiddlewareArgs<'app_mention'> & AllMiddlewareArgs) {
  if (!isAdmin(event.user)) {
    await say('Admin-only command.');
    return;
  }

  await say('Running weekly batch...');

  const deps = {
    signupRepo: new SignupRepository(db),
    pairingRepo: new PairingRepository(db),
    matchingService: new MatchingService(),
    db,
  };

  try {
    await runWeeklyBatch(client, deps);
    await say('Batch complete.');
  } catch (error) {
    await say(`Batch failed: ${error}`);
  }
}

export async function handlePoolStatus({
  event,
  client,
  say,
}: SlackEventMiddlewareArgs<'app_mention'> & AllMiddlewareArgs) {
  if (!isAdmin(event.user)) {
    await say('Admin-only command.');
    return;
  }

  const signups = await db('signups')
    .where({ status: 'active', signup_id: 'CURRENT' })
    .where('expires_at', '>', db.fn.now())
    .select('*');

  const byType: Record<string, any[]> = {};
  for (const signup of signups) {
    if (!byType[signup.interview_type]) {
      byType[signup.interview_type] = [];
    }
    byType[signup.interview_type].push(signup);
  }

  let message = 'Current Pool Status\n\n';

  for (const [type, typeSignups] of Object.entries(byType)) {
    const oldest = new Date(
      Math.min(...typeSignups.map((s: any) => new Date(s.created_at).getTime()))
    );
    const newest = new Date(
      Math.max(...typeSignups.map((s: any) => new Date(s.created_at).getTime()))
    );

    const ageOldest = Math.floor(
      (Date.now() - oldest.getTime()) / (24 * 60 * 60 * 1000)
    );
    const ageNewest = Math.floor(
      (Date.now() - newest.getTime()) / (24 * 60 * 60 * 1000)
    );

    message += `${formatType(type)}: ${typeSignups.length} active signups\n`;
    message += `  - Oldest: ${ageOldest} days ago\n`;
    message += `  - Newest: ${ageNewest} days ago\n\n`;
  }

  if (Object.keys(byType).length === 0) {
    message = 'Current Pool Status\n\nNo active signups.';
  }

  await say(message);
}

export async function handleSummaryFrequency({
  event,
  client,
  say,
}: SlackEventMiddlewareArgs<'app_mention'> & AllMiddlewareArgs) {
  if (!isAdmin(event.user)) {
    await say('Admin-only command.');
    return;
  }

  const text = (event as any).text;
  const match = text.match(/summary-frequency\s+(daily|weekly|off)/);
  const frequency = match ? match[1] : null;

  if (!frequency) {
    await say('Usage: summary-frequency [daily|weekly|off]');
    return;
  }

  await say(`Admin summaries now sent: ${frequency}`);
  await say(
    'Note: You need to update SUMMARY_FREQUENCY environment variable and restart the app'
  );
}
```

**Step 2: Update mention dispatcher to route admin commands**

Modify `src/slack/handlers/mentionDispatcher.ts` (created in Phase 4):

```typescript
import { AllMiddlewareArgs, SlackEventMiddlewareArgs } from '@slack/bolt';
import { handleAppMention } from './messageHandler';
import { handleRunBatch, handlePoolStatus, handleSummaryFrequency } from './adminHandler';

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
  }
  // test-mode and reset-week will be added in Task 4

  // Default: signup flow
  return handleAppMention(args);
}
```

> **Note:** We do NOT register a second `app.event('app_mention')`. The dispatcher
> created in Phase 4 is the single handler for all mentions. We just add routing here.

**Step 3: Commit admin commands**

```bash
git add src/slack/handlers/
git commit -m "feat: add admin commands for batch, status, and summary config"
```

---

## Task 4: Admin Test Mode with Weekly Reset

**Goal:** Allow admins to run the full signup and matching flow with test data, verify results, and then clear all test data to start fresh for the real week.

**Files:**
- Create: `src/jobs/resetWeek.ts`
- Create: `src/jobs/__tests__/resetWeek.test.ts`
- Create: `src/jobs/runResetWeek.ts`
- Create: `src/slack/handlers/adminTestHandler.ts`
- Modify: `src/slack/handlers/mentionDispatcher.ts`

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

**Step 5: Implement admin test handler**

Create `src/slack/handlers/adminTestHandler.ts`:

```typescript
import { AllMiddlewareArgs, SlackEventMiddlewareArgs } from '@slack/bolt';
import { isAdmin } from './adminHandler';
import { resetWeekData } from '../../jobs/resetWeek';
import db from '../../db/connection';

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

**Step 6: Update mention dispatcher with test-mode and reset-week routes**

Modify `src/slack/handlers/mentionDispatcher.ts`:

```typescript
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
  }

  // Default: signup flow
  return handleAppMention(args);
}
```

**Step 7: Create CLI script for reset**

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

Edit `package.json`:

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
git add src/slack/handlers/adminTestHandler.ts src/slack/handlers/mentionDispatcher.ts
git add package.json
git commit -m "feat: add admin test mode with weekly reset"
```

---

## Verification

1. **All tests pass:**
   ```bash
   npm test
   ```
   Expected: All tests pass

2. **Test batch job locally:**
   ```bash
   npm run cron:weekly-batch
   ```

3. **Test summary locally:**
   ```bash
   npm run cron:daily-summary
   ```

4. **Test reset locally:**
   ```bash
   npm run admin:reset-week 2026-01-01
   ```

5. **Test admin commands in Slack:**
   - `@MockInterviewBot pool-status`
   - `@MockInterviewBot run-batch`
   - `@MockInterviewBot test-mode on`
   - `@MockInterviewBot reset-week`

## Next Steps

Continue to Phase 7: Deployment and Documentation
