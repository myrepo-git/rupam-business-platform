Database Architecture and Security

Rupam Barman Business QR & Website Platform

Document version: 1.1
Status: Approved baseline
Last updated: 7 December 2026 (IST)

---

1. Purpose

This document defines the initial database architecture, logical relationships, authentication requirements and security rules.

The master blueprint ("00-master-blueprint.md") remains the primary source of truth. This document provides a focused technical reference.

No database schema or security policy should be considered implemented until it exists in the project, has been tested and its results verified.

2. Database technology

- Database: Supabase PostgreSQL
- Authentication: Supabase Auth
- File storage: Supabase Storage
- Application: Next.js App Router with TypeScript
- Database changes: Version-controlled SQL migrations

Use a dedicated Supabase project for this platform. Do not reuse GymDesk24 or MyMenu databases, credentials or configurations.

3. Initial logical tables

The initial database design contains these tables:

Table| Purpose
"profiles"| User role and account approval status
"business_profiles"| Smart QR Pro business information
"qr_codes"| Universal Basic and Pro QR inventory
"registration_requests"| Pro customer onboarding and approval
"orders"| Manual sales, payment and fulfilment records
"order_items"| Individual products and quantities within an order
"business_sites"| Custom website delivery and deployment tracking
"admin_audit_logs"| Important administrative actions and changes

Additional tables may be introduced only when justified by an identified requirement.

4. Table responsibilities

4.1 profiles

Stores application-level information associated with a Supabase Auth user.

Required logical fields:

- Auth user reference
- Role: customer or administrator
- Account status: pending, approved, rejected or suspended
- Created and updated timestamps

Rules:

- Never store user passwords in this table.
- Customers cannot change their own role.
- Customers cannot approve themselves.
- Role and approval changes require authorized administration.

4.2 business_profiles

Stores Smart QR Pro business information.

Logical fields include:

- Business name and description
- Logo and approved image references
- Business phone and WhatsApp number
- Address and Maps URL
- Google review URL
- Website and social links
- Associated owner user
- Business status and timestamps

Rules:

- Customers can edit only permitted fields belonging to their own business.
- Public pages expose only explicitly approved public information.
- Private account information and internal notes must never be exposed through public queries.

4.3 qr_codes

Stores every physical QR code, including Basic and Smart QR Pro.

Logical fields include:

- Internal record ID
- Unique random public QR ID
- Print batch reference
- Inventory status
- Assignment status
- Product mode: Basic or Pro, nullable while unassigned
- Optional business profile reference
- Related order and order-item references
- Approved Google review destination for Basic
- Relevant timestamps and audit actor references

The QR ID must be cryptographically random, non-sequential and contain at least 128 bits of entropy.

The QR code itself contains only the permanent platform URL:

"https://rupambarman.com/q/[id]"

Never store a Google review destination directly inside the printed QR code.

4.4 registration_requests

Tracks Pro customer registration and administrator decisions.

Logical fields include:

- Business name
- Requester name
- Necessary contact details
- Related order
- Request status
- Reviewing administrator
- Decision timestamp
- Internal notes

Rules:

- New requests remain pending.
- Requesters cannot set their own approval status.
- Requesters cannot assign themselves an administrator role.
- Approval and rejection decisions must be recorded.

4.5 orders

Stores manually recorded sales.

Logical fields include:

- Unique order reference
- Customer/business details
- Order and delivery dates
- Order totals
- Amount received
- Outstanding balance
- Payment status
- Fulfilment status
- Payment method and necessary reference
- Internal notes

Payment status:

- Pending
- Partial
- Paid
- Refunded
- Cancelled

Fulfilment status:

- Not started
- In progress
- Ready
- Delivered

This is an operational sales record, not a payment gateway or complete accounting system.

4.6 order_items

Stores individual products belonging to an order.

Logical fields:

- Order reference
- Product code and name snapshot
- Quantity
- Agreed unit price
- Line total

An order may contain multiple products.

Preserve the actual agreed price at the time of sale. Later catalogue price changes must not silently modify historical order records.

QR inventory may reference the relevant order item for stock reconciliation.

4.7 business_sites

Tracks custom website delivery.

Logical fields include:

- Business/contact reference
- Unique website slug
- Related order
- Website status
- Deployment reference where applicable
- Deployment and update dates

Website status:

- Planned
- In progress
- Testing
- Live
- Paused
- Retired

The database tracks website delivery. It does not need to store the complete website source code.

4.8 admin_audit_logs

Stores a limited record of important administrative actions.

Purpose:

Maintain accountability and traceability for sensitive operational changes without introducing a general activity-tracking system.

Logical fields:

- Unique record ID
- "actor_user_id": administrator who performed the action
- "action": action performed
- "entity_type": type of affected record
- "entity_id": identifier of the affected record
- "before_data": minimal relevant previous values, where applicable
- "after_data": minimal relevant updated values, where applicable
- "created_at": timestamp of the action

Actions to record:

- QR assignment and activation
- Google destination creation or modification
- QR pause, resume or retirement
- Pro account approval or rejection
- Important business or ownership assignment changes

Security rules:

- Audit records must be append-only.
- Authorized administrators may read audit records.
- Customers must never access or modify audit records.
- Ordinary users must not be able to insert, update or delete audit records.
- Do not record passwords, authentication tokens, service-role keys or unnecessary personal information.
- No general page-view tracking, click tracking or broad activity logging is required.

The audit table is an operational security record, not an analytics system.

5. Important database relationships

- A Pro business profile is associated with its approved owner.
- A Pro QR code references its intended business profile.
- A Basic QR code stores its approved Google review destination server-side.
- An order can contain multiple order items.
- A QR code can reference its related order and order item.
- A custom website references its related order and business.
- Website slugs must be unique.
- An administrative audit record identifies the administrator and the affected record.

Exact foreign keys, deletion behaviour, constraints and indexes must be specified in SQL migrations before implementation.

6. QR state integrity

Physical inventory and operational assignment must remain separate.

Inventory status

- "generated"
- "print_ready"
- "printed"
- "voided"

Assignment status

- "unassigned"
- "assigned"
- "active"
- "paused"
- "retired"

Product mode remains null while a QR is unassigned.

Enforce valid combinations using database constraints and server-authorized operations.

Examples:

- An unassigned QR cannot have an active product mode.
- Active Basic requires an approved Google review destination.
- Active Pro requires its intended business profile.
- Retired or voided QR codes cannot be casually reactivated.

7. Authentication and authorization

Supabase Auth will initially use email and password.

Registration does not automatically grant Pro dashboard access.

Required sequence:

1. Customer submits a registration request.
2. Request remains pending.
3. Administrator verifies the business representative and applicable order/payment condition.
4. Administrator approves or rejects the request.
5. Only an approved account with the correct role receives access.

Every protected server operation must verify authentication, account approval and authorization.

Hiding a button in the browser is not a security control.

8. Row Level Security (RLS)

Enable and test RLS on every exposed table.

Required security outcomes:

- Unauthenticated users cannot access private customer records.
- Pending users cannot access protected dashboard data.
- Customers cannot access another customer's private records.
- Customers cannot modify their own role or approval status.
- Only authorized administrators can approve customers or modify protected QR assignments.
- Customers cannot access or modify administrative audit records.
- Ordinary users cannot insert, update or delete administrative audit records.
- Public queries return only intentionally public business information.

Never assume that a table is secure merely because the application interface hides it.

RLS controls which rows can be accessed. It does not, by itself, guarantee that individual columns are hidden. Public access must therefore be designed with column-level exposure in mind.

9. Public QR resolver and data protection

The public QR resolver must never expose complete "qr_codes" database records.

RLS alone does not restrict which columns are returned from an accessible table.

Use a narrowly restricted server-side data-access layer or a carefully designed database function for public QR resolution.

Only the minimum fields required for resolution may be returned.

For example:

- QR existence and operational status
- Product mode
- Approved Google review destination for an active Basic QR
- Approved public business-page reference for an active Pro QR

Never expose:

- Internal inventory information
- Customer or owner information
- Order and payment information
- Administrative metadata
- Private registration information
- Internal notes
- Unnecessary database identifiers

Unknown, unassigned, paused, retired or voided QR IDs must produce safe responses. They must never become arbitrary redirects.

The public resolver must not accept a user-supplied destination override.

10. Application security

- Keep the Supabase service-role key on the server only.
- Never expose secret keys in client-side JavaScript.
- Enforce authorization on every protected server operation.
- Validate and normalize external URLs.
- Do not accept arbitrary public redirect destinations.
- Never server-fetch arbitrary URLs submitted by customers.
- Validate uploaded file types, sizes and content.
- Use safe storage paths and appropriate access policies.
- Use HTTPS and secure authentication sessions.
- Apply suitable abuse protection to registration and login.
- Record sensitive administrative actions in "admin_audit_logs".
- Collect only necessary customer information.

11. Public data protection

Public QR pages may display approved business information such as:

- Business name
- Description
- Approved images
- Phone and WhatsApp
- Address and Maps link
- Google review link
- Approved website and social links

Never expose:

- Customer email addresses unless explicitly intended and authorized
- Internal notes
- Payment information
- Private account identifiers
- Administrator metadata
- Private registration information

Only explicitly approved public fields should be returned to anonymous visitors.

12. Database migration rules

All schema changes must be version-controlled.

Before applying a migration:

1. Confirm the correct project and environment.
2. Review the complete SQL.
3. Understand whether it creates, modifies or deletes data.
4. Use the development/staging environment first.
5. Run the migration.
6. Verify the resulting schema and behaviour.
7. Record any approved changes in the decisions log.

Do not manually modify production schema without a reviewed, documented migration and an appropriate recovery plan.

13. Backup and recovery

- Maintain database backups appropriate to the selected plan.
- Back up Storage objects separately.
- Preserve migration history.
- Keep credentials secure.
- Test restoration into a non-production environment.
- Do not treat a backup as verified until restoration has succeeded.

14. Implementation status

At the Version 1.1 documentation baseline:

- Logical database design: Documented
- SQL migrations: Not implemented
- RLS policies: Not implemented
- Authentication configuration: Not implemented
- Administrative audit logging: Designed, not implemented
- Public QR resolver data-access restrictions: Designed, not implemented
- Security tests: Not implemented
- Backup restoration: Not tested

Update these statuses only after implementation and verification.

---

Reference: "docs/00-master-blueprint.md".