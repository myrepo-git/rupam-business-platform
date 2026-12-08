
# Rupam Barman Business QR & Website Platform
## Project Documentation Index

This directory contains the official documentation for the platform.

The master blueprint is the primary source of truth for product scope,
business decisions, architecture, security and implementation sequence.

## Official Documentation

| File | Purpose |
|---|---|
| `00-master-blueprint.md` | Master product, architecture, operations and build blueprint |
| `01-database-and-security.md` | V1 schema specification, relationships, constraints, RLS and security |
| `02-qr-inventory-and-operations.md` | QR generation, printing, inventory, sales and activation |
| `03-build-roadmap-and-testing.md` | Implementation phases, testing and acceptance criteria |
| `04-decisions-log.md` | Approved business and technical decisions |
| `05-environments-and-deployment.md` | Local development, environments, deployment and recovery |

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
- Database and security specification: v1.3; design only, pending final technical review
- Project instructions: Present; review before coding
- Software implementation: Not started; no migrations generated or applied
- Production deployment: Not started

**Last updated:** 8 December 2026 (IST)

---

**Primary reference:** `00-master-blueprint.md`

**Environment baseline:** one hosted Supabase project for production and
the Supabase CLI local stack for development/testing. No second hosted
Supabase project. See `05-environments-and-deployment.md`.
