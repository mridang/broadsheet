<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

## Tailwind

Tailwind 4 no longer gives `<button>` the pointer cursor, so the base layer of the app's stylesheet carries one rule that does (buttons, `summary`, `select`, `[role='button']` and button-like inputs, never disabled ones). Keep it, and keep it identical across the apps. Do not add `cursor-pointer` to individual buttons to work around its absence, and do not restyle a link or a button to fake the other: use `<a>` or `<Link>` when the click goes to a URL, and `<button>` when it acts on the current page.

## Shared files

Shared files are byte-identical with plumbline, chowdown, broadsheet, scenery and marshall wherever the app has them. A change to one goes to all, in the same week, and a lint fix in a shared file is made once and copied, never per repository. The shared set is the shell and the plumbing, not the pages: `src/lib` (every folder, copied from plumbline; the per-app parts below are excluded); `src/utils` except `site.ts`; `src/domain/http/problem.ts`, `src/lib/ui` (the interface primitives, copied from plumbline), `src/domain/site/views/ios-install.ts`, `src/domain/site/views/skip-link.tsx`, `src/domain/site/views/use-install-prompt.ts`; the shell files of `src/app` (`_metadata.ts`, `_security-txt.ts`, `manifest.ts`, `robots.ts`, `sitemap.ts`, `error.tsx`, `global-error.tsx`, `layout.tsx`, `not-found.tsx`, `.well-known/security.txt`, `csp/reports`, `health`); `src/domain/mcp/{env,request-limits,tool-definitions}.ts`; and their mirrors under `test/`. Plumbline's `AGENTS.md` lists the per-app files. Here they are `src/app/_brand.ts`, `src/utils/site.ts`, `src/lib/intl.ts`, `src/domain/**/app.ts`, the rest of `src/domain/mcp`, `src/domain/site/views/{app-shell,app-header,app-sidebar,logo,install-button,service-worker}.tsx`, `src/domain/site/views/look/{icons,card,dialog,page-header,skeleton,notice}.tsx`, `src/lib/cloudflare/images`, the pages, and the test fixtures `test/fixtures/{insecure-urls,ips}.json` with the tests that read them. Until they are aligned, these shared files stay as broadsheet has them because they depend on app content: `src/domain/site/views/service-worker.tsx` (push subscription), `src/app/error.tsx` (its brand, and its direct import of the bare page, since a client component cannot reach the site barrel), `src/lib/cloudflare/images/{index,proxy,service}.ts` (allowed hosts and widths are inlined, there is no `site.ts`), and the tests that need `package-directory` or the shared fixture helper (`test/app/icons.test.ts`, `test/lib/ui/base/layout.test.tsx`, `test/lib/core/db/{migrations,sqlite-d1,sqlite-db}.ts`, `test/lib/core/http/{client-address,edge-limits}.test.ts`).

## Domain layout

`src/domain` is being split into independent modules, workflows and one composition root, with no import cycles. Count cycles with `npx madge --circular --extensions ts,tsx --ts-config tsconfig.json src/domain`, leaving out `src/lib/web`, which is frozen.

```text
src/domain/
  modules/<word>/   model.ts, schema.ts, repository.ts, service.ts, ports.ts, index.ts
  workflows/        one file per action that changes state in two or more modules
  services.ts       the composition root: the only file that builds services
  views/<feature>/  React views, with a barrel that does not re-export other features
```

- A module imports only its own files, `@/lib` and `@/utils`. It never imports another module, a workflow or `@/app`. What it needs from another subject is a port in its own `ports.ts`, satisfied in `services.ts`.
- A module reads and writes only its own tables. An existing SQL join across modules moves unchanged into a documented read-model workflow, and an atomic `db.batch` that spans tables stays whole. Both are listed as exceptions in the pull request.
- A workflow takes module services as arguments, holds no state and no rules, and is imported only by `app/` and other workflows.
- Entry points reach services and workflows through `services()`. Nothing in the domain imports `@/app`.
- Code style: classes with constructor injection, `readonly` everywhere, no private methods, no mutable module state, files of 150 to 200 lines at most, and a documented barrel with an example for each module.
- Views are not part of a module. Modules and workflows never import a view. Files that this file lists as byte-identical across the sibling apps keep their paths and import no module or workflow, and `src/domain/mcp` stays where it is.

The lint rules in `eslint.config.mjs` enforce the import limits for each module in `src/domain/modules`. Add a module's name to them when you create it. Types and pure helpers that several modules share live in `src/domain/shared/` (`json.ts`, `members.ts`, `intl.ts`, `muted.ts`).

### Documented exceptions

- `src/domain/shared/` holds the types and pure helpers that more than one module needs (the small `json`, `members`, `intl` and `muted` helpers). It is a leaf: it imports only the schema and `@/lib`, and modules may import it. A shape lives in the `model.ts` of the module that owns its table. A row shape that another module must name, such as the article row, lives in `shared/rows.ts`, which is type-only.
- `src/domain/limits.ts` (the rate-limit store, imported by the shared `mcp/request-limits.ts`), `src/domain/worker-extras.ts` (the Worker adapter that `src/worker.ts` imports), `data.ts` and `services.ts` (the composition root) stay at the top of `src/domain`.
- `src/domain/workflows/read-models/*.ts` hold the SQL that joins the tables of more than one module: the `feeds`, `reading`, `outbound`, `stories`, `shares` and `notifications` areas. A join that filters, orders or pages on the other table cannot move into memory without changing results, so the queries are unchanged. They are the only workflow files that touch the schema, and a later step can replace them with copied data.
- Table owners that the code has settled on: `headings` owns `sections`, `recommendations` owns `feedRecommendations`, `notes` owns `briefings`, `issues` owns `issues`, `editions` owns `editions` and `editionIssues`, `subscriptions` owns `subscriptionSections`, `filters` owns `promptScores`, `articles` owns `clusters`, `usage` owns `aiUsage` and `answers` owns `answers`. A module that names a table it does not own goes through a port, or a read model if the read joins it.
- Atomic `db.batch` writes keep their batch whole inside the one class that owns them: `mergeSource`, `writeEdition`, `writeWindowClusters`, `retagSaves`, `markAllRead` and `savePromptScores`.
- `src/domain/data.ts` builds the module services and read models. `services.ts` re-exports it and adds the sign-in service. It is separate so account setup and the scrape can build the data services without importing the sign-in service, which would make a cycle.
- Views live in `src/domain/views/<feature>/` (feeds, stories, http), apart from the byte-identical shell files in `src/domain/site/views`, which keep their path. The route handlers moved to `src/app/_api`; the request and response shapes that the MCP endpoint and the domain also use stay in `src/domain/api`.
