import { describe, it, expect, vi } from 'vitest'
import { createErrorLogFileSink, parseEntryLine, parseLogLines, serializeEntry } from './errorLogFile'
import { createTestChannel } from './errorTestSupport'

describe('error log lines', () => {
   it('round-trips an entry through its line', () => {
      const { channel } = createTestChannel()
      const entry = channel.report('export.typst.pdf', new Error('denied'), { surface: 'export-dialog', target: 'pdf' }, {
         shown: 'Impossible d\'exporter le PDF.',
      })
      const line = serializeEntry(entry)
      expect(line).not.toContain('\n')
      expect(parseEntryLine(line)).toEqual(JSON.parse(line))
      expect(parseEntryLine(line)).toMatchObject({ id: entry.id, message: 'denied', shown: 'Impossible d\'exporter le PDF.' })
   })

   it('rejects a torn or foreign line', () => {
      expect(parseEntryLine('{"id":"E-AAAA","operation":"document.open"')).toBeNull()
      expect(parseEntryLine('[1,2]')).toBeNull()
      expect(parseEntryLine('{"hello":"world"}')).toBeNull()
   })

   it('reads a line the native panic hook wrote', () => {
      const line = JSON.stringify({
         id: 'E-PN1C', sessionId: 'native-1', operation: 'rust.panic', kind: 'failure', source: 'rust-panic',
         name: 'RustPanic', message: 'panicked at src/typst_compile.rs:279:5: boom', causes: [], stack: 'frames',
         context: {}, firstSeen: 1, lastSeen: 1, utcOffsetMinutes: 0, count: 1, appVersion: '2.0.4',
         appTarget: 'desktop', platform: 'windows, x86_64', language: '',
      })
      expect(parseEntryLine(line)).toMatchObject({ id: 'E-PN1C', operation: 'rust.panic', source: 'rust-panic', stack: 'frames' })
   })

   it('keeps the newest line per id, in the order of the newest lines', () => {
      const { channel } = createTestChannel()
      const first = channel.report('document.open', 'a')
      const second = channel.report('document.save.manual', 'b')
      const repeated = channel.report('document.open', 'a')
      const entries = parseLogLines([serializeEntry(first), serializeEntry(second), 'garbage', serializeEntry(repeated)])
      expect(entries.map(entry => [entry.id, entry.count])).toEqual([[second.id, 1], [first.id, 2]])
   })
})

describe('createErrorLogFileSink', () => {
   function manualTimers() {
      const scheduled: (() => void)[] = []
      return {
         setTimer: (callback: () => void) => { scheduled.push(callback); return scheduled.length },
         clearTimer: () => undefined,
         fire: () => { for (const callback of scheduled.splice(0)) callback() },
      }
   }

   it('batches a burst into one write holding the latest state of each entry', async () => {
      const append = vi.fn(async (_lines: string[]) => undefined)
      const timers = manualTimers()
      const sink = createErrorLogFileSink({ append, clearFile: async () => undefined, ...timers })
      const { channel } = createTestChannel()
      channel.addSink(sink)
      channel.report('document.open', 'a')
      channel.report('document.open', 'a')
      channel.report('document.save.manual', 'b')
      expect(append).not.toHaveBeenCalled()
      timers.fire()
      await sink.flush()
      expect(append).toHaveBeenCalledTimes(1)
      const written = append.mock.calls[0][0].map(line => JSON.parse(line) as { count: number; message: string })
      expect(written.map(entry => [entry.message, entry.count])).toEqual([['a', 2], ['b', 1]])
   })

   it('sends a failed write to the console, never back into the channel', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const sink = createErrorLogFileSink({
         append: async () => { throw 'Access is denied. (os error 5)' },
         clearFile: async () => undefined,
         ...manualTimers(),
      })
      const { channel } = createTestChannel()
      channel.addSink(sink)
      channel.report('document.open', 'a')
      await sink.flush()
      expect(consoleError).toHaveBeenCalled()
      expect(channel.getSnapshot().session).toHaveLength(1)
      consoleError.mockRestore()
   })

   it('drops pending writes and empties the file on clear', async () => {
      const append = vi.fn(async (_lines: string[]) => undefined)
      const clearFile = vi.fn(async () => undefined)
      const sink = createErrorLogFileSink({ append, clearFile, ...manualTimers() })
      const { channel } = createTestChannel()
      channel.addSink(sink)
      channel.report('document.open', 'a')
      channel.clear()
      await sink.flush()
      expect(append).not.toHaveBeenCalled()
      expect(clearFile).toHaveBeenCalledTimes(1)
   })
})
