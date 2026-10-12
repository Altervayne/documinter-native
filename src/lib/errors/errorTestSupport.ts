/*
 * Shared fixtures for the error channel tests: a channel with a fixed clock, ids and environment.
 */

// -- Utils Imports --
import { createErrorChannel } from './errorChannel'

// -- Type Imports --
import type { ErrorChannel } from './errorChannel'
import type { ErrorEnvironment } from './errorEntry'

export const TEST_ENVIRONMENT: ErrorEnvironment = {
   appVersion: '2.0.4',
   appBuild:   'a446c9e',
   appTarget:  'desktop',
   platform:   'Windows 11 Pro 10.0.26200, x64, WebView2 129.0.2792.65',
   language:   'fr',
}

/** 2026-10-05 14:31:40 at +02:00. */
export const TEST_START = Date.UTC(2026, 9, 5, 12, 31, 40)

export interface TestChannel {
   channel:  ErrorChannel
   /** Moves the fixed clock forward. */
   advance:  (milliseconds: number) => void
}

/** A channel whose clock starts at `TEST_START`, whose ids follow a fixed sequence, at +02:00. */
export function createTestChannel(capacity?: number, sessionId = 'session-test'): TestChannel {
   let now = TEST_START
   let seed = 0
   const channel = createErrorChannel({
      sessionId,
      now:              () => now,
      random:           () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 },
      utcOffsetMinutes: () => 120,
      environment:      () => TEST_ENVIRONMENT,
      capacity,
   })
   return { channel, advance: milliseconds => { now += milliseconds } }
}
