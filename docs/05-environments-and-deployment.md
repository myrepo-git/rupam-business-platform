
# Environments and Deployment
## Rupam Barman Business QR & Website Platform

**Document version:** 1.0  
**Last updated:** 7 December 2026 (IST)  
**Status:** Approved environment and deployment baseline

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

Use dedicated resources for:

- Local project directory.
- GitHub repository.
- Supabase project.
- Vercel project.
- Environment variables.
- Database migrations.
- Storage buckets.

Never reuse another product's production database, credentials or
deployment configuration.

## 4. Development environments

### 4.1 Local development

Purpose:

- Build features.
- Run the application locally.
- Test changes.
- Debug errors.
- Validate application behaviour.

Expected local URL:

`http://localhost:3000`

Local development must use the intended development Supabase project.

### 4.2 Development/staging Supabase

Purpose:

- Test database schema.
- Apply migrations.
- Test RLS policies.
- Test authentication.
- Test QR workflows.
- Test application integration.

Do not use real customer production data for development testing.

Use synthetic test records.

### 4.3 Production environment

Production is used only for actual customer-facing operations.

Requirements:

- Separate production Supabase project.
- Production Vercel configuration.
- Correct production environment variables.
- Verified domain and DNS.
- HTTPS.
- Appropriate backups and recovery.
- Tested deployment and rollback procedures.

Do not introduce real customer data into an unverified development
environment.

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

## 6. Environment separation

Maintain separate configuration for:

- Local development.
- Preview deployments.
- Production deployments.

Each environment must point to its intended Supabase project.

Never assume that a Vercel preview deployment automatically uses
safe staging credentials. Verify its environment variables.

Before changing environment variables:

1. Confirm the target environment.
2. Confirm the correct project URL.
3. Confirm the correct key.
4. Check that secrets are not exposed to client code.
5. Restart or redeploy as required.
6. Verify the application is connected to the intended environment.

### 6.1 Project and deployment verification

Before deployment, verify:

- Current terminal directory.
- Git repository root and remote.
- Linked Vercel project.
- Correct Vercel account/team.
- Deployment environment scope.
- Intended Supabase project.

Never assume that a deployment is connected to the correct project
without verification.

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
- Apply migrations to development first.
- Verify schema and policies after execution.
- Test both permitted and denied operations.
- Keep migration history under version control.

Never casually edit production tables through the Supabase dashboard.

A production schema change must use a reviewed migration and an
appropriate backup/recovery plan.

## 9. Vercel deployment workflow

### 9.1 Preview deployment

Use preview deployments to review application changes before release.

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

At the Version 1.0 documentation baseline:

| Item | Status |
|---|---|
| Local Next.js project | Created and previously verified |
| Private GitHub repository | Created and previously verified |
| Dedicated Supabase development project | Not confirmed |
| Dedicated Supabase production project | Not created/confirmed |
| Vercel project | Not confirmed |
| Preview deployment | Not confirmed |
| Production deployment | Not started |
| Production domain configuration | Not changed |
| Backup restoration test | Not completed |
| Production cost/limit review | Not completed |

Recheck all environment statuses before implementation.

## 17. Production launch gate

Production launch is not permitted until:

- Database migrations are reviewed and tested.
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
