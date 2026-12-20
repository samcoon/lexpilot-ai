# LexPilot AI

An educational, AI-native contract intelligence platform built as part of my hands-on AI engineering learning journey.

## Project Overview

As a sales leader exploring the AI ecosystem, I wanted to understand the architectural principles behind vertical AI applications by building a functional legal document analysis prototype with AI-assisted development.

## Capabilities

- PDF ingestion and page-level text extraction
- Grounded conversational contract analysis
- Deterministic source citation verification
- Retrieval-augmented generation (RAG)
- Local neural embeddings and vector similarity search
- Full-document versus RAG comparison
- Developer diagnostics for token usage and latency
- Automated contract review workflow (implemented; final validation pending)

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Tailwind CSS |
| Backend | Node.js, Express |
| Database | PostgreSQL, Drizzle ORM |
| Vector search | pgvector |
| Embeddings | Xenova/all-MiniLM-L6-v2 |
| LLM | OpenAI GPT-6.1 Sol |
| PDF processing | PDF.js |
| Development | Replit Agent, ChatGPT |
| Version control | GitHub |

## Architecture

```mermaid
flowchart TD
    A[PDF Upload] --> B[Document Ingestion]
    B --> C[PostgreSQL]
    B --> D[Chunking and Embeddings]
    D --> E[pgvector]
    F[User Question] --> G[Retrieval Pipeline]
    E --> G
    C --> G
    G --> H[OpenAI LLM]
    H --> I[Citation Verification]
    C --> I
    I --> J[Grounded Response]
```

## Preliminary Evaluation Results

| Metric | Full Document | RAG |
| --- | --- | --- |
| Correct test outcomes | 6/6 | 6/6 |
| Average input tokens | 2,177 | 2,284 |
| Average response latency | 3.36s | 3.45s |

These small-scale tests demonstrated that RAG is not automatically more efficient for short documents. Retrieval architecture should be evaluated against actual workload characteristics.

## Key Learning Objectives

- Context engineering and system prompting
- Structured LLM outputs
- Embeddings and semantic search
- RAG architecture
- AI guardrails and prompt injection resistance
- Workflow orchestration
- AI observability and inference economics
- Git and version control

## Development Philosophy

This project was built iteratively using AI-assisted development, with an emphasis on understanding architectural decisions, testing functionality, evaluating tradeoffs and maintaining scope discipline.

## Limitations

LexPilot is an educational prototype using fictional contracts. It is not a production-grade legal platform and does not provide legal advice. Citation verification confirms text presence, not legal accuracy. Evaluation results are preliminary, automated contract reviews require final validation, and deployment outside Replit may require additional configuration.

## Author

Sam Coon — Sales Leader exploring the intersection of artificial intelligence, business strategy and go-to-market execution.
