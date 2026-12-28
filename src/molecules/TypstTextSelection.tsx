/*
 * The selection of text typed on the page: one layer for the whole canvas, drawn per line into each page it covers
 * at that page's pt->px scale (pageHosts.ts), from the shown compile's geometry, in the accent at a low alpha so the
 * text reads through it. A selection holding one chip is the chip's ring instead.
 */

// -- React Imports --
import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

// -- Hook Imports --
import { textCaretView, useTextCaretState, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'

// -- Type Imports --
import type { PageHostStore } from '../lib/typst/pageHosts'

// #########
// # TYPES #
// #########

interface TypstTextSelectionProps {
   store: TextCaretStore
   field: EditedField
   /** The drawn pages the selection can cover. */
   hosts: PageHostStore
}

// #############
// # CONSTANTS #
// #############

const SELECTION_CLASS = 'rounded-[1px] bg-(--paper-accent)/25'

const CHIP_RING_CLASS = 'rounded-[3px] bg-(--paper-data)/10 shadow-[0_0_0_1.5px_var(--paper-data)]'

// #############
// # COMPONENT #
// #############

export function TypstTextSelection({ store, field, hosts }: TypstTextSelectionProps) {
   const view = textCaretView(field, useTextCaretState(store))
   const pageHosts = useSyncExternalStore(hosts.subscribe, hosts.get, hosts.get)
   const pages = [...new Set(view.selection.map(rect => rect.page))]
   return pages.map(pageIndex => {
      const host = pageHosts.get(pageIndex)
      if (host === undefined) return null
      const { scale } = host
      const rects = view.selection.filter(rect => rect.page === pageIndex).map(rect => (
         <div
            key={`${rect.top}:${rect.x}`}
            aria-hidden="true"
            data-text-selection={view.isChip ? 'chip' : 'text'}
            className={`pointer-events-none absolute z-30 ${view.isChip ? CHIP_RING_CLASS : SELECTION_CLASS}`}
            style={{ left: rect.x * scale, top: rect.top * scale, width: rect.width * scale, height: rect.height * scale }}
         />
      ))
      return createPortal(rects, host.element, `selection:${pageIndex}`)
   })
}
