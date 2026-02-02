# Phase 3: Timezone Utilities and Matching Logic Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Implement timezone proximity calculations and the core matching algorithm for pairing users

**Architecture:** Pure functions for timezone math and matching logic, fully tested in isolation before integration

**Tech Stack:** TypeScript, date-fns-tz for timezone handling, Jest for testing

---

## Task 1: Timezone Utilities

**Files:**
- Create: `src/utils/timezone.ts`
- Create: `src/utils/__tests__/timezone.test.ts`

**Step 1: Install timezone dependencies**

```bash
npm install date-fns date-fns-tz
npm install -D @types/date-fns
```

Expected: Dependencies installed

**Step 2: Write test for timezone proximity**

> **Note on DST safety:** We intentionally test *proximity behavior* (relative differences
> between timezones) rather than raw UTC offsets. Hardcoding expected offsets like `-5` for
> `America/New_York` will break during daylight saving time when the offset becomes `-4`.
> The relative difference between two US timezones stays constant year-round (e.g., New York
> and Chicago are always 1 hour apart, whether in standard or daylight time).

Create `src/utils/__tests__/timezone.test.ts`:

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

**Step 3: Run test to verify it fails**

```bash
npm test -- timezone.test.ts
```

Expected: FAIL - functions not defined

**Step 4: Implement timezone utilities**

Create `src/utils/timezone.ts`:

```typescript
import { getTimezoneOffset } from 'date-fns-tz';

/**
 * Get the UTC offset in hours for a given timezone.
 *
 * Uses date-fns-tz getTimezoneOffset which returns the offset in milliseconds
 * as a positive value for timezones east of UTC (e.g., +9 for Tokyo)
 * and negative for west (e.g., -5 for New York in EST).
 * We convert to hours without negating — the sign from date-fns-tz is already correct.
 */
export function getTimezoneOffsetHours(timezone: string): number {
  const now = new Date();
  const offset = getTimezoneOffset(timezone, now);
  return offset / (1000 * 60 * 60);
}

/**
 * Check if two timezones are within specified hours of each other
 */
export function isWithinTimezoneProximity(
  timezone1: string,
  timezone2: string,
  maxHoursDiff: number
): boolean {
  const offset1 = getTimezoneOffsetHours(timezone1);
  const offset2 = getTimezoneOffsetHours(timezone2);
  const diff = Math.abs(offset1 - offset2);
  return diff <= maxHoursDiff;
}
```

**Step 5: Run test to verify it passes**

```bash
npm test -- timezone.test.ts
```

Expected: PASS

**Step 6: Commit timezone utilities**

```bash
git add src/utils/ package.json package-lock.json
git commit -m "feat: add timezone proximity utilities"
```

---

## Task 2: Matching Service - Instant Match

**Files:**
- Create: `src/services/MatchingService.ts`
- Create: `src/services/__tests__/MatchingService.test.ts`

**Step 1: Write test for instant matching**

Create `src/services/__tests__/MatchingService.test.ts`:

```typescript
import { MatchingService } from '../MatchingService';
import { Signup } from '../../models/types';

describe('MatchingService', () => {
  const service = new MatchingService();

  describe('findInstantMatch', () => {
    it('should find match within timezone proximity', () => {
      const newSignup: Signup = {
        id: 1,
        userId: 'U1',
        interviewType: 'behavioral',
        signupId: 'CURRENT',
        timezone: 'America/New_York',
        calendarLink: null,
        desiredPairings: 3,
        remainingPairings: 3,
        expiresAt: new Date('2026-02-08'),
        createdAt: new Date(),
        status: 'active',
      };

      const activeSignups: Signup[] = [
        {
          id: 2,
          userId: 'U2',
          interviewType: 'behavioral',
          signupId: 'CURRENT',
          timezone: 'America/Chicago', // 1 hour difference
          calendarLink: null,
          desiredPairings: 2,
          remainingPairings: 2,
          expiresAt: new Date('2026-02-08'),
          createdAt: new Date(),
          status: 'active',
        },
      ];

      const match = service.findInstantMatch(newSignup, activeSignups);

      expect(match).toBeDefined();
      expect(match?.userId).toBe('U2');
    });

    it('should not match if timezone too far', () => {
      const newSignup: Signup = {
        id: 1,
        userId: 'U1',
        interviewType: 'behavioral',
        signupId: 'CURRENT',
        timezone: 'America/New_York',
        calendarLink: null,
        desiredPairings: 3,
        remainingPairings: 3,
        expiresAt: new Date('2026-02-08'),
        createdAt: new Date(),
        status: 'active',
      };

      const activeSignups: Signup[] = [
        {
          id: 2,
          userId: 'U2',
          interviewType: 'behavioral',
          signupId: 'CURRENT',
          timezone: 'Asia/Tokyo', // ~13 hours difference
          calendarLink: null,
          desiredPairings: 2,
          remainingPairings: 2,
          expiresAt: new Date('2026-02-08'),
          createdAt: new Date(),
          status: 'active',
        },
      ];

      const match = service.findInstantMatch(newSignup, activeSignups);

      expect(match).toBeNull();
    });

    it('should not match same user', () => {
      const newSignup: Signup = {
        id: 1,
        userId: 'U1',
        interviewType: 'behavioral',
        signupId: 'CURRENT',
        timezone: 'America/New_York',
        calendarLink: null,
        desiredPairings: 3,
        remainingPairings: 3,
        expiresAt: new Date('2026-02-08'),
        createdAt: new Date(),
        status: 'active',
      };

      const activeSignups: Signup[] = [newSignup];

      const match = service.findInstantMatch(newSignup, activeSignups);

      expect(match).toBeNull();
    });
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- MatchingService.test.ts
```

Expected: FAIL - MatchingService not defined

**Step 3: Implement MatchingService with instant match**

Create `src/services/MatchingService.ts`:

```typescript
import { Signup } from '../models/types';
import { isWithinTimezoneProximity } from '../utils/timezone';

export class MatchingService {
  private readonly TIMEZONE_PROXIMITY_HOURS = 3;

  /**
   * Find an instant match for a new signup from active signups
   * Returns first signup within timezone proximity, or null if none found
   */
  findInstantMatch(newSignup: Signup, activeSignups: Signup[]): Signup | null {
    for (const candidate of activeSignups) {
      // Don't match with self
      if (candidate.userId === newSignup.userId) {
        continue;
      }

      // Check timezone proximity
      if (
        isWithinTimezoneProximity(
          newSignup.timezone,
          candidate.timezone,
          this.TIMEZONE_PROXIMITY_HOURS
        )
      ) {
        return candidate;
      }
    }

    return null;
  }
}
```

**Step 4: Run test to verify it passes**

```bash
npm test -- MatchingService.test.ts
```

Expected: PASS

**Step 5: Commit instant matching**

```bash
git add src/services/
git commit -m "feat: add instant matching logic with timezone proximity"
```

---

## Task 3: Batch Matching Algorithm

**Files:**
- Modify: `src/services/MatchingService.ts`
- Modify: `src/services/__tests__/MatchingService.test.ts`

**Step 1: Write test for batch matching**

Add to `src/services/__tests__/MatchingService.test.ts`:

```typescript
describe('createBatchPairings', () => {
  it('should pair users FIFO ignoring timezone', () => {
    const signups: Signup[] = [
      {
        id: 1,
        userId: 'U1',
        interviewType: 'behavioral',
        signupId: 'CURRENT',
        timezone: 'America/New_York',
        calendarLink: null,
        desiredPairings: 3,
        remainingPairings: 3,
        expiresAt: new Date('2026-02-08'),
        createdAt: new Date('2026-01-25'),
        status: 'active',
      },
      {
        id: 2,
        userId: 'U2',
        interviewType: 'behavioral',
        signupId: 'CURRENT',
        timezone: 'Asia/Tokyo',
        calendarLink: null,
        desiredPairings: 2,
        remainingPairings: 2,
        expiresAt: new Date('2026-02-08'),
        createdAt: new Date('2026-01-26'),
        status: 'active',
      },
      {
        id: 3,
        userId: 'U3',
        interviewType: 'behavioral',
        signupId: 'CURRENT',
        timezone: 'Europe/London',
        calendarLink: null,
        desiredPairings: 1,
        remainingPairings: 1,
        expiresAt: new Date('2026-02-08'),
        createdAt: new Date('2026-01-27'),
        status: 'active',
      },
    ];

    const pairings = service.createBatchPairings(signups);

    expect(pairings).toHaveLength(1);
    expect(pairings[0]).toEqual({
      user1: signups[0], // Oldest
      user2: signups[1], // Second oldest
    });
  });

  it('should leave odd user unpaired', () => {
    const signups: Signup[] = [
      {
        id: 1,
        userId: 'U1',
        interviewType: 'behavioral',
        signupId: 'CURRENT',
        timezone: 'America/New_York',
        calendarLink: null,
        desiredPairings: 3,
        remainingPairings: 3,
        expiresAt: new Date('2026-02-08'),
        createdAt: new Date('2026-01-25'),
        status: 'active',
      },
      {
        id: 2,
        userId: 'U2',
        interviewType: 'behavioral',
        signupId: 'CURRENT',
        timezone: 'America/Chicago',
        calendarLink: null,
        desiredPairings: 2,
        remainingPairings: 2,
        expiresAt: new Date('2026-02-08'),
        createdAt: new Date('2026-01-26'),
        status: 'active',
      },
      {
        id: 3,
        userId: 'U3',
        interviewType: 'behavioral',
        signupId: 'CURRENT',
        timezone: 'America/Denver',
        calendarLink: null,
        desiredPairings: 1,
        remainingPairings: 1,
        expiresAt: new Date('2026-02-08'),
        createdAt: new Date('2026-01-27'),
        status: 'active',
      },
      {
        id: 4,
        userId: 'U4',
        interviewType: 'behavioral',
        signupId: 'CURRENT',
        timezone: 'America/Los_Angeles',
        calendarLink: null,
        desiredPairings: 1,
        remainingPairings: 1,
        expiresAt: new Date('2026-02-08'),
        createdAt: new Date('2026-01-28'),
        status: 'active',
      },
      {
        id: 5,
        userId: 'U5',
        interviewType: 'behavioral',
        signupId: 'CURRENT',
        timezone: 'America/Anchorage',
        calendarLink: null,
        desiredPairings: 1,
        remainingPairings: 1,
        expiresAt: new Date('2026-02-08'),
        createdAt: new Date('2026-01-29'),
        status: 'active',
      },
    ];

    const pairings = service.createBatchPairings(signups);
    const unpaired = service.getUnpairedUsers(signups, pairings);

    expect(pairings).toHaveLength(2);
    expect(unpaired).toHaveLength(1);
    expect(unpaired[0].userId).toBe('U5'); // Newest user left unpaired
  });

  it('should return empty array for 0 or 1 signups', () => {
    expect(service.createBatchPairings([])).toEqual([]);

    const oneSignup: Signup[] = [{
      id: 1,
      userId: 'U1',
      interviewType: 'behavioral',
      signupId: 'CURRENT',
      timezone: 'America/New_York',
      calendarLink: null,
      desiredPairings: 3,
      remainingPairings: 3,
      expiresAt: new Date('2026-02-08'),
      createdAt: new Date(),
      status: 'active',
    }];

    expect(service.createBatchPairings(oneSignup)).toEqual([]);
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- MatchingService.test.ts
```

Expected: FAIL - createBatchPairings not defined

**Step 3: Implement batch matching**

Add to `src/services/MatchingService.ts`:

```typescript
export interface PairingMatch {
  user1: Signup;
  user2: Signup;
}

/**
 * Create pairings from a list of active signups using FIFO greedy algorithm
 * Signups should already be sorted by createdAt (oldest first)
 */
createBatchPairings(signups: Signup[]): PairingMatch[] {
  const pairings: PairingMatch[] = [];

  // Pair users greedily: first with second, third with fourth, etc.
  for (let i = 0; i < signups.length - 1; i += 2) {
    pairings.push({
      user1: signups[i],
      user2: signups[i + 1],
    });
  }

  return pairings;
}

/**
 * Get list of users who were not paired in batch matching
 */
getUnpairedUsers(allSignups: Signup[], pairings: PairingMatch[]): Signup[] {
  const pairedUserIds = new Set<string>();

  for (const pairing of pairings) {
    pairedUserIds.add(pairing.user1.userId);
    pairedUserIds.add(pairing.user2.userId);
  }

  return allSignups.filter(signup => !pairedUserIds.has(signup.userId));
}
```

**Step 4: Run test to verify it passes**

```bash
npm test -- MatchingService.test.ts
```

Expected: PASS

**Step 5: Commit batch matching**

```bash
git add src/services/
git commit -m "feat: add batch pairing algorithm with FIFO matching"
```

---

## Task 4: Over-Limit Matching Logic

**Files:**
- Modify: `src/services/MatchingService.ts`
- Modify: `src/services/__tests__/MatchingService.test.ts`

**Step 1: Write test for over-limit check**

Add to `src/services/__tests__/MatchingService.test.ts`:

```typescript
describe('canAcceptOverLimitPairing', () => {
  it('should return true if exactly 1 over limit', () => {
    const signup: Signup = {
      id: 1,
      userId: 'U1',
      interviewType: 'behavioral',
      signupId: 'CURRENT',
      timezone: 'America/New_York',
      calendarLink: null,
      desiredPairings: 3,
      remainingPairings: 0, // Already at limit
      expiresAt: new Date('2026-02-08'),
      createdAt: new Date(),
      status: 'active',
    };

    const result = service.canAcceptOverLimitPairing(signup);
    expect(result).toBe(true);
  });

  it('should return false if more than 1 over limit', () => {
    const signup: Signup = {
      id: 1,
      userId: 'U1',
      interviewType: 'behavioral',
      signupId: 'CURRENT',
      timezone: 'America/New_York',
      calendarLink: null,
      desiredPairings: 3,
      remainingPairings: -1, // Already 1 over
      expiresAt: new Date('2026-02-08'),
      createdAt: new Date(),
      status: 'active',
    };

    const result = service.canAcceptOverLimitPairing(signup);
    expect(result).toBe(false);
  });

  it('should return false if under limit', () => {
    const signup: Signup = {
      id: 1,
      userId: 'U1',
      interviewType: 'behavioral',
      signupId: 'CURRENT',
      timezone: 'America/New_York',
      calendarLink: null,
      desiredPairings: 3,
      remainingPairings: 1, // Still has room
      expiresAt: new Date('2026-02-08'),
      createdAt: new Date(),
      status: 'active',
    };

    const result = service.canAcceptOverLimitPairing(signup);
    expect(result).toBe(false);
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- MatchingService.test.ts
```

Expected: FAIL - canAcceptOverLimitPairing not defined

**Step 3: Implement over-limit check**

Add to `src/services/MatchingService.ts`:

```typescript
/**
 * Check if a signup can accept one over-limit pairing
 * Allowed if remainingPairings is exactly 0 (not already over)
 */
canAcceptOverLimitPairing(signup: Signup): boolean {
  return signup.remainingPairings === 0;
}
```

**Step 4: Run test to verify it passes**

```bash
npm test -- MatchingService.test.ts
```

Expected: PASS

**Step 5: Commit over-limit logic**

```bash
git add src/services/
git commit -m "feat: add over-limit pairing eligibility check"
```

---

## Verification

Run all verification steps:

1. **All tests pass:**
   ```bash
   npm test
   ```
   Expected: All tests pass

2. **Test coverage for matching logic:**
   ```bash
   npm test -- --coverage
   ```
   Expected: High coverage for MatchingService and timezone utils

3. **TypeScript compiles:**
   ```bash
   npm run lint
   ```
   Expected: No errors

## Next Steps

Continue to Phase 4: Slack Interactions and Modals
