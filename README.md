# MockInterviewBot

Slack bot for pairing RLS community members for mock interviews.

## Prerequisites

- Node.js 20.x
- PostgreSQL 15 (`brew install postgresql@15`)

## Setup

1. Start PostgreSQL and create databases:
   ```bash
   brew services start postgresql@15
   createdb mock_interview_bot
   createdb mock_interview_bot_test
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Copy environment template:
   ```bash
   cp .env.example .env
   ```

4. Configure `.env` with your Slack credentials (database URL defaults work with Homebrew Postgres)

5. Run database migrations:
   ```bash
   npm run migrate:latest
   ```

6. Start development server (Socket Mode):
   ```bash
   npm run dev
   ```

## Testing

Run tests:
```bash
npm test
```

Watch mode:
```bash
npm run test:watch
```

## Deployment

See `docs/plans/2026-02-01-mock-interview-bot-design.md` for deployment instructions.
