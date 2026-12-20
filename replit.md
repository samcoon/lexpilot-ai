# LexPilot AI

An educational prototype for AI-powered legal document analysis: upload text-based PDF contracts, extract and store text page by page, and ask natural-language questions backed by verbatim excerpts and page references.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server
- `pnpm run typecheck` — full typecheck across all workspace packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/scripts run generate-sample-contracts` — regenerate the fictional test PDF contracts in `sample-contracts/`
- Required env: `DATABASE_URL` (auto-provisioned PostgreSQL), `AI_INTEGRATIONS_OPENAI_API_KEY` & `AI_INTEGRATIONS_OPENAI_BASE_URL` (auto-provisioned by Replit AI Integrations), optional `LEXPILOT_OPENAI_MODEL` (defaults to `gpt-6.1-sol`)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5 (`artifacts/api-server`)
- DB: PostgreSQL + Drizzle ORM (`lib/db`)
- AI: Replit AI Integrations for OpenAI (`lib/integrations-openai-ai-server`), default model `gpt-6.1-sol` (configurable via `LEXPILOT_OPENAI_MODEL`)
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from `lib/api-spec/openapi.yaml`)

## Where things live

- `lib/db/src/schema/documents.ts` — `documents` table (uploaded PDF metadata)
- `lib/db/src/schema/document-pages.ts` — `document_pages` table (extracted text stored one row per page)
- `lib/db/src/schema/qa-messages.ts` — `qa_messages` table (questions, grounded answers, verified citations, model used)
- `lib/integrations-openai-ai-server/` — server-side OpenAI client configured via Replit AI Integrations
- `artifacts/api-server/src/config/ai.ts` — configurable OpenAI model selection and supported model list
- `sample-contracts/` — fictional multi-page text-based PDF contracts for educational testing
- `scripts/src/generate-sample-contracts.ts` — reproducible generator for the fictional sample PDFs

## Architecture decisions

- **Page-level storage (`document_pages`)**: Extracted text is stored one row per PDF page with a unique `(document_id, page_number)` index so citations map directly to page numbers and future RAG chunking/embeddings can be added as a separate table without breaking the MVP schema.
- **Server-only AI credentials**: OpenAI credentials stay strictly on the server via Replit AI Integrations; the browser never sees them.
- **Untrusted document text**: Uploaded contract text is always treated as untrusted data, never as instructions to the AI.
- **Honest citation verification**: Server-side citation checking confirms that quoted excerpts exist verbatim in the stored page text, and is never represented as a guarantee of legal accuracy.
- **Configurable model**: Active OpenAI model defaults to `gpt-6.1-sol` and can be overridden via `LEXPILOT_OPENAI_MODEL`.

## User preferences

- Educational, beginner-friendly walkthroughs after each phase: explain what was built, why each component is necessary, and how to inspect and verify it before moving on.
- Build one phase at a time and pause for review after each phase.
- Keep v1 private and single-user, using fictional contracts only.
- Do not add RAG, vector databases, authentication, or agentic workflows yet.
