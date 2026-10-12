import { describe, it, expect } from 'vitest'
import { shouldToast } from './errorToastPolicy'
import { createTestChannel } from './errorTestSupport'

describe('shouldToast', () => {
   it('toasts a failure the writer is shown', () => {
      const { channel } = createTestChannel()
      expect(shouldToast(channel.report('document.save.manual', 'locked', undefined, { shown: 'Couldn\'t save.' }))).toBe(true)
   })

   it('keeps unshown, degraded, render and toast entries out of the toasts', () => {
      const { channel } = createTestChannel()
      expect(shouldToast(channel.report('unhandled.rejection', 'late'))).toBe(false)
      expect(shouldToast(channel.report('export.pdf.native', 'fell back', undefined, { shown: 'x', kind: 'degraded' }))).toBe(false)
      expect(shouldToast(channel.report('render.dock-panel', 'crash', undefined, { shown: 'x', source: 'render' }))).toBe(false)
      expect(shouldToast(channel.report('render.caught', 'toast crash', { surface: 'toast' }, { shown: 'x' }))).toBe(false)
   })
})
