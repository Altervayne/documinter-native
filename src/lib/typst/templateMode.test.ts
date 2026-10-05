import { describe, it, expect } from 'vitest'

import {
   activeTemplate, canvasModeOf, clickSelection, doubleClickAction, isEmptyTemplate, isTemplateNode, leavesTemplateMode,
   masterOfNode, pagesUsing, showsEditorWindow, templateEntryOf, usedByText,
} from './templateMode'
import { placedCanvasTarget } from './placedCanvasTarget'
import { buildTypstFixture, sequentialIds } from './model/fixtures'
import { blankTypstDocument } from './model/blank'
import { removeMaster } from './model/masters'
import type { ClickRegion } from './compilePreview'
import type { PlacedLock, PlacedNode, TypstDocument } from './model/types'

/** The fixture's first template with a page item of each lock (a slot in the position-locked one), plus the flow. */
function templateDocument(): TypstDocument {
   const fixture = buildTypstFixture()
   const item = (id: string, lock: PlacedLock | null, withSlot = false): PlacedNode => ({
      kind: 'placed', id, align: 'top-left', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 },
      ...(lock === null ? {} : { lock }),
      body: withSlot
         ? [{ kind: 'block', id: `${id}-slot`, type: 'p', richText: [], slot: { label: 'Address', placeholder: '' } }]
         : [{ kind: 'block', id: `${id}-text`, type: 'p', richText: [{ text: id }] }],
   })
   return {
      ...fixture,
      masters: [{ ...fixture.masters[0], items: [item('locked', 'locked'), item('window', 'position', true), item('free', null)] }, fixture.masters[1]],
   }
}

const REGIONS: ClickRegion[] = ['locked', 'window', 'free', 'placed'].map((id, index) => ({ id, page: 0, x: 60, y: 60 + index * 80, width: 120, height: 40 }))

describe('template mode read off the model', () => {
   it('names a template only while it is there, and reads the canvas mode from it', () => {
      const document = buildTypstFixture()
      expect(activeTemplate(document, 'master-wide')).toBe('master-wide')
      expect(activeTemplate(document, null)).toBeNull()
      expect(activeTemplate(removeMaster(document, 'master-wide').document, 'master-wide')).toBeNull()
      expect(canvasModeOf('master-main')).toBe('template')
      expect(canvasModeOf(null)).toBe('content')
   })

   it('finds the template of a node and the list entry holding it, with the pages the list prints on', () => {
      const document = buildTypstFixture()
      expect(masterOfNode(document, 'header-text')).toBe('master-main')
      expect(masterOfNode(document, 'paragraph')).toBeNull()
      expect(isTemplateNode(document, 'folio-number')).toBe(true)
      expect(templateEntryOf(document, 'header-text')).toEqual({ masterId: 'master-main', region: 'header', showsOn: 'every', nodeId: 'header-grid' })
      expect(templateEntryOf(document, 'folio-number')).toEqual({ masterId: 'master-main', region: 'items', showsOn: 'following', nodeId: 'folio' })
      expect(templateEntryOf(document, 'wide-first-header')).toMatchObject({ showsOn: 'first', nodeId: 'wide-first-header' })
      expect(templateEntryOf(document, 'placed-text')).toBeNull()
   })

   it('leaves template mode when a node of the flow is selected, not a template node or nothing', () => {
      const document = buildTypstFixture()
      expect(leavesTemplateMode(document, 'paragraph')).toBe(true)
      expect(leavesTemplateMode(document, 'stamp-text')).toBe(false)
      expect(leavesTemplateMode(document, null)).toBe(false)
   })

   it('tells an empty template: a blank document has one, the fixture does not', () => {
      const blank = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('blank') })
      expect(isEmptyTemplate(blank, blank.masters[0].id)).toBe(true)
      expect(isEmptyTemplate(buildTypstFixture(), 'master-main')).toBe(false)
      expect(isEmptyTemplate(buildTypstFixture(), 'master-wide')).toBe(false)
   })

   it('says which pages use a template', () => {
      const pages = pagesUsing([{ id: 'a' }, { id: 'a' }, { id: 'b' }, { id: 'a' }], 'a')
      expect(pages).toEqual([0, 1, 3])
      const words = { page: 'Page {page}', pages: 'Pages {first}-{last}' }
      expect(usedByText(pages, words)).toBe('Pages 1-2, Page 4')
      expect(usedByText([0], words)).toBe('Page 1')
      expect(usedByText([0, 1, 2], words)).toBe('Pages 1-3')
      expect(usedByText([], words)).toBeNull()
   })
})

describe('each surface in each mode', () => {
   it('page clicks: content mode selects a page item whole and a slot to type in; template mode walks into an item', () => {
      const document = templateDocument()
      expect(clickSelection(document, 'locked-text', 'content', null)).toBe('locked')
      expect(clickSelection(document, 'window-slot', 'content', null)).toBe('window-slot')
      expect(clickSelection(document, 'header-text', 'content', null)).toBe('header-text')
      expect(clickSelection(document, 'placed-text', 'content', null)).toBe('placed')
      expect(clickSelection(document, 'placed-text', 'content', 'placed')).toBe('placed-text')
      expect(clickSelection(document, 'free-text', 'template', null)).toBe('free')
      expect(clickSelection(document, 'free-text', 'template', 'free')).toBe('free-text')
      expect(clickSelection(document, 'paragraph', 'template', null)).toBeNull()
   })

   it('page double-clicks: a template node opens template mode with its item (or slot) selected; else the editor', () => {
      const document = templateDocument()
      expect(doubleClickAction(document, 'locked-text', 'content')).toEqual({ kind: 'enterTemplate', masterId: 'master-main', selectId: 'locked' })
      expect(doubleClickAction(document, 'window-slot', 'content')).toEqual({ kind: 'enterTemplate', masterId: 'master-main', selectId: 'window-slot' })
      expect(doubleClickAction(document, 'header-text', 'content')).toEqual({ kind: 'enterTemplate', masterId: 'master-main', selectId: 'header-text' })
      expect(doubleClickAction(document, 'locked-text', 'template')).toEqual({ kind: 'edit', nodeId: 'locked-text' })
      expect(doubleClickAction(document, 'paragraph', 'content')).toEqual({ kind: 'edit', nodeId: 'paragraph' })
   })

   it('editor windows: none over header or footer text or a locked item outside template mode; a slot, a page item that allows typing and the flow keep theirs', () => {
      const document = templateDocument()
      expect(showsEditorWindow(document, 'header-text', 'content')).toBe(false)
      expect(showsEditorWindow(document, 'footer-text', 'content')).toBe(false)
      expect(showsEditorWindow(document, 'locked-text', 'content')).toBe(false)
      expect(showsEditorWindow(document, 'window-slot', 'content')).toBe(true)
      expect(showsEditorWindow(document, 'free-text', 'content')).toBe(true)
      expect(showsEditorWindow(document, 'paragraph', 'content')).toBe(true)
      expect(showsEditorWindow(document, 'footer-text', 'template')).toBe(true)
      expect(showsEditorWindow(document, 'paragraph', 'template')).toBe(false)
      expect(showsEditorWindow(document, 'inserted', 'content')).toBe(true)
   })

   it('frame handles: a locked page item has none outside template mode and all of them in it; a free one has them in both', () => {
      const document = templateDocument()
      const target = (id: string, mode: 'content' | 'template') => placedCanvasTarget(document, document, id, 0, REGIONS, mode)?.id ?? null
      expect(target('locked', 'content')).toBeNull()
      expect(target('window-slot', 'content')).toBeNull()
      expect(target('locked', 'template')).toBe('locked')
      expect(target('window-slot', 'template')).toBe('window')
      expect(target('free', 'content')).toBe('free')
      expect(target('free', 'template')).toBe('free')
      expect(target('placed', 'content')).toBe('placed')
      expect(target('placed', 'template')).toBeNull()
   })
})
