import { describe, it, expect } from 'vitest'

import { createCompileScheduler } from './compileScheduler'

// A compile the test resolves or rejects by hand, so the order of events is fully controlled.
interface ManualRun {
   input:   string
   resolve: (output: string) => void
   reject:  (error: unknown) => void
}

// Drains every queued microtask (a macrotask runs only once the microtask queue is empty).
function flush(): Promise<void> {
   return new Promise(resolve => setTimeout(resolve, 0))
}

function setup() {
   const runs: ManualRun[] = []
   const events: string[] = []
   const scheduler = createCompileScheduler<string, string>({
      run: input => new Promise<string>((resolve, reject) => { runs.push({ input, resolve, reject }) }),
      onStart:   input => events.push(`start ${input}`),
      onSettle:  (output, input) => events.push(`settle ${input} -> ${output}`),
      onFailure: (_error, input) => events.push(`fail ${input}`),
      onIdle:    () => events.push('idle'),
   })
   return { scheduler, runs, events }
}

describe('createCompileScheduler', () => {
   it('starts a request made while idle on the next microtask', async () => {
      const { scheduler, runs, events } = setup()
      scheduler.request('a')
      expect(runs).toHaveLength(0)
      await flush()
      expect(runs.map(run => run.input)).toEqual(['a'])
      expect(events).toEqual(['start a'])
   })

   it('batches several same-tick requests into one run of the latest', async () => {
      const { scheduler, runs } = setup()
      scheduler.request('a')
      scheduler.request('b')
      scheduler.request('c')
      await flush()
      expect(runs.map(run => run.input)).toEqual(['c'])
   })

   it('coalesces requests made during a run to only the latest one', async () => {
      const { scheduler, runs, events } = setup()
      scheduler.request('a')
      await flush()
      scheduler.request('b')
      scheduler.request('c')
      scheduler.request('d')
      await flush()
      expect(runs).toHaveLength(1)

      runs[0].resolve('A')
      await flush()
      expect(runs.map(run => run.input)).toEqual(['a', 'd'])

      runs[1].resolve('D')
      await flush()
      expect(events).toEqual(['start a', 'settle a -> A', 'start d', 'settle d -> D', 'idle'])
   })

   it('settles results in request order, never letting an older one land last', async () => {
      const { scheduler, runs, events } = setup()
      scheduler.request('first')
      await flush()
      scheduler.request('second')
      runs[0].resolve('one')
      await flush()
      runs[1].resolve('two')
      await flush()
      const settled = events.filter(event => event.startsWith('settle'))
      expect(settled).toEqual(['settle first -> one', 'settle second -> two'])
   })

   it('keeps the queue moving after a failed compile', async () => {
      const { scheduler, runs, events } = setup()
      scheduler.request('broken')
      await flush()
      scheduler.request('fixed')
      runs[0].reject(new Error('compiler crashed'))
      await flush()
      expect(runs.map(run => run.input)).toEqual(['broken', 'fixed'])
      runs[1].resolve('ok')
      await flush()
      expect(events).toEqual(['start broken', 'fail broken', 'start fixed', 'settle fixed -> ok', 'idle'])
   })

   it('keeps the queue moving when the run throws synchronously', async () => {
      const inputs: string[] = []
      const failures: string[] = []
      const scheduler = createCompileScheduler<string, string>({
         run: input => {
            inputs.push(input)
            if (input === 'throws') throw new Error('sync failure')
            return Promise.resolve(input)
         },
         onSettle:  () => {},
         onFailure: (_error, input) => failures.push(input),
      })
      scheduler.request('throws')
      await flush()
      scheduler.request('next')
      await flush()
      expect(inputs).toEqual(['throws', 'next'])
      expect(failures).toEqual(['throws'])
   })

   it('reports idle only once the queue has drained', async () => {
      const { scheduler, runs, events } = setup()
      scheduler.request('a')
      await flush()
      scheduler.request('b')
      runs[0].resolve('A')
      await flush()
      expect(events).not.toContain('idle')
      runs[1].resolve('B')
      await flush()
      expect(events[events.length - 1]).toBe('idle')
   })

   it('reports nothing and starts nothing after dispose', async () => {
      const { scheduler, runs, events } = setup()
      scheduler.request('a')
      await flush()
      scheduler.request('b')
      scheduler.dispose()
      runs[0].resolve('A')
      await flush()
      scheduler.request('c')
      await flush()
      expect(runs.map(run => run.input)).toEqual(['a'])
      expect(events).toEqual(['start a'])
   })

   it('drops a request that was deferred but not started when disposed', async () => {
      const { scheduler, runs } = setup()
      scheduler.request('a')
      scheduler.dispose()
      await flush()
      expect(runs).toHaveLength(0)
   })

   it('holds the next compile until beforeNext lets it start, taking only the newest request meanwhile', async () => {
      const runs: ManualRun[] = []
      const starts: (() => void)[] = []
      const scheduler = createCompileScheduler<string, string>({
         run:        input => new Promise<string>((resolve, reject) => { runs.push({ input, resolve, reject }) }),
         onSettle:   () => {},
         beforeNext: start => { starts.push(start) },
      })
      scheduler.request('a')
      await flush()
      scheduler.request('b')
      runs[0].resolve('A')
      await flush()
      expect(runs.map(run => run.input)).toEqual(['a'])
      expect(starts).toHaveLength(1)
      scheduler.request('c')
      await flush()
      expect(runs.map(run => run.input)).toEqual(['a'])
      starts[0]()
      starts[0]()
      expect(runs.map(run => run.input)).toEqual(['a', 'c'])
   })

   it('never holds anything when nothing is pending', async () => {
      const starts: (() => void)[] = []
      const events: string[] = []
      const scheduler = createCompileScheduler<string, string>({
         run:        async input => input.toUpperCase(),
         onSettle:   () => {},
         onIdle:     () => events.push('idle'),
         beforeNext: start => { starts.push(start) },
      })
      scheduler.request('a')
      await flush()
      expect(starts).toHaveLength(0)
      expect(events).toEqual(['idle'])
   })
})
