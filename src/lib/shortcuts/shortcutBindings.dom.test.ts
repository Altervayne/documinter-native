// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { useAppShortcuts, type AppShortcutActions } from '../../hooks/useAppShortcuts'
import { LENGTH_UNITS } from '../lengthUnits'
import { tabStepOf } from '../typst/caretNavigation'
import { blockKeyActionOf, type BlockKeyAction } from '../blockSelection/keys'
import { canvasShortcutOf, isTextLinkKey, textMarkKeyOf, type CanvasShortcut } from '../typst/canvasShortcuts'
import { FIT_WIDTH, percentZoom, zoomShortcutOf, type ZoomCommand } from '../typst/canvasZoom'
import { guideNudgeDirection, guideNudgeStepMm } from '../typst/guideGesture'
import { isNodeDeleteKey } from '../typst/nodeDeleteKey'
import { PANE_SHORTCUT_KEYS, panesForKind } from '../workspacePanes'
import { shortcutById, type ShortcutChord, type ShortcutId } from './shortcutRegistry'
import type { DocumentKind } from '../../types'

// Each registry chord becomes a keydown on the layouts that can type it, and the handler that owns the key must
// accept it. The handlers keep their own matching rules (a letter by its character, then by its place on a layout
// without Latin letters; a digit by its place), so a changed key or a chord a layout cannot press fails here
// instead of drifting.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

// ####################
// # LAYOUT VARIANTS #
// ####################

interface Variant {
   layout: string
   key:    string
   code:   string
   shift?: true
   /** What the layout types with Shift held, when that is another character. */
   shiftedKey?: string
   /** The layout types the character with AltGr, which the browser reports as Ctrl and Alt together. */
   altGraph?: true
   /** The layout has no key for the chord with Shift held. */
   unshiftedOnly?: true
}

// Where a Cyrillic layout (JCUKEN) puts the letters the handlers read by place.
const CYRILLIC: Record<string, string> = { d: 'в', x: 'ч', c: 'с', v: 'м', r: 'к', p: 'з', b: 'и', i: 'ш' }

// The characters of the chords, as each layout types them. An unshifted AZERTY digit types a symbol or an accented
// letter, which is why digits are read by their place.
const CHAR_VARIANTS: Record<string, Variant[]> = {
   ',': [{ layout: 'qwerty', key: ',', code: 'Comma' }, { layout: 'azerty', key: ',', code: 'KeyM' }],
   ';': [
      { layout: 'qwerty', key: ';', code: 'Semicolon' },
      { layout: 'azerty', key: ';', code: 'Comma' },
      { layout: 'german', key: ';', code: 'Comma', shift: true },
      { layout: 'cyrillic', key: 'ж', code: 'Semicolon' },
   ],
   '=': [{ layout: 'qwerty', key: '=', code: 'Equal' }, { layout: 'azerty', key: '=', code: 'Equal' }],
   '+': [
      { layout: 'qwerty', key: '+', code: 'Equal', shift: true },
      { layout: 'azerty', key: '+', code: 'Equal', shift: true },
      { layout: 'german', key: '+', code: 'BracketRight' },
   ],
   '-': [
      { layout: 'qwerty', key: '-', code: 'Minus' },
      { layout: 'azerty', key: '-', code: 'Digit6' },
      { layout: 'german', key: '-', code: 'Slash' },
   ],
   '[': [
      { layout: 'qwerty', key: '[', code: 'BracketLeft', shiftedKey: '{' },
      { layout: 'azerty', key: '[', code: 'Digit5', altGraph: true, unshiftedOnly: true },
      { layout: 'german', key: '[', code: 'Digit8', altGraph: true, unshiftedOnly: true },
   ],
   ']': [
      { layout: 'qwerty', key: ']', code: 'BracketRight', shiftedKey: '}' },
      { layout: 'azerty', key: ']', code: 'Minus', altGraph: true, unshiftedOnly: true },
      { layout: 'german', key: ']', code: 'Digit9', altGraph: true, unshiftedOnly: true },
   ],
   '0': [
      { layout: 'qwerty', key: '0', code: 'Digit0' },
      { layout: 'azerty', key: 'à', code: 'Digit0' },
      { layout: 'azerty shifted', key: '0', code: 'Digit0', shift: true },
   ],
   '1': [
      { layout: 'qwerty', key: '1', code: 'Digit1' },
      { layout: 'azerty', key: '&', code: 'Digit1' },
      { layout: 'azerty shifted', key: '1', code: 'Digit1', shift: true },
   ],
}

const NAMED_KEYS: Record<string, string> = { Menu: 'ContextMenu' }

/** The keydowns that press `chord`, one per layout that can type it; none for a pointer chord, which no key matcher
 *  reads. `fallbackLetters` adds the Cyrillic layout for a letter the handler also reads by its place. */
function keydownsOf(chord: ShortcutChord, options: { fallbackLetters?: boolean } = {}): { layout: string; init: KeyboardEventInit }[] {
   const modifiers = { ctrlKey: chord.ctrl === true, altKey: chord.alt === true }
   const shifted = chord.shift === true
   const key = chord.key
   if (key.kind === 'letter') {
      const upper = key.letter.toUpperCase()
      const typed = shifted ? upper : key.letter
      // AZERTY has Z where QWERTY has W, the other letters of the chords sit in the same place.
      const variants = [
         { layout: 'qwerty', init: { ...modifiers, shiftKey: shifted, key: typed, code: `Key${upper}` } },
         { layout: 'azerty', init: { ...modifiers, shiftKey: shifted, key: typed, code: key.letter === 'z' ? 'KeyW' : `Key${upper}` } },
      ]
      if (options.fallbackLetters === true && CYRILLIC[key.letter] !== undefined) {
         variants.push({ layout: 'cyrillic', init: { ...modifiers, shiftKey: shifted, key: CYRILLIC[key.letter], code: `Key${upper}` } })
      }
      return variants
   }
   if (key.kind === 'char') {
      return CHAR_VARIANTS[key.char].filter(variant => !(shifted && variant.unshiftedOnly === true)).map(variant => ({
         layout: variant.layout,
         init: {
            ...modifiers,
            altKey:   modifiers.altKey || variant.altGraph === true,
            shiftKey: shifted || variant.shift === true,
            key:      shifted && variant.shiftedKey !== undefined ? variant.shiftedKey : variant.key,
            code:     variant.code,
         },
      }))
   }
   if (key.kind === 'click') return []
   const name = NAMED_KEYS[key.name] ?? key.name
   return [{ layout: 'any', init: { ...modifiers, shiftKey: shifted, key: name, code: name } }]
}

// ###############
// # APP KEYS    #
// ###############

let container: HTMLDivElement
let root: Root

function makeActions(overrides: Partial<AppShortcutActions> = {}): AppShortcutActions {
   return {
      hasDocument: true, mainMenuShown: false, kind: 'documint',
      togglePane: vi.fn(), undo: vi.fn(), redo: vi.fn(), save: vi.fn(), openExport: vi.fn(), newDocument: vi.fn(),
      toggleBinder: vi.fn(), toggleSettings: vi.fn(), openBinderSwitcher: vi.fn(), zoom: vi.fn(),
      toggleRulers: vi.fn(), toggleGuides: vi.fn(), takesDuplicateKey: true,
      ...overrides,
   }
}

function Harness({ value }: { value: AppShortcutActions }) {
   useAppShortcuts(value)
   return null
}

function mount(value: AppShortcutActions): AppShortcutActions {
   act(() => root.render(createElement(Harness, { value })))
   return value
}

function press(init: KeyboardEventInit): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
   act(() => { document.dispatchEvent(event) })
   return event
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

const ZOOM_OF: Partial<Record<ShortcutId, ZoomCommand>> = {
   zoomIn:       { kind: 'step', direction: 1 },
   zoomOut:      { kind: 'step', direction: -1 },
   zoomFitWidth: { kind: 'set', zoom: FIT_WIDTH },
   zoomActual:   { kind: 'set', zoom: percentZoom(100) },
}

// What each app key must call. The letters the hook reads by place as well (rulers, duplicate) also run on Cyrillic.
const APP_KEYS: { id: ShortcutId; fallbackLetters?: boolean; ran: (actions: AppShortcutActions) => void }[] = [
   { id: 'newDocument',       ran: actions => expect(actions.newDocument).toHaveBeenCalledOnce() },
   { id: 'settings',          ran: actions => expect(actions.toggleSettings).toHaveBeenCalledOnce() },
   { id: 'save',              ran: actions => expect(actions.save).toHaveBeenCalledOnce() },
   { id: 'export',            ran: actions => expect(actions.openExport).toHaveBeenCalledOnce() },
   { id: 'undo',              ran: actions => { expect(actions.undo).toHaveBeenCalledOnce(); expect(actions.redo).not.toHaveBeenCalled() } },
   { id: 'redo',              ran: actions => { expect(actions.redo).toHaveBeenCalledOnce(); expect(actions.undo).not.toHaveBeenCalled() } },
   { id: 'toggleWysiwyg',     ran: actions => expect(actions.togglePane).toHaveBeenCalledWith('wysiwyg') },
   { id: 'toggleMarkdown',    ran: actions => expect(actions.togglePane).toHaveBeenCalledWith('markdown') },
   { id: 'toggleTypstCanvas', ran: actions => expect(actions.togglePane).toHaveBeenCalledWith('typst-canvas') },
   { id: 'openBinder',        ran: actions => expect(actions.toggleBinder).toHaveBeenCalledOnce() },
   { id: 'switchBinder',      ran: actions => expect(actions.openBinderSwitcher).toHaveBeenCalledOnce() },
   { id: 'rulers',            fallbackLetters: true, ran: actions => expect(actions.toggleRulers).toHaveBeenCalledOnce() },
   { id: 'guides',            ran: actions => expect(actions.toggleGuides).toHaveBeenCalledOnce() },
   ...Object.entries(ZOOM_OF).map(([id, command]) => ({
      id: id as ShortcutId,
      ran: (actions: AppShortcutActions) => expect(actions.zoom).toHaveBeenCalledWith(command),
   })),
]

describe('the app keys', () => {
   for (const { id, fallbackLetters, ran } of APP_KEYS) {
      it(`${id}: every binding is taken on every layout that can press it`, () => {
         for (const chord of shortcutById(id).bindings) {
            for (const { layout, init } of keydownsOf(chord, { fallbackLetters })) {
               const actions = mount(makeActions())
               const event = press(init)
               expect(event.defaultPrevented, `${id} ${layout} is taken`).toBe(true)
               ran(actions)
            }
         }
      })
   }

   it('duplicate: Ctrl+D is kept from the webview on a Typst page, by its letter or its place', () => {
      for (const chord of shortcutById('duplicate').bindings) {
         for (const { layout, init } of keydownsOf(chord, { fallbackLetters: true })) {
            mount(makeActions())
            expect(press(init).defaultPrevented, layout).toBe(true)
         }
      }
   })

   it('the pane toggles: each pane of each kind is toggled by the chord its menu prints', () => {
      for (const kind of ['documint', 'typst'] as DocumentKind[]) {
         for (const pane of panesForKind(kind)) {
            const actions = mount(makeActions({ kind }))
            press(keydownsOf(shortcutById(PANE_SHORTCUT_KEYS[pane]).bindings[0])[0].init)
            expect(actions.togglePane, `${kind} ${pane}`).toHaveBeenCalledWith(pane)
         }
      }
   })

   it('backToDocuments: Esc leaves the Main menu', () => {
      const leaveMainMenu = vi.fn()
      mount(makeActions({ mainMenuShown: true, leaveMainMenu }))
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape', code: 'Escape' })
      act(() => { document.body.dispatchEvent(event) })
      expect(leaveMainMenu).toHaveBeenCalledOnce()
   })
})

// ###############
// # CANVAS KEYS #
// ###############

const CANVAS_OF: Partial<Record<ShortcutId, CanvasShortcut>> = {
   nodeMenu: 'menu', editInWindow: 'edit', duplicate: 'duplicate', moveUp: 'moveUp', moveDown: 'moveDown',
   cut: 'cut', copy: 'copy', paste: 'paste',
   bringForward: 'bringForward', sendBackward: 'sendBackward', bringToFront: 'bringToFront', sendToBack: 'sendToBack',
   penTool: 'pen',
}

describe('the Typst page keys', () => {
   let surface: HTMLDivElement

   beforeEach(() => {
      surface = document.createElement('div')
      surface.tabIndex = -1
      document.body.appendChild(surface)
   })

   function read(init: KeyboardEventInit): CanvasShortcut | null {
      let shortcut: CanvasShortcut | null = null
      const listener = (event: KeyboardEvent): void => { shortcut = canvasShortcutOf(event, surface) }
      document.addEventListener('keydown', listener)
      surface.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
      document.removeEventListener('keydown', listener)
      return shortcut
   }

   for (const [id, expected] of Object.entries(CANVAS_OF) as [ShortcutId, CanvasShortcut][]) {
      it(`${id}: every binding reads as ${expected} on every layout that can press it`, () => {
         for (const chord of shortcutById(id).bindings) {
            for (const { layout, init } of keydownsOf(chord, { fallbackLetters: true })) {
               expect(read(init), `${id} ${layout}`).toBe(expected)
            }
         }
      })
   }

   it('also reads the clipboard and duplicate letters with the Command key', () => {
      for (const id of ['duplicate', 'cut', 'copy', 'paste'] as const) {
         for (const { init } of keydownsOf(shortcutById(id).bindings[0], { fallbackLetters: true })) {
            expect(read({ ...init, ctrlKey: false, metaKey: true }), id).toBe(CANVAS_OF[id])
         }
      }
   })

   it('penTool: a plain letter, so no modifier turns the chord into another shortcut', () => {
      const [chord] = shortcutById('penTool').bindings
      expect(chord).toEqual({ key: { kind: 'letter', letter: 'p' } })
      for (const { init } of keydownsOf(chord, { fallbackLetters: true })) {
         for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }]) {
            expect(read({ ...init, ...modifier })).toBeNull()
         }
      }
   })

   it('delete: the registered key removes the selected node', () => {
      for (const chord of shortcutById('delete').bindings) {
         const [{ init }] = keydownsOf(chord)
         let taken = false
         const listener = (event: KeyboardEvent): void => { taken = isNodeDeleteKey(event, surface) }
         document.addEventListener('keydown', listener)
         surface.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
         document.removeEventListener('keydown', listener)
         expect(taken).toBe(true)
      }
   })
})

// ##############
// # ZOOM KEYS  #
// ##############

describe('the text field keys', () => {
   const STEP_OF: Partial<Record<ShortcutId, 1 | -1>> = { nextField: 1, previousField: -1 }
   for (const [id, step] of Object.entries(STEP_OF) as [ShortcutId, 1 | -1][]) {
      it(`${id}: every binding walks the fields ${step === 1 ? 'forward' : 'back'}, and no canvas shortcut reads it`, () => {
         const surface = document.createElement('div')
         surface.tabIndex = -1
         document.body.appendChild(surface)
         for (const chord of shortcutById(id).bindings) {
            for (const { layout, init } of keydownsOf(chord)) {
               let walked: number | null = null
               let shortcut: CanvasShortcut | null = null
               const listener = (event: KeyboardEvent): void => {
                  walked = tabStepOf(event)
                  shortcut = canvasShortcutOf(event, surface)
               }
               document.addEventListener('keydown', listener)
               surface.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
               document.removeEventListener('keydown', listener)
               expect(walked, `${id} ${layout}`).toBe(step)
               expect(shortcut, `${id} ${layout}`).toBeNull()
            }
         }
      })
   }
})

describe('the text mark keys', () => {
   const MARK_OF: Partial<Record<ShortcutId, 'bold' | 'italic'>> = { bold: 'bold', italic: 'italic' }
   for (const [id, mark] of Object.entries(MARK_OF) as [ShortcutId, 'bold' | 'italic'][]) {
      it(`${id}: every binding toggles ${mark} on every layout that can press it, and AltGr toggles nothing`, () => {
         for (const chord of shortcutById(id).bindings) {
            for (const { layout, init } of keydownsOf(chord, { fallbackLetters: true })) {
               const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
               expect(textMarkKeyOf(event), `${id} ${layout}`).toBe(mark)
               const altGraph = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init, altKey: true })
               expect(textMarkKeyOf(altGraph), `${id} ${layout} AltGr`).toBeNull()
            }
         }
      })
   }
})

describe('the link key', () => {
   it('link: every binding opens the link editor on every layout that can press it, and AltGr and Shift open nothing', () => {
      for (const chord of shortcutById('link').bindings) {
         for (const { layout, init } of keydownsOf(chord, { fallbackLetters: true })) {
            const press = (extra: KeyboardEventInit): boolean => isTextLinkKey(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init, ...extra }))
            expect(press({}), `link ${layout}`).toBe(true)
            expect(press({ altKey: true }), `link ${layout} AltGr`).toBe(false)
            expect(press({ shiftKey: true }), `link ${layout} Shift`).toBe(false)
         }
      }
   })
})

describe('the Documint block keys', () => {
   const ACTION_OF: Partial<Record<ShortcutId, BlockKeyAction>> = {
      cut: 'cut', copy: 'copy', paste: 'paste', blockPrevious: 'previous', blockNext: 'next',
      blockEdit: 'edit', blockDelete: 'delete', blockSelectFromText: 'escape',
   }
   for (const [id, expected] of Object.entries(ACTION_OF) as [ShortcutId, BlockKeyAction][]) {
      it(`${id}: every binding reads as ${expected} on every layout that can press it`, () => {
         for (const chord of shortcutById(id).bindings) {
            for (const { layout, init } of keydownsOf(chord, { fallbackLetters: true })) {
               expect(blockKeyActionOf(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })), `${id} ${layout}`).toBe(expected)
            }
         }
      })
   }

   it('blockSelectGrip: a click presses no key, so no key matcher is asked to read it', () => {
      expect(keydownsOf(shortcutById('blockSelectGrip').bindings[0])).toEqual([])
   })
})

describe('the pointer chords', () => {
   it('pickStacked: Ctrl+click presses no key, so no key matcher is asked to read it', () => {
      const [chord] = shortcutById('pickStacked').bindings
      expect(chord).toEqual({ ctrl: true, key: { kind: 'click' } })
      expect(keydownsOf(chord)).toEqual([])
   })
})

describe('the zoom keys', () => {
   for (const [id, command] of Object.entries(ZOOM_OF) as [ShortcutId, ZoomCommand][]) {
      it(`${id}: every binding is a zoom ${command.kind} on every layout that can press it`, () => {
         for (const chord of shortcutById(id).bindings) {
            for (const { layout, init } of keydownsOf(chord)) {
               const keys = { key: init.key ?? '', code: init.code ?? '' }
               expect(zoomShortcutOf(keys), `${id} ${layout}`).toEqual(command)
            }
         }
      })
   }
})

// ##############
// # GUIDE KEYS #
// ##############

describe('the guide keys', () => {
   it('guideNudge: the arrows across the guide move it, the arrows along it do not', () => {
      expect(shortcutById('guideNudge').bindings[0].key).toEqual({ kind: 'named', name: 'Arrows' })
      expect([guideNudgeDirection('ArrowLeft', 'vertical'), guideNudgeDirection('ArrowRight', 'vertical')]).toEqual([-1, 1])
      expect([guideNudgeDirection('ArrowUp', 'horizontal'), guideNudgeDirection('ArrowDown', 'horizontal')]).toEqual([-1, 1])
      expect([guideNudgeDirection('ArrowUp', 'vertical'), guideNudgeDirection('ArrowDown', 'vertical')]).toEqual([null, null])
      expect([guideNudgeDirection('ArrowLeft', 'horizontal'), guideNudgeDirection('ArrowRight', 'horizontal')]).toEqual([null, null])
   })

   it('guideNudgeTen: Shift is ten ticks, in every unit', () => {
      expect(shortcutById('guideNudgeTen').bindings[0]).toMatchObject({ shift: true, key: { kind: 'named', name: 'Arrows' } })
      for (const unit of LENGTH_UNITS) {
         expect(guideNudgeStepMm(unit, 1, true), unit).toBeCloseTo(guideNudgeStepMm(unit, 1, false) * 10, 9)
      }
   })
})
