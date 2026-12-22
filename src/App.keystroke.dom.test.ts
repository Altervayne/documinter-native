// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement, Profiler, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'

import App from './App'
import { ToastProvider } from './contexts/ToastContext'
import { BinderBackendProvider } from './contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls } from './contexts/NativeBinderContext'
import { BINDER_TABS_KEY } from './lib/recovery/restoredTabs'
import { editText } from './lib/typst/model/textEdits'
import { geometryKeyOf, modelFieldOf } from './lib/typst/pageTextField'
import { buildMemoirDocument } from './lib/typst/typingFixtures'
import { createCompileProgressStore, type TypstCompileState } from './hooks/useTypstCompile'
import { TYPING_SETTLE_MS } from './contexts/TypstEditingContext'
import type { BinderBackend } from './lib/binderBackend'
import type { LoadedDocument } from './lib/documentRecord'
import type { ClickRegion, TypstPreviewResult } from './lib/typst/compilePreview'
import type { TypstEditing } from './contexts/TypstEditingContext'
import type { TypstDocument } from './lib/typst/model/types'

// What one keystroke renders in the app: a memoir of 20 or 100 pages open in its only tab, its pages drawn from a
// compile that has not answered the keystroke yet, Structure, Outline, Block, Data and Conditionals each shown in a
// group of its own, then one character spliced into a middle paragraph through the editing seam in a synchronous
// render. The React DevTools hook lists every component that rendered in that commit and its own render time. jsdom
// has no layout and no paint, and this suite runs without the React Compiler, which skips a component whose props and
// context did not change: the report counts those apart, as "would skip".
//
// Then typing on the page itself, at a real page width so the pages draw their regions: a press places the caret in a
// paragraph, letters go through the page's text input one frame apart, and a compile lands after each. It times the
// press, each key's own task (the input events and the microtasks after them), the render of the keys once the next
// paint has passed, and the landing. The numbers go to the console; the bounds are loose so a slow machine does not
// flake, and tighter than the path that rendered every page in the key's task.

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

const commits = vi.hoisted(() => ({ roots: [] as unknown[], listening: false, onCommit: null as ((root: unknown) => void) | null }))

vi.hoisted(() => {
   Object.assign(globalThis, {
      __REACT_DEVTOOLS_GLOBAL_HOOK__: {
         isDisabled:            false,
         supportsFiber:         true,
         renderers:             new Map(),
         inject:                () => 1,
         onScheduleFiberRoot:   () => {},
         onCommitFiberRoot:     (_renderer: number, root: unknown) => {
            if (commits.listening) commits.roots.push(root)
            commits.onCommit?.(root)
         },
         onCommitFiberUnmount:  () => {},
         onPostCommitFiberRoot: () => {},
         checkDCE:              () => {},
      },
   })
})

// The compile the pages show, replaced by a test to land a new one.
const compile = vi.hoisted(() => ({ state: null as unknown, listeners: new Set<() => void>() }))

function subscribeCompile(listener: () => void): () => void {
   compile.listeners.add(listener)
   return () => { compile.listeners.delete(listener) }
}

function useMockedCompile(): unknown {
   return useSyncExternalStore(subscribeCompile, () => compile.state)
}

vi.mock('./hooks/useTypstCompile', async importOriginal => ({
   ...await importOriginal<typeof import('./hooks/useTypstCompile')>(),
   useTypstCompile: () => useMockedCompile(),
}))

// A page with a width asks its image by URL, which the desktop app's scheme serves.
vi.mock('@tauri-apps/api/core', async importOriginal => ({
   ...await importOriginal<typeof import('@tauri-apps/api/core')>(),
   convertFileSrc: (path: string, scheme: string) => `http://${scheme}.localhost/${path}`,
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

const PANELS = [['structure', 'outline'], ['block', 'data', 'conditionals', 'styles']] as const

// The components whose renders typing on the page counts: the App shell, the panel bodies shown and the pages.
const PANEL_BODIES = ['TypstStructurePanel', 'TypstOutlinePanel', 'TypstBlockPanel', 'TypstDataPanel', 'TypstConditionalsPanel', 'TypstStylesPanel'] as const
const COUNTED = ['App', 'TypstCanvasPage', ...PANEL_BODIES] as const
type Counted = typeof COUNTED[number]
type TypingPhase = 'key' | 'handover' | 'landing'

// Loose bounds for typing on the page at 100 pages, a few times the targets (a key's task 8 ms, a landing 10 ms, a
// press 25 ms) so a slow machine does not flake, and well under what rendering every page in the key's task cost.
// The key's task renders nothing, so its bound holds in either config; a landing and a press render, so theirs hold
// only under the compiler config, where a component renders when its inputs change.
const TYPING_BOUNDS_MS = { input: 24, landing: 35, press: 100 }
const IS_COMPILED = import.meta.env.DOCUMINTER_REACT_COMPILER === '1'

// What a mocked compile reports of its own progress.
const COMPILE_STATUS = { progress: createCompileProgressStore() }

let container: HTMLDivElement
let root: Root
// The width every page frame reports, or 0 for none: without one the pages draw no region and no overlay.
let pageWidthPx = 0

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
      pages: Array.from({ length: pageCount }, (_unused, page) => ({ hash: `page-${page}`, widthPt: PAGE_WIDTH_PT, heightPt: PAGE_HEIGHT_PT })),
   }
   return { ...COMPILE_STATUS, result, resultDocument: document, lastGoodResult: result, lastGoodDocument: document, recompile: () => {} } as TypstCompileState
}

/** The compile of `document` landing after an edit: the same boxes, and a new image for `changedPage`. */
function landedState(previous: TypstCompileState, document: TypstDocument, changedPage: number, serial: number): TypstCompileState {
   const shown = previous.lastGoodResult as TypstPreviewResult
   const result: TypstPreviewResult = {
      ...shown,
      clickMap: shown.clickMap.map(region => ({ ...region })),
      pages:    shown.pages.map((page, index) => (index === changedPage ? { ...page, hash: `page-${index}-${serial}` } : page)),
   }
   return { ...previous, result, resultDocument: document, lastGoodResult: result, lastGoodDocument: document }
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
      subscribePreviews: () => () => {},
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

/** A commit's render time, by React's profiler. */
interface ProfiledRender {
   actualMs: number
}

/** Mounts the app on the memoir and waits for its Typst workspace: the fiber root, and the commits the profiler
 *  reports from then on. */
async function mountMemoir(document: TypstDocument, pages: 20 | 100): Promise<{ hostRoot: unknown; renders: ProfiledRender[] }> {
   compile.state = compiledState(document, pages)
   const renders: ProfiledRender[] = []
   const app = createElement(Profiler, { id: 'app', onRender: (_id: string, _phase: string, actualMs: number) => { renders.push({ actualMs }) } }, createElement(App))
   root.render(createElement(BinderBackendProvider, { backend: fakeBinder(document), children:
      createElement(NativeBinderProvider, { value: controls(), children:
         createElement(ToastProvider, { children: app }) }) }))
   let seam: TypstEditing | null = null
   for (let waited = 0; seam === null && waited < 8000; waited += 20) {
      await pause(20)
      const fiberRoot = fiberRootOf(container)
      if (fiberRoot !== null) seam = editingSeam(fiberRoot)
   }
   const hostRoot = fiberRootOf(container)
   if (seam === null || hostRoot === null) throw new Error('the Typst workspace never mounted')
   await pause(300)
   return { hostRoot, renders }
}

/** Mounts the app on the memoir, then types `KEYSTROKES` characters into a middle paragraph, one synchronous
 *  commit each, and reports the median keystroke after the warm-up and what the last one rendered. */
async function typeIntoMemoir(pages: 20 | 100): Promise<KeystrokeReport> {
   const document = buildMemoirDocument(pages)
   const { hostRoot } = await mountMemoir(document, pages)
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

interface PageTypingReport {
   /** The press that places the caret: its event and the render it runs. */
   pressMs:   number
   /** One key's own task: its keydown and beforeinput, and the microtasks after them. */
   inputMs:   number
   /** What React renders of one key once the next paint has passed. */
   renderMs:  number
   /** A compile landing after a key. */
   landingMs: number
   /** The paragraph's text once typed, to check every key landed. */
   typed:     boolean
   /** The measured keys, and how many times each counted component rendered over them in each phase: the key's own
    *  task, its hand-over after the paint, the landing of its compile. */
   keys:      number
   counts:    Record<TypingPhase, Record<Counted, number>>
}

function noCounts(): Record<Counted, number> {
   return Object.fromEntries(COUNTED.map(name => [name, 0])) as Record<Counted, number>
}

/** Counts, in `counts`, the counted components each commit renders, read as the commit lands: the fiber tree holds
 *  only the newest commit. */
function countRenders(counts: Record<Counted, number>): (root: unknown) => void {
   return root => {
      for (const component of renderedComponents(root, new Set())) {
         if ((COUNTED as readonly string[]).includes(component.name)) counts[component.name as Counted] += 1
      }
   }
}

/** Holds every timer set for a pause in the typing (TYPING_SETTLE_MS) until `release`, which drops them unfired:
 *  a slow machine leaves more than that between two keys, and only the test says when typing pauses. */
function holdTypingPauses(): { release: () => void } {
   const setTimer = globalThis.setTimeout
   const clearTimer = globalThis.clearTimeout
   const held = new Set<number>()
   let nextId = -1
   globalThis.setTimeout = ((handler: TimerHandler, delay?: number, ...rest: unknown[]) => {
      if (delay !== TYPING_SETTLE_MS) return setTimer(handler, delay, ...rest)
      nextId -= 1
      held.add(nextId)
      return nextId
   }) as typeof setTimeout
   globalThis.clearTimeout = ((id?: number) => {
      if (id !== undefined && held.delete(id)) return
      clearTimer(id)
   }) as typeof clearTimeout
   return {
      release: () => {
         globalThis.setTimeout = setTimer
         globalThis.clearTimeout = clearTimer
      },
   }
}

/** Mounts the memoir with every page frame `pageWidthPx` wide, presses the first paragraph of the second page,
 *  then types `KEYSTROKES` letters through the page's text input, one frame apart, landing a compile after each. */
async function typeOnThePage(pages: 20 | 100): Promise<PageTypingReport> {
   pageWidthPx = 760
   const document = buildMemoirDocument(pages)
   const { hostRoot, renders } = await mountMemoir(document, pages)
   const state = compile.state as TypstCompileState
   const region = (state.lastGoodResult?.clickMap ?? []).find(box => box.page === 1 && document.flow.some(node => node.id === box.id && node.kind === 'block' && node.type === 'p'))
   if (region === undefined) throw new Error('no paragraph on the second page')
   const nodeId = region.id
   const button = (): HTMLElement | null => container.querySelector<HTMLElement>(`[data-region-id="${nodeId}"]`)
   for (let waited = 0; button() === null && waited < 4000; waited += 20) await pause(20)
   const pressTimes: number[] = []
   for (let press = 0; press < 6; press += 1) {
      flushSync(() => { editingSeam(hostRoot)?.select(null) })
      await pause(30)
      const target = button()
      if (target === null) throw new Error('the paragraph has no region on the page')
      const pageBox = target.closest<HTMLElement>('[data-page-index]')?.getBoundingClientRect()
      const started = performance.now()
      target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, detail: 1, clientX: (pageBox?.left ?? 0) + 80, clientY: (pageBox?.top ?? 0) + 90 }))
      await Promise.resolve()
      pressTimes.push(performance.now() - started)
      await pause(60)
   }
   const input = container.querySelector<HTMLElement>('[data-typst-text-input]')
   if (input === null || editingSeam(hostRoot)?.textEditing === null) throw new Error('the press placed no caret')

   const inputTimes: number[] = []
   const renderTimes: number[] = []
   const landingTimes: number[] = []
   const counts: Record<TypingPhase, Record<Counted, number>> = { key: noCounts(), handover: noCounts(), landing: noCounts() }
   const countPhase = (keystroke: number, phase: TypingPhase): void => {
      commits.onCommit = keystroke >= WARM_UP ? countRenders(counts[phase]) : null
   }
   const pauses = holdTypingPauses()
   try {
      for (let keystroke = 0; keystroke < KEYSTROKES; keystroke += 1) {
         countPhase(keystroke, 'key')
         const started = performance.now()
         input.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', bubbles: true, cancelable: true }))
         input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: 'a', bubbles: true, cancelable: true }))
         await Promise.resolve()
         const inputMs = performance.now() - started
         input.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', code: 'KeyA', bubbles: true }))
         const mark = renders.length
         countPhase(keystroke, 'handover')
         await pause(60)
         const renderMs = renders.slice(mark).reduce((total, render) => total + render.actualMs, 0)
         const edited = editingSeam(hostRoot)?.document ?? document
         compile.state = landedState(compile.state as TypstCompileState, edited, region.page, keystroke)
         countPhase(keystroke, 'landing')
         const landed = performance.now()
         flushSync(() => { compile.listeners.forEach(listener => listener()) })
         const landingMs = performance.now() - landed
         commits.onCommit = null
         if (keystroke >= WARM_UP) {
            inputTimes.push(inputMs)
            renderTimes.push(renderMs)
            landingTimes.push(landingMs)
         }
         await pause(30)
      }
   } finally {
      pauses.release()
   }
   const paragraph = editingSeam(hostRoot)?.document.flow.find(node => node.id === nodeId)
   return {
      pressMs:   median(pressTimes.slice(1)),
      inputMs:   median(inputTimes),
      renderMs:  median(renderTimes),
      landingMs: median(landingTimes),
      typed:     JSON.stringify(paragraph).includes('a'.repeat(KEYSTROKES)),
      keys:      KEYSTROKES - WARM_UP,
      counts,
   }
}

function printedTyping(pages: number, report: PageTypingReport): string {
   const phases = (Object.keys(report.counts) as TypingPhase[]).map(phase => `${phase}: ${COUNTED.map(name => `${name} ${report.counts[phase][name]}`).join(', ')}`)
   return `typing on the page, ${pages} pages: press ${report.pressMs.toFixed(1)} ms; key task ${report.inputMs.toFixed(1)} ms; `
      + `key render after the paint ${report.renderMs.toFixed(1)} ms; compile landing ${report.landingMs.toFixed(1)} ms (medians)\n`
      + `  renders over ${report.keys} keys, ${phases.join('\n  ')}`
}

/** The panel bodies' renders in one phase. */
function panelRenders(counts: Record<Counted, number>): number {
   return PANEL_BODIES.reduce((total, name) => total + counts[name], 0)
}

function printed(pages: number, report: KeystrokeReport): string {
   const heaviest = Object.entries(report.byName)
      .sort(([, first], [, second]) => second.selfMs - first.selfMs)
      .slice(0, 25)
      .map(([name, entry]) => `${name} x${entry.count} ${entry.selfMs.toFixed(1)} ms${entry.wouldSkip > 0 ? ` (${entry.wouldSkip} would skip)` : ''}`)
   return `keystroke render, ${pages} pages: median ${report.wallMs.toFixed(1)} ms; the last one rendered ${report.components} components, ${report.components - report.wouldSkip} with changed inputs, in ${report.renderMs.toFixed(1)} ms of their own\n  ${heaviest.join('\n  ')}`
}

// The memoir's page, in points, as the compiled fixture lays it out.
const PAGE_WIDTH_PT = 420
const PAGE_HEIGHT_PT = 595

/** A ResizeObserver that reports `pageWidthPx` for every element it observes, once, after the observe. */
class WidthObserver {
   private readonly callback: (entries: { contentRect: { width: number; height: number } }[]) => void
   constructor(callback: (entries: { contentRect: { width: number; height: number } }[]) => void) {
      this.callback = callback
   }
   observe(): void {
      if (pageWidthPx > 0) setTimeout(() => this.callback([{ contentRect: { width: pageWidthPx, height: pageWidthPx * PAGE_HEIGHT_PT / PAGE_WIDTH_PT } }]), 0)
   }
   unobserve(): void {}
   disconnect(): void {}
}

// jsdom lays nothing out: a page frame reports its box from its index while the pages have a width.
const PAGE_GAP_PX = 32
const domRectOf = HTMLElement.prototype.getBoundingClientRect

function pageFrameBox(this: HTMLElement): DOMRect {
   const index = Number(this.dataset.pageIndex)
   if (pageWidthPx <= 0 || this.dataset.pageIndex === undefined || !Number.isInteger(index)) return domRectOf.call(this)
   const height = pageWidthPx * PAGE_HEIGHT_PT / PAGE_WIDTH_PT
   return new DOMRect(0, index * (height + PAGE_GAP_PX), pageWidthPx, height)
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = false
   pageWidthPx = 0
   HTMLElement.prototype.getBoundingClientRect = pageFrameBox
   // jsdom decodes no image: a page image's load waits for good, as one still on its way would.
   Object.assign(HTMLImageElement.prototype, { decode: () => new Promise(() => {}) })
   localStorage.clear()
   localStorage.setItem('documinter-lang', 'en')
   localStorage.setItem('documinter-dock-layout', dockLayout())
   localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({ [BINDER]: { documentIds: ['memoir'], activeDocumentId: 'memoir' } }))
   vi.stubGlobal('ResizeObserver', WidthObserver)
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   HTMLElement.prototype.getBoundingClientRect = domRectOf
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
   }, 120000)
})

describe('typing on the page', () => {
   it('places the caret, types and lands a compile on the 20 page memoir', async () => {
      const twenty = await typeOnThePage(20)
      console.log(printedTyping(20, twenty))
      expect(twenty.typed).toBe(true)
   }, 60000)

   it('keeps the key task, the landing and the press small on the 100 page memoir', async () => {
      const hundred = await typeOnThePage(100)
      console.log(printedTyping(100, hundred))
      expect(hundred.typed).toBe(true)
      expect(hundred.inputMs).toBeLessThan(TYPING_BOUNDS_MS.input)
      // A key's own task renders no App and no page: its edit waits for the hand-over.
      expect(hundred.counts.key.App).toBe(0)
      expect(hundred.counts.key.TypstCanvasPage).toBe(0)
      if (!IS_COMPILED) return
      // The hand-over renders App once per key at most; the panels wait for a pause in the typing, and no page
      // renders: the keys change the paragraph's text alone, which nothing drawn over a page prints, and the landing
      // moves no region.
      expect(hundred.counts.handover.App).toBeLessThanOrEqual(hundred.keys)
      expect(panelRenders(hundred.counts.key) + panelRenders(hundred.counts.handover) + panelRenders(hundred.counts.landing)).toBe(0)
      expect(hundred.counts.handover.TypstCanvasPage).toBe(0)
      expect(hundred.counts.landing.TypstCanvasPage).toBe(0)
      expect(hundred.counts.landing.App).toBe(0)
      expect(hundred.landingMs).toBeLessThan(TYPING_BOUNDS_MS.landing)
      expect(hundred.pressMs).toBeLessThan(TYPING_BOUNDS_MS.press)
   }, 120000)
})

// Undo and redo of text typed on the page: the memoir's first paragraph of the second page, pressed, then typed into
// through the page's text input and stepped with Ctrl+Z and Ctrl+Y from it.
describe('undo of text typed on the page', () => {
   interface TypedStage {
      hostRoot: unknown
      input:    HTMLElement
      nodeId:   string
   }

   async function pressParagraph(): Promise<TypedStage> {
      pageWidthPx = 760
      const document = buildMemoirDocument(20)
      const { hostRoot } = await mountMemoir(document, 20)
      const state = compile.state as TypstCompileState
      const region = (state.lastGoodResult?.clickMap ?? []).find(box => box.page === 1 && document.flow.some(node => node.id === box.id && node.kind === 'block' && node.type === 'p'))
      if (region === undefined) throw new Error('no paragraph on the second page')
      const button = (): HTMLElement | null => container.querySelector<HTMLElement>(`[data-region-id="${region.id}"]`)
      for (let waited = 0; button() === null && waited < 4000; waited += 20) await pause(20)
      const target = button()
      if (target === null) throw new Error('the paragraph has no region on the page')
      const pageBox = target.closest<HTMLElement>('[data-page-index]')?.getBoundingClientRect()
      target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, detail: 1, clientX: (pageBox?.left ?? 0) + 80, clientY: (pageBox?.top ?? 0) + 90 }))
      await pause(60)
      const input = container.querySelector<HTMLElement>('[data-typst-text-input]')
      if (input === null || editingSeam(hostRoot)?.textEditing === null) throw new Error('the press placed no caret')
      input.focus()
      return { hostRoot, input, nodeId: region.id }
   }

   /** One key per character, with no wait between them: the keys of a fast typist, before any hand-over. */
   function typeText(input: HTMLElement, text: string): void {
      for (const character of text) {
         input.dispatchEvent(new KeyboardEvent('keydown', { key: character, bubbles: true, cancelable: true }))
         input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: character, bubbles: true, cancelable: true }))
         input.dispatchEvent(new KeyboardEvent('keyup', { key: character, bubbles: true }))
      }
   }

   function pressControl(input: HTMLElement, key: 'z' | 'y'): void {
      input.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true }))
   }

   function textOf(stage: TypedStage): string | null {
      const document = editingSeam(stage.hostRoot)?.document
      const key = document === undefined ? null : geometryKeyOf(document, stage.nodeId, { kind: 'richText' })
      return document === undefined || key === null ? null : modelFieldOf(document, stage.nodeId, key)?.text ?? null
   }

   function caretOf(stage: TypedStage): { nodeId: string; offset: number } | null {
      const caret = editingSeam(stage.hostRoot)?.textCaret?.get()
      return caret === undefined || caret === null ? null : { nodeId: caret.target.nodeId, offset: caret.selection.caret.offset }
   }

   it('undoes one word with the caret back at its start, and redoes it with the caret at its end', async () => {
      const stage = await pressParagraph()
      const base = textOf(stage) as string
      const start = caretOf(stage)!.offset
      typeText(stage.input, 'abc def')
      await pause(80)
      expect(textOf(stage)).toBe(`${base.slice(0, start)}abc def${base.slice(start)}`)

      pressControl(stage.input, 'z')
      await pause(80)
      expect(textOf(stage)).toBe(`${base.slice(0, start)}abc ${base.slice(start)}`)
      expect(caretOf(stage)).toEqual({ nodeId: stage.nodeId, offset: start + 4 })
      expect(editingSeam(stage.hostRoot)?.textEditing?.nodeId).toBe(stage.nodeId)

      pressControl(stage.input, 'z')
      await pause(80)
      expect(textOf(stage)).toBe(base)
      expect(caretOf(stage)).toEqual({ nodeId: stage.nodeId, offset: start })

      pressControl(stage.input, 'y')
      await pause(80)
      expect(textOf(stage)).toBe(`${base.slice(0, start)}abc ${base.slice(start)}`)
      expect(caretOf(stage)).toEqual({ nodeId: stage.nodeId, offset: start + 4 })

      pressControl(stage.input, 'y')
      await pause(80)
      expect(textOf(stage)).toBe(`${base.slice(0, start)}abc def${base.slice(start)}`)
      expect(caretOf(stage)).toEqual({ nodeId: stage.nodeId, offset: start + 7 })
   }, 60000)

   it('undoes the newest keys when pressed before their hand-over, and loses none on redo', async () => {
      const stage = await pressParagraph()
      const base = textOf(stage) as string
      const start = caretOf(stage)!.offset
      typeText(stage.input, 'abc def')
      // No wait: the seven keys are committed, none rendered yet.
      pressControl(stage.input, 'z')
      await pause(80)
      expect(textOf(stage)).toBe(`${base.slice(0, start)}abc ${base.slice(start)}`)
      pressControl(stage.input, 'y')
      await pause(80)
      expect(textOf(stage)).toBe(`${base.slice(0, start)}abc def${base.slice(start)}`)
   }, 60000)

   it('undoes a split to the field and the caret it was pressed at', async () => {
      const stage = await pressParagraph()
      const base = textOf(stage) as string
      const start = caretOf(stage)!.offset
      const flowLength = editingSeam(stage.hostRoot)?.document.flow.length as number
      stage.input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertParagraph', bubbles: true, cancelable: true }))
      await pause(80)
      expect(editingSeam(stage.hostRoot)?.document.flow.length).toBe(flowLength + 1)
      expect(caretOf(stage)?.nodeId).not.toBe(stage.nodeId)

      pressControl(stage.input, 'z')
      await pause(80)
      expect(editingSeam(stage.hostRoot)?.document.flow.length).toBe(flowLength)
      expect(textOf(stage)).toBe(base)
      expect(caretOf(stage)).toEqual({ nodeId: stage.nodeId, offset: start })
      expect(editingSeam(stage.hostRoot)?.textEditing?.nodeId).toBe(stage.nodeId)
   }, 60000)

   it('keeps the caret at its place through Turn into List and back', async () => {
      const stage = await pressParagraph()
      const start = caretOf(stage)!.offset
      const turnInto = async (kind: string): Promise<void> => {
         container.querySelector<HTMLElement>('[data-typst-kind-label]')?.click()
         await pause(20)
         const row = [...document.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]')].find(element => element.textContent?.includes(kind))
         if (row === undefined) throw new Error(`no Turn into row ${kind}`)
         row.click()
         await pause(80)
      }
      await turnInto('List')
      const listed = editingSeam(stage.hostRoot)?.textCaret?.get()
      expect(listed?.target.field.kind).toBe('listItem')
      expect(listed?.selection.caret.offset).toBe(start)
      await turnInto('Paragraph')
      expect(editingSeam(stage.hostRoot)?.textEditing?.field).toEqual({ kind: 'richText' })
      expect(caretOf(stage)).toEqual({ nodeId: stage.nodeId, offset: start })
   }, 60000)
})
