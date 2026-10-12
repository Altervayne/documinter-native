/*
 * The desktop side of the error log: entries are written to a JSON-lines file in the app's log folder
 * (never the working folder), the earlier sessions are read back on start, and a Rust panic, which the
 * native panic hook has already written to the same file, arrives as an event and joins this session under
 * the id the hook gave it, so its two lines collapse into one entry.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { homeDir } from '@tauri-apps/api/path'

// -- Utils Imports --
import { createErrorLogFileSink, parseLogLines } from './errorLogFile'
import { setSystemName } from './errorEnvironment'

// -- Type Imports --
import type { ErrorChannel } from './errorChannel'

/** The event the native panic hook emits after writing its entry. */
export const RUST_PANIC_EVENT = 'rust-panic'

interface RustPanicPayload {
   id:         string
   message:    string
   backtrace?: string
}

/** Wires `channel` to the log file and the native panic event. Never rejects. */
export async function startNativeErrorLog(channel: ErrorChannel): Promise<void> {
   const sink = createErrorLogFileSink({
      append:    lines => invoke<void>('append_error_log', { lines }),
      clearFile: () => invoke<void>('clear_error_log'),
   })
   channel.addSink(sink)
   window.addEventListener('pagehide', () => { void sink.flush() })

   try {
      await listen<RustPanicPayload>(RUST_PANIC_EVENT, event => {
         const { id, message, backtrace } = event.payload
         channel.report('rust.panic', { name: 'RustPanic', message, stack: backtrace }, undefined, {
            source: 'rust-panic', id,
         })
      })
   } catch (failure) {
      console.error('Could not listen for native panics', failure)
   }

   try {
      setSystemName(await invoke<string>('platform_description'))
   } catch (failure) {
      console.error('Could not read the system name', failure)
   }

   try {
      channel.setHomeDirectory(await homeDir())
   } catch (failure) {
      console.error('Could not read the home folder', failure)
   }

   try {
      const lines = await invoke<string[]>('read_error_log')
      channel.loadEarlier(parseLogLines(lines))
   } catch (failure) {
      console.error('Could not read the error log', failure)
   }
}
