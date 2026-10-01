// -- React Imports --
import { useEffect, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'

// -- Lib Imports --
import { readStoredChoice, writeStoredChoice, type StoredChoice } from '../lib/panelSettings'

/** A panel choice kept across sessions: state read from its localStorage key on mount and written back on
 *  every change. `choice` is one of the module constants of lib/panelSettings, so it never changes identity. */
export function useStoredChoice<T>(choice: StoredChoice<T>): [T, Dispatch<SetStateAction<T>>] {
   const [value, setValue] = useState(() => readStoredChoice(choice))

   useEffect(() => {
      writeStoredChoice(choice, value)
   }, [choice, value])

   return [value, setValue]
}
