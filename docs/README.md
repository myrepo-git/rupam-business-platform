
# Rupam Barman Business QR & Website Platform
## Project Documentation Index

This directory contains the official documentation for the platform.

The master blueprint is the primary source of truth for product scope,
business decisions, architecture, security and implementation sequence.

## Official Documentation

| File | Purpose |
|---|---|
| `00-master-blueprint.md` | Master product, architecture, operations and build blueprint |
| `01-database-and-security.md` | Nine-table V1 schema specification, relationships, constraints, RLS, QR lifecycle and security |
| `02-qr-inventory-and-operations.md` | QR generation, printing, inventory, sales and activation |
| `03-build-roadmap-and-testing.md` | Implementation phases, testing and acceptance criteria |
| `04-decisions-log.md` | Approved business and technical decisions |
| `05-environments-and-deployment.md` | Local development, environments, deployment and recovery |

## Document versioning

Each supporting document maintains its own version number; versions do
not need to match because they have separate revision histories. The
master blueprint and database/security specification are v1.4; QR
operations, build roadmap and decisions log are v1.4; environments and
deployment is v1.2. The SQL Editor implementation package is separately
versioned v1.4.3. A ZIP label such as v4 identifies a packaging revision,
not a product, database or document version.

## Project-Level Instructions

The root-level `AGENTS.md` contains project-specific instructions
for AI-assisted development. It must remain consistent with the
master blueprint and supporting documentation.

## Documentation Rules

1. The master blueprint is the primary source of truth.
2. Supporting documents must remain consistent with the master blueprint.
3. Do not silently change approved business or technical decisions.
4. Proposed changes must be identified as proposals until approved.
5. Record material approved changes in `04-decisions-log.md`.
6. Update affected documentation when an approved decision changes.
7. Never describe planned work as implemented or tested without evidence.
8. Never store passwords, API secrets, service-role keys or credentials
   in documentation.
9. Resolve contradictions in favour of the latest explicitly approved
   decision and update affected documents.

## Project Status

- Master blueprint: v1.4 (8 December 2026 IST)
- Database and security specification: v1.4; SQL Editor package v1.4.3 reported executed in hosted Supabase; structural checks reported, behavioural tests pending
- QR operations: v1.4; SQL lifecycle controls reported installed; QR generator/asset/HTTP resolver application not implemented
- Build roadmap: v1.4; application foundation not started
- Decisions log: v1.4; current approved decisions and reported implementation state recorded
- Environments and deployment: v1.2; hosted project role not confirmed; local Supabase CLI not confirmed
- Project instructions: Present; read and follow before coding
- Software implementation: Next.js starter only; application workflows not started
- Database: nine-table schema/RPC/security scripts reported executed through SQL Editor; no version-controlled Supabase CLI migration history established; hosted project role remains to be confirmed
- Customer authorization, isolation and end-to-end database tests: pending
- Production deployment: Not started

**Last updated:** 8 December 2026 (IST) — documentation reconciliation package v4

---

**Primary reference:** `00-master-blueprint.md`

**Environment baseline:** one hosted Supabase project is in use; no
second hosted project is approved. Supabase CLI local development/testing
is recommended but not yet confirmed. The existing hosted project's intended role
and safe test arrangement must be established before destructive tests or
real customer use. See `05-environments-and-deployment.md`.
