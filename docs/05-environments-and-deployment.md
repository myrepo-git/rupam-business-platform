
# Environments and Deployment
## Rupam Barman Business QR & Website Platform

**Document version:** 1.2
**Last updated:** 8 December 2026 (IST)
**Status:** One hosted Supabase project exists and contains the initial SQL implementation; its production/test role is not yet confirmed. Local Supabase CLI workflow is recommended but not yet confirmed.

---

## 1. Purpose

This document defines the project's development environments,
configuration management, deployment process and operational safeguards.

The master blueprint (`00-master-blueprint.md`) remains the primary
source of truth.

## 2. Technology stack

| Component | Technology |
|---|---|
| Application | Next.js App Router |
| Language | TypeScript |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| File storage | Supabase Storage |
| Hosting | Vercel |
| Source control | Private GitHub repository |
| Development tools | VS Code, Node.js, npm, PowerShell |

## 3. Project isolation

This platform must remain independent of GymDesk24 and MyMenu.

Use dedicated resources for this platform, separate from GymDesk24 and MyMenu:

- Local project directory.
- Private GitHub repository.
- Exactly one hosted Supabase project; no second hosted project is approved.
- Supabase CLI local stack is the recommended development/testing target, but founder confirmation and setup are pending.
- Its own Vercel project when deployment is configured.
- Environment variables, migrations and Storage buckets.

The founder explicitly approved using one hosted Supabase project and
not creating a second hosted development/staging project on
8 December 2026 (IST). The founder has not yet explicitly confirmed
adoption of the Supabase CLI local stack. Treat that as the recommended
approach, not an approved or configured environment decision.

Never reuse another product's production database, credentials or
deployment configuration.

## 4. Development environments

### 4.1 Local development and testing

Purpose:

- Build features and run the Next.js application locally.
- Run Supabase locally through the Supabase CLI and Docker.
- Develop and test database schema, migrations, constraints and indexes.
- Test RLS policies, authentication, Storage and application integration.
- Test QR workflows and other customer journeys.

Expected local application URL:

`http://localhost:3000`

Use synthetic test users, businesses, QR records and orders only. Local
test data must not be copied from real production customers. Local data
may be reset when appropriate because it is not production data.

**Current status:** the local Supabase CLI stack has not been confirmed
or configured. Do not claim that local integration testing is available
until the CLI/Docker setup is installed and verified.

### 4.2 Existing hosted Supabase project — role not yet confirmed

Exactly one hosted Supabase project exists. It contains the initial nine-table SQL implementation and the first administrator account. The founder has not yet explicitly designated this project as production or approved it as a development/test target. Treat it as a protected environment until that decision and a safe test arrangement are established.

Requirements:

- Do not assume this project is a sandbox or production-ready.
- Do not use real customer records as test fixtures.
- Do not run destructive tests, reset commands or unreviewed migrations against it.
- Do not create real customer operations until its intended role and recovery safeguards are confirmed.
- Review and explicitly approve remote migrations, data corrections and destructive operations.

No second hosted development/staging Supabase project is part of the approved architecture.

### 4.3 Preview deployments

A hosting-provider preview deployment may be used to review a build, but
it must not silently run data-mutating tests against production. Until a
safe test-data target is deliberately established, do not run data-mutating
integration tests against the existing hosted project. A local Supabase CLI
stack is the recommended option, but setup is not yet confirmed. Verify every
preview deployment's environment variables before using it.

Production authentication must have email verification and account
recovery configured and tested before launch.

## 5. Environment variables

Environment variables must be stored outside source control.

Local secrets belong in:

`.env.local`

A safe example template belongs in:

`.env.example`

The example file must contain placeholders only.

Never commit:

- Supabase service-role keys.
- Supabase secret keys.
- Database passwords.
- Authentication secrets.
- Private API keys.
- Personal credentials.

Public Supabase configuration may be exposed only where appropriate
and with correctly configured RLS and authorization.

The service-role key must remain server-side.

## 6. Environment configuration and target verification

Maintain configuration for:

- Local development: local Next.js application; local Supabase stack is recommended but not yet confirmed/configured.
- Preview deployment: only the deliberately configured, verified values
  for that preview; do not assume it is safe for data-mutating tests.
- Hosted deployment: use the existing hosted Supabase project only after its role is explicitly confirmed and the target configuration is approved.

Local and hosted Supabase URLs and keys are different. Never point local
feature development at production by accident.

Before changing environment variables:

1. Confirm the current terminal directory and Git repository.
2. Identify whether the target is local, preview or production.
3. Confirm the intended Supabase URL and project reference.
4. Confirm the corresponding key and its exposure level.
5. Check that secret keys are not exposed to client code.
6. Restart or redeploy as required.
7. Verify the application is connected to the intended environment.

### 6.1 Project and deployment verification

Before any remote database or deployment operation, verify:

- Current terminal directory and Git repository root/remote.
- Current Git branch and uncommitted changes.
- Linked Vercel project and correct account/team, if applicable.
- Deployment environment scope.
- Supabase CLI link and target project reference.
- Whether the command is local-only or remote.

Never assume a deployment or CLI command targets the correct project
without checking. Never run local reset/seed commands against hosted
production. Never run a production reset command.

## 7. Git and GitHub workflow

The private GitHub repository is the source-control record.

General workflow:

1. Make changes locally.
2. Inspect changed files.
3. Run lint and relevant tests.
4. Run a production build.
5. Review the Git diff.
6. Commit with a meaningful message.
7. Push to the intended branch.
8. Review the resulting deployment if configured.

Never commit:

- `.env.local`
- Secret files.
- Build output that is not intended for source control.
- Temporary customer data.
- Database dumps containing private information.

Do not force-push or rewrite shared history without an explicit
reason and approval.

## 8. Database migrations

All database schema changes must be recorded as SQL migrations.

Rules:

- Use ordered, descriptive migration filenames.
- Review SQL before execution.
- Apply migrations to the local Supabase stack first.
- Verify schema, constraints, indexes and policies locally.
- Test both permitted and denied operations using synthetic data.
- Review the migration diff and inspect destructive statements.
- Keep migration history under version control.
- Apply reviewed migrations to hosted production only after explicit
  founder approval and an appropriate backup/recovery check.

Never casually edit production tables through the Supabase dashboard.

A production schema change must use a reviewed migration tested locally,
explicit founder approval, and an appropriate backup/recovery plan. Verify
the Supabase CLI target before any remote migration command.

## 9. Vercel deployment workflow

### 9.1 Preview deployment

Use preview deployments to review application changes before release.
A preview deployment is not automatically a staging environment. Unless
a safe non-production data arrangement is explicitly configured, do not
run data-mutating integration tests against the existing hosted Supabase
project. The local Supabase CLI stack is the recommended test target, but
it must be installed and verified before relying on it.

Verify:

- Application loads.
- Correct environment variables are used.
- Database connection works.
- Authentication behaves correctly.
- Public routes behave correctly.
- No secrets are exposed.
- No unexpected runtime errors occur.

### 9.2 Production deployment

Production deployment requires:

- Successful build.
- Relevant tests passing.
- Security review.
- Environment verification.
- Database migration review.
- Explicit launch approval.

Do not change production domain or DNS settings without authorization.

## 10. Domain and DNS

The intended primary domain is:

`rupambarman.com`

The QR architecture depends on the domain and the resolver route.

Protect:

- Domain registrar account.
- Multi-factor authentication.
- Renewal and billing.
- DNS configuration.
- Domain recovery contacts.

Before changing DNS:

1. Verify the target deployment.
2. Review existing DNS records.
3. Identify possible impact on existing services.
4. Prepare a rollback plan.
5. Obtain explicit approval.

Do not overwrite unrelated domain records.

## 11. Deployment verification

After every important deployment, verify:

- Home page.
- Authentication routes.
- Public business pages.
- QR resolver.
- Expected 404 behaviour.
- Database connectivity.
- Environment separation.
- HTTPS.
- Logs and error reporting.

A successful Vercel deployment alone does not prove that every
application workflow is functioning correctly.

## 12. Backup and recovery

Maintain backups of:

- Database.
- Storage objects.
- Source code.
- Migration files.
- QR batch manifests.
- Important configuration records.

Database and Storage backups are separate responsibilities.

Requirements:

- Establish recurring database backups appropriate to the selected
  Supabase plan.
- Back up Storage objects separately, preserving file paths and
  associations.
- Securely preserve necessary environment configuration.
- Take appropriate backups before schema changes.
- Test restoration into a non-production environment.
- Maintain deployment rollback instructions.

Backups must be protected and stored independently where appropriate.

Maintain a recovery plan for:

- Accidental database changes.
- Failed deployments.
- Storage loss.
- Domain/DNS problems.
- Credential compromise.

A backup is not verified until restoration succeeds.

## 13. Rollback procedure

For a failed application deployment:

1. Identify the last known-good deployment.
2. Determine whether a database migration was involved.
3. Assess whether application rollback alone is safe.
4. Restore the previous deployment where appropriate.
5. Handle database rollback separately and cautiously.
6. Verify critical application routes.
7. Record the incident and corrective action.

Never assume that rolling back application code automatically
reverses database changes.

## 14. Security and access management

- Use strong unique passwords.
- Enable multi-factor authentication where available.
- Restrict access to project owners and authorized administrators.
- Keep credentials out of Git and documentation.
- Rotate compromised credentials immediately.
- Remove unnecessary access.
- Review access before production launch.

## 15. Cost and service-limit verification

Before production launch, review the selected Supabase and Vercel plans.

Evaluate:

- Database capacity.
- Storage limits.
- Data transfer limits.
- Function execution limits.
- Build and deployment limits.
- Backup availability and retention.
- Bandwidth and hosting costs.
- Applicable upgrade requirements.

Do not assume that free-tier limits will remain sufficient as
businesses, traffic and stored files increase.

Review actual usage periodically and before major growth.

## 16. Current environment status

Status recorded in this document on 8 December 2026 (IST). Re-verify
before executing commands; this table is not proof of current live state.

| Item | Last known status |
|---|---|
| Local Next.js project | Scaffold created; verify current local files before changes |
| Private GitHub repository | Created and previously verified; verify current remote/branch |
| Supabase CLI local stack | Not confirmed configured |
| Existing hosted Supabase project | Exists; nine-table SQL implementation and first admin reported; final role not confirmed |
| Second hosted development/staging Supabase project | Not part of the approved architecture |
| Vercel project | Not confirmed created |
| Preview deployment | Not confirmed |
| Production deployment | Not started |
| Production domain | Not purchased/verified |
| SQL migrations | Not implemented |
| Backup restoration test | Not completed |
| Production cost/limit review | Not completed |

## 17. Production launch gate

Production launch is not permitted until:

- Database migrations are reviewed and tested against local Supabase first.
- RLS and authorization are verified.
- Authentication is tested.
- Email verification and account recovery are tested.
- QR resolver security is verified.
- Customer data protection is verified.
- Backup restoration is tested.
- Database and Storage backup procedures are verified.
- Production environment variables are checked.
- Domain and DNS are verified.
- Supabase and Vercel plan limits have been reviewed.
- Storage, data transfer and backup capabilities have been evaluated.
- Critical end-to-end tests pass.
- Explicit launch approval is received.

---

**Reference:** `docs/00-master-blueprint.md`

**Version 1.2 — 8 December 2026 (IST):** Reconciles environment status with the reported hosted SQL installation, clarifies that the hosted project's final role remains unconfirmed, and distinguishes SQL Editor scripts from a version-controlled migration history.


## 18. Current environment status — 8 December 2026 (IST)

- One hosted Supabase project exists and has the initial nine-table SQL
  implementation plus the first administrator account.
- The founder has not reported configuring a Supabase CLI local stack.
- No second hosted development/staging Supabase project is approved.
- The current hosted project's intended role (production versus
  protected initial environment) must be clarified before real customer
  onboarding or destructive tests.
- SQL Editor execution does not establish a version-controlled migration
  history. Before further schema changes, decide how to baseline and
  version the already-installed schema without accidentally reapplying
  destructive scripts.
- Vercel deployment and production domain configuration are not verified.
