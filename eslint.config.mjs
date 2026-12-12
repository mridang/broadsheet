import { fileURLToPath } from 'node:url';
import { includeIgnoreFile } from '@eslint/compat';
import mridangPlugin from '@mridang/eslint-defaults';
import drizzle from 'eslint-plugin-drizzle';

export default [
  includeIgnoreFile(fileURLToPath(new URL('.gitignore', import.meta.url))),
  {
    ignores: [
      'worker-configuration.d.ts',
      'migrations/**',
      // JSONC config — comments/trailing commas trip the strict JSON
      // language the eslint-defaults preset registers for it.
      'wrangler.jsonc',
      // src/worker.ts is the wrangler entry. It imports from
      // `.open-next/worker.js` (generated post-build) and is excluded
      // from tsconfig — type-aware lint can't parse it.
      'src/worker.ts',
    ],
  },
  ...mridangPlugin.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,jsx,mjs,cjs}'],
    languageOptions: {
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    settings: {
      // `cloudflare:workers` is a Workers runtime built-in (like Node's
      // `node:` modules) — an ambient module with no file to resolve to.
      // Whitelist it globally so `import/no-unresolved` stays active for
      // everything else.
      'import/core-modules': ['cloudflare:workers'],
    },
  },
  {
    // Tailwind v4 drives styling through at-rules (@theme, @apply,
    // @custom-variant, …) that the css plugin's at-rule validator doesn't
    // know about. Tailwind owns this syntax, so disable just that check
    // for CSS while keeping the rest of the css ruleset active.
    // Next.js font loaders inject custom properties (e.g. --font-geist-sans,
    // --font-geist-mono) at runtime that the property validator can't see,
    // so disable no-invalid-properties for the same reason.
    files: ['**/*.css'],
    rules: {
      'css/no-invalid-at-rules': 'off',
      'css/no-invalid-properties': 'off',
    },
  },
  {
    // Drizzle safety net: a bare .delete()/.update() on the db wipes or
    // rewrites the whole table. Require a .where() on every one. Our
    // drizzle instance is reached as `this.db` in the repositories.
    files: ['src/**/*.ts'],
    plugins: { drizzle },
    rules: {
      'drizzle/enforce-delete-with-where': [
        'error',
        { drizzleObjectName: ['db'] },
      ],
      'drizzle/enforce-update-with-where': [
        'error',
        { drizzleObjectName: ['db'] },
      ],
    },
  },
  {
    // TypeScript checks unresolved identifiers better than eslint's
    // core no-undef, and the latter doesn't see Cloudflare Workers
    // ambient globals (D1Database, Fetcher, CloudflareEnv).
    files: ['**/*.ts', '**/*.tsx', '**/*.mts'],
    rules: {
      'no-undef': 'off',
      // The next/* plugin shipped via mridang's config doesn't load
      // here. Disable the unresolved rule definition rather than wire
      // the plugin since the underlying check is already covered by
      // next-config-typescript's compiler-level rules.
      '@next/next/no-img-element': 'off',
    },
  },
  {
    // Large modules kept whole: src/domain/shapes.ts and the read models await a split; the tests mirror a large source or hold large spec data.
    files: [
      'src/domain/shapes.ts',
      'src/domain/workflows/read-models/*.ts',
      'test/domain/db/oauth.test.ts',
      'test/domain/shapes.test.ts',
      'test/openapi.test.ts',
    ],
    rules: { 'sonarjs/max-lines': 'off' },
  },
  {
    // The interface primitives (lib/ui) are copied byte for byte from plumbline,
    // so they reach nothing of this app: no domain, page or component. They
    // import only lib/core, utils and their own folder.
    files: ['src/lib/**/*.ts', 'src/lib/**/*.tsx'],
    rules: {
      'import/no-restricted-paths': [
        'error',
        {
          basePath: import.meta.dirname,
          zones: [
            {
              target: './src/lib/ui',
              from: './src/lib',
              except: ['./ui'],
              message:
                'lib/ui imports only itself and utils, never another library or the app.',
            },
            {
              target: './src/lib/ui',
              from: ['./src/domain', './src/app'],
              message:
                'lib/ui must not import the app, its domain or its views.',
            },
          ],
        },
      ],
    },
  },
  {
    // A module imports only its own files; nothing in a module reaches the app.
    files: ['src/domain/modules/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/app', '@/app/**'],
              message: 'The domain never imports the app.',
            },
            {
              group: ['@/domain/workflows', '@/domain/workflows/**'],
              message: 'A module never imports a workflow.',
            },
            {
              group: ['../*', '../**'],
              message: 'A module imports its own files by their full path.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/preferences/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/preferences',
                '!@/domain/modules/preferences/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/identity/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/identity',
                '!@/domain/modules/identity/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/sources/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/sources',
                '!@/domain/modules/sources/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/subscriptions/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/subscriptions',
                '!@/domain/modules/subscriptions/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/articles/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/articles',
                '!@/domain/modules/articles/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/reading/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/reading',
                '!@/domain/modules/reading/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/filters/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/filters',
                '!@/domain/modules/filters/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/editions/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/editions',
                '!@/domain/modules/editions/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/assistant/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/assistant',
                '!@/domain/modules/assistant/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/tokens/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/tokens',
                '!@/domain/modules/tokens/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/notifications/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/notifications',
                '!@/domain/modules/notifications/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/atom/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/atom',
                '!@/domain/modules/atom/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/topics/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/topics',
                '!@/domain/modules/topics/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/titles/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/titles',
                '!@/domain/modules/titles/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/discover/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/discover',
                '!@/domain/modules/discover/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/podcasts/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/podcasts',
                '!@/domain/modules/podcasts/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/brand/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/brand',
                '!@/domain/modules/brand/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/health/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/health',
                '!@/domain/modules/health/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/rules/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/rules',
                '!@/domain/modules/rules/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/player/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/player',
                '!@/domain/modules/player/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/shares/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/shares',
                '!@/domain/modules/shares/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/trending/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/trending',
                '!@/domain/modules/trending/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/diversity/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/diversity',
                '!@/domain/modules/diversity/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/modules/websub/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/app',
                '@/app/**',
                '@/domain/workflows',
                '@/domain/workflows/**',
                '../*',
                '../**',
              ],
              message: 'A module imports only its own files.',
            },
            {
              group: [
                '@/domain/modules/*',
                '!@/domain/modules/websub',
                '!@/domain/modules/websub/**',
              ],
              message: 'A module never imports another module.',
            },
          ],
        },
      ],
    },
  },
  {
    // Behaviour lives in classes: modules and workflows export classes, types and constants, never free functions.
    files: ['src/domain/modules/**/*.ts', 'src/domain/workflows/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ExportNamedDeclaration > FunctionDeclaration',
          message: 'Export a class, not a free function.',
        },
        {
          selector:
            'ExportNamedDeclaration > VariableDeclaration > VariableDeclarator[init.type=/^(ArrowFunctionExpression|FunctionExpression)$/]',
          message: 'Export a class, not a function expression.',
        },
        {
          selector: 'ExportDefaultDeclaration > FunctionDeclaration',
          message: 'Export a class, not a free function.',
        },
      ],
    },
  },
];
