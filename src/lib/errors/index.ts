/*
 * The app's error channel: one process-wide instance every failure is reported to. See errorChannel.ts for
 * the channel itself, errorReport.ts for the text Copy details writes, and errorLogFile.ts for the log file.
 */

// -- Utils Imports --
import { createErrorChannel } from './errorChannel'
import { createErrorAttention } from './errorAttention'
import { createRenderErrorClaims } from './renderErrorClaims'
import { currentErrorEnvironment } from './errorEnvironment'
import { captureWindowErrors, rootErrorOptions } from './globalCapture'
import { startNativeErrorLog } from './nativeErrorLog'
import { isTauri } from '../platform'

// -- Type Imports --
import type { ErrorContext } from './errorContext'
import type { ErrorEntry } from './errorEntry'
import type { ErrorOperation } from './errorOperations'
import type { ErrorSink, ErrorSnapshot, ReportOptions } from './errorChannel'
import type { ErrorAttentionSnapshot } from './errorAttention'

// ####################
// # RE-EXPORTS       #
// ####################

export type { ErrorContext, ErrorSurface, ErrorTarget, ErrorTrigger } from './errorContext'
export type { ErrorEntry, ErrorKind, ErrorSource, ErrorEnvironment } from './errorEntry'
export type { ErrorOperation } from './errorOperations'
export type { EntryActions, ErrorChannel, ErrorSink, ErrorSnapshot, ReportOptions } from './errorChannel'
export type { ErrorAttentionSnapshot } from './errorAttention'
export type { ErrorArea, OperationLabelKey, OperationNames } from './errorLogView'
export { ERROR_OPERATIONS, describeOperation } from './errorOperations'
export { formatReport, formatReportLog, messageText } from './errorReport'
export { currentErrorEnvironment } from './errorEnvironment'
export { errorArea, errorCountText, firstSeenClock, lastSeenClock, logHeadline, logRowTime, operationLabelKey, operationName } from './errorLogView'
export { shouldToast } from './errorToastPolicy'
export { fillCounted, fillShown } from './shownText'
export { fileExtensionOf } from './errorContext'

// ####################
// # THE CHANNEL      #
// ####################

function newSessionId(): string {
   try {
      return crypto.randomUUID()
   } catch {
      return `session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
   }
}

/** The app's one channel. */
export const errorChannel = createErrorChannel({
   sessionId:        newSessionId(),
   now:              () => Date.now(),
   random:           () => Math.random(),
   utcOffsetMinutes: at => -new Date(at).getTimezoneOffset(),
   environment:      currentErrorEnvironment,
})

/** Records an app failure under `operation` and returns its entry. Never throws. A Typst error in the
 *  document itself is the document's state, not an app failure, and is never reported here. */
export function reportError(
   operation: ErrorOperation,
   error: unknown,
   context?: ErrorContext,
   options?: ReportOptions,
): ErrorEntry {
   return errorChannel.report(operation, error, context, options)
}

export function getErrorSnapshot(): ErrorSnapshot {
   return errorChannel.getSnapshot()
}

export function subscribeToErrors(listener: () => void): () => void {
   return errorChannel.subscribe(listener)
}

export function addErrorSink(sink: ErrorSink): () => void {
   return errorChannel.addSink(sink)
}

/** Empties the log: this session, the earlier sessions, and the file. */
export function clearErrorLog(): void {
   errorChannel.clear()
}

// ####################
// # ATTENTION        #
// ####################

/** The failures not yet seen in the log, and whether the log is open. */
const errorAttention = createErrorAttention()
errorChannel.addSink(errorAttention.sink)

export function getErrorAttention(): ErrorAttentionSnapshot {
   return errorAttention.getSnapshot()
}

export function subscribeToErrorAttention(listener: () => void): () => void {
   return errorAttention.subscribe(listener)
}

/** Opens the Error log (App shows its Main menu section when this store opens) and marks every failure so far as seen. */
export function openErrorLog(): void {
   errorAttention.openLog()
}

export function closeErrorLog(): void {
   errorAttention.closeLog()
}

// ####################
// # RENDER FAILURES  #
// ####################

/** Render failures the surface boundaries report themselves, kept out of the root's own report. */
const renderErrorClaims = createRenderErrorClaims()

/** Marks a render failure as reported by the boundary that caught it. */
export function claimRenderError(error: unknown): void {
   renderErrorClaims.claim(error)
}

// ####################
// # STARTUP          #
// ####################

/** Listens for uncaught script errors and unhandled rejections on the window. */
export function installGlobalErrorCapture(): () => void {
   return captureWindowErrors(window, errorChannel)
}

/** The `createRoot` options reporting render failures. */
export function rootErrorCaptureOptions() {
   return rootErrorOptions(errorChannel, renderErrorClaims)
}

/** Writes entries to the log file and loads the earlier sessions. Desktop only; never rejects. */
export async function startErrorLogPersistence(): Promise<void> {
   if (!isTauri()) return
   await startNativeErrorLog(errorChannel)
}
