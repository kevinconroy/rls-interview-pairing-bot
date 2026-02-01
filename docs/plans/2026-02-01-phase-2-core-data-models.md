# Phase 2: Core Data Models and Services Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build the core data access layer for signups and pairings with full test coverage

**Architecture:** Repository pattern with TypeScript interfaces, pure business logic functions tested in isolation

**Tech Stack:** TypeScript, Knex.js for queries, Jest for testing

---

## Task 1: Signup Model and Repository

**Files:**
- Create: `src/models/types.ts`
- Create: `src/repositories/SignupRepository.ts`
- Create: `src/repositories/__tests__/SignupRepository.test.ts`

**Step 1: Write test for creating a signup**

Create `src/repositories/__tests__/SignupRepository.test.ts`:

```typescript
import db from '../../db/connection';
import { SignupRepository } from '../SignupRepository';

describe('SignupRepository', () => {
  const repo = new SignupRepository(db);

  beforeEach(async () => {
    await db('signups').del();
  });

  afterAll(async () => {
    await db.destroy();
  });

  describe('create', () => {
    it('should create a new signup', async () => {
      const signup = await repo.create({
        userId: 'U123',
        interviewType: 'behavioral',
        timezone: 'America/New_York',
        calendarLink: 'https://cal.com/test',
        desiredPairings: 3,
        expiresAt: new Date('2026-02-08'),
      });

      expect(signup.id).toBeDefined();
      expect(signup.userId).toBe('U123');
      expect(signup.signupId).toBe('CURRENT');
      expect(signup.status).toBe('active');
      expect(signup.remainingPairings).toBe(3);
    });
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- SignupRepository.test.ts
```

Expected: FAIL - SignupRepository not defined

**Step 3: Create types**

Create `src/models/types.ts`:

```typescript
export interface Signup {
  id: number;
  userId: string;
  interviewType: string;
  signupId: string;
  calendarLink: string | null;
  timezone: string;
  desiredPairings: number;
  remainingPairings: number;
  expiresAt: Date;
  createdAt: Date;
  status: 'active' | 'completed' | 'expired';
}

export interface CreateSignupInput {
  userId: string;
  interviewType: string;
  timezone: string;
  calendarLink?: string;
  desiredPairings: number;
  expiresAt: Date;
}

export interface Pairing {
  id: number;
  pairingId: string;
  user1Id: string;
  user2Id: string;
  user1SignupId: number;
  user2SignupId: number;
  interviewType: string;
  conversationId: string | null;
  matchType: 'instant' | 'weekly_batch';
  createdAt: Date;
}

export interface CreatePairingInput {
  user1Id: string;
  user2Id: string;
  user1SignupId: number;
  user2SignupId: number;
  interviewType: string;
  conversationId?: string;
  matchType: 'instant' | 'weekly_batch';
}
```

**Step 4: Implement SignupRepository**

Create `src/repositories/SignupRepository.ts`:

```typescript
import { Knex } from 'knex';
import { Signup, CreateSignupInput } from '../models/types';

export class SignupRepository {
  constructor(private db: Knex) {}

  async create(input: CreateSignupInput): Promise<Signup> {
    const [signup] = await this.db('signups')
      .insert({
        user_id: input.userId,
        interview_type: input.interviewType,
        signup_id: 'CURRENT',
        calendar_link: input.calendarLink || null,
        timezone: input.timezone,
        desired_pairings: input.desiredPairings,
        remaining_pairings: input.desiredPairings,
        expires_at: input.expiresAt,
        status: 'active',
      })
      .returning('*');

    return this.mapToSignup(signup);
  }

  private mapToSignup(row: any): Signup {
    return {
      id: row.id,
      userId: row.user_id,
      interviewType: row.interview_type,
      signupId: row.signup_id,
      calendarLink: row.calendar_link,
      timezone: row.timezone,
      desiredPairings: row.desired_pairings,
      remainingPairings: row.remaining_pairings,
      expiresAt: new Date(row.expires_at),
      createdAt: new Date(row.created_at),
      status: row.status,
    };
  }
}
```

**Step 5: Run test to verify it passes**

```bash
npm test -- SignupRepository.test.ts
```

Expected: PASS

**Step 6: Add test for finding current signup**

Add to `src/repositories/__tests__/SignupRepository.test.ts`:

```typescript
describe('findCurrent', () => {
  it('should find current signup for user and type', async () => {
    await repo.create({
      userId: 'U123',
      interviewType: 'behavioral',
      timezone: 'America/New_York',
      desiredPairings: 3,
      expiresAt: new Date('2026-02-08'),
    });

    const signup = await repo.findCurrent('U123', 'behavioral');

    expect(signup).toBeDefined();
    expect(signup?.userId).toBe('U123');
    expect(signup?.signupId).toBe('CURRENT');
  });

  it('should return null if no current signup exists', async () => {
    const signup = await repo.findCurrent('U999', 'behavioral');
    expect(signup).toBeNull();
  });
});
```

**Step 7: Run test to verify it fails**

```bash
npm test -- SignupRepository.test.ts
```

Expected: FAIL - findCurrent not defined

**Step 8: Implement findCurrent**

Add to `src/repositories/SignupRepository.ts`:

```typescript
async findCurrent(userId: string, interviewType: string): Promise<Signup | null> {
  const row = await this.db('signups')
    .where({
      user_id: userId,
      interview_type: interviewType,
      signup_id: 'CURRENT',
    })
    .first();

  return row ? this.mapToSignup(row) : null;
}
```

**Step 9: Run test to verify it passes**

```bash
npm test -- SignupRepository.test.ts
```

Expected: PASS

**Step 10: Commit signup repository**

```bash
git add src/models/ src/repositories/
git commit -m "feat: add Signup model and repository with tests"
```

---

## Task 2: Active Signups Query

**Files:**
- Modify: `src/repositories/SignupRepository.ts`
- Modify: `src/repositories/__tests__/SignupRepository.test.ts`

**Step 1: Write test for finding active signups**

Add to `src/repositories/__tests__/SignupRepository.test.ts`:

```typescript
describe('findActive', () => {
  it('should find all active signups for interview type', async () => {
    // Create active signup
    await repo.create({
      userId: 'U1',
      interviewType: 'behavioral',
      timezone: 'America/New_York',
      desiredPairings: 3,
      expiresAt: new Date('2026-02-08'),
    });

    // Create expired signup (should not be returned)
    await repo.create({
      userId: 'U2',
      interviewType: 'behavioral',
      timezone: 'America/Chicago',
      desiredPairings: 2,
      expiresAt: new Date('2026-01-01'),
    });

    // Create different interview type (should not be returned)
    await repo.create({
      userId: 'U3',
      interviewType: 'coding',
      timezone: 'America/Denver',
      desiredPairings: 1,
      expiresAt: new Date('2026-02-08'),
    });

    const signups = await repo.findActive('behavioral');

    expect(signups).toHaveLength(1);
    expect(signups[0].userId).toBe('U1');
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- SignupRepository.test.ts
```

Expected: FAIL - findActive not defined

**Step 3: Implement findActive**

Add to `src/repositories/SignupRepository.ts`:

```typescript
async findActive(interviewType: string): Promise<Signup[]> {
  const rows = await this.db('signups')
    .where({
      status: 'active',
      interview_type: interviewType,
      signup_id: 'CURRENT',
    })
    .where('expires_at', '>', this.db.fn.now())
    .orderBy('created_at', 'asc');

  return rows.map(row => this.mapToSignup(row));
}
```

**Step 4: Run test to verify it passes**

```bash
npm test -- SignupRepository.test.ts
```

Expected: PASS

**Step 5: Commit active signups query**

```bash
git add src/repositories/
git commit -m "feat: add findActive query for matching algorithm"
```

---

## Task 3: Signup Update Operations

**Files:**
- Modify: `src/repositories/SignupRepository.ts`
- Modify: `src/repositories/__tests__/SignupRepository.test.ts`

**Step 1: Write test for updating signup**

Add to `src/repositories/__tests__/SignupRepository.test.ts`:

```typescript
describe('update', () => {
  it('should update signup fields', async () => {
    const signup = await repo.create({
      userId: 'U123',
      interviewType: 'behavioral',
      timezone: 'America/New_York',
      desiredPairings: 3,
      expiresAt: new Date('2026-02-08'),
    });

    const updated = await repo.update(signup.id, {
      timezone: 'America/Chicago',
      desiredPairings: 5,
    });

    expect(updated.timezone).toBe('America/Chicago');
    expect(updated.desiredPairings).toBe(5);
  });
});

describe('decrementPairings', () => {
  it('should decrement remaining pairings', async () => {
    const signup = await repo.create({
      userId: 'U123',
      interviewType: 'behavioral',
      timezone: 'America/New_York',
      desiredPairings: 3,
      expiresAt: new Date('2026-02-08'),
    });

    const updated = await repo.decrementPairings(signup.id);

    expect(updated.remainingPairings).toBe(2);
  });

  it('should mark as completed when pairings reach 0', async () => {
    const signup = await repo.create({
      userId: 'U123',
      interviewType: 'behavioral',
      timezone: 'America/New_York',
      desiredPairings: 1,
      expiresAt: new Date('2026-02-08'),
    });

    const updated = await repo.decrementPairings(signup.id);

    expect(updated.remainingPairings).toBe(0);
    expect(updated.status).toBe('completed');
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- SignupRepository.test.ts
```

Expected: FAIL - update and decrementPairings not defined

**Step 3: Implement update and decrementPairings**

Add to `src/repositories/SignupRepository.ts`:

```typescript
async update(id: number, updates: Partial<CreateSignupInput>): Promise<Signup> {
  const data: any = {};

  if (updates.timezone) data.timezone = updates.timezone;
  if (updates.calendarLink !== undefined) data.calendar_link = updates.calendarLink;
  if (updates.desiredPairings) {
    data.desired_pairings = updates.desiredPairings;
    data.remaining_pairings = updates.desiredPairings;
  }
  if (updates.expiresAt) data.expires_at = updates.expiresAt;

  const [row] = await this.db('signups')
    .where({ id })
    .update(data)
    .returning('*');

  return this.mapToSignup(row);
}

async decrementPairings(id: number): Promise<Signup> {
  const [row] = await this.db('signups')
    .where({ id })
    .decrement('remaining_pairings', 1)
    .returning('*');

  const signup = this.mapToSignup(row);

  // Mark as completed if no pairings remain
  if (signup.remainingPairings === 0) {
    return this.updateStatus(id, 'completed');
  }

  return signup;
}

async updateStatus(id: number, status: 'active' | 'completed' | 'expired'): Promise<Signup> {
  const [row] = await this.db('signups')
    .where({ id })
    .update({ status })
    .returning('*');

  return this.mapToSignup(row);
}
```

**Step 4: Run test to verify it passes**

```bash
npm test -- SignupRepository.test.ts
```

Expected: PASS

**Step 5: Commit update operations**

```bash
git add src/repositories/
git commit -m "feat: add signup update and decrement operations"
```

---

## Task 4: Pairing Repository

**Files:**
- Create: `src/repositories/PairingRepository.ts`
- Create: `src/repositories/__tests__/PairingRepository.test.ts`

**Step 1: Write test for creating pairing**

Create `src/repositories/__tests__/PairingRepository.test.ts`:

```typescript
import db from '../../db/connection';
import { PairingRepository } from '../PairingRepository';
import { SignupRepository } from '../SignupRepository';

describe('PairingRepository', () => {
  const pairingRepo = new PairingRepository(db);
  const signupRepo = new SignupRepository(db);

  beforeEach(async () => {
    await db('pairings').del();
    await db('signups').del();
  });

  afterAll(async () => {
    await db.destroy();
  });

  describe('create', () => {
    it('should create a new pairing', async () => {
      const signup1 = await signupRepo.create({
        userId: 'U1',
        interviewType: 'behavioral',
        timezone: 'America/New_York',
        desiredPairings: 3,
        expiresAt: new Date('2026-02-08'),
      });

      const signup2 = await signupRepo.create({
        userId: 'U2',
        interviewType: 'behavioral',
        timezone: 'America/Chicago',
        desiredPairings: 2,
        expiresAt: new Date('2026-02-08'),
      });

      const pairing = await pairingRepo.create({
        user1Id: 'U1',
        user2Id: 'U2',
        user1SignupId: signup1.id,
        user2SignupId: signup2.id,
        interviewType: 'behavioral',
        matchType: 'instant',
        conversationId: 'C123ABC',
      });

      expect(pairing.id).toBeDefined();
      expect(pairing.pairingId).toBeDefined();
      expect(pairing.user1Id).toBe('U1');
      expect(pairing.user2Id).toBe('U2');
      expect(pairing.matchType).toBe('instant');
    });
  });
});
```

**Step 2: Run test to verify it fails**

```bash
npm test -- PairingRepository.test.ts
```

Expected: FAIL - PairingRepository not defined

**Step 3: Implement PairingRepository**

Create `src/repositories/PairingRepository.ts`:

```typescript
import { Knex } from 'knex';
import { Pairing, CreatePairingInput } from '../models/types';

export class PairingRepository {
  constructor(private db: Knex) {}

  async create(input: CreatePairingInput): Promise<Pairing> {
    const [pairing] = await this.db('pairings')
      .insert({
        user1_id: input.user1Id,
        user2_id: input.user2Id,
        user1_signup_id: input.user1SignupId,
        user2_signup_id: input.user2SignupId,
        interview_type: input.interviewType,
        conversation_id: input.conversationId || null,
        match_type: input.matchType,
      })
      .returning('*');

    return this.mapToPairing(pairing);
  }

  private mapToPairing(row: any): Pairing {
    return {
      id: row.id,
      pairingId: row.pairing_id,
      user1Id: row.user1_id,
      user2Id: row.user2_id,
      user1SignupId: row.user1_signup_id,
      user2SignupId: row.user2_signup_id,
      interviewType: row.interview_type,
      conversationId: row.conversation_id,
      matchType: row.match_type,
      createdAt: new Date(row.created_at),
    };
  }
}
```

**Step 4: Run test to verify it passes**

```bash
npm test -- PairingRepository.test.ts
```

Expected: PASS

**Step 5: Add test for finding recent pairings**

Add to `src/repositories/__tests__/PairingRepository.test.ts`:

```typescript
describe('findRecent', () => {
  it('should find pairings within time range', async () => {
    const signup1 = await signupRepo.create({
      userId: 'U1',
      interviewType: 'behavioral',
      timezone: 'America/New_York',
      desiredPairings: 3,
      expiresAt: new Date('2026-02-08'),
    });

    const signup2 = await signupRepo.create({
      userId: 'U2',
      interviewType: 'behavioral',
      timezone: 'America/Chicago',
      desiredPairings: 2,
      expiresAt: new Date('2026-02-08'),
    });

    await pairingRepo.create({
      user1Id: 'U1',
      user2Id: 'U2',
      user1SignupId: signup1.id,
      user2SignupId: signup2.id,
      interviewType: 'behavioral',
      matchType: 'instant',
    });

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);

    const pairings = await pairingRepo.findRecent(yesterday);

    expect(pairings).toHaveLength(1);
    expect(pairings[0].user1Id).toBe('U1');
  });
});
```

**Step 6: Run test to verify it fails**

```bash
npm test -- PairingRepository.test.ts
```

Expected: FAIL - findRecent not defined

**Step 7: Implement findRecent**

Add to `src/repositories/PairingRepository.ts`:

```typescript
async findRecent(since: Date): Promise<Pairing[]> {
  const rows = await this.db('pairings')
    .where('created_at', '>=', since)
    .orderBy('created_at', 'desc');

  return rows.map(row => this.mapToPairing(row));
}
```

**Step 8: Run test to verify it passes**

```bash
npm test -- PairingRepository.test.ts
```

Expected: PASS

**Step 9: Commit pairing repository**

```bash
git add src/repositories/
git commit -m "feat: add Pairing repository with tests"
```

---

## Verification

Run all verification steps:

1. **All tests pass:**
   ```bash
   npm test
   ```
   Expected: All tests pass

2. **TypeScript compiles:**
   ```bash
   npm run lint
   ```
   Expected: No errors

3. **Database operations work:**
   - Signups can be created, queried, and updated
   - Pairings can be created and queried
   - Relationships maintained via foreign keys

## Next Steps

Continue to Phase 3: Timezone Utilities and Matching Logic
