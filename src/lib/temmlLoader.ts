/*
 * The one-time load of Temml, the LaTeX to MathML converter. The load settles either way: loaded, or failed with
 * its reason. A failed load must still wake every equation waiting on it, or each one would stay "loading"
 * forever, exports included.
 */

/** The subset of Temml's module surface the app relies on. */
export interface TemmlModule {
   renderToString(
      latex: string,
      options?: { displayMode?: boolean; throwOnError?: boolean },
   ): string
}

export interface TemmlLoader {
   /** Resolves once the load has settled, loaded or failed. Never rejects. */
   readonly settled: Promise<void>
   /** The loaded module, or null while loading and after a failed load. */
   module(): TemmlModule | null
   /** Why the load failed, or null. */
   failure(): string | null
   isSettled(): boolean
   /** Calls `callback` once the load settles (at once when it already has). Returns the unsubscribe. */
   onSettled(callback: () => void): () => void
}

/** Starts loading through `load` (the module or a value with a `default` export). `onFailure` hears a failed
 *  load once. */
export function createTemmlLoader(load: () => Promise<unknown>, onFailure: (error: unknown) => void): TemmlLoader {
   let loaded: TemmlModule | null = null
   let failure: string | null = null
   let isSettled = false
   const callbacks = new Set<() => void>()

   function settle(): void {
      isSettled = true
      callbacks.forEach(callback => callback())
      callbacks.clear()
   }

   const settled = load().then(
      module => {
         const candidate = module as { default?: TemmlModule } & Partial<TemmlModule>
         loaded = candidate.default ?? candidate as TemmlModule
         settle()
      },
      (error: unknown) => {
         failure = error instanceof Error ? error.message : String(error)
         onFailure(error)
         settle()
      },
   )

   return {
      settled,
      module: () => loaded,
      failure: () => failure,
      isSettled: () => isSettled,
      onSettled(callback) {
         if (isSettled) {
            callback()
            return () => {}
         }
         callbacks.add(callback)
         return () => { callbacks.delete(callback) }
      },
   }
}
