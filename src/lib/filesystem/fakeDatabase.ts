/*
 * The SQL plugin over Node's own SQLite, in memory, so the index's statements and its upgrade run for real in tests. One
 * database per key, kept across opens like a file. `isAvailable` is false on a Node built without it.
 */

interface SqliteStatement {
   run: (binds: Record<string, unknown>) => { changes: number | bigint }
   all: (binds: Record<string, unknown>) => unknown[]
}

export interface SqliteDatabase {
   exec:    (sql: string) => void
   prepare: (sql: string) => SqliteStatement
}

interface NodeProcess {
   getBuiltinModule?: (id: string) => { DatabaseSync: new (path: string) => SqliteDatabase } | undefined
}

const sqlite = (globalThis as { process?: NodeProcess }).process?.getBuiltinModule?.('node:sqlite')

export const isAvailable = sqlite !== undefined

const databases = new Map<string, SqliteDatabase>()

/** The database behind a key, made on first use. */
export function databaseAt(key: string): SqliteDatabase {
   const known = databases.get(key)
   if (known !== undefined) return known
   if (sqlite === undefined) throw new Error('node:sqlite is not available')
   const created = new sqlite.DatabaseSync(':memory:')
   databases.set(key, created)
   return created
}

export function resetDatabases(): void {
   databases.clear()
}

function named(binds: unknown[] = []): Record<string, unknown> {
   return Object.fromEntries(binds.map((value, index) => [`$${index + 1}`, value ?? null]))
}

export default class FakeDatabase {
   readonly path: string

   constructor(path: string) {
      this.path = path
   }

   static async load(path: string): Promise<FakeDatabase> {
      return new FakeDatabase(path)
   }

   async execute(sql: string, binds?: unknown[]): Promise<{ rowsAffected: number }> {
      return { rowsAffected: Number(databaseAt(this.path).prepare(sql).run(named(binds)).changes) }
   }

   async select<Rows>(sql: string, binds?: unknown[]): Promise<Rows> {
      return databaseAt(this.path).prepare(sql).all(named(binds)).map(row => ({ ...(row as object) })) as Rows
   }

   async close(): Promise<boolean> {
      return true
   }
}
