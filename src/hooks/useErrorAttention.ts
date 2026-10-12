// -- React Imports --
import { useSyncExternalStore } from 'react'

// -- Util Imports --
import { getErrorAttention, subscribeToErrorAttention } from '../lib/errors'

// -- Type Imports --
import type { ErrorAttentionSnapshot } from '../lib/errors'

/** The failures not yet seen in the error log, and whether the log window is open. */
export function useErrorAttention(): ErrorAttentionSnapshot {
   return useSyncExternalStore(subscribeToErrorAttention, getErrorAttention)
}
