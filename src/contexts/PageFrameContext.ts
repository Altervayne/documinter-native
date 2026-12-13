/*
 * The page frame a page's chrome is drawn in (TypstPageFrame.tsx): its element, which the chrome measures against and
 * places its layers in.
 */

// -- React Imports --
import { createContext, useContext } from 'react'
import type { RefObject } from 'react'

// ###########
// # CONTEXT #
// ###########

export const PageFrameContext = createContext<RefObject<HTMLDivElement | null> | null>(null)

// ########
// # HOOK #
// ########

/** The element of the page frame the caller is drawn in, for the chrome of a page. */
export function usePageFrameRef(): RefObject<HTMLDivElement | null> {
   const frameRef = useContext(PageFrameContext)
   if (frameRef === null) throw new Error('usePageFrameRef is read outside a page frame')
   return frameRef
}
