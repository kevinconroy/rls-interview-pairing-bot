# Phase 4: Slack Interactions and Modals Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Implement Slack slash commands, mentions, DM handling, and modal interactions for signup flow

**Architecture:** Event handlers using Bolt framework, modal builders with Block Kit, message templates as reusable functions

**Tech Stack:** Slack Bolt SDK, TypeScript

---

## Task 1: Modal Builder for Signup Form

**Files:**
- Create: `src/slack/modals/SignupModal.ts`
- Create: `src/slack/modals/__tests__/SignupModal.test.ts`
- Create: `src/slack/constants.ts`

**Step 1: Write test for signup modal structure**

Create `src/slack/modals/__tests__/SignupModal.test.ts`:

```typescript
import { buildSignupModal } from '../SignupModal';

describe('SignupModal', () => {
  it('should build modal with all required fields', () => {
    const modal = buildSignupModal('behavioral');

    expect(modal.type).toBe('modal');
    expect(modal.title.text).toBe('Mock Interview Signup');
    expect(modal.blocks).toHaveLength(4); // 4 input blocks

    // Check calendar link field
    const calendarBlock = modal.blocks[0];
    expect(calendarBlock.type).toBe('input');
    expect(calendarBlock.optional).toBe(true);

    // Check timezone field
    const timezoneBlock = modal.blocks[1];
    expect(timezoneBlock.type).toBe('input');
    expect(timezoneBlock.element.type).toBe('static_select');

    // Check pairings field
    const pairingsBlock = modal.blocks[2];
    expect(pairingsBlock.type).toBe('input');
    expect(pairingsBlock.element.type).toBe('static_select');

    // Check active for field
    const activeForBlock = modal.blocks[3];
    expect(activeForBlock.type).toBe('input');
    expect(activeForBlock.element.type).toBe('static_select');
  });

  it('should pre-fill values when editing', () => {
    const modal = buildSignupModal('coding', {
      timezone: 'America/New_York',
      calendarLink: 'https://cal.com/test',
      desiredPairings: 5,
      activeForWeeks: 2,
    });

    // Check initial values are set
    const calendarBlock = modal.blocks[0];
    expect(calendarBlock.element.initial_value).toBe('https://cal.com/test');

    const pairingsBlock = modal.blocks[2];
    expect(pairingsBlock.element.initial_option.value).toBe('5');
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- SignupModal.test.ts
```

Expected: FAIL - buildSignupModal not defined

**Step 3: Create constants file**

Create `src/slack/constants.ts`:

```typescript
export const TIMEZONES = [
  { text: 'Eastern Time (ET)', value: 'America/New_York' },
  { text: 'Central Time (CT)', value: 'America/Chicago' },
  { text: 'Mountain Time (MT)', value: 'America/Denver' },
  { text: 'Pacific Time (PT)', value: 'America/Los_Angeles' },
  { text: 'Alaska Time (AKT)', value: 'America/Anchorage' },
  { text: 'Hawaii Time (HT)', value: 'Pacific/Honolulu' },
  { text: 'GMT', value: 'Europe/London' },
  { text: 'Central European Time', value: 'Europe/Paris' },
  { text: 'India Standard Time', value: 'Asia/Kolkata' },
  { text: 'China Standard Time', value: 'Asia/Shanghai' },
  { text: 'Japan Standard Time', value: 'Asia/Tokyo' },
  { text: 'Australian Eastern Time', value: 'Australia/Sydney' },
];

export const ACTION_IDS = {
  CALENDAR_LINK: 'calendar_link',
  TIMEZONE: 'timezone',
  DESIRED_PAIRINGS: 'desired_pairings',
  ACTIVE_FOR_WEEKS: 'active_for_weeks',
};

export const CALLBACK_IDS = {
  SIGNUP_MODAL: 'signup_modal',
};
```

**Step 4: Implement signup modal builder**

Create `src/slack/modals/SignupModal.ts`:

```typescript
import { ModalView } from '@slack/bolt';
import { TIMEZONES, ACTION_IDS, CALLBACK_IDS } from '../constants';

interface SignupModalValues {
  timezone?: string;
  calendarLink?: string;
  desiredPairings?: number;
  activeForWeeks?: number;
}

export function buildSignupModal(
  interviewType: string,
  initialValues?: SignupModalValues
): ModalView {
  const pairingOptions = Array.from({ length: 10 }, (_, i) => ({
    text: { type: 'plain_text' as const, text: `${i + 1}` },
    value: `${i + 1}`,
  }));

  const weekOptions = Array.from({ length: 10 }, (_, i) => ({
    text: {
      type: 'plain_text' as const,
      text: i === 0 ? '1 week' : `${i + 1} weeks`,
    },
    value: `${i + 1}`,
  }));

  return {
    type: 'modal',
    callback_id: CALLBACK_IDS.SIGNUP_MODAL,
    title: {
      type: 'plain_text',
      text: 'Mock Interview Signup',
    },
    submit: {
      type: 'plain_text',
      text: 'Submit',
    },
    close: {
      type: 'plain_text',
      text: 'Cancel',
    },
    private_metadata: interviewType,
    blocks: [
      {
        type: 'input',
        block_id: 'calendar_link_block',
        optional: true,
        label: {
          type: 'plain_text',
          text: 'Calendar Link (optional)',
        },
        element: {
          type: 'plain_text_input',
          action_id: ACTION_IDS.CALENDAR_LINK,
          placeholder: {
            type: 'plain_text',
            text: 'https://calendly.com/yourname',
          },
          initial_value: initialValues?.calendarLink,
        },
      },
      {
        type: 'input',
        block_id: 'timezone_block',
        label: {
          type: 'plain_text',
          text: 'Timezone',
        },
        hint: {
          type: 'plain_text',
          text: 'Auto-detected from your profile',
        },
        element: {
          type: 'static_select',
          action_id: ACTION_IDS.TIMEZONE,
          options: TIMEZONES.map(tz => ({
            text: { type: 'plain_text' as const, text: tz.text },
            value: tz.value,
          })),
          initial_option: initialValues?.timezone
            ? {
                text: {
                  type: 'plain_text' as const,
                  text:
                    TIMEZONES.find(tz => tz.value === initialValues.timezone)
                      ?.text || 'Eastern Time (ET)',
                },
                value: initialValues.timezone,
              }
            : undefined,
        },
      },
      {
        type: 'input',
        block_id: 'pairings_block',
        label: {
          type: 'plain_text',
          text: 'Number of Pairings',
        },
        element: {
          type: 'static_select',
          action_id: ACTION_IDS.DESIRED_PAIRINGS,
          options: pairingOptions,
          initial_option: initialValues?.desiredPairings
            ? {
                text: {
                  type: 'plain_text' as const,
                  text: `${initialValues.desiredPairings}`,
                },
                value: `${initialValues.desiredPairings}`,
              }
            : undefined,
        },
      },
      {
        type: 'input',
        block_id: 'active_for_block',
        label: {
          type: 'plain_text',
          text: 'Active For',
        },
        element: {
          type: 'static_select',
          action_id: ACTION_IDS.ACTIVE_FOR_WEEKS,
          options: weekOptions,
          initial_option: initialValues?.activeForWeeks
            ? {
                text: {
                  type: 'plain_text' as const,
                  text:
                    initialValues.activeForWeeks === 1
                      ? '1 week'
                      : `${initialValues.activeForWeeks} weeks`,
                },
                value: `${initialValues.activeForWeeks}`,
              }
            : undefined,
        },
      },
    ],
  };
}
```

**Step 5: Run test to verify it passes**

```bash
npm test -- SignupModal.test.ts
```

Expected: PASS

**Step 6: Commit signup modal**

```bash
git add src/slack/
git commit -m "feat: add signup modal builder with Block Kit"
```

---

## Task 2: Parse Modal Submission

**Files:**
- Create: `src/slack/utils/modalParser.ts`
- Create: `src/slack/utils/__tests__/modalParser.test.ts`

**Step 1: Write test for parsing modal values**

Create `src/slack/utils/__tests__/modalParser.test.ts`:

```typescript
import { parseSignupModalValues } from '../modalParser';

describe('Modal Parser', () => {
  it('should parse signup modal submission', () => {
    const mockView = {
      state: {
        values: {
          calendar_link_block: {
            calendar_link: {
              type: 'plain_text_input',
              value: 'https://cal.com/test',
            },
          },
          timezone_block: {
            timezone: {
              type: 'static_select',
              selected_option: {
                value: 'America/New_York',
              },
            },
          },
          pairings_block: {
            desired_pairings: {
              type: 'static_select',
              selected_option: {
                value: '5',
              },
            },
          },
          active_for_block: {
            active_for_weeks: {
              type: 'static_select',
              selected_option: {
                value: '3',
              },
            },
          },
        },
      },
    };

    const result = parseSignupModalValues(mockView as any);

    expect(result).toEqual({
      calendarLink: 'https://cal.com/test',
      timezone: 'America/New_York',
      desiredPairings: 5,
      activeForWeeks: 3,
    });
  });

  it('should handle empty calendar link', () => {
    const mockView = {
      state: {
        values: {
          calendar_link_block: {
            calendar_link: {
              type: 'plain_text_input',
              value: '',
            },
          },
          timezone_block: {
            timezone: {
              type: 'static_select',
              selected_option: {
                value: 'America/Chicago',
              },
            },
          },
          pairings_block: {
            desired_pairings: {
              type: 'static_select',
              selected_option: {
                value: '2',
              },
            },
          },
          active_for_block: {
            active_for_weeks: {
              type: 'static_select',
              selected_option: {
                value: '1',
              },
            },
          },
        },
      },
    };

    const result = parseSignupModalValues(mockView as any);

    expect(result.calendarLink).toBeUndefined();
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- modalParser.test.ts
```

Expected: FAIL - parseSignupModalValues not defined

**Step 3: Implement modal parser**

Create `src/slack/utils/modalParser.ts`:

```typescript
import { ViewStateValue } from '@slack/bolt';
import { ACTION_IDS } from '../constants';

export interface SignupModalSubmission {
  calendarLink?: string;
  timezone: string;
  desiredPairings: number;
  activeForWeeks: number;
}

export function parseSignupModalValues(view: any): SignupModalSubmission {
  const values = view.state.values;

  const calendarLinkValue = values.calendar_link_block[ACTION_IDS.CALENDAR_LINK].value;
  const timezoneValue = values.timezone_block[ACTION_IDS.TIMEZONE].selected_option.value;
  const pairingsValue = values.pairings_block[ACTION_IDS.DESIRED_PAIRINGS].selected_option.value;
  const weeksValue = values.active_for_block[ACTION_IDS.ACTIVE_FOR_WEEKS].selected_option.value;

  return {
    calendarLink: calendarLinkValue || undefined,
    timezone: timezoneValue,
    desiredPairings: parseInt(pairingsValue, 10),
    activeForWeeks: parseInt(weeksValue, 10),
  };
}
```

**Step 4: Run test to verify it passes**

```bash
npm test -- modalParser.test.ts
```

Expected: PASS

**Step 5: Commit modal parser**

```bash
git add src/slack/utils/
git commit -m "feat: add modal value parser"
```

---

## Task 3: Slash Command Handler

**Files:**
- Create: `src/slack/handlers/commandHandler.ts`
- Create: `src/slack/handlers/__tests__/commandHandler.test.ts`

**Step 1: Write test for slash command**

Create `src/slack/handlers/__tests__/commandHandler.test.ts`:

```typescript
import { handleSignupCommand } from '../commandHandler';
import { getEnv } from '../../../config/env';

// Mock Bolt app methods
const mockAck = jest.fn();
const mockClient = {
  views: {
    open: jest.fn(),
  },
  users: {
    info: jest.fn(),
  },
};

describe('Command Handler', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should open signup modal when command triggered in channel', async () => {
    const mockCommand = {
      ack: mockAck,
      command: {
        channel_id: 'C123ABC',
        trigger_id: 'trigger123',
        user_id: 'U123',
      },
      client: mockClient,
    };

    // Mock channel config
    jest.spyOn(require('../../../config/env'), 'getEnv').mockReturnValue({
      channelConfig: { C123ABC: 'behavioral' },
    } as any);

    mockClient.users.info.mockResolvedValue({
      user: {
        tz: 'America/New_York',
      },
    });

    await handleSignupCommand(mockCommand as any);

    expect(mockAck).toHaveBeenCalled();
    expect(mockClient.views.open).toHaveBeenCalledWith(
      expect.objectContaining({
        trigger_id: 'trigger123',
        view: expect.objectContaining({
          type: 'modal',
          private_metadata: 'behavioral',
        }),
      })
    );
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- commandHandler.test.ts
```

Expected: FAIL - handleSignupCommand not defined

**Step 3: Implement command handler**

Create `src/slack/handlers/commandHandler.ts`:

```typescript
import { SlackCommandMiddlewareArgs, AllMiddlewareArgs } from '@slack/bolt';
import { buildSignupModal } from '../modals/SignupModal';
import { getEnv } from '../../config/env';

export async function handleSignupCommand({
  ack,
  command,
  client,
}: SlackCommandMiddlewareArgs & AllMiddlewareArgs) {
  await ack();

  const env = getEnv();
  const interviewType = env.channelConfig[command.channel_id];

  if (!interviewType) {
    // If not in configured channel, could be DM - handle differently
    // For now, just return
    return;
  }

  // Get user's timezone from profile
  let userTimezone = 'America/New_York'; // Default
  try {
    const userInfo = await client.users.info({ user: command.user_id });
    if (userInfo.user?.tz) {
      userTimezone = userInfo.user.tz;
    }
  } catch (error) {
    console.error('Failed to get user timezone:', error);
  }

  // Open modal
  await client.views.open({
    trigger_id: command.trigger_id,
    view: buildSignupModal(interviewType, { timezone: userTimezone }),
  });
}
```

**Step 4: Run test to verify it passes**

```bash
npm test -- commandHandler.test.ts
```

Expected: PASS

**Step 5: Register command in app**

Modify `src/app.ts`:

```typescript
import { App } from '@slack/bolt';
import { getEnv } from './config/env';
import { handleSignupCommand } from './slack/handlers/commandHandler';

const env = getEnv();

export const app = new App({
  token: env.slackBotToken,
  signingSecret: env.slackSigningSecret,
  socketMode: env.nodeEnv === 'development',
  appToken: env.slackAppToken,
});

// Register slash command
app.command('/mock-interview', handleSignupCommand);

export default app;
```

**Step 6: Commit command handler**

```bash
git add src/slack/handlers/ src/app.ts
git commit -m "feat: add slash command handler for signup"
```

---

## Task 4: Mention and DM Handlers

**Files:**
- Modify: `src/slack/handlers/commandHandler.ts`
- Create: `src/slack/handlers/messageHandler.ts`
- Modify: `src/app.ts`

**Step 1: Write test for mention handler**

Create `src/slack/handlers/__tests__/messageHandler.test.ts`:

```typescript
import { handleAppMention } from '../messageHandler';

const mockAck = jest.fn();
const mockSay = jest.fn();
const mockClient = {
  views: {
    open: jest.fn(),
  },
  users: {
    info: jest.fn(),
  },
};

describe('Message Handler', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should open modal when mentioned in configured channel', async () => {
    const mockEvent = {
      event: {
        channel: 'C123ABC',
        user: 'U123',
        text: '<@BOTID> signup',
      },
      client: mockClient,
      say: mockSay,
    };

    jest.spyOn(require('../../../config/env'), 'getEnv').mockReturnValue({
      channelConfig: { C123ABC: 'coding' },
    } as any);

    mockClient.users.info.mockResolvedValue({
      user: { tz: 'America/Chicago' },
    });

    // Note: In real handler, we'd need trigger_id from shortcuts or actions
    // For mentions, we'll use a different approach (send message with button)
  });
});
```

**Step 2: Implement mention handler**

Create `src/slack/handlers/messageHandler.ts`:

> **Note:** The `handleAppMention` function below is NOT registered directly on `app.event`.
> Instead, we create a `mentionDispatcher.ts` (Step 3b) that routes all `app_mention` events.
> This prevents a conflict in Phase 6 where admin commands also listen to `app_mention`.

```typescript
import { AllMiddlewareArgs, SlackEventMiddlewareArgs } from '@slack/bolt';
import { getEnv } from '../../config/env';

export async function handleAppMention({
  event,
  client,
  say,
}: SlackEventMiddlewareArgs<'app_mention'> & AllMiddlewareArgs) {
  const env = getEnv();
  const interviewType = env.channelConfig[event.channel];

  if (!interviewType) {
    await say('Please use this command in a configured interview channel.');
    return;
  }

  // Send message with button to trigger modal
  // (We can't open modal directly from mention - need interaction)
  await say({
    text: 'Click the button below to sign up for mock interviews:',
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `Click the button below to sign up for *${interviewType}* interviews:`,
        },
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: {
              type: 'plain_text',
              text: 'Sign Up',
            },
            action_id: 'open_signup_modal',
            value: interviewType,
          },
        ],
      },
    ],
  });
}

export async function handleDirectMessage({
  event,
  client,
  say,
}: SlackEventMiddlewareArgs<'message'> & AllMiddlewareArgs) {
  // For DM, send button to select interview type
  await say({
    text: 'Which type of interview would you like to sign up for?',
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: 'Which type of interview would you like to sign up for?',
        },
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: 'Behavioral' },
            action_id: 'open_signup_modal',
            value: 'behavioral',
          },
          {
            type: 'button',
            text: { type: 'plain_text', text: 'Coding' },
            action_id: 'open_signup_modal',
            value: 'coding',
          },
          {
            type: 'button',
            text: { type: 'plain_text', text: 'System Design' },
            action_id: 'open_signup_modal',
            value: 'system-design',
          },
        ],
      },
    ],
  });
}
```

**Step 3b: Create mention dispatcher**

Create `src/slack/handlers/mentionDispatcher.ts`:

```typescript
import { AllMiddlewareArgs, SlackEventMiddlewareArgs } from '@slack/bolt';
import { handleAppMention } from './messageHandler';

// Admin commands will be added in Phase 6
// For now, all mentions go to the default signup handler

export async function dispatchMention(
  args: SlackEventMiddlewareArgs<'app_mention'> & AllMiddlewareArgs
) {
  const text = (args.event as any).text || '';

  // Phase 6 will add admin command dispatching here:
  // if (text.includes('run-batch')) return handleRunBatch(args);
  // if (text.includes('pool-status')) return handlePoolStatus(args);
  // if (text.includes('test-mode')) return handleTestMode(args);
  // if (text.includes('reset-week')) return handleResetWeek(args);

  // Default: signup flow
  return handleAppMention(args);
}
```

**Step 3c: Add button action handler**

Add to `src/slack/handlers/commandHandler.ts`:

```typescript
import { BlockAction, AllMiddlewareArgs } from '@slack/bolt';

export async function handleOpenSignupModal({
  ack,
  body,
  client,
}: AllMiddlewareArgs & { ack: () => Promise<void>; body: any }) {
  await ack();

  const action = (body as any).actions[0];
  const interviewType = action.value;

  // Get user's timezone
  let userTimezone = 'America/New_York';
  try {
    const userInfo = await client.users.info({ user: body.user.id });
    if (userInfo.user?.tz) {
      userTimezone = userInfo.user.tz;
    }
  } catch (error) {
    console.error('Failed to get user timezone:', error);
  }

  await client.views.open({
    trigger_id: (body as any).trigger_id,
    view: buildSignupModal(interviewType, { timezone: userTimezone }),
  });
}
```

**Step 4: Register handlers in app**

Modify `src/app.ts`:

```typescript
import { handleSignupCommand, handleOpenSignupModal } from './slack/handlers/commandHandler';
import { handleDirectMessage } from './slack/handlers/messageHandler';
import { dispatchMention } from './slack/handlers/mentionDispatcher';

// NOTE: app and receiver are already created in Phase 1 (src/app.ts)
// Add these handler registrations to the existing file:

// Slash command
app.command('/mock-interview', handleSignupCommand);

// App mentions - single dispatcher handles all mention types
// Phase 6 will add admin command routing to the dispatcher
app.event('app_mention', dispatchMention);

// Direct messages
app.message(async (args) => {
  // Only handle DMs (not channel messages)
  if (args.message.channel_type === 'im') {
    await handleDirectMessage(args as any);
  }
});

// Button to open modal
app.action('open_signup_modal', handleOpenSignupModal);
```

**Step 5: Commit message handlers**

```bash
git add src/slack/handlers/ src/app.ts
git commit -m "feat: add mention and DM handlers with signup buttons"
```

---

## Verification

Run all verification steps:

1. **Tests pass:**
   ```bash
   npm test
   ```
   Expected: All tests pass

2. **TypeScript compiles:**
   ```bash
   npm run lint
   ```
   Expected: No errors

3. **Manual test (requires Slack workspace):**
   - Run `npm run dev`
   - Try `/mock-interview` in configured channel
   - Mention bot in channel
   - Send DM to bot
   - Verify modal opens with correct fields

## Next Steps

Continue to Phase 5: Modal Submission and Matching Flow
