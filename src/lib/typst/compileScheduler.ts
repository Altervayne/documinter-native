/*
 * The compile scheduler: at most one compile in flight, and one pending slot that always holds the newest
 * request. A request while idle starts on the next microtask (so several same-tick requests collapse into
 * one), a request while busy overwrites the pending slot, and when the running compile settles the pending
 * one starts at once, or once `beforeNext` lets it. Intermediate requests are never run, and since runs are
 * strictly sequential a result can never land after a newer one. Framework-free so the queue can be tested
 * without React.
 */

// #########
// # TYPES #
// #########

export interface CompileSchedulerOptions<Input, Output> {
   /** Runs one compile. A rejection is reported through `onFailure` and never stalls the queue. */
   run:        (input: Input) => Promise<Output>
   /** A compile is about to run with this input. */
   onStart?:   (input: Input) => void
   /** A compile resolved. Called before the next pending compile starts. */
   onSettle:   (output: Output, input: Input) => void
   /** A compile rejected (or threw synchronously). */
   onFailure?: (error: unknown, input: Input) => void
   /** The queue drained: nothing is running and nothing is pending. */
   onIdle?:    () => void
   /** Defers the start of an idle request. Defaults to a microtask. */
   defer?:     (callback: () => void) => void
   /** Holds back the pending compile after one settles until `start` is called, so what the settled one changed can
    *  render first. Requests meanwhile only replace the pending one. Without it the pending compile starts at once. */
   beforeNext?: (start: () => void) => void
}

export interface CompileScheduler<Input> {
   /** Queues a compile of `input`, replacing any request that has not started yet. */
   request: (input: Input) => void
   /** Stops the queue: nothing pending starts, and a compile still running reports nothing. */
   dispose: () => void
}

type RunOutcome<Output> =
   | { ok: true;  output: Output }
   | { ok: false; error: unknown }

// ###########
// # FACTORY #
// ###########

export function createCompileScheduler<Input, Output>(
   options: CompileSchedulerOptions<Input, Output>,
): CompileScheduler<Input> {
   const defer = options.defer ?? queueMicrotask

   // Boxed so a pending `undefined` input is still distinguishable from an empty slot.
   let pending: { input: Input } | null = null
   let isRunning = false
   let isStartDeferred = false
   let isWaitingForNext = false
   let isDisposed = false

   function startNext(): void {
      if (isDisposed || isRunning || pending === null) return
      const { input } = pending
      pending = null
      isRunning = true
      options.onStart?.(input)
      void runOne(input)
   }

   async function runOne(input: Input): Promise<void> {
      let outcome: RunOutcome<Output>
      try {
         outcome = { ok: true, output: await options.run(input) }
      } catch (error) {
         outcome = { ok: false, error }
      }
      isRunning = false
      if (isDisposed) return
      // The next compile starts even when a callback throws, so a faulty consumer cannot wedge the queue.
      try {
         if (outcome.ok) options.onSettle(outcome.output, input)
         else options.onFailure?.(outcome.error, input)
      } finally {
         if (pending === null) options.onIdle?.()
         else if (options.beforeNext === undefined) startNext()
         else {
            isWaitingForNext = true
            options.beforeNext(() => {
               if (!isWaitingForNext) return
               isWaitingForNext = false
               startNext()
            })
         }
      }
   }

   function request(input: Input): void {
      if (isDisposed) return
      pending = { input }
      if (isRunning || isStartDeferred || isWaitingForNext) return
      isStartDeferred = true
      defer(() => {
         isStartDeferred = false
         startNext()
      })
   }

   function dispose(): void {
      isDisposed = true
      pending = null
   }

   return { request, dispose }
}
