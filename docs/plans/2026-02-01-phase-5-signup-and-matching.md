# Phase 5: Modal Submission and Matching Flow Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Handle modal submissions, create signups in database, execute instant matching logic, and send DMs

**Architecture:** Modal submission handlers orchestrate repository calls and matching service, message templates for DMs

**Tech Stack:** Slack Bolt SDK, existing repositories and services

---

## Task 1: Message Templates

**Files:**
- Create: `src/slack/messages/templates.ts`
- Create: `src/slack/messages/__tests__/templates.test.ts`

**Step 1: Write test for signup confirmation message**

Create `src/slack/messages/__tests__/templates.test.ts`:

```typescript
import { buildSignupConfirmationMessage, buildPairingIntroMessage } from '../templates';
import { Signup } from '../../../models/types';

describe('Message Templates', () => {
  describe('buildSignupConfirmationMessage', () => {
    it('should build confirmation with all details', () => {
      const signup: Signup = {
        id: 1,
        userId: 'U123',
        interviewType: 'behavioral',
        signupId: 'CURRENT',
        timezone: 'America/New_York',
        calendarLink: 'https://cal.com/test',
        desiredPairings: 3,
        remainingPairings: 3,
        expiresAt: new Date('2026-02-15'),
        createdAt: new Date(),
        status: 'active',
      };

      const message = buildSignupConfirmationMessage(signup);

      expect(message).toContain('Behavioral');
      expect(message).toContain('3 remaining');
      expect(message).toContain('America/New_York');
      expect(message).toContain('https://cal.com/test');
      expect(message).toContain('Feb 15');
    });

    it('should handle missing calendar link', () => {
      const signup: Signup = {
        id: 1,
        userId: 'U123',
        interviewType: 'coding',
        signupId: 'CURRENT',
        timezone: 'America/Chicago',
        calendarLink: null,
        desiredPairings: 2,
        remainingPairings: 2,
        expiresAt: new Date('2026-02-08'),
        createdAt: new Date(),
        status: 'active',
      };

      const message = buildSignupConfirmationMessage(signup);

      expect(message).toContain('Not provided');
    });
  });

  describe('buildPairingIntroMessage', () => {
    it('should build intro with both users details', () => {
      const user1: Signup = {
        id: 1,
        userId: 'U1',
        interviewType: 'system-design',
        signupId: 'CURRENT',
        timezone: 'America/New_York',
        calendarLink: 'https://cal.com/user1',
        desiredPairings: 3,
        remainingPairings: 2,
        expiresAt: new Date('2026-02-15'),
        createdAt: new Date(),
        status: 'active',
      };

      const user2: Signup = {
        id: 2,
        userId: 'U2',
        interviewType: 'system-design',
        signupId: 'CURRENT',
        timezone: 'America/Chicago',
        calendarLink: null,
        desiredPairings: 2,
        remainingPairings: 1,
        expiresAt: new Date('2026-02-15'),
        createdAt: new Date(),
        status: 'active',
      };

      const message = buildPairingIntroMessage(user1, user2);

      expect(message).toContain('System Design');
      expect(message).toContain('<@U1>');
      expect(message).toContain('<@U2>');
      expect(message).toContain('2 pairings remaining');
      expect(message).toContain('1 pairing remaining');
    });
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- templates.test.ts
```

Expected: FAIL - functions not defined

**Step 3: Install date formatting library**

```bash
npm install date-fns
```

**Step 4: Implement message templates**

Create `src/slack/messages/templates.ts`:

```typescript
import { format } from 'date-fns';
import { Signup } from '../../models/types';

function formatInterviewType(type: string): string {
  const typeMap: Record<string, string> = {
    behavioral: 'Behavioral',
    coding: 'Coding',
    'system-design': 'System Design',
  };
  return typeMap[type] || type;
}

export function buildSignupConfirmationMessage(signup: Signup): string {
  const interviewType = formatInterviewType(signup.interviewType);
  const expiresDate = format(signup.expiresAt, 'MMM d, yyyy');
  const calendar = signup.calendarLink || 'Not provided';

  return `✅ You're signed up for ${interviewType} interviews!

Your details:
• Pairings: ${signup.remainingPairings} remaining
• Timezone: ${signup.timezone}
• Calendar: ${calendar}
• Expires: ${expiresDate}

You'll be matched automatically when someone compatible signs up, or in the next weekly batch (Thursdays at noon ET).

Commands:
• Type "edit" to update your signup
• Type "cancel" to remove yourself
• Type "status" to check your current signup`;
}

export function buildPairingIntroMessage(user1: Signup, user2: Signup): string {
  const interviewType = formatInterviewType(user1.interviewType);

  const user1Calendar = user1.calendarLink
    ? user1.calendarLink
    : 'Will share directly';
  const user2Calendar = user2.calendarLink
    ? user2.calendarLink
    : 'Will share directly';

  const user1Pairings =
    user1.remainingPairings === 1
      ? '1 pairing remaining'
      : `${user1.remainingPairings} pairings remaining`;

  const user2Pairings =
    user2.remainingPairings === 1
      ? '1 pairing remaining'
      : `${user2.remainingPairings} pairings remaining`;

  return `👋 Hi <@${user1.userId}> and <@${user2.userId}>! You've been matched for a ${interviewType} interview.

<@${user1.userId}>:
• Timezone: ${user1.timezone}
• Calendar: ${user1Calendar}
• ${user1Pairings}

<@${user2.userId}>:
• Timezone: ${user2.timezone}
• Calendar: ${user2Calendar}
• ${user2Pairings}

Coordinate a time that works for you both. Good luck!`;
}

export function buildOverLimitConfirmation(
  otherUserId: string,
  interviewType: string
): string {
  return `Hi! We found a potential match for you (<@${otherUserId}>, ${formatInterviewType(
    interviewType
  )}), but you've completed your desired pairings.

Would you be open to one more interview?`;
}

export function buildExpirationMessage(interviewType: string): string {
  return `Your ${formatInterviewType(
    interviewType
  )} interview signup has expired/completed.

Would you like to sign up again?`;
}
```

**Step 5: Run test to verify it passes**

```bash
npm test -- templates.test.ts
```

Expected: PASS

**Step 6: Commit message templates**

```bash
git add src/slack/messages/ package.json package-lock.json
git commit -m "feat: add message templates for DMs"
```

---

## Task 2: Modal Submission Handler

**Files:**
- Create: `src/slack/handlers/viewHandler.ts`
- Create: `src/slack/handlers/__tests__/viewHandler.test.ts`

**Step 1: Write test for modal submission**

Create `src/slack/handlers/__tests__/viewHandler.test.ts`:

```typescript
import { handleSignupModalSubmission } from '../viewHandler';
import db from '../../../db/connection';
import { SignupRepository } from '../../../repositories/SignupRepository';

const mockAck = jest.fn();
const mockClient = {
  conversations: {
    open: jest.fn(),
  },
  chat: {
    postMessage: jest.fn(),
  },
};

describe('View Handler', () => {
  const signupRepo = new SignupRepository(db);

  beforeEach(async () => {
    await db('pairings').del();
    await db('signups').del();
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await db.destroy();
  });

  it('should create signup and send confirmation DM', async () => {
    const mockView = {
      ack: mockAck,
      view: {
        private_metadata: 'behavioral',
        state: {
          values: {
            calendar_link_block: {
              calendar_link: { value: 'https://cal.com/test' },
            },
            timezone_block: {
              timezone: {
                selected_option: { value: 'America/New_York' },
              },
            },
            pairings_block: {
              desired_pairings: {
                selected_option: { value: '3' },
              },
            },
            active_for_block: {
              active_for_weeks: {
                selected_option: { value: '2' },
              },
            },
          },
        },
      },
      body: {
        user: { id: 'U123' },
      },
      client: mockClient,
    };

    mockClient.conversations.open.mockResolvedValue({
      channel: { id: 'D123' },
    });

    await handleSignupModalSubmission(mockView as any);

    expect(mockAck).toHaveBeenCalled();

    // Verify signup was created
    const signup = await signupRepo.findCurrent('U123', 'behavioral');
    expect(signup).toBeDefined();
    expect(signup?.timezone).toBe('America/New_York');
    expect(signup?.desiredPairings).toBe(3);

    // Verify DM was sent
    expect(mockClient.chat.postMessage).toHaveBeenCalled();
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- viewHandler.test.ts
```

Expected: FAIL - handleSignupModalSubmission not defined

**Step 3: Implement view handler**

Create `src/slack/handlers/viewHandler.ts`:

```typescript
import { AllMiddlewareArgs, SlackViewMiddlewareArgs } from '@slack/bolt';
import { SignupRepository } from '../../repositories/SignupRepository';
import { PairingRepository } from '../../repositories/PairingRepository';
import { MatchingService } from '../../services/MatchingService';
import db from '../../db/connection';
import { parseSignupModalValues } from '../utils/modalParser';
import { buildSignupConfirmationMessage, buildPairingIntroMessage } from '../messages/templates';

const signupRepo = new SignupRepository(db);
const pairingRepo = new PairingRepository(db);
const matchingService = new MatchingService();

export async function handleSignupModalSubmission({
  ack,
  view,
  body,
  client,
}: SlackViewMiddlewareArgs & AllMiddlewareArgs) {
  await ack();

  const userId = body.user.id;
  const interviewType = view.private_metadata;
  const values = parseSignupModalValues(view);

  // Check for existing active signup for this user + type
  const existing = await signupRepo.findCurrent(userId, interviewType);

  if (existing) {
    // Archive existing signup (change signup_id from "CURRENT" to timestamp)
    await db('signups')
      .where({ id: existing.id })
      .update({
        signup_id: new Date().toISOString(),
        status: 'expired',
      });
  }

  // Calculate expiration date
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + values.activeForWeeks * 7);

  // Create signup (replaces any previous one)
  const signup = await signupRepo.create({
    userId,
    interviewType,
    timezone: values.timezone,
    calendarLink: values.calendarLink,
    desiredPairings: values.desiredPairings,
    expiresAt,
  });

  // Try instant match
  const activeSignups = await signupRepo.findActive(interviewType);
  const match = matchingService.findInstantMatch(signup, activeSignups);

  if (match) {
    // Create pairing
    const pairing = await pairingRepo.create({
      user1Id: signup.userId,
      user2Id: match.userId,
      user1SignupId: signup.id,
      user2SignupId: match.id,
      interviewType,
      matchType: 'instant',
    });

    // Decrement pairings for both users
    await signupRepo.decrementPairings(signup.id);
    await signupRepo.decrementPairings(match.id);

    // Refresh signup data
    const updatedSignup = await signupRepo.findCurrent(signup.userId, interviewType);
    const updatedMatch = await signupRepo.findCurrent(match.userId, interviewType);

    // Create group DM
    const conversation = await client.conversations.open({
      users: [signup.userId, match.userId].join(','),
    });

    // Update pairing with conversation ID
    await db('pairings')
      .where({ id: pairing.id })
      .update({ conversation_id: conversation.channel!.id });

    // Send intro message
    await client.chat.postMessage({
      channel: conversation.channel!.id,
      text: buildPairingIntroMessage(updatedSignup!, updatedMatch!),
    });
  } else {
    // No instant match - send confirmation DM
    const dmChannel = await client.conversations.open({
      users: userId,
    });

    await client.chat.postMessage({
      channel: dmChannel.channel!.id,
      text: buildSignupConfirmationMessage(signup),
    });
  }
}
```

**Step 4: Run test to verify it passes**

```bash
npm test -- viewHandler.test.ts
```

Expected: PASS

**Step 5: Register view handler in app**

Modify `src/app.ts`:

```typescript
import { handleSignupModalSubmission } from './slack/handlers/viewHandler';
import { CALLBACK_IDS } from './slack/constants';

// ... existing code ...

// Modal submission
app.view(CALLBACK_IDS.SIGNUP_MODAL, handleSignupModalSubmission);
```

**Step 6: Commit view handler**

```bash
git add src/slack/handlers/ src/app.ts
git commit -m "feat: add modal submission handler with instant matching"
```

---

## Task 3: Edit and Cancel Commands

**Files:**
- Create: `src/slack/handlers/dmCommandHandler.ts`
- Modify: `src/app.ts`

**Step 1: Implement DM command handler**

Create `src/slack/handlers/dmCommandHandler.ts`:

```typescript
import { AllMiddlewareArgs, SlackEventMiddlewareArgs } from '@slack/bolt';
import { SignupRepository } from '../../repositories/SignupRepository';
import db from '../../db/connection';
import { buildSignupModal } from '../modals/SignupModal';
import { buildSignupConfirmationMessage } from '../messages/templates';

const signupRepo = new SignupRepository(db);

export async function handleEditCommand({
  event,
  client,
  say,
}: SlackEventMiddlewareArgs<'message'> & AllMiddlewareArgs) {
  const userId = event.user;

  // Find user's active signups (could have multiple types)
  const allSignups = await db('signups')
    .where({ user_id: userId, signup_id: 'CURRENT', status: 'active' })
    .select('*');

  if (allSignups.length === 0) {
    await say("You don't have any active signups to edit.");
    return;
  }

  // If multiple, ask which one (for now, just use first)
  const signup = allSignups[0];

  // Send button to trigger edit modal
  await say({
    text: 'Click to edit your signup:',
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: 'Click the button below to edit your signup:',
        },
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: 'Edit Signup' },
            action_id: 'edit_signup_modal',
            value: JSON.stringify({
              id: signup.id,
              interviewType: signup.interview_type,
            }),
          },
        ],
      },
    ],
  });
}

export async function handleCancelCommand({
  event,
  client,
  say,
}: SlackEventMiddlewareArgs<'message'> & AllMiddlewareArgs) {
  const userId = event.user;

  const allSignups = await db('signups')
    .where({ user_id: userId, signup_id: 'CURRENT', status: 'active' })
    .select('*');

  if (allSignups.length === 0) {
    await say("You don't have any active signups to cancel.");
    return;
  }

  // Send confirmation buttons
  await say({
    text: 'Cancel your signup?',
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: 'Are you sure you want to cancel your signup?',
        },
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: 'Yes, cancel' },
            action_id: 'confirm_cancel_signup',
            style: 'danger',
            value: allSignups[0].id.toString(),
          },
          {
            type: 'button',
            text: { type: 'plain_text', text: 'No, keep it' },
            action_id: 'dismiss_cancel',
          },
        ],
      },
    ],
  });
}

export async function handleStatusCommand({
  event,
  client,
  say,
}: SlackEventMiddlewareArgs<'message'> & AllMiddlewareArgs) {
  const userId = event.user;

  const allSignups = await db('signups')
    .where({ user_id: userId, signup_id: 'CURRENT', status: 'active' })
    .select('*');

  if (allSignups.length === 0) {
    await say("You don't have any active signups.");
    return;
  }

  const signup = allSignups[0];
  const signupObj = {
    id: signup.id,
    userId: signup.user_id,
    interviewType: signup.interview_type,
    signupId: signup.signup_id,
    timezone: signup.timezone,
    calendarLink: signup.calendar_link,
    desiredPairings: signup.desired_pairings,
    remainingPairings: signup.remaining_pairings,
    expiresAt: new Date(signup.expires_at),
    createdAt: new Date(signup.created_at),
    status: signup.status,
  };

  await say(buildSignupConfirmationMessage(signupObj));
}
```

**Step 2: Add action handlers for edit and cancel**

Add to `src/slack/handlers/viewHandler.ts`:

```typescript
export async function handleEditSignupModal({
  ack,
  body,
  client,
}: AllMiddlewareArgs & { ack: () => Promise<void>; body: any }) {
  await ack();

  const action = body.actions[0];
  const { id, interviewType } = JSON.parse(action.value);

  // Load current signup
  const signup = await db('signups').where({ id }).first();

  const weeksRemaining = Math.ceil(
    (new Date(signup.expires_at).getTime() - Date.now()) / (7 * 24 * 60 * 60 * 1000)
  );

  await client.views.open({
    trigger_id: body.trigger_id,
    view: buildSignupModal(interviewType, {
      timezone: signup.timezone,
      calendarLink: signup.calendar_link,
      desiredPairings: signup.desired_pairings,
      activeForWeeks: Math.max(1, weeksRemaining),
    }),
  });
}

export async function handleConfirmCancelSignup({
  ack,
  body,
  client,
  say,
}: AllMiddlewareArgs & { ack: () => Promise<void>; body: any; say: any }) {
  await ack();

  const signupId = parseInt(body.actions[0].value, 10);

  await signupRepo.updateStatus(signupId, 'expired');

  await say("You've been removed from the pool.");
}
```

**Step 3: Register DM message patterns**

Modify `src/app.ts`:

```typescript
import {
  handleEditCommand,
  handleCancelCommand,
  handleStatusCommand,
} from './slack/handlers/dmCommandHandler';
import {
  handleEditSignupModal,
  handleConfirmCancelSignup,
} from './slack/handlers/viewHandler';

// ... existing code ...

// DM commands
app.message(/^edit$/i, handleEditCommand);
app.message(/^cancel$/i, handleCancelCommand);
app.message(/^status$/i, handleStatusCommand);

// Action handlers
app.action('edit_signup_modal', handleEditSignupModal);
app.action('confirm_cancel_signup', handleConfirmCancelSignup);
app.action('dismiss_cancel', async ({ ack }) => await ack());
```

**Step 4: Commit DM commands**

```bash
git add src/slack/handlers/ src/app.ts
git commit -m "feat: add edit, cancel, and status DM commands"
```

---

## Verification

1. **Tests pass:**
   ```bash
   npm test
   ```

2. **Manual testing:**
   - Submit signup modal
   - Verify instant match creates group DM
   - Verify no match sends confirmation DM
   - Test edit, cancel, status commands

## Next Steps

Continue to Phase 6: Scheduled Jobs and Admin Features
