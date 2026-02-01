# MockInterviewBot Master Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan phase-by-phase.

**Date:** February 1, 2026
**Project:** MockInterviewBot for Rands Leadership Slack

## Overview

This master plan coordinates all implementation phases for building the MockInterviewBot from scratch. The bot helps RLS community members sign up for mock interviews and automatically pairs them based on interview type, timezone proximity, and availability.

## Implementation Phases

The implementation is divided into 7 sequential phases. Each phase builds on the previous one and should be completed in order:

### Phase 1: Project Setup
**File:** `2026-02-01-phase-1-project-setup.md`

**Goal:** Initialize the Node.js/TypeScript project with database and testing infrastructure

**Key Deliverables:**
- Package.json with all dependencies
- TypeScript configuration
- Database migrations (signups, pairings tables)
- Jest test setup
- Basic Slack Bolt app initialization
- Git repository

**Time Estimate:** Complete this phase before moving to Phase 2

---

### Phase 2: Core Data Models
**File:** `2026-02-01-phase-2-core-data-models.md`

**Goal:** Build the data access layer with full test coverage

**Key Deliverables:**
- TypeScript interfaces for Signup and Pairing
- SignupRepository with CRUD operations
- PairingRepository with CRUD operations
- Comprehensive integration tests for all repository methods
- Query methods for active signups

**Dependencies:** Phase 1 must be complete

---

### Phase 3: Matching Logic
**File:** `2026-02-01-phase-3-matching-logic.md`

**Goal:** Implement timezone calculations and matching algorithms

**Key Deliverables:**
- Timezone proximity utilities (±3 hours)
- Instant matching algorithm
- Batch matching algorithm (FIFO greedy)
- Over-limit pairing eligibility check
- Full unit test coverage for matching logic

**Dependencies:** Phase 2 must be complete

---

### Phase 4: Slack Interactions
**File:** `2026-02-01-phase-4-slack-interactions.md`

**Goal:** Build Slack UI components and entry point handlers

**Key Deliverables:**
- Signup modal with Block Kit
- Modal value parser
- Slash command handler (`/mock-interview`)
- Mention handler (`@MockInterviewBot`)
- DM handler (any message to bot)
- Button action handlers

**Dependencies:** Phase 3 must be complete

---

### Phase 5: Signup and Matching Flow
**File:** `2026-02-01-phase-5-signup-and-matching.md`

**Goal:** Connect UI to business logic and implement full signup flow

**Key Deliverables:**
- Message templates for DMs
- Modal submission handler
- Instant matching integration
- Group DM creation
- Edit, cancel, status commands
- Pairing introduction messages

**Dependencies:** Phase 4 must be complete

---

### Phase 6: Scheduled Jobs and Admin Features
**File:** `2026-02-01-phase-6-scheduled-jobs.md`

**Goal:** Implement background jobs and admin commands

**Key Deliverables:**
- Weekly batch matching job
- Daily/weekly summary generation
- Admin commands (pool-status, run-batch, summary-frequency)
- CLI scripts for cron jobs
- Admin permission checking

**Dependencies:** Phase 5 must be complete

---

### Phase 7: Deployment
**File:** `2026-02-01-phase-7-deployment.md`

**Goal:** Prepare for production deployment on Heroku

**Key Deliverables:**
- Heroku configuration (Procfile, app.json)
- Database connection for production
- Deployment scripts
- Updated documentation (README, CLAUDE.md)
- Heroku Scheduler job configuration

**Dependencies:** Phase 6 must be complete

---

## Testing Strategy

Each phase includes tests that should be written and passing before moving to the next phase:

- **Phase 1-2:** Integration tests for database operations
- **Phase 3:** Unit tests for pure matching logic
- **Phase 4:** Handler tests with mocked Slack client
- **Phase 5:** End-to-end flow tests
- **Phase 6:** Job execution tests

**Test Command:** `npm test`

---

## Development Workflow

For each phase:

1. **Read the phase plan** completely before starting
2. **Follow TDD approach** where specified:
   - Write failing test
   - Implement minimal code to pass
   - Verify test passes
   - Commit
3. **Run all tests** after each task
4. **Commit frequently** with clear messages
5. **Verify phase completion** before proceeding

---

## Verification Checkpoints

After completing each phase, verify:

1. **All tests pass:**
   ```bash
   npm test
   ```

2. **TypeScript compiles without errors:**
   ```bash
   npm run lint
   ```

3. **Phase deliverables are complete** (check Key Deliverables list)

4. **Git history is clean** with descriptive commits

---

## Environment Setup

Before starting Phase 1, ensure you have:

- Node.js 20.x installed
- PostgreSQL installed (or MySQL for local dev)
- Slack workspace for testing
- Slack app created with required permissions (see design doc)
- Git installed

---

## Design Reference

Full design specifications are in:
`docs/plans/2026-02-01-mock-interview-bot-design.md`

Refer to this document for:
- User experience flows
- Database schema details
- Matching algorithm specifications
- Error handling requirements
- Message templates

---

## Getting Help

If you get stuck during implementation:

1. **Review the design document** for context
2. **Check existing tests** for examples
3. **Read the phase plan** more carefully - details may be there
4. **Verify dependencies** from previous phases are complete
5. **Check CLAUDE.md** for architecture patterns

---

## Success Criteria

The implementation is complete when:

- ✅ All 7 phases are finished
- ✅ All tests pass
- ✅ Application deploys to Heroku successfully
- ✅ Scheduled jobs are configured
- ✅ Manual testing in Slack workspace passes
- ✅ Documentation is up to date

---

## Quick Start

To begin implementation:

1. Review the design document
2. Ensure environment setup is complete
3. Start with Phase 1: `docs/plans/2026-02-01-phase-1-project-setup.md`
4. Follow each task step-by-step
5. Test frequently
6. Commit often
7. Proceed to Phase 2 only after Phase 1 is verified complete

---

## Execution Options

When ready to execute this plan, you have two options:

### Option 1: Subagent-Driven (Current Session)
- Use @superpowers:subagent-driven-development
- Stay in this session
- Fresh subagent per phase/task
- Code review between major tasks
- Fast iteration with supervision

### Option 2: Parallel Session (Separate)
- Open new Claude Code session in this directory
- Use @superpowers:executing-plans skill
- Batch execution with checkpoints
- Good for long-running implementation

Choose based on your preference for interactivity vs. autonomy.
