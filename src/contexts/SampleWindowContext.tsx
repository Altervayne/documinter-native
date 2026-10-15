/*
 * Which sample's Sample data window is open, for the active Typst document. The Data panel, the canvas
 * toolbar's sample menu and the window itself all open it through here; one window at a time, since it edits
 * one sample.
 */

/* eslint-disable react-refresh/only-export-components -- context + hook co-location is intentional */

// -- React Imports --
import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'

// -- Type Imports --
import type { JsonStep } from '../lib/typst/model/jsonText'
import type { SampleId } from '../lib/typst/model/types'

export interface SampleWindowRequest {
   sampleId:      SampleId
   /** Opens with the problem list unfolded (a sample just imported). */
   problemsOpen?: boolean
   /** Opens at a value, its first input focused: an item of an array, the one a copy taller than a page prints. */
   focus?:        readonly JsonStep[]
   /** Tells a request apart from an earlier one for the same sample. */
   serial:        number
}

export interface SampleWindowControl {
   request: SampleWindowRequest | null
   open:    (sampleId: SampleId, options?: { problemsOpen?: boolean; focus?: readonly JsonStep[] }) => void
   close:   () => void
}

const SampleWindowContext = createContext<SampleWindowControl | null>(null)

export function useSampleWindow(): SampleWindowControl {
   const value = useContext(SampleWindowContext)
   if (value === null) throw new Error('useSampleWindow is read outside a Typst document')
   return value
}

export function SampleWindowProvider({ children }: { children: ReactNode }) {
   const [request, setRequest] = useState<SampleWindowRequest | null>(null)
   const control: SampleWindowControl = {
      request,
      open:  (sampleId, options) => setRequest(current => ({ sampleId, problemsOpen: options?.problemsOpen, focus: options?.focus, serial: (current?.serial ?? 0) + 1 })),
      close: () => setRequest(null),
   }
   return <SampleWindowContext.Provider value={control}>{children}</SampleWindowContext.Provider>
}
