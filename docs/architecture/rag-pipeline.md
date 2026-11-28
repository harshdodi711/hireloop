# RAG pipeline

Code: `backend/app/rag/`. Every step is a small pure function except `ingest.py` (orchestration + DB) and `retrieve.py` (queries).

```mermaid
flowchart LR
    PDF[PDF bytes] --> P[parse.py<br/>spans → lines<br/>drop hidden text<br/>detect headings]
    P --> R[redact.py<br/>name, contact, gender,<br/>age, college, links]
    R --> C[chunk.py<br/>one chunk per section<br/>split if > ~400 tokens]
    C --> E[embed<br/>OpenRouter, batched]
    E --> DB[(chunks table<br/>vector + tsvector)]
    Q[query] --> V[vector search<br/>cosine, HNSW]
    Q --> K[keyword search<br/>websearch_to_tsquery]
    V --> F[RRF fusion]
    K --> F
    DB -.-> V & K
    F --> H[hits with chunk_id,<br/>section, page, ranks]
```

## 1. Parse (`parse.py`)

- Uses PyMuPDF's span-level output instead of plain text, so we know each span's colour, size and weight.
- **Drops invisible spans** (white text, font size < 4pt). This is the most common way to hide instructions in a resume. The candidate gets a `hidden_text_removed` flag.
- Flags known injection phrases that are visible (`possible_prompt_injection`).
- A line is a heading if it is short (≤ 40 chars) and bold or noticeably larger than the median body size.
- Raises `InvalidDocumentError` for non-PDFs and scanned PDFs with no text layer.

## 2. Redact (`redact.py`)

Applied line by line, so headings and page numbers survive. Details in [ADR 0005](../adr/0005-blind-screening-redaction.md).

| Removed | Replaced with |
| --- | --- |
| Candidate name (guessed from the first lines) and each part of it | `<CANDIDATE>` |
| Email, phone | maskflow placeholders, e.g. `<EMAIL_1>`, `<INDIAN_MOBILE_1>` |
| Profile links | `<LINK>` |
| Gender words, salutations | `<REDACTED>` / removed |
| Age, date of birth, marital status | `<AGE>` / removed |
| College names (IIT/NIT/BITS, "... University", "Institute of ...") | `<INSTITUTION>` |

The GitHub username is extracted **before** redaction and stored on the candidate for the enrichment agent. The original text is stored in `documents.raw_text` for the recruiter UI only.

## 3. Chunk (`chunk.py`)

- Splits on recognised section headings (summary, experience, projects, skills, education, certifications, achievements, open source). Unknown headings stay inside the current section.
- Sections over 1,600 characters (~400 tokens) are split with `RecursiveCharacterTextSplitter` on paragraph and bullet boundaries, 150-character overlap.
- Why: a chunk ≈ one job or one project, so a citation points to something a recruiter recognises.

## 4. Embed and store (`ingest.py`)

- Text embedded as `"{section}: {text}"` so the section name carries meaning.
- One `aembed_documents` call per resume (batched by 64).
- `chunks.tsv` is a generated column: `to_tsvector('english', section || ' ' || text)`, GIN-indexed.
- `chunks.embedding` is `vector(1536)` with an HNSW index (`m=16, ef_construction=64`, cosine).
- Idempotent: SHA-256 of the file + job id is unique. Re-uploading returns the existing document.

## 5. Retrieve (`retrieve.py`)

```python
hits = await search(session, "kafka in production", job_id=job.id, k=8)
```

1. Embed the query.
2. Run vector search and keyword search **in parallel**, each returning the top 30 (`CANDIDATE_POOL`).
3. Keyword terms are OR-ed, so "kafka production" still finds chunks that only say Kafka.
4. Fuse with Reciprocal Rank Fusion: `score = Σ 1 / (60 + rank)`.
5. Return `SearchHit`s with `chunk_id`, `candidate_id`, `section`, `page`, `text`, and each retriever's rank (useful for debugging and evals).

**Why hybrid:** embeddings blur exact technology names ("Kafka" vs "RabbitMQ", "K8s"); full-text search alone misses paraphrases ("event streaming"). RRF needs no score normalisation between the two.

## Known limits

- Scanned PDFs need OCR (not supported; rejected with a clear error).
- The name guess assumes the name is one of the first three lines.
- Two-column resume layouts may interleave columns. Acceptable for the MVP; revisit with layout analysis if evals show problems.
