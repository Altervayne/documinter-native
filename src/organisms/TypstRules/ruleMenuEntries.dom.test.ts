// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { RuleBuilderProvider } from '../../contexts/RuleBuilderContext'
import { useRuleBuilder } from '../../contexts/ruleBuilder'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { useRuleActions } from '../../hooks/useRuleActions'
import { translations } from '../../lib/i18n'
import { buildPressFixture } from '../../lib/typst/model/fixtures'
import { ruleMenuEntries } from '../../lib/typst/rules/ruleMenuEntries'
import type { ContextMenuEntry, ContextMenuItem } from '../../molecules/ContextMenu'
import type { RuleWindowRequest } from '../../contexts/ruleBuilder'
import type { OperationResult, TypstDocument } from '../../lib/typst/model/types'
import type { RuleSubject } from '../../lib/typst/rules/ruleSubject'

// Show when and Hide when on a block that already shows when "payment" has a value (the fixture's "paid"
// callout): the current mode is checked, and either item opens the Rule window on the visibility.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const SUBJECT: RuleSubject = { kind: 'target', target: { kind: 'node', nodeId: 'paid' } }
const t = translations.en

let container: HTMLDivElement
let root: Root
const scene: { document: TypstDocument; entries: ContextMenuEntry[]; request: RuleWindowRequest | null } = { document: buildPressFixture(), entries: [], request: null }

function applyCommit(operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): string[] {
   const result = operation(scene.document)
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Probe() {
   const actions = useRuleActions()
   const builder = useRuleBuilder()
   const entries = ruleMenuEntries(t, SUBJECT, new DOMRect(), actions)
   const { request } = builder
   useEffect(() => {
      scene.entries = entries
      scene.request = request
   })
   return null
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const editing = {
      document,
      commit:    (_undoKind: string, operation: (current: TypstDocument) => OperationResult) => applyCommit(operation, setDocument),
      applyView: () => {},
      reveal:    () => {},
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(RuleBuilderProvider, { children: createElement(Probe) }) })
}

function item(label: string): ContextMenuItem {
   const found = scene.entries.find((entry): entry is ContextMenuItem => !('type' in entry) && entry.label === label)
   if (found === undefined) throw new Error(`no item ${label}`)
   return found
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   scene.document = buildPressFixture()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Harness) })))
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('rule menu on a visibility already set', () => {
   it('checks the current mode', () => {
      expect(item(t.typstShowWhenMenu).checked).toBe(true)
      expect(item(t.typstHideWhenMenu).checked).toBe(false)
   })

   it('opens the Rule window on the visibility for the mode it already has', () => {
      act(() => item(t.typstShowWhenMenu).onSelect())
      expect(scene.request?.part).toEqual({ kind: 'visibility' })
      expect(scene.request?.subject).toEqual(SUBJECT)
   })

   it('switches to the other mode and opens the Rule window on it', () => {
      act(() => item(t.typstHideWhenMenu).onSelect())
      expect(scene.request?.part).toEqual({ kind: 'visibility' })
      expect(item(t.typstHideWhenMenu).checked).toBe(true)
   })
})
