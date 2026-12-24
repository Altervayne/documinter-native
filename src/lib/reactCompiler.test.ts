import { transformSync, type PluginItem } from '@babel/core'
import { reactCompilerPreset } from '@vitejs/plugin-react'
import { describe, expect, it } from 'vitest'

// The React Compiler leaves a component or hook that holds syntax it does not support as it is written, without a
// word in the build: nothing in it is memoized then, and no memo is written by hand here. This check compiles every
// component and hook with the preset of the build and fails on a skipped one.

const SOURCES = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true })

/** The files left uncompiled, and why. A file that compiles again leaves the list. */
const LEFT_OUT: Record<string, string> = {
   'hooks/useDocumentPages.ts':
      'keeps the layout a held render shows in a ref read and written during render, so the page stays frozen while a paragraph is typed in',
   'hooks/useNativeBinder.ts':
      'writes the open Binder to refs during render for its open, switch and delete flows, which read them after each wait; it renders only when the Binder changes',
   'organisms/WysiwygArea/index.tsx':
      'writes the focused paragraph to a ref during render, which the blur handlers read while the focus moves between fragments',
   'organisms/WysiwygArea/WysiwygBlock.tsx':
      'measures its element during render to place the insert picker, and the canvas that hands it its props is left out too',
}

// A component returns JSX and a hook calls one: a file with neither holds nothing to compile.
const HOOK_CALL = /\buse(?:[A-Z]\w*)?\s*(?:<[^()]*>)?\(/
const JSX = /<\/|\/>/

const TIME_LIMIT_MS = 240_000

interface CompilerDetail {
   reason?: string
   loc?:    { start?: { line: number } } | null
   details?: { loc?: { start?: { line: number } } | null }[]
}

interface CompilerEvent {
   kind:    string
   fnLoc?:  { start: { line: number } } | null
   reason?: string
   detail?: CompilerDetail & { options?: CompilerDetail }
}

const SKIPPED_KINDS = ['CompileError', 'CompileSkip', 'PipelineError']

function holdsReactCode(path: string, source: string): boolean {
   return HOOK_CALL.test(source) || (path.endsWith('.tsx') && JSX.test(source))
}

/** The build's compiler plugin, with its options and a logger that receives what it did with each function. */
function compilerPlugins(logEvent: (filename: string | null, event: CompilerEvent) => void): PluginItem[] {
   const preset = reactCompilerPreset().preset as () => { plugins: [string, object][] }
   const { plugins } = preset()
   return plugins.map(([name, options]) => [name, { ...options, logger: { logEvent } }])
}

function describeSkip(path: string, event: CompilerEvent): string {
   const detail = event.detail?.options ?? event.detail
   const line = detail?.loc?.start?.line ?? detail?.details?.[0]?.loc?.start?.line ?? event.fnLoc?.start.line ?? 0
   return `${path}:${line} ${detail?.reason ?? event.reason ?? event.kind}`
}

/** What the compiler skipped in a file, one line for each reason. */
function skipsOf(path: string, source: string): string[] {
   const events: CompilerEvent[] = []
   transformSync(source, {
      filename:   path,
      babelrc:    false,
      configFile: false,
      code:       false,
      parserOpts: { plugins: path.endsWith('.tsx') ? ['typescript', 'jsx'] : ['typescript'] },
      plugins:    compilerPlugins((_filename, event) => events.push(event)),
   })
   return events.filter(event => SKIPPED_KINDS.includes(event.kind)).map(event => describeSkip(path, event))
}

describe('the React Compiler', () => {
   it('says what it skips', () => {
      const source = 'export function useSample(run) {\n   const state = useState(0)\n   try { run() } finally { state[1](1) }\n   return state\n}\n'
      expect(skipsOf('hooks/useSample.ts', source)).toEqual([expect.stringMatching(/^hooks\/useSample\.ts:3 .*TryStatement/)])
   })

   it('compiles every component and hook but the listed ones', () => {
      const skipped = new Map<string, string[]>()
      for (const [path, source] of Object.entries(SOURCES)) {
         if (!holdsReactCode(path, source)) continue
         const name = path.replace(/^\/src\//, '')
         const skips = skipsOf(name, source)
         if (skips.length > 0) skipped.set(name, skips)
      }
      const unlisted = [...skipped].filter(([name]) => !(name in LEFT_OUT)).flatMap(([, skips]) => skips)
      const stale = Object.keys(LEFT_OUT).filter(name => !skipped.has(name)).map(name => `${name} compiles again or is gone: take it off the list`)
      expect([...unlisted, ...stale]).toEqual([])
   }, TIME_LIMIT_MS)
})
