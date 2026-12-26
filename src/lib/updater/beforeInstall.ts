/*
 * What has to happen before an update ends the app. App hands it in while a Binder is open; without one there is no
 * work to save.
 */

export interface BeforeInstall {
   /** Null once nothing would be lost, else why the update has to wait, in the writer's language. */
   prepare: () => Promise<string | null>
   /** The app goes on after all. */
   abandon: () => void
}

let current: BeforeInstall | null = null

/** Returns the way to take it back. */
export function registerBeforeInstall(step: BeforeInstall): () => void {
   current = step
   return () => { if (current === step) current = null }
}

export function readBeforeInstall(): BeforeInstall | null {
   return current
}
