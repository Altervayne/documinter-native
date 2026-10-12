import { describe, it, expect } from 'vitest'
import { describePlatform } from './errorEnvironment'
import { ERROR_OPERATIONS, describeOperation, isErrorOperation } from './errorOperations'

describe('describePlatform', () => {
   it('reads the system, architecture and WebView2 version on Windows', () => {
      const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
         + 'Chrome/129.0.0.0 Safari/537.36 Edg/129.0.2792.65'
      expect(describePlatform(userAgent)).toBe('Windows NT 10.0, x64, WebView2 129.0.2792.65')
   })

   it('reads macOS and its WebKit', () => {
      const userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'
      expect(describePlatform(userAgent)).toBe('macOS 10.15.7, WebKit 605.1.15')
   })

   it('names the system as the native side reports it once known', () => {
      const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
         + 'Chrome/129.0.0.0 Safari/537.36 Edg/129.0.2792.65'
      expect(describePlatform(userAgent, 'Windows 11 Pro 10.0.26200'))
         .toBe('Windows 11 Pro 10.0.26200, x64, WebView2 129.0.2792.65')
   })

   it('falls back to the raw agent when nothing is recognized', () => {
      expect(describePlatform('SomeAgent/1.0')).toBe('SomeAgent/1.0')
   })
})

describe('error operations', () => {
   it('are stable dotted ids, each with an English description', () => {
      expect(ERROR_OPERATIONS.length).toBeGreaterThanOrEqual(60)
      for (const operation of ERROR_OPERATIONS) {
         expect(operation).toMatch(/^[a-z]+(\.[a-z0-9-]+)+$/)
         expect(describeOperation(operation)).not.toBe(operation)
         expect(describeOperation(operation)).toMatch(/^[\x20-\x7e]+$/)
      }
   })

   it('describes an id another build used by the id itself', () => {
      expect(isErrorOperation('binder.saveDocument')).toBe(false)
      expect(describeOperation('binder.saveDocument')).toBe('binder.saveDocument')
   })
})
