# LexPilot AI

**Contract intelligence, source-grounded answers, and AI workflow experimentation.**

LexPilot is an educational full-stack AI application built to explore how vertical AI products work beyond the interface: document ingestion, context engineering, semantic retrieval, evidence verification, and workflow orchestration.

Developed by [Sam Coon](https://github.com/samcoon), an upmarket sales leader, through AI-assisted development with Replit Agent and ChatGPT.

> **Project status:** Functional educational prototype for fictional contracts. Automated contract review is implemented; final validation is pending. This is not production software or legal advice.

## The problem

Contract analysis requires finding relevant provisions, understanding how terms relate across pages, and tracing every conclusion back to the original document. A fluent AI answer is not enough if its supporting evidence cannot be inspected.

LexPilot explores how a purpose-built application can combine language models with retrieval and deterministic verification to make contract analysis more transparent.

## What LexPilot can do

| Capability | Implementation |
| --- | --- |
| Document ingestion | Upload text-based PDFs, extract text by page, and persist it in PostgreSQL. |
| Grounded Q&A | Ask questions about a selected contract and inspect quoted evidence with page references. |
| Citation verification | Independently check whether each quoted passage appears verbatim on its cited page; flag unsupported answers. |
| Retrieval-augmented generation | Chunk documents, generate local 384-dimensional embeddings, and retrieve relevant excerpts using pgvector cosine similarity. |
| Context strategy | Compare full-document context with targeted RAG; review workflows can select a strategy automatically. |
| Contract review | Run a structured, playbook-based review with findings, priorities, evidence, and persisted workflow diagnostics. Final validation remains pending. |
| Observability | Inspect token usage, retrieval results, response latency, and workflow diagnostics. |

## Product walkthrough

The screenshots below show LexPilot running against fictional sample contracts.

### 1. Document workspace

Upload and organize PDF contracts, inspect extracted page counts, and choose between Q&A and contract review.

![LexPilot document library and upload workspace](docs/screenshots/01-document-workspace.webp)

### 2. Grounded contract Q&A

Ask multi-part questions while viewing the selected document side by side. The mode selector in the upper-right switches between Full Document and RAG. This captured answer uses Full Document mode.

![LexPilot contract viewer and multi-part question with model answer](docs/screenshots/02-contract-qa.webp)

### 3. Verified source citations

Scrolling below the same answer reveals five text-verified citations with page references and links back to the source. Each verification confirms that the quote appears on the cited page, not that the legal interpretation is correct.

![LexPilot showing five text-verified citations and response diagnostics](docs/screenshots/03-verified-citations.webp)

## Architecture

```mermaid
flowchart TD
    UI["React workspace"] --> API["Express API"]
    API --> PDF["PDF extraction"]
    PDF --> P["PostgreSQL: original pages"]
    PDF --> C["Token-aware chunking"]
    C --> E["Local neural embeddings"]
    E --> V["pgvector: document chunks"]
    API --> Q["Q&A / contract review"]
    P --> Q
    V --> Q
    Q --> M["OpenAI model via Replit integration"]
    M --> S["Structured model output"]
    S --> CV["Deterministic citation verification"]
    P --> CV
    CV --> R["Answers, findings and diagnostics"]
    R --> UI
```

### Key architectural decisions

- **Preserve original evidence:** page-level text storage allows citations to be checked against the source instead of trusting generated quotes.
- **Separate retrieval from generation:** document-scoped semantic search supplies relevant context without requiring every page in each model request.
- **Compare context strategies:** full-document mode and RAG are explicit alternatives, not interchangeable guarantees of quality.
- **Treat document content as untrusted data:** prompt delimiters and structured outputs help mitigate instruction injection, but do not eliminate the risk.
- **Bound the workflow:** contract review limits model calls and persists progress and diagnostic information.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Web application | React, TypeScript, Vite, Tailwind CSS |
| API | Node.js, Express, Zod |
| Data | PostgreSQL, Drizzle ORM, pgvector |
| Embeddings | Hugging Face Transformers, Xenova/all-MiniLM-L6-v2 (384 dimensions) |
| Model integration | OpenAI via Replit AI Integrations; configurable model (repository default: `gpt-6.1-sol`) |
| PDF processing | PDF.js |
| API contract | OpenAPI, Orval-generated clients and schemas |
| Development | Replit Agent, ChatGPT, pnpm workspaces, GitHub |

## Preliminary evaluation

The original project documentation recorded the following small-scale comparison across six contract questions using fictional sample documents.

| Metric | Full document | RAG |
| --- | ---: | ---: |
| Correct test outcomes | 6/6 | 6/6 |
| Average input tokens | 2,177 | 2,284 |
| Average response latency | 3.36s | 3.45s |

These are preliminary, project-reported results, not an independently reproduced benchmark. In this small test, RAG did not reduce input tokens or latency. A useful retrieval architecture has to be evaluated against actual document sizes, recall requirements, prompt overhead, and inference economics.

Evaluation code: [RAG vs. full document](scripts/src/evaluate-rag-vs-full.ts) · [Contract review evaluation](scripts/src/evaluate-phase6-review.ts)

## Repository guide

| Location | Purpose |
| --- | --- |
| [artifacts/lexpilot-ai](artifacts/lexpilot-ai) | React application, document viewer, Q&A, and review workspace |
| [artifacts/api-server](artifacts/api-server) | Express API, ingestion, RAG, citation checks, and review orchestration |
| [lib/db](lib/db) | Database schemas, page storage, embeddings, and saved results |
| [lib/api-spec](lib/api-spec) | OpenAPI contract and code generation |
| [scripts](scripts) | Fictional contract generation and evaluation scripts |
| [sample-contracts](sample-contracts) | Educational fictional PDFs |

## Development and evaluation

LexPilot was developed in Replit using a pnpm monorepo. Its API requires a PostgreSQL database with pgvector and a server-side OpenAI integration. The Replit environment supplies the database and model credentials.

Available workspace commands:

```bash
pnpm install
pnpm run typecheck
pnpm --filter @workspace/api-server run dev
pnpm --filter @workspace/lexpilot-ai run dev
```

Development configuration requires `DATABASE_URL`, `AI_INTEGRATIONS_OPENAI_API_KEY`, and `AI_INTEGRATIONS_OPENAI_BASE_URL`. Optional model selection: `LEXPILOT_OPENAI_MODEL`. Never commit credential values.

See [development notes](replit.md) for additional setup commands. Running outside Replit may require additional database, port, routing, and integration configuration; standalone setup is not yet validated. Evaluation scripts assume a prepared test environment and may make model calls.

## What this project taught me

- Building the interface and connecting a model are only the beginning; ingestion, retrieval quality, and evidence handling influence the usefulness of the product.
- RAG is an architectural choice with measurable tradeoffs, not an automatic efficiency improvement.
- Verifying quoted text improves transparency but does not prove that a conclusion is correct.
- Enterprise readiness requires more than a functioning prototype: identity, tenant isolation, permissions, security, evaluation, reliability, and operational controls.
- AI-assisted development is most valuable when paired with explicit requirements, incremental testing, and an understanding of the underlying architecture.

## Limitations and next steps

This is a private, single-user learning prototype designed for fictional contracts. It does not provide legal advice. Citation verification establishes text presence, not legal accuracy or the validity of an inference.

Before exposing a live application to other users:

- Add authentication, authorization, tenant isolation, access controls, and rate limits.
- Establish data retention, logging, and secure document handling policies.
- Expand regression evaluations, including retrieval failures, conflicting terms, and prompt injection.
- Validate automated contract reviews and deployment outside Replit.

## About the author

I am a sales leader exploring the intersection of artificial intelligence, enterprise software, and go-to-market execution. LexPilot is a hands-on effort to understand the technology behind AI-native businesses and the gap between a prototype and a defensible enterprise product.

[GitHub profile](https://github.com/samcoon) · [LinkedIn](https://www.linkedin.com/in/sam-coon-39996930/)
