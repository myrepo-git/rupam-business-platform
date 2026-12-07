
# Project Decisions Log
## Rupam Barman Business QR & Website Platform

**Document version:** 1.0  
**Last updated:** 7 December 2026 (IST)  
**Status:** Active decision register

---

## 1. Purpose

This document records approved business, product, architecture and
security decisions.

The master blueprint (`00-master-blueprint.md`) remains the primary
source of truth.

This log prevents accidental changes to approved requirements during
development.

## 2. Approved business decisions

| ID | Decision | Status |
|---|---|---|
| BD-001 | Basic Google Review QR stand launch price: ₹399 | Approved |
| BD-002 | Smart QR Pro stand launch price: ₹999 | Approved |
| BD-003 | Custom business website launch price: ₹1,800 | Approved |
| BD-004 | Website update price: ₹500 per clearly defined batch of small changes | Approved |
| BD-005 | Initial sales channel is primarily direct, in-person selling | Approved |
| BD-006 | Payments are collected directly and recorded manually | Approved |
| BD-007 | No payment gateway or subscription billing in V1 | Approved |
| BD-008 | Pro access requires explicit administrator approval | Approved |
| BD-009 | No unconditional lifetime hosting or guaranteed uptime promise | Approved |
| BD-010 | No advertising in the initial product | Approved |
| BD-011 | Basic QR and custom website customers receive no dashboard/login in V1 | Approved |
| BD-012 | Launch prices are working prices; actual margins must be evaluated against operating costs | Approved |
| BD-013 | Corrections required to deliver the originally agreed website scope are not paid post-launch updates | Approved |

### Commercial boundaries

The initial custom website includes:

- One scrolling page.
- Up to 15 product/service entries.
- Up to 15 optimized photographs.
- Individually designed layout.
- Scope agreed with the customer.

Additional pages, major redesigns, extensive photo work, integrations
and new functionality are separately quoted.

Hosting is subject to the platform's operational availability and
agreed service terms. No unconditional lifetime hosting or uptime
guarantee is offered.

## 3. Approved QR architecture decisions

| ID | Decision | Status |
|---|---|---|
| QR-001 | Basic and Pro use the same universal QR architecture | Approved |
| QR-002 | Printed QR URL uses `https://rupambarman.com/q/[id]` | Approved |
| QR-003 | QR identifiers are cryptographically random, non-sequential and contain at least 128 bits of entropy | Approved |
| QR-004 | Google review destinations are stored server-side | Approved |
| QR-005 | Basic QR uses temporary 302/307 redirects, never 301 | Approved |
| QR-006 | QR destination changes do not require reprinting | Approved |
| QR-007 | Basic-to-Pro upgrade preserves the original QR ID | Approved |
| QR-008 | Unknown and inactive QR codes show controlled status pages | Approved |
| QR-009 | Public query parameters cannot override redirect destinations | Approved |
| QR-010 | Physical inventory and operational assignment use separate states | Approved |
| QR-011 | QR batches have a manifest mapping IDs, files and inventory records | Approved |
| QR-012 | Every generated QR asset must be decode-tested and reconciled with its manifest | Approved |
| QR-013 | Retired and voided QR IDs must never be reused | Approved |

## 4. Approved Smart QR Pro decisions

| ID | Decision | Status |
|---|---|---|
| PR-001 | Pro displays a database-backed public business landing page | Approved |
| PR-002 | Pro initially uses email/password authentication | Approved |
| PR-003 | Registration does not automatically grant access | Approved |
| PR-004 | Administrator approval is required before protected access | Approved |
| PR-005 | One business per Pro account initially | Approved |
| PR-006 | Customers can edit only permitted fields belonging to their business | Approved |
| PR-007 | Public pages expose only approved public information | Approved |
| PR-008 | No complex multi-owner or staff permission system in V1 | Approved |

## 5. Approved custom website decisions

| ID | Decision | Status |
|---|---|---|
| WS-001 | Each custom website is individually designed | Approved |
| WS-002 | Initial website scope is one scrolling page | Approved |
| WS-003 | Initial scope allows up to 15 product/service entries and 15 optimized photographs, subject to agreement | Approved |
| WS-004 | Website customers do not receive a dashboard/login in V1 | Approved |
| WS-005 | Website content and deployment are internally managed | Approved |
| WS-006 | Proposed URL pattern is `rupambarman.com/business/[slug]` | Approved, subject to security gate |
| WS-007 | Extra pages and major changes are separately quoted | Approved |
| WS-008 | Corrections required to deliver the agreed original scope are not paid updates | Approved |
| WS-009 | Arbitrary unreviewed customer JavaScript must not execute with platform-origin privileges | Approved security requirement |
| WS-010 | Custom website delivery must include a defined update and deployment process | Approved |

### Custom website security gate

Different URL paths on the same hostname are not separate browser
origins.

Before hosting customer-controlled HTML or JavaScript, the platform
must enforce an appropriate isolation strategy, such as a separate
origin or strictly reviewed markup and approved scripts under an
enforced Content Security Policy.

This requirement must be resolved before enabling custom scripts.

## 6. Approved technology decisions

| ID | Decision | Status |
|---|---|---|
| TC-001 | Next.js App Router and TypeScript | Approved |
| TC-002 | Supabase PostgreSQL | Approved |
| TC-003 | Supabase Auth | Approved |
| TC-004 | Supabase Storage | Approved |
| TC-005 | Vercel hosting | Approved |
| TC-006 | Private GitHub repository | Approved |
| TC-007 | VS Code, Node.js, npm and PowerShell for local development | Approved |
| TC-008 | Version-controlled SQL migrations | Approved |
| TC-009 | Dedicated project resources, isolated from GymDesk24 and MyMenu | Approved |
| TC-010 | Development/staging environment before production operations | Approved |
| TC-011 | Separate production Supabase environment before real customer data or production operations | Approved |

## 7. Approved security decisions

| ID | Decision | Status |
|---|---|---|
| SC-001 | Enable and test RLS on exposed database tables | Approved |
| SC-002 | Verify authorization server-side for every protected operation | Approved |
| SC-003 | Keep service-role credentials server-side only | Approved |
| SC-004 | Customers cannot promote themselves to administrator | Approved |
| SC-005 | Public pages must not expose private customer or payment data | Approved |
| SC-006 | Sensitive administrative actions must be auditable | Approved |
| SC-007 | Protect domain registration, DNS, backups and recovery | Approved |
| SC-008 | Test backup restoration rather than merely assuming backups work | Approved |
| SC-009 | Validate redirect destinations and prevent arbitrary redirects | Approved |
| SC-010 | Protect authentication and customer data against unauthorized access | Approved |

## 8. Implementation gates (not yet completed)

Approved requirements are not automatically implemented.

| ID | Requirement | Current status |
|---|---|---|
| IG-001 | Dedicated development Supabase project | Not confirmed |
| IG-002 | Dedicated production Supabase project | Not created/confirmed |
| IG-003 | Database schema and migrations | Not implemented |
| IG-004 | RLS policies and security tests | Not implemented |
| IG-005 | Authentication and approval workflow | Not implemented |
| IG-006 | Secure QR generator and batch manifest | Not implemented |
| IG-007 | Public QR resolver | Not implemented |
| IG-008 | Sales and inventory administration | Not implemented |
| IG-009 | Pro business experience | Not implemented |
| IG-010 | Custom website security isolation | Not implemented |
| IG-011 | Backup restoration and recovery test | Not tested |
| IG-012 | Production deployment | Not started |

## 9. Change approval process

When a new requirement or proposed change arises:

1. Identify the affected decision.
2. Explain why a change is needed.
3. Describe business, technical, security and cost implications.
4. Identify dependencies and affected documents.
5. Obtain explicit approval for material business or irreversible changes.
6. Update the master blueprint when the approved baseline changes.
7. Update relevant supporting documents.
8. Add the decision to this log.
9. Implement and test the approved change.
10. Record actual implementation status.

Never change an approved decision silently.

## 10. New decision record template

### Decision ID: [Unique ID]

- Date:
- Category:
- Decision:
- Reason:
- Alternatives considered:
- Business impact:
- Technical impact:
- Security impact:
- Approval status:
- Implementation status:
- Related documents:

## 11. Project baseline

**Current baseline:** Version 1.0

**Documentation status:** In progress

**Software implementation:** Not started

**Production deployment:** Not started

---

**Reference:** `docs/00-master-blueprint.md`
