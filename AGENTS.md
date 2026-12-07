<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

Project Development Rules

- Follow the approved project blueprint and the latest decisions documented in "docs/".
- Treat the actual source code, database schema, migrations, and environment configuration as the implementation source of truth.
- Use Next.js App Router, TypeScript, and Supabase. Keep the application portable across standard Next.js hosting providers.
- Read the relevant installed Next.js documentation before implementing or changing framework-specific functionality.
- Keep secrets and service-role credentials server-side. Never expose them through client components or public environment variables.
- Enforce authorization on the server and database security through appropriate Supabase RLS policies.
- Keep public QR resolver responses restricted to the minimum information required.
- Prefer simple, maintainable implementations. Do not introduce unnecessary dependencies, services, abstractions, or features.
- Do not change approved business rules, pricing, database architecture, production configuration, or deployment settings without discussing the impact first.
- Do not claim that code, migrations, tests, or deployments have been executed unless their results have been verified.
- Before completing a task, report what changed, what was tested, and any remaining limitations.