// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { ToastProvider, useToast } from '../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { useTypstNodeOperations, type NodeOperations } from './useTypstNodeOperations'
import type { Lang } from '../lib/i18n'
import type { BlockNode, NodeId, OperationResult, PlacedNode, TypstDocument } from '../lib/typst/model/types'

// Deleting a block its placed items are anchored to: they go with it, and a toast says how many.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

const probe: { operations: NodeOperations | null; toasts: string[]; document: TypstDocument | null } = { operations: null, toasts: [], document: null }

function paragraph(id: string): BlockNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }] }
}

function stamp(id: string): PlacedNode {
   return { kind: 'placed', id, dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [paragraph(`${id}-text`)] }
}

function invoice(stamps: number): TypstDocument {
   return {
      styles:  { base: 'plain' },
      masters: [{ id: 'master', name: 'M', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] }],
      flow:    [paragraph('intro'), ...Array.from({ length: stamps }, (_unused, index) => stamp(`stamp-${index}`)), paragraph('totals')],
      assets:  {},
   }
}

function record(result: OperationResult): readonly NodeId[] {
   probe.document = result.document
   return result.touched
}

function Probe({ nodeId }: { nodeId: NodeId }) {
   const operations = useTypstNodeOperations(nodeId)
   const { toasts } = useToast()
   useEffect(() => {
      probe.operations = operations
      probe.toasts = toasts.map(toast => toast.message)
   })
   return null
}

function render(document: TypstDocument, nodeId: NodeId, lang: Lang = 'en'): void {
   const editing = {
      document,
      commit: (_kind: string, operation: (current: TypstDocument) => OperationResult) => record(operation(document)),
      select: () => {},
   } as unknown as TypstEditing
   const tree = createElement(ToastProvider, { children: createElement(TypstEditingProvider, { value: editing, children: createElement(Probe, { nodeId }) }) })
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: tree })))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   probe.operations = null
   probe.toasts = []
   probe.document = null
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('deleting an anchor block', () => {
   it('takes its placed item with it and says so', () => {
      render(invoice(1), 'totals')
      act(() => probe.operations?.remove())
      expect(probe.document?.flow.map(node => node.id)).toEqual(['intro'])
      expect(probe.toasts).toEqual(['Deleted with 1 placed item anchored to it. Ctrl+Z brings both back.'])
   })

   it('counts several items, in French too', () => {
      render(invoice(2), 'totals', 'fr')
      act(() => probe.operations?.remove())
      expect(probe.toasts).toEqual(['Supprimé avec les 2 éléments placés qui y étaient ancrés. Ctrl+Z les ramène tous.'])
   })

   it('says nothing for a block no item is anchored to', () => {
      render(invoice(1), 'intro')
      act(() => probe.operations?.remove())
      expect(probe.document?.flow.map(node => node.id)).toEqual(['stamp-0', 'totals'])
      expect(probe.toasts).toEqual([])
   })
})
