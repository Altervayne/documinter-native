import { describe, it, expect } from 'vitest'
import { normalizeError } from './normalizeError'

describe('normalizeError', () => {
   it('reads an Error with its stack and cause chain', () => {
      const root = new TypeError('disk gone')
      const error = new Error('Could not save', { cause: root })
      const normalized = normalizeError(error)
      expect(normalized.name).toBe('Error')
      expect(normalized.message).toBe('Could not save')
      expect(normalized.stack).toContain('Could not save')
      expect(normalized.causes).toEqual(['TypeError: disk gone'])
      expect(normalized.source).toBe('frontend')
   })

   it('reads a DOMException', () => {
      const normalized = normalizeError(new DOMException('The source image cannot be decoded.', 'EncodingError'))
      expect(normalized.name).toBe('EncodingError')
      expect(normalized.message).toBe('The source image cannot be decoded.')
   })

   it('keeps a Tauri string rejection as a native error', () => {
      const normalized = normalizeError('Could not write ~\\a.mint: Access is denied. (os error 5)')
      expect(normalized).toEqual({
         name: 'NativeError',
         message: 'Could not write ~\\a.mint: Access is denied. (os error 5)',
         causes: [],
         source: 'native',
      })
   })

   it('recognizes a Rust panic surfacing as a join error', () => {
      const normalized = normalizeError('task 12 panicked with message "the compile world mutex is not poisoned"')
      expect(normalized.name).toBe('RustPanic')
      expect(normalized.source).toBe('rust-panic')
   })

   it('reads a { message } object and keeps its other fields as a capped cause', () => {
      const normalized = normalizeError({ message: 'database is locked', code: 5, detail: 'x'.repeat(2000) })
      expect(normalized.message).toBe('database is locked')
      expect(normalized.source).toBe('native')
      expect(normalized.causes[0].startsWith('{"code":5')).toBe(true)
      expect(normalized.causes[0].length).toBeLessThanOrEqual(500)
   })

   it('reads anything else as text', () => {
      expect(normalizeError(undefined)).toMatchObject({ name: 'NonError', message: 'undefined' })
      expect(normalizeError(42)).toMatchObject({ name: 'NonError', message: '42' })
   })

   it('gathers an AggregateError and survives a cause cycle', () => {
      const aggregate = new AggregateError([new Error('first'), 'second'], 'several failed')
      expect(normalizeError(aggregate).causes).toEqual(['Error: first', 'second'])

      const looped = new Error('outer')
      ;(looped as Error & { cause: unknown }).cause = looped
      expect(normalizeError(looped).causes).toEqual([])
   })

   it('never throws on a value whose accessors throw', () => {
      const hostile = {
         get message(): string { throw new Error('boom') },
         toString(): string { throw new Error('boom') },
      }
      expect(() => normalizeError(hostile)).not.toThrow()
   })

   it('names an empty message by the error name', () => {
      expect(normalizeError(new RangeError('')).message).toBe('RangeError')
   })
})
