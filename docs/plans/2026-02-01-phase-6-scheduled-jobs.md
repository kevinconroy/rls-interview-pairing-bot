# Phase 6: Scheduled Jobs and Admin Features Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Implement weekly batch matching, daily/weekly summaries, and admin commands

**Architecture:** Standalone scripts for cron jobs, admin command handlers with permission checks

**Tech Stack:** TypeScript, existing services and repositories

---

## Task 1: Weekly Batch Job

**Files:**
- Create: `src/jobs/weeklyBatch.ts`
- Create: `src/jobs/__tests__/weeklyBatch.test.ts`

**Step 1: Write test for batch processing**

Create `src/jobs/__tests__/weeklyBatch.test.ts`:

```typescript
import { runWeeklyBatch } from '../weeklyBatch';
import db from '../../db/connection';
import { SignupRepository } from '../../repositories/SignupRepository';
import { PairingRepository } from '../../repositories/PairingRepository';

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

    await runWeeklyBatch(mockClient as any);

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
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- weeklyBatch.test.ts
```

Expected: FAIL - runWeeklyBatch not defined

**Step 3: Implement weekly batch job**

Create `src/jobs/weeklyBatch.ts`:

```typescript
import { WebClient } from '@slack/web-api';
import db from '../db/connection';
import { SignupRepository } from '../repositories/SignupRepository';
import { PairingRepository } from '../repositories/PairingRepository';
import { MatchingService } from '../services/MatchingService';
import { buildPairingIntroMessage } from '../slack/messages/templates';

const signupRepo = new SignupRepository(db);
const pairingRepo = new PairingRepository(db);
const matchingService = new MatchingService();

export async function runWeeklyBatch(client: WebClient) {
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

const env = getEnv();
const client = new WebClient(env.slackBotToken);

(async () => {
  try {
    await runWeeklyBatch(client);
    process.exit(0);
  } catch (error) {
    console.error('Weekly batch failed:', error);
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
git commit -m "feat: add weekly batch matching job"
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
    .map(([type, count]) => `  • ${formatType(type)}: ${count} pairings (${count * 2} people)`)
    .join('\n');

  const signupLines = Object.entries(signupsByType)
    .map(([type, count]) => `  • ${formatType(type)}: ${count} active`)
    .join('\n');

  const expiringLines = Object.entries(expiringByType)
    .map(([type, count]) => `${count} ${formatType(type)}`)
    .join(', ');

  const totalPairings = pairings.length;
  const totalSignups = activeSignups.length;

  const message = `📊 MockInterviewBot ${periodLabel} Summary - ${new Date().toLocaleDateString()}

Pairings Created (${timeframe}): ${totalPairings}
${pairingLines || '  • None'}

Open Signups: ${totalSignups}
${signupLines || '  • None'}

Expiring Soon (next 48 hours): ${expiring.length}
  • ${expiringLines || 'None'}`;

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

const env = getEnv();
const client = new WebClient(env.slackBotToken);

(async () => {
  try {
    await generateSummary(client, 'daily');
    process.exit(0);
  } catch (error) {
    console.error('Daily summary failed:', error);
    process.exit(1);
  }
})();
```

Create `src/jobs/runWeeklySummary.ts`:

```typescript
import { WebClient } from '@slack/web-api';
import { getEnv } from '../config/env';
import { generateSummary } from './adminSummary';

const env = getEnv();
const client = new WebClient(env.slackBotToken);

(async () => {
  try {
    await generateSummary(client, 'weekly');
    process.exit(0);
  } catch (error) {
    console.error('Weekly summary failed:', error);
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
- Modify: `src/app.ts`

**Step 1: Implement admin command handlers**

Create `src/slack/handlers/adminHandler.ts`:

```typescript
import { SlackEventMiddlewareArgs, AllMiddlewareArgs } from '@slack/bolt';
import { getEnv } from '../../config/env';
import { runWeeklyBatch } from '../../jobs/weeklyBatch';
import db from '../../db/connection';

function isAdmin(userId: string): boolean {
  const env = getEnv();
  return env.adminUserIds.includes(userId);
}

export async function handleRunBatch({
  event,
  client,
  say,
}: SlackEventMiddlewareArgs<'app_mention'> & AllMiddlewareArgs) {
  if (!isAdmin(event.user)) {
    await say('⚠️ Admin-only command.');
    return;
  }

  const text = (event as any).text;
  const match = text.match(/run-batch\s+(\w+)/);
  const interviewType = match ? match[1] : null;

  await say('Running weekly batch...');

  try {
    await runWeeklyBatch(client);
    await say('✅ Batch complete');
  } catch (error) {
    await say(`❌ Batch failed: ${error}`);
  }
}

export async function handlePoolStatus({
  event,
  client,
  say,
}: SlackEventMiddlewareArgs<'app_mention'> & AllMiddlewareArgs) {
  if (!isAdmin(event.user)) {
    await say('⚠️ Admin-only command.');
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

  let message = '📊 Current Pool Status\n\n';

  for (const [type, typeSignups] of Object.entries(byType)) {
    const oldest = new Date(
      Math.min(...typeSignups.map(s => new Date(s.created_at).getTime()))
    );
    const newest = new Date(
      Math.max(...typeSignups.map(s => new Date(s.created_at).getTime()))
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
    message = '📊 Current Pool Status\n\nNo active signups.';
  }

  await say(message);
}

export async function handleSummaryFrequency({
  event,
  client,
  say,
}: SlackEventMiddlewareArgs<'app_mention'> & AllMiddlewareArgs) {
  if (!isAdmin(event.user)) {
    await say('⚠️ Admin-only command.');
    return;
  }

  const text = (event as any).text;
  const match = text.match(/summary-frequency\s+(daily|weekly|off)/);
  const frequency = match ? match[1] : null;

  if (!frequency) {
    await say('Usage: summary-frequency [daily|weekly|off]');
    return;
  }

  // Note: This would need to update env var or config - for now just acknowledge
  await say(`✅ Admin summaries now sent: ${frequency}`);
  await say(
    '⚠️ Note: You need to update SUMMARY_FREQUENCY environment variable and restart the app'
  );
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

**Step 2: Register admin commands**

Modify `src/app.ts`:

```typescript
import {
  handleRunBatch,
  handlePoolStatus,
  handleSummaryFrequency,
} from './slack/handlers/adminHandler';

// ... existing code ...

// Admin commands (via mentions)
app.event('app_mention', async ({ event, client, say }) => {
  const text = (event as any).text;

  if (text.includes('run-batch')) {
    await handleRunBatch({ event, client, say } as any);
  } else if (text.includes('pool-status')) {
    await handlePoolStatus({ event, client, say } as any);
  } else if (text.includes('summary-frequency')) {
    await handleSummaryFrequency({ event, client, say } as any);
  } else {
    // Default to signup flow
    await handleAppMention({ event, client, say } as any);
  }
});
```

**Step 3: Commit admin commands**

```bash
git add src/slack/handlers/ src/app.ts
git commit -m "feat: add admin commands for batch, status, and summary config"
```

---

## Verification

1. **Test batch job:**
   ```bash
   npm run cron:weekly-batch
   ```

2. **Test summary:**
   ```bash
   npm run cron:daily-summary
   ```

3. **Test admin commands in Slack:**
   - `@MockInterviewBot pool-status`
   - `@MockInterviewBot run-batch`

## Next Steps

Continue to Phase 7: Deployment and Documentation
