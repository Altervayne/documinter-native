// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'

import App from './App'
import { ToastProvider } from './contexts/ToastContext'
import { BinderBackendProvider } from './contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls } from './contexts/NativeBinderContext'
import { BINDER_TABS_KEY } from './lib/recovery/restoredTabs'
import { editText } from './lib/typst/model/textEdits'
import { buildMemoirDocument } from './lib/typst/typingFixtures'
import type { TypstCompileState } from './hooks/useTypstCompile'
import type { BinderBackend } from './lib/binderBackend'
import type { LoadedDocument } from './lib/documentRecord'
import type { ClickRegion, TypstPreviewResult } from './lib/typst/compilePreview'
import type { TypstEditing } from './contexts/TypstEditingContext'
import type { TypstDocument } from './lib/typst/model/types'

// What one keystroke renders in the app: a memoir of 20 or 100 pages open in its only tab, its pages drawn from a
// compile that has not answered the keystroke yet, Structure, Outline, Block, Data and Conditionals each shown in a
// group of its own, then one character spliced into a middle paragraph through the editing seam in a synchronous
// render, as typing on the page commits it. The React DevTools hook lists every component that rendered in that
// commit and its own render time. jsdom has no layout and no paint, and this suite runs without the React Compiler,
// which skips a component whose props and context did not change: the report counts those apart, as "would skip".
// The numbers go to the console; the bound is loose so a slow machine does not flake.

interface FiberLike {
   tag:              number
   type:             unknown
   flags:            number
   child:            FiberLike | null
   sibling:          FiberLike | null
   alternate:        FiberLike | null
   memoizedProps:    unknown
   memoizedState:    unknown
   dependencies:     { firstContext: unknown } | null
   selfBaseDuration?: number
}

interface RenderedComponent {
   name:       string
   selfMs:     number
   wouldSkip:  boolean
}

const commits = vi.hoisted(() => ({ roots: [] as unknown[], listening: false }))

vi.hoisted(() => {
   Object.assign(globalThis, {
      __REACT_DEVTOOLS_GLOBAL_HOOK__: {
         isDisabled:            false,
         supportsFiber:         true,
         renderers:             new Map(),
         inject:                () => 1,
         onScheduleFiberRoot:   () => {},
         onCommitFiberRoot:     (_renderer: number, root: unknown) => { if (commits.listening) commits.roots.push(root) },
         onCommitFiberUnmount:  () => {},
         onPostCommitFiberRoot: () => {},
         checkDCE:              () => {},
      },
   })
})

const compile = vi.hoisted(() => ({ state: null as unknown }))

vi.mock('./hooks/useTypstCompile', async importOriginal => ({
   ...await importOriginal<typeof import('./hooks/useTypstCompile')>(),
   useTypstCompile: () => compile.state,
}))

vi.mock('./lib/native/launchFile', async importOriginal => ({
   ...await importOriginal<typeof import('./lib/native/launchFile')>(),
   readLaunchFileBytes: async () => new Uint8Array([1]),
}))

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const BINDER = 'C:\\Binders\\Keystrokes'
const KEYSTROKES = 40

// The first keystrokes warm the code up and are left out of the median.
const WARM_UP = 10

// Fiber tags and the flag React sets on a component it called in a render.
const FUNCTION_COMPONENT = 0
const CLASS_COMPONENT = 1
const FORWARD_REF = 11
const MEMO_COMPONENT = 14
const SIMPLE_MEMO_COMPONENT = 15
const PERFORMED_WORK = 1

const PANELS = [['structure', 'outline'], ['block', 'data', 'conditionals']] as const

let container: HTMLDivElement
let root: Root

// ####################
// # FIXTURES         #
// ####################

/** A finished compile of the document: its pages, each top-level node boxed on the page it falls on. */
function compiledState(document: TypstDocument, pageCount: number): TypstCompileState {
   const clickMap: ClickRegion[] = document.flow.map((node, index) => {
      const page = Math.floor(index * pageCount / document.flow.length)
      return { id: node.id, page, x: 50, y: 60 + (index % 4) * 120, width: 320, height: 100 }
   })
   const result: TypstPreviewResult = {
      ok: true, errors: [], warnings: [], clickMap,
      pages: Array.from({ length: pageCount }, (_unused, page) => ({ hash: `page-${page}`, widthPt: 420, heightPt: 595 })),
   }
   return { result, resultDocument: document, lastGoodResult: result, lastGoodDocument: document, isCompiling: false, isCompileSlow: false, recompile: () => {} }
}

function memoirTab(document: TypstDocument): LoadedDocument {
   return {
      kind: 'typst', meta: { title: 'Memoir', fields: [] }, typst: document,
      docTheme: 'light', docAccent: '#2dcea8', updatedAt: '2026-11-01T00:00:00.000Z',
   } as unknown as LoadedDocument
}

function fakeBinder(document: TypstDocument): BinderBackend {
   return {
      loadDocument:        async (id: string) => (id === 'memoir' ? memoirTab(document) : null),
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
   } as unknown as BinderBackend
}

function controls(): NativeBinderControls {
   return {
      activePath: BINDER, activeName: 'Keystrokes', known: [], busy: false, error: null,
      switchBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), createBinder: vi.fn(async () => {}),
      deleteBinder: vi.fn(async () => {}), registerSwitchFlush: () => () => {},
      missingPaths: [], renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}), refreshBinders: vi.fn(),
      pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
   }
}

/** Each measured panel in a group of its own, so every one of them shows its body. */
function dockLayout(): string {
   const column = (panels: readonly string[], width: number) => ({
      width,
      groups: panels.map(panel => ({ id: `group-${panel}`, panels: [panel], activePanel: panel, flex: 1 })),
   })
   return JSON.stringify({ activeLayout: { left: column(PANELS[0], 280), right: column(PANELS[1], 320) }, closedPanels: {}, floatingPanels: {} })
}

// ####################
// # FIBERS           #
// ####################

function componentName(fiber: FiberLike): string {
   const type = fiber.type as { displayName?: string; name?: string; type?: { name?: string }; render?: { name?: string } } | null
   return type?.displayName || type?.name || type?.type?.name || type?.render?.name || 'Anonymous'
}

function isComponent(fiber: FiberLike): boolean {
   return [FUNCTION_COMPONENT, CLASS_COMPONENT, FORWARD_REF, MEMO_COMPONENT, SIMPLE_MEMO_COMPONENT].includes(fiber.tag)
}

function shallowEqual(first: unknown, second: unknown): boolean {
   if (Object.is(first, second)) return true
   if (typeof first !== 'object' || typeof second !== 'object' || first === null || second === null) return false
   const firstKeys = Object.keys(first)
   const secondKeys = Object.keys(second)
   return firstKeys.length === secondKeys.length
      && firstKeys.every(key => Object.is((first as Record<string, unknown>)[key], (second as Record<string, unknown>)[key]))
}

/** Every component a commit rendered: a fiber its parent reconciled again, which React called. A subtree whose
 *  children kept their fibers was skipped whole. A component that rendered with the props it had, no state of its
 *  own changed and no context it reads changed is one the React Compiler would have skipped. */
function renderedComponents(fiberRoot: unknown, changedContexts: ReadonlySet<unknown>): RenderedComponent[] {
   const rendered: RenderedComponent[] = []
   const visit = (fiber: FiberLike): void => {
      const previous = fiber.alternate
      if (isComponent(fiber) && (fiber.flags & PERFORMED_WORK) === PERFORMED_WORK) {
         const sameInputs = previous !== null && shallowEqual(previous.memoizedProps, fiber.memoizedProps) && sameHookStates(previous, fiber)
         rendered.push({ name: componentName(fiber), selfMs: fiber.selfBaseDuration ?? 0, wouldSkip: sameInputs && !readsChangedContext(fiber, changedContexts) })
      }
      if (previous !== null && fiber.child === previous.child) return
      for (let child = fiber.child; child !== null; child = child.sibling) visit(child)
   }
   const current = (fiberRoot as { current: FiberLike }).current
   visit(current)
   return rendered
}

/** Whether every hook of a component holds the state it held: React copies the hook list on each render, so the
 *  hooks are compared one by one. */
function sameHookStates(previous: FiberLike, fiber: FiberLike): boolean {
   if (fiber.tag === CLASS_COMPONENT) return previous.memoizedState === fiber.memoizedState
   let before = previous.memoizedState as { memoizedState: unknown; next: unknown } | null
   let after = fiber.memoizedState as { memoizedState: unknown; next: unknown } | null
   while (before !== null && after !== null) {
      if (!Object.is(before.memoizedState, after.memoizedState)) return false
      before = before.next as typeof before
      after = after.next as typeof after
   }
   return before === null && after === null
}

function readsChangedContext(fiber: FiberLike, changedContexts: ReadonlySet<unknown>): boolean {
   let dependency = fiber.dependencies?.firstContext as { context: unknown; next: unknown } | null | undefined
   while (dependency !== null && dependency !== undefined) {
      if (changedContexts.has(dependency.context)) return true
      dependency = dependency.next as typeof dependency
   }
   return false
}

/** The contexts whose provider got a new value in the commit. */
function changedContextsOf(fiberRoot: unknown): Set<unknown> {
   const changed = new Set<unknown>()
   const CONTEXT_PROVIDER = 10
   const visit = (fiber: FiberLike): void => {
      const previous = fiber.alternate
      if (fiber.tag === CONTEXT_PROVIDER && previous !== null) {
         const props = fiber.memoizedProps as { value: unknown }
         if (!Object.is((previous.memoizedProps as { value: unknown }).value, props.value)) changed.add(fiber.type)
      }
      if (previous !== null && fiber.child === previous.child) return
      for (let child = fiber.child; child !== null; child = child.sibling) visit(child)
   }
   visit((fiberRoot as { current: FiberLike }).current)
   return changed
}

/** The fiber root React keeps on the container it renders into, or null before the first render. */
function fiberRootOf(element: HTMLElement): unknown {
   const internals = element as unknown as Record<string, { stateNode?: unknown } | undefined>
   const key = Object.keys(internals).find(candidate => candidate.startsWith('__reactContainer$'))
   return key === undefined ? null : internals[key]?.stateNode ?? null
}

/** The editing seam App hands the Typst workspace, read off the provider's fiber. */
function editingSeam(fiberRoot: unknown): TypstEditing | null {
   const search = (fiber: FiberLike | null): TypstEditing | null => {
      for (let node = fiber; node !== null; node = node.sibling) {
         if (componentName(node) === 'TypstEditingProvider') return (node.memoizedProps as { value: TypstEditing }).value
         const inner = search(node.child)
         if (inner !== null) return inner
      }
      return null
   }
   return search((fiberRoot as { current: FiberLike }).current)
}

// ####################
// # HELPERS          #
// ####################

function pause(milliseconds: number): Promise<void> {
   return new Promise(resolve => setTimeout(resolve, milliseconds))
}

function median(values: readonly number[]): number {
   return [...values].sort((first, second) => first - second)[Math.floor(values.length / 2)]
}

function middleParagraph(document: TypstDocument): string {
   const paragraphs = document.flow.filter(node => node.kind === 'block' && node.type === 'p')
   return paragraphs[Math.floor(paragraphs.length / 2)].id
}

interface KeystrokeReport {
   wallMs:     number
   renderMs:   number
   components: number
   wouldSkip:  number
   byName:     Record<string, { count: number; selfMs: number; wouldSkip: number }>
}

/** Mounts the app on the memoir, then types `KEYSTROKES` characters into a middle paragraph, one synchronous
 *  commit each, and reports the median keystroke after the warm-up and what the last one rendered. */
async function typeIntoMemoir(pages: 20 | 100): Promise<KeystrokeReport> {
   const document = buildMemoirDocument(pages)
   compile.state = compiledState(document, pages)
   root.render(createElement(BinderBackendProvider, { backend: fakeBinder(document), children:
      createElement(NativeBinderProvider, { value: controls(), children:
         createElement(ToastProvider, { children: createElement(App) }) }) }))
   let seam: TypstEditing | null = null
   for (let waited = 0; seam === null && waited < 8000; waited += 20) {
      await pause(20)
      const fiberRoot = fiberRootOf(container)
      if (fiberRoot !== null) seam = editingSeam(fiberRoot)
   }
   const hostRoot = fiberRootOf(container)
   if (seam === null || hostRoot === null) throw new Error('the Typst workspace never mounted')
   await pause(300)
   const nodeId = middleParagraph(document)
   flushSync(() => { editingSeam(hostRoot)?.select(nodeId) })
   await pause(100)

   const wallTimes: number[] = []
   let last: RenderedComponent[] = []
   for (let keystroke = 0; keystroke < KEYSTROKES; keystroke += 1) {
      const current = editingSeam(hostRoot)
      if (current === null) throw new Error('the Typst workspace unmounted')
      commits.roots.length = 0
      commits.listening = true
      const started = performance.now()
      flushSync(() => { current.commit('typing', edited => editText(edited, { nodeId, field: { kind: 'richText' }, splice: { offset: 12 + keystroke, deleteLength: 0, insert: 'a' } })) })
      if (keystroke >= WARM_UP) wallTimes.push(performance.now() - started)
      commits.listening = false
      last = commits.roots.flatMap(committed => renderedComponents(committed, changedContextsOf(committed)))
      await pause(30)
   }
   const byName: KeystrokeReport['byName'] = {}
   for (const component of last) {
      const entry = byName[component.name] ?? { count: 0, selfMs: 0, wouldSkip: 0 }
      entry.count += 1
      entry.selfMs += component.selfMs
      if (component.wouldSkip) entry.wouldSkip += 1
      byName[component.name] = entry
   }
   return { wallMs: median(wallTimes), renderMs: last.reduce((total, component) => total + component.selfMs, 0), components: last.length, wouldSkip: last.filter(component => component.wouldSkip).length, byName }
}

function printed(pages: number, report: KeystrokeReport): string {
   const heaviest = Object.entries(report.byName)
      .sort(([, first], [, second]) => second.selfMs - first.selfMs)
      .slice(0, 25)
      .map(([name, entry]) => `${name} x${entry.count} ${entry.selfMs.toFixed(1)} ms${entry.wouldSkip > 0 ? ` (${entry.wouldSkip} would skip)` : ''}`)
   return `keystroke render, ${pages} pages: median ${report.wallMs.toFixed(1)} ms; the last one rendered ${report.components} components, ${report.components - report.wouldSkip} with changed inputs, in ${report.renderMs.toFixed(1)} ms of their own\n  ${heaviest.join('\n  ')}`
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = false
   localStorage.clear()
   localStorage.setItem('documinter-lang', 'en')
   localStorage.setItem('documinter-dock-layout', dockLayout())
   localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({ [BINDER]: { documentIds: ['memoir'], activeDocumentId: 'memoir' } }))
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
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

describe('one keystroke on the page', () => {
   it('renders what the edit touches on the 20 page memoir', async () => {
      const twenty = await typeIntoMemoir(20)
      console.log(printed(20, twenty))
      expect(twenty.wallMs).toBeLessThan(1000)
   }, 60000)

   it('renders what the edit touches on the 100 page memoir', async () => {
      const hundred = await typeIntoMemoir(100)
      console.log(printed(100, hundred))
      expect(hundred.wallMs).toBeLessThan(2000)
   }, 60000)
})
