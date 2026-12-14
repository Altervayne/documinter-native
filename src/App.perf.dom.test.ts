// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import App from './App'
import { ToastProvider } from './contexts/ToastContext'
import { BinderBackendProvider } from './contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls } from './contexts/NativeBinderContext'
import { mkSection } from './lib/document'
import { BINDER_TABS_KEY } from './lib/recovery/restoredTabs'
import { searchSettings } from './organisms/MainMenu/Settings/settingsIndex'
import { nextGiveWayLevel } from './lib/bandGiveWay'
import { scrollToReveal, tabMaxWidth } from './lib/tabStripLayout'
import { readJsonText } from './lib/typst/model/jsonText'
import { PNG_DATA_URL, PNG_KEY, buildTypstFixture } from './lib/typst/model/fixtures'
import { buildTreeInvoiceDocument, generatedInvoiceLines, invoiceSampleJson } from './lib/typst/pressGate/invoiceTreeDocument'
import type { BinderBackend } from './lib/binderBackend'
import type { LoadedDocument } from './lib/documentRecord'
import type { FlowNode, TypstDocument } from './lib/typst/model/types'

// The two moves the app shell added to every session, timed on a 12-tab session whose first tab is a large Typst
// document: switching tabs (the strip, the scroll memory and the workspace body of the new tab) and the Main menu
// round trip (Ctrl+O out, Ctrl+O back: the workspace unmounts under the Main menu and mounts again on return).
// What jsdom measures is React's render and commit work plus the app's own effects, with no layout, no paint and no
// Typst compile (the compiler lives in the Rust side and is not here). The bounds are loose on purpose, so a slow
// machine does not flake; the numbers go to the console and into docs/reports/app-shell-as9.md. Real frame times
// need `tauri dev`, and the AS9 pass (docs/testing/app-shell-full-pass.md) has the Overseer look for them.

vi.mock('./lib/native/launchFile', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/native/launchFile')>(),
   readLaunchFileBytes: async () => new Uint8Array([1]),
}))

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const BINDER = 'C:\\Binders\\Perf'
const TAB_COUNT = 12
const COPIES_OF_THE_FIXTURE = 30

let container: HTMLDivElement
let root: Root

// ####################
// # FIXTURES         #
// ####################

/** Every id of a node and of what it holds, prefixed so a copy of the fixture's flow keeps unique ids. */
function prefixedIds(value: unknown, prefix: string): unknown {
   if (Array.isArray(value)) return value.map(item => prefixedIds(item, prefix))
   if (value !== null && typeof value === 'object') {
      const copy: Record<string, unknown> = {}
      for (const [key, inner] of Object.entries(value)) {
         copy[key] = key === 'id' && typeof inner === 'string' ? `${prefix}${inner}` : prefixedIds(inner, prefix)
      }
      return copy
   }
   return value
}

/** The 550-line tree invoice with thirty copies of the fixture's rich flow behind it: several hundred nodes, one
 *  Press layer with a large sample. */
function largeTypstDocument(): TypstDocument {
   const base = buildTreeInvoiceDocument({ sceneRules: true })
   if (base.press === undefined) throw new Error('the invoice holds a Press layer')
   const json = invoiceSampleJson(generatedInvoiceLines(25, 3, 6))
   if (!readJsonText(json).ok) throw new Error('the generated sample is JSON')
   const sample = { ...base.press.samples[0], json }
   const fixtureFlow = buildTypstFixture().flow.filter(node => node.kind !== 'break' && node.kind !== 'raw' && node.kind !== 'placed')
   const copies: FlowNode[] = []
   for (let copy = 0; copy < COPIES_OF_THE_FIXTURE; copy += 1) {
      copies.push(...prefixedIds(fixtureFlow, `copy${copy}-`) as FlowNode[])
   }
   return {
      ...base,
      flow: [...base.flow, ...copies],
      assets: { ...base.assets, [PNG_KEY]: { src: PNG_DATA_URL, widthPx: 1, heightPx: 1 } },
      press: { ...base.press, samples: [sample], activeSample: sample.id },
   }
}

function documintDocument(title: string): LoadedDocument {
   return {
      kind: 'documint', meta: { title, fields: [] }, sections: [mkSection('Intro'), mkSection('Body'), mkSection('Notes')],
      docTheme: 'light', docAccent: '#2dcea8', updatedAt: '2026-10-01T00:00:00.000Z',
   }
}

function typstDocument(title: string): LoadedDocument {
   return {
      kind: 'typst', meta: { title, fields: [] }, typst: largeTypstDocument(),
      docTheme: 'light', docAccent: '#2dcea8', updatedAt: '2026-10-01T00:00:00.000Z',
   } as unknown as LoadedDocument
}

function documentIds(): string[] {
   return Array.from({ length: TAB_COUNT }, (_, index) => `doc-${index}`)
}

function fakeBinder(): BinderBackend {
   const documents: Record<string, LoadedDocument> = {}
   documentIds().forEach((id, index) => { documents[id] = index === 0 ? typstDocument('Large Typst document') : documintDocument(`Document ${index}`) })
   return {
      loadDocument:        async (id: string) => documents[id] ?? null,
      saveDocument:        async () => 'saved-id',
      listDocuments:       async () => [],
      listAllFolders:      async () => [],
      listTemplates:       async () => [],
      getDocumentRecord:   async () => null,
      getDocumentFolderId: async () => null,
      getFolder:           async () => null,
      getFolderChildren:   async () => [],
      getFolderAncestors:  async () => [],
      importTin:           async () => ({ templates: 0, folders: 0, documents: 0 }),
      subscribe:           () => () => {},
      subscribePreviews: () => () => {},
   } as unknown as BinderBackend
}

function controls(): NativeBinderControls {
   return {
      activePath: BINDER, activeName: 'Perf', known: [], busy: false, error: null,
      switchBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), createBinder: vi.fn(async () => {}),
      deleteBinder: vi.fn(async () => {}), registerSwitchFlush: () => () => {},
      missingPaths: [], renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}), refreshBinders: vi.fn(),
      pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
   }
}

// ####################
// # HELPERS          #
// ####################

function median(values: number[]): number {
   return [...values].sort((first, second) => first - second)[Math.floor(values.length / 2)]
}

function pause(milliseconds: number): Promise<void> {
   return new Promise(resolve => setTimeout(resolve, milliseconds))
}

/** Milliseconds from the trigger to the first DOM change after which `done` holds: the move's whole render and
 *  commit, measured by the mutation that shows it (a microtask after the commit). Outside `act`, because a Typst
 *  workspace in jsdom keeps scheduling work (nothing sizes it), which an `act` scope would wait on forever. */
function timeUntil(trigger: () => void, done: () => boolean, limitMs = 8000): Promise<number> {
   return new Promise((resolve, reject) => {
      const started = performance.now()
      const guard = setTimeout(() => { observer.disconnect(); reject(new Error('the move never showed')) }, limitMs)
      const observer = new MutationObserver(() => {
         if (!done()) return
         observer.disconnect()
         clearTimeout(guard)
         resolve(performance.now() - started)
      })
      observer.observe(container, { subtree: true, childList: true, attributes: true })
      trigger()
   })
}

function pressControl(key: string): void {
   document.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true }))
}

function tabButton(index: number): HTMLElement {
   const tab = container.querySelectorAll<HTMLElement>('[data-tab-key]')[index]
   if (tab === undefined) throw new Error(`no tab ${index}`)
   return tab
}

const isActiveTab = (index: number) => () => tabButton(index).className.includes('bg-tab-active')
const mainMenuShown = () => container.querySelector('[data-main-menu-page]') !== null

async function switchTo(index: number): Promise<number> {
   const elapsed = await timeUntil(() => { tabButton(index).click() }, isActiveTab(index))
   await pause(60)
   return elapsed
}

async function roundTrip(): Promise<{ leave: number; back: number }> {
   const leave = await timeUntil(() => pressControl('o'), mainMenuShown)
   await pause(60)
   const back = await timeUntil(() => pressControl('o'), () => !mainMenuShown())
   await pause(60)
   return { leave, back }
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = false
   localStorage.clear()
   localStorage.setItem('documinter-lang', 'en')
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   const sets = { [BINDER]: { documentIds: documentIds(), activeDocumentId: 'doc-0' } }
   localStorage.setItem(BINDER_TABS_KEY, JSON.stringify(sets))
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   root.unmount()
   container.remove()
   vi.unstubAllGlobals()
   document.body.innerHTML = ''
})

// ####################
// # THE SESSION      #
// ####################

describe('a 12-tab session with a large Typst document', () => {
   it('switches tabs and makes the Main menu round trip in a handful of frames', async () => {
      const mountStarted = performance.now()
      root.render(createElement(BinderBackendProvider, { backend: fakeBinder(), children:
         createElement(NativeBinderProvider, { value: controls(), children:
            createElement(ToastProvider, { children: createElement(App) }) }) }))
      for (let waited = 0; container.querySelectorAll('[data-tab-key]').length < TAB_COUNT && waited < 8000; waited += 20) await pause(20)
      const mountMs = performance.now() - mountStarted
      expect(container.querySelectorAll('[data-tab-key]')).toHaveLength(TAB_COUNT)
      await pause(300)

      // Tab switches: from the Typst tab to a Documint tab and back, ten times each way; then Documint to Documint.
      const toDocumint: number[] = []
      const toTypst: number[] = []
      for (let round = 0; round < 6; round += 1) {
         toDocumint.push(await switchTo(1 + (round % (TAB_COUNT - 1))))
         toTypst.push(await switchTo(0))
      }
      const documintToDocumint: number[] = []
      for (let round = 0; round < 6; round += 1) {
         documintToDocumint.push(await switchTo(1 + (round % 5)))
         documintToDocumint.push(await switchTo(6 + (round % 5)))
      }

      // Main menu round trips: from the Typst tab (the large workspace unmounts, then mounts again) and from a
      // Documint tab.
      await switchTo(0)
      const leaveTypst: number[] = []
      const returnTypst: number[] = []
      for (let round = 0; round < 5; round += 1) {
         const trip = await roundTrip()
         leaveTypst.push(trip.leave)
         returnTypst.push(trip.back)
      }
      await switchTo(3)
      const leaveDocumint: number[] = []
      const returnDocumint: number[] = []
      for (let round = 0; round < 5; round += 1) {
         const trip = await roundTrip()
         leaveDocumint.push(trip.leave)
         returnDocumint.push(trip.back)
      }

      const report = {
         mountTwelveTabsMs:          Math.round(mountMs),
         switchToDocumintMedianMs:   Number(median(toDocumint).toFixed(1)),
         switchToLargeTypstMedianMs: Number(median(toTypst).toFixed(1)),
         switchDocumintToDocumintMs: Number(median(documintToDocumint).toFixed(1)),
         mainMenuLeaveTypstMs:       Number(median(leaveTypst).toFixed(1)),
         mainMenuReturnTypstMs:      Number(median(returnTypst).toFixed(1)),
         mainMenuLeaveDocumintMs:    Number(median(leaveDocumint).toFixed(1)),
         mainMenuReturnDocumintMs:   Number(median(returnDocumint).toFixed(1)),
      }
      console.log(`app shell perf (jsdom, React work only): ${JSON.stringify(report)}`)

      // Loose bounds: a human notices a move over ~100 ms, and jsdom is several times slower than a webview.
      expect(median(toDocumint)).toBeLessThan(1000)
      expect(median(toTypst)).toBeLessThan(1000)
      expect(median(leaveTypst) + median(returnTypst)).toBeLessThan(2000)
      expect(median(leaveDocumint) + median(returnDocumint)).toBeLessThan(2000)
   }, 90000)
})

describe('the pure parts of the shell, per call', () => {
   function perCall(calls: number, work: () => void): number {
      work()
      const started = performance.now()
      for (let call = 0; call < calls; call += 1) work()
      return (performance.now() - started) / calls
   }

   it('stay far under a frame: a Settings search keystroke, a band measure, a 12-tab strip pass', () => {
      const search = perCall(500, () => { searchSettings('rulers', { native: true }); searchSettings('onglets', { native: true }) }) / 2
      const giveWay = perCall(5000, () => { nextGiveWayLevel(1, 640, [520, 560, 600, undefined]) })
      const strip = perCall(5000, () => {
         for (let tab = 0; tab < TAB_COUNT; tab += 1) tabMaxWidth(900 + tab)
         scrollToReveal({ tabLeft: 900, tabWidth: 160, scrollLeft: 0, viewportWidth: 1000, contentWidth: 1400 })
      })
      console.log(`app shell pure parts, ms per call: ${JSON.stringify({ settingsSearch: Number(search.toFixed(4)), bandGiveWay: Number(giveWay.toFixed(5)), tabStripPass: Number(strip.toFixed(5)) })}`)
      expect(search).toBeLessThan(2)
      expect(giveWay).toBeLessThan(0.2)
      expect(strip).toBeLessThan(0.2)
   })
})
