# Issue #3 — Curriculum graph: author, seed, validate

Branch: `3-curriculum-graph`  
Brief: GitHub Issue #3 · decisions: `docs/adr/0001-hybrid-curriculum.md`, `docs/adr/0002-proficiency-model.md`, `docs/adr/0011-two-tier-testing.md`

## Decisions taken up front

- **Curriculum is data, not code ([[adr-0001]]):** The concept graphs are authored in TS
  modules solely as seed sources. The runtime application reads topics and concepts
  from the database through a dedicated query interface (`src/lib/curriculum`), never
  by importing authored TS files directly. This ensures new roles or topics can be
  seeded without code refactors.
- **Pure graph validation (`validate(graph)`):** Pure function testable in Tier 1
  ([[adr-0011]]) with zero database or model I/O. Throws structured `GraphValidationError`
  rejecting:
  1. Cycles in `dependsOn` (code: `CYCLE`)
  2. Orphan nodes — isolated concepts (0 prerequisites and 0 dependents) or concepts
     unreachable from any root node (`dependsOn: []`) (code: `ORPHAN`)
  3. Dependencies that do not resolve to a real concept in the graph (code: `UNRESOLVED_DEPENDENCY`)
  4. Cross-topic dependencies — prerequisites must belong to the same topic (code: `CROSS_TOPIC_DEPENDENCY`)
  5. Duplicate concept IDs (code: `DUPLICATE_ID`)
- **Teaching seeds:** Each concept carries a 1-2 sentence substantive `summary`. These
  are the inputs for future question generation, so they capture concrete technical
  tradeoffs, failure modes, and mechanisms rather than generic descriptions.
- **Database schema:** `Topic` and `Concept` added to Prisma schema. `dependsOn` is
  stored as `String[]` (PostgreSQL `text[]`), matching ADR-0001 and the plan draft.
- **Idempotent seeding:** Pre-validates authored data with `validate(authoredCurriculum)`
  before performing database writes. Uses transactional upserts so repeated runs are
  safe and idempotent.

## Tasks

- [x] 1. Prisma schema: add `Topic` and `Concept` models with relationships and indices. _(S)_
      AC: `pnpm db:migrate` generates and applies migration cleanly to Postgres.
- [x] 2. Curriculum types and validation error definitions (`src/lib/curriculum/types.ts`). _(S)_
      AC: exports `TopicDefinition`, `ConceptDefinition`, `CurriculumGraph`, `GraphValidationError`.
- [x] 3. Pure `validate(graph)` function (`src/lib/curriculum/validate.ts`). _(M)_
      AC: rejects cycles, orphans, unresolved dependencies, cross-topic dependencies, and duplicates.
- [x] 4. Tier-1 unit tests for `validate` (`src/lib/curriculum/validate.test.ts`). _(M)_
      AC: unit tests for each failure mode and valid graphs; passes fast with no I/O.
- [x] 5. Hand-author the six curriculum graphs (~10 concepts each):
      - [x] `src/lib/curriculum/data/system-design.ts` _(M)_
      - [x] `src/lib/curriculum/data/frontend-internals.ts` _(M)_
      - [x] `src/lib/curriculum/data/postgres.ts` _(M)_
      - [x] `src/lib/curriculum/data/behavioral.ts` _(M)_
      - [x] `src/lib/curriculum/data/backend-rest-apis.ts` _(M)_
      - [x] `src/lib/curriculum/data/nodejs.ts` _(M)_
      - [x] `src/lib/curriculum/data/index.ts` (aggregate `authoredCurriculum`) _(S)_
      AC: each concept has a substantive summary; authored graphs pass `validate`.
- [x] 6. Database seed script (`prisma/seed.ts`) and npm script `db:seed`. _(M)_
      AC: pre-validates data; upserts topics and concepts idempotently; re-running leaves DB consistent.
- [x] 7. Runtime database query layer (`src/lib/curriculum/index.ts`). _(S)_
      AC: functions `getTopics`, `getTopic`, `getConceptsByTopic`, `getConcept`, `getAllConcepts` query Postgres.
- [x] 8. End-to-end verification and Review section. _(S)_
      AC: `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, database seeded and inspected via psql.

## Out of scope

- `Question` table and question generation (owned by a later slice)
- `UserConceptProficiency` and proficiency scoring (owned by a later slice)
- Lesson path selection algorithms
- Any UI components or routes

## Review

### Summary of implemented changes

1. **Database Schema & Migration**: Added `Topic` and `Concept` tables to `prisma/schema.prisma` with foreign keys (`onDelete: Cascade`), `topicId` index, and `dependsOn: String[]` (PostgreSQL `text[]`). Generated migration `20260912215600_add_topic_and_concept`.
2. **Pure Validation Engine (`src/lib/curriculum/validate.ts`)**: Implemented `validate(graph)` pure function. Enforces:
   - Unique concept IDs across the entire curriculum (`DUPLICATE_ID`).
   - Resolution of all prerequisite references in `dependsOn` (`UNRESOLVED_DEPENDENCY`).
   - Intratopic prerequisite boundaries preventing cross-topic edges (`CROSS_TOPIC_DEPENDENCY`).
   - Acyclic graph traversal using DFS cycle detection with cycle path reporting (`CYCLE`).
   - Orphan node prevention: rejects isolated concepts (0 prerequisites and 0 dependents in multi-node topics) and unreachable subgraphs without roots (`ORPHAN`).
3. **Curriculum Graph Authoring (`src/lib/curriculum/data/`)**: Authored 6 topics and 61 concepts with substantive teaching summaries:
   - `system-design`: 11 concepts (`sd-framework` -> `capacity-estimation`, `api-design`, `caching-basics` -> `cache-invalidation` -> `cache-stampede`, `scaling-reads` -> `replication-lag` -> `version-tracking`, `system-tradeoffs` -> `async-processing-queues`).
   - `frontend-internals`: 10 concepts (`js-event-loop` -> `closures-scope` -> `prototypes-this`, `browser-rendering-pipeline` -> `web-performance-vitals`, `network-security-browser`, `react-reconciliation` -> `react-hooks-pitfalls`, `rendering-performance`, `client-state-architecture`).
   - `postgres`: 10 concepts (`pg-relational-modeling` -> `pg-indexing-btree` -> `pg-specialized-indexes`, `pg-query-planner-explain`, `pg-mvcc-mechanics` -> `pg-isolation-levels` -> `pg-concurrency-locking` -> `pg-zero-downtime-migrations`, `pg-replication-wal`, `pg-partitioning`).
   - `behavioral`: 10 concepts (`behavioral-framework-star` -> `conflict-resolution` -> `influencing-without-authority`, `incident-ownership` -> `owning-failure-pivots`, `mentorship-growth` -> `high-bar-code-review`, `cross-functional-alignment` -> `driving-ambiguous-initiatives`, `managing-technical-debt`).
   - `backend-rest-apis`: 10 concepts (`rest-principles-http` -> `api-versioning-evolution`, `api-idempotency`, `api-pagination-filtering`, `api-rate-limiting`, `auth-tokens-oauth` -> `api-authorization-rbac`, `input-validation-serialization`, `backend-caching-http`, `api-observability-tracing`).
   - `nodejs`: 10 concepts (`node-event-loop-libuv` -> `node-process-thread-pool` -> `node-clustering-workers`, `node-native-addons-napi`, `node-streams-backpressure` -> `node-buffer-binary-data`, `node-memory-gc-debugging`, `node-module-system`, `node-error-handling-signals`, `node-async-context-tracking`).
4. **Database Seeding (`prisma/seed.ts` & `package.json`)**: Pre-validates the authored graph in memory with `validate(authoredCurriculum)` before executing writes; idempotently upserts all topics and concepts. Configured under `"prisma": { "seed": "jiti prisma/seed.ts" }` and `pnpm db:seed`.
5. **Runtime Database Query Interface (`src/lib/curriculum/index.ts`)**: Clean repository layer querying topics and concepts from Postgres (`getTopics`, `getTopic`, `getConceptsByTopic`, `getConcept`, `getAllConcepts`), ensuring the application reads curriculum from data rather than TS modules at runtime ([[adr-0001]]).

### Technical decisions and rationale

- **Orphan node definition**: An orphan node is defined as an isolated concept (0 prerequisites and 0 dependents in a multi-concept topic) or any concept unreachable from root concepts (`dependsOn: []`). This prevents disconnected concepts from silently corrupting tutor lesson sequencing.
- **Seeding runner**: Leveraged `jiti` (already installed in `node_modules/.bin`) to execute TypeScript seed script `prisma/seed.ts` without introducing unnecessary runtime dependencies ([[adr-0008]]).
- **Relative imports within `src/lib/`**: Used relative pathing (`../db`) within library modules rather than path aliases (`@/lib/db`) so that external loaders like `jiti` and seed scripts resolve dependencies seamlessly while maintaining zero-overhead builds.

### Testing evidence

1. **Unit tests (`pnpm test`)**: 33 tests passing across 5 test files in 257ms:
   - `src/lib/curriculum/validate.test.ts`: 12 tests verifying valid graphs, direct/indirect/self cycles, orphan nodes, unresolvable dependencies, cross-topic dependencies, duplicate IDs, and complete authored curriculum graphs across all 6 topics and 61 concepts.
   - `src/lib/curriculum/index.test.ts`: 5 tests verifying mock-based database queries for all runtime accessor methods.
2. **Lint and Typecheck**:
   - `pnpm lint`: 0 errors, vendor SDK boundaries strictly respected.
   - `npx tsc --noEmit`: 0 errors.
   - `pnpm format:check`: All files clean and match Prettier formatting.
3. **Database Seeding & Idempotency**:
   - `pnpm db:seed` run:
     ```
     Validating authored curriculum graph before seeding...
     Curriculum graph valid: 6 topics, 61 concepts.
     Upserting topics...
     Upserting concepts...
     Seeded successfully: 6 topics, 61 concepts.
     ```
   - Re-running `pnpm db:seed` produces identical output without duplicating rows or erroring.
4. **PostgreSQL verification**:
   - `SELECT id, title FROM "Topic";` -> 6 rows (`backend-rest-apis`, `behavioral`, `frontend-internals`, `nodejs`, `postgres`, `system-design`).
   - `SELECT "topicId", count(*) FROM "Concept" GROUP BY "topicId";` -> 6 rows (10, 10, 10, 10, 10, 11).

