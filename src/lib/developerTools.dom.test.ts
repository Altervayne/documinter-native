// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// What an earlier build may have stored: every developer tool turned on.
const STORED = { 'documinter-typst-perf': '1', 'documinter-typst-lift': '1', 'documinter-typst-typing-bench': '1', 'documinter-typst-echo': 'off' }

/** The state of each tool as a build of `mode` reads it. */
async function toolsIn(mode: string) {
   vi.stubEnv('MODE', mode)
   vi.resetModules()
   const { isPerfTraceEnabled } = await import('./typst/perfTrace')
   const { isLiftTraceEnabled } = await import('./typst/liftTrace')
   const { isTypingBenchEnabled } = await import('./typst/typingBench')
   const { echoMode } = await import('./typst/echo/echoSwitch')
   return { perf: isPerfTraceEnabled(), lift: isLiftTraceEnabled(), bench: isTypingBenchEnabled(), echo: echoMode() }
}

beforeEach(() => { for (const [key, value] of Object.entries(STORED)) localStorage.setItem(key, value) })

afterEach(() => {
   localStorage.clear()
   vi.unstubAllEnvs()
   vi.resetModules()
})

describe('the developer tools', () => {
   it('are off in a release, whatever an earlier build stored', async () => {
      expect(await toolsIn('production')).toEqual({ perf: false, lift: false, bench: false, echo: 'gated' })
   })

   it.each(['development', 'trace'])('follow what is stored in a %s build', async mode => {
      expect(await toolsIn(mode)).toEqual({ perf: true, lift: true, bench: true, echo: 'off' })
   })
})
