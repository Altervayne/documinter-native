/**
 * binderRegistry.ts, the native known-Binders list + active pointer, persisted in localStorage.
 *
 * This is app furniture, not document data: the folders the user has opened before, the name each one
 * shows, its last document count, plus which one is active. It pairs with Rust's persisted-scope (which
 * re-grants the OS-level folder access on its own), so this side only needs to remember the paths. Document
 * data NEVER lives here. An entry is keyed by its path: a folder moved outside the app keeps its entry until
 * it is located again.
 *
 * The pure transforms take a registry and return a new one, touching no globals, so they are unit-testable
 * without a DOM. The read / write wrappers are the only localStorage-bound part, kept deliberately thin
 * (JSON + try/catch).
 */

// #####################
// # TYPES & CONSTANTS #
// #####################

/** One remembered Binder: its absolute root path, a display name, and when it was last opened. The name is
 *  the Binder's own, renamed freely; the folder keeps its name on disk. */
export interface KnownBinder {
   path:           string
   name:           string
   lastOpenedAt:   string
   /** How many documents the Binder held when last counted, while it was open. Absent until the first count. */
   documentCount?: number
}

/** The whole registry: which Binder is active (absolute path, null when none) plus the known list,
 *  ordered most-recently-opened first. */
export interface BinderRegistry {
   activePath: string | null
   known:      KnownBinder[]
}

const STORAGE_KEY = 'documinter-native-binders'

const EMPTY_REGISTRY: BinderRegistry = { activePath: null, known: [] }

// ###########
// # HELPERS #
// ###########

/** The display name for a Binder path: its last path segment (handles both separators, trims a
 *  trailing slash first). Falls back to the raw path when there is no segment to take. */
export function binderNameFromPath(path: string): string {
   const trimmed = path.replace(/[/\\]+$/, '')
   const segment = trimmed.slice(Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')) + 1)
   return segment === '' ? path : segment
}

/** True when value has the shape of a KnownBinder (defensive parse guard). */
function isKnownBinder(value: unknown): value is KnownBinder {
   if (typeof value !== 'object' || value === null) return false
   const candidate = value as Record<string, unknown>
   return (
      typeof candidate.path === 'string' &&
      typeof candidate.name === 'string' &&
      typeof candidate.lastOpenedAt === 'string'
   )
}

/** A stored entry with a document count that is not a count read as never counted. Other fields are kept. */
function normalizeKnownBinder(entry: KnownBinder): KnownBinder {
   const count = entry.documentCount
   if (count === undefined || (Number.isInteger(count) && count >= 0)) return entry
   const { documentCount: _invalid, ...rest } = entry
   return rest
}

// #####################
// # PURE TRANSFORMS   #
// #####################

/**
 * Upsert a Binder by path: bump its lastOpenedAt, move it to the front (most-recent-first), and set
 * it active. A supplied name wins; otherwise the existing entry's name is kept, else one is derived
 * from the path's last segment. Every other field of the existing entry is kept, including ones this
 * build does not know. Pure: returns a new registry, mutates nothing.
 */
export function rememberBinder(
   registry: BinderRegistry, entry: { path: string; name?: string },
): BinderRegistry {
   const now      = new Date().toISOString()
   const existing = registry.known.find(binder => binder.path === entry.path)
   const name     = entry.name ?? existing?.name ?? binderNameFromPath(entry.path)
   const updated: KnownBinder = { ...existing, path: entry.path, name, lastOpenedAt: now }
   const rest = registry.known.filter(binder => binder.path !== entry.path)
   return { activePath: entry.path, known: [updated, ...rest] }
}

/** Set the active pointer. Only paths already in the known list are accepted; an unknown path clears
 *  the pointer to null (the caller should rememberBinder first). Pure. */
export function setActivePath(registry: BinderRegistry, path: string | null): BinderRegistry {
   if (path === null) return { ...registry, activePath: null }
   const isKnown = registry.known.some(binder => binder.path === path)
   return { ...registry, activePath: isKnown ? path : null }
}

/** Drop a Binder from the known list. If it was the active one, the pointer clears to null. Pure. */
export function forgetBinder(registry: BinderRegistry, path: string): BinderRegistry {
   return {
      activePath: registry.activePath === path ? null : registry.activePath,
      known:      registry.known.filter(binder => binder.path !== path),
   }
}

/** Give a Binder a new display name, trimmed. An empty name or an unknown path changes nothing. Pure. */
export function renameKnownBinder(registry: BinderRegistry, path: string, name: string): BinderRegistry {
   const trimmed = name.trim()
   if (trimmed === '' || !registry.known.some(binder => binder.path === path)) return registry
   return { ...registry, known: registry.known.map(binder => binder.path === path ? { ...binder, name: trimmed } : binder) }
}

/**
 * Point a Binder's entry at the folder's new path, keeping its place, name, count and every other field. When
 * the new path is already a known Binder, that entry stays and the stale one is dropped, so a folder is never
 * listed twice. The active pointer follows the move. Pure.
 */
export function relocateKnownBinder(registry: BinderRegistry, fromPath: string, toPath: string): BinderRegistry {
   if (fromPath === toPath || !registry.known.some(binder => binder.path === fromPath)) return registry
   const activePath = registry.activePath === fromPath ? toPath : registry.activePath
   if (registry.known.some(binder => binder.path === toPath)) {
      return { activePath, known: registry.known.filter(binder => binder.path !== fromPath) }
   }
   return { activePath, known: registry.known.map(binder => binder.path === fromPath ? { ...binder, path: toPath } : binder) }
}

/** Keep the document count of a Binder. The same count, or an unknown path, returns the registry unchanged. Pure. */
export function recordDocumentCount(registry: BinderRegistry, path: string, count: number): BinderRegistry {
   const entry = registry.known.find(binder => binder.path === path)
   if (entry === undefined || entry.documentCount === count) return registry
   return { ...registry, known: registry.known.map(binder => binder === entry ? { ...binder, documentCount: count } : binder) }
}

// #####################
// # LOCALSTORAGE I/O  #
// #####################

/** Read the registry from localStorage. Returns the empty default when absent, malformed, or storage
 *  is unavailable. Corrupt entries in the known list are dropped, never fatal. */
export function readBinderRegistry(): BinderRegistry {
   try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return { activePath: null, known: [] }
      const parsed = JSON.parse(raw) as Partial<BinderRegistry>
      const known = Array.isArray(parsed.known) ? parsed.known.filter(isKnownBinder).map(normalizeKnownBinder) : []
      const activePath = typeof parsed.activePath === 'string' ? parsed.activePath : null
      return { activePath, known }
   } catch {
      // Unreadable storage starts with no known Binder.
      return { activePath: null, known: [] }
   }
}

/** Persist the registry to localStorage. Swallows storage errors (private mode / quota), so a failed
 *  write never breaks a Binder flow. */
export function writeBinderRegistry(registry: BinderRegistry): void {
   try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(registry))
   } catch {
      // Storage unavailable; the in-memory registry still drives the current session.
   }
}

export { EMPTY_REGISTRY }
