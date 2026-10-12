// -- React Imports --
import { useSyncExternalStore } from 'react'

// -- Util Imports --
import { getErrorSnapshot, subscribeToErrors } from '../lib/errors'

// -- Type Imports --
import type { ErrorSnapshot } from '../lib/errors'

/** The error log as it stands: this session's entries and the earlier sessions', each newest first. */
export function useErrorLog(): ErrorSnapshot {
   return useSyncExternalStore(subscribeToErrors, getErrorSnapshot)
}
