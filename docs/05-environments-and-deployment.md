
# Environments and Deployment
## Rupam Barman Business QR & Website Platform

**Document version:** 1.1
**Last updated:** 8 December 2026 (IST)
**Status:** Approved environment architecture; implementation not verified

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
- Exactly one hosted Supabase project for production.
- Supabase CLI local stack for development and testing.
- Its own Vercel project when deployment is configured.
- Environment variables, migrations and Storage buckets.

The founder explicitly approved this arrangement on 8 December 2026 (IST).
Do not create a second hosted development or staging Supabase project unless
that decision is explicitly changed later.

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

### 4.2 Hosted production Supabase

There is exactly one hosted Supabase project. It is reserved for real
production operations and customer data.

Requirements:

- Production application configuration points to this hosted project.
- Do not use production customer records as test fixtures.
- Do not perform routine feature testing by creating, modifying or deleting
  production records.
- Do not treat the production project as a sandbox.
- Review and explicitly approve remote migrations, data corrections and
  destructive operations; establish an appropriate recovery plan first.

No second hosted development/staging Supabase project is part of the
approved architecture.

### 4.3 Preview deployments

A hosting-provider preview deployment may be used to review a build, but
it must not silently run data-mutating tests against production. Until a
separate safe preview-data arrangement is deliberately designed, use the
local Next.js and local Supabase stack for integration tests. Verify every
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

- Local development: local Next.js application and local Supabase stack.
- Preview deployment: only the deliberately configured, verified values
  for that preview; do not assume it is safe for data-mutating tests.
- Production deployment: the single hosted production Supabase project.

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
run data-mutating integration tests against the hosted production project;
run those tests locally against the local Supabase stack.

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
| Single hosted production Supabase project | Not confirmed created |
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
