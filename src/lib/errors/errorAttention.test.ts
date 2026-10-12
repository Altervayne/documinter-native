import { describe, it, expect, vi } from 'vitest'
import { createErrorAttention } from './errorAttention'
import { createTestChannel } from './errorTestSupport'

function setup() {
   const { channel } = createTestChannel()
   const attention = createErrorAttention()
   channel.addSink(attention.sink)
   return { channel, attention }
}

describe('errorAttention', () => {
   it('counts each failure once, however often it repeats', () => {
      const { channel, attention } = setup()
      channel.report('document.save.autosave', 'locked')
      channel.report('document.save.autosave', 'locked')
      expect(attention.getSnapshot().unseen).toBe(1)
      channel.report('export.typst.pdf', 'busy')
      expect(attention.getSnapshot().unseen).toBe(2)
   })

   it('never counts a degraded entry', () => {
      const { channel, attention } = setup()
      channel.report('export.pdf.native', 'no WebView2', undefined, { kind: 'degraded' })
      expect(attention.getSnapshot().unseen).toBe(0)
   })

   it('clears the count when the log opens and holds it at zero while open', () => {
      const { channel, attention } = setup()
      channel.report('document.open', 'missing')
      attention.openLog()
      expect(attention.getSnapshot()).toEqual({ unseen: 0, logOpen: true })
      channel.report('document.open', 'missing')
      channel.report('tin.open', 'corrupt')
      expect(attention.getSnapshot().unseen).toBe(0)
      attention.closeLog()
      channel.report('tin.open', 'corrupt')
      expect(attention.getSnapshot()).toEqual({ unseen: 1, logOpen: false })
   })

   it('clears with the log and tells its listeners once per change', () => {
      const { channel, attention } = setup()
      const listener = vi.fn()
      attention.subscribe(listener)
      channel.report('document.open', 'missing')
      channel.report('document.open', 'missing')
      expect(listener).toHaveBeenCalledTimes(1)
      channel.clear()
      expect(attention.getSnapshot().unseen).toBe(0)
      expect(listener).toHaveBeenCalledTimes(2)
   })
})
