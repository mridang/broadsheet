import { DatabaseSync } from 'node:sqlite';
import { double } from '../double';
import type { SQLInputValue, StatementSync } from 'node:sqlite';

/**
 * Whether a value can be bound to a statement: null, a string, a number, a
 * bigint, or binary data. Anything else is refused before the statement runs.
 *
 * @param value - the value a caller passed to `bind`
 * @returns true when node:sqlite accepts the value as a bound parameter
 */
function isSQLInputValue(value: unknown): value is SQLInputValue {
  const primitives: readonly string[] = ['string', 'number', 'bigint'];
  return (
    value === null ||
    primitives.includes(typeof value) ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value)
  );
}

/** What a prepared statement answers, shaped like D1's `D1Result`. */
interface Result {
  readonly success: true;
  readonly results: readonly unknown[];
  readonly meta: { readonly changes: number };
}

/** A prepared statement of the shim, with the members of D1's `D1PreparedStatement` that the app uses. */
class Statement {
  constructor(
    private readonly conn: DatabaseSync,
    readonly sql: string,
    private readonly params: readonly SQLInputValue[] = [],
  ) {}

  /** The same statement with values bound to its placeholders. */
  bind(...params: readonly unknown[]): Statement {
    const values = params.map((value) => {
      if (!isSQLInputValue(value)) {
        throw new TypeError('a bound value is not a SQL input value');
      }
      return value;
    });
    return new Statement(this.conn, this.sql, values);
  }

  private prepared(arrays: boolean): StatementSync {
    const statement = this.conn.prepare(this.sql);
    statement.setReturnArrays(arrays);
    return statement;
  }

  /** Whether the statement produces rows (a query, or a write with RETURNING). */
  get reads(): boolean {
    return this.conn.prepare(this.sql).columns().length > 0;
  }

  async run(): Promise<Result> {
    if (this.reads) {
      const results = this.prepared(false).all(...this.params);
      return { success: true, results, meta: { changes: results.length } };
    }
    const outcome = this.conn.prepare(this.sql).run(...this.params);
    return {
      success: true,
      results: [],
      meta: { changes: Number(outcome.changes) },
    };
  }

  async all(): Promise<Result> {
    const results = this.prepared(false).all(...this.params);
    return { success: true, results, meta: { changes: 0 } };
  }

  async raw(): Promise<readonly unknown[]> {
    return this.prepared(true).all(...this.params);
  }

  async first(): Promise<Record<string, unknown> | null> {
    return this.prepared(false).get(...this.params) ?? null;
  }
}

/** What `sqliteD1` gives back: the binding and the database behind it. */
export interface SqliteD1 {
  readonly d1: D1Database;
  readonly raw: DatabaseSync;
}

/**
 * The same stand-in, over SQL statements the caller gives (a test's own schema),
 * with no dependency on the app's migration files.
 *
 * @param sql - the SQL to run, in order
 * @returns the binding and the database behind it
 */
export function d1Engine(...sql: readonly string[]): SqliteD1 {
  const raw = new DatabaseSync(':memory:');
  for (const statement of sql) {
    raw.exec(statement);
  }
  const d1 = {
    prepare: (query: string) => new Statement(raw, query),
    batch: async (statements: readonly Statement[]) => {
      raw.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) {
          results.push(
            await (statement.reads ? statement.all() : statement.run()),
          );
        }
        raw.exec('COMMIT');
        return results;
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { d1: double<D1Database>(d1), raw };
}

/** Work handed to `waitUntil` since the last {@link settleBackground}. */
const background: Promise<unknown>[] = [];

/** Wait for every piece of background work started so far (see `runInBackground`), then forget it. */
export async function settleBackground(): Promise<void> {
  await Promise.allSettled(background.splice(0));
}

/**
 * Make `d1` the database that `getCloudflareContext()` (and so `getDatabase()`)
 * finds, as it would be inside a Worker, and return a function that puts the
 * global back. `env` adds the other bindings and secrets a test needs
 * (`SESSION_SECRET`, `APP_URL`, …). Work handed to `waitUntil` is not awaited
 * by the code that started it; a test that needs it finished calls
 * {@link settleBackground}.
 */
export function installCloudflareContext(
  d1: D1Database,
  env: Readonly<Record<string, unknown>> = {},
): () => void {
  const key = Symbol.for('__cloudflare-context__');

  const previous: unknown = Object.getOwnPropertyDescriptor(
    globalThis,
    key,
  )?.value;
  Object.defineProperty(globalThis, key, {
    configurable: true,
    writable: true,
    value: {
      env: { ...env, DB: d1 },
      ctx: {
        waitUntil: (work: Promise<unknown>) => {
          background.push(work);
        },
      },
      cf: {},
    },
  });
  return () => {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: previous,
    });
  };
}
