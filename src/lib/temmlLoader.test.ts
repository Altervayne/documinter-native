import { describe, it, expect, vi } from 'vitest'

import { createTemmlLoader, type TemmlModule } from './temmlLoader'

const TEMML: TemmlModule = { renderToString: latex => `<math>${latex}</math>` }

describe('createTemmlLoader', () => {
   it('wakes every waiting equation when the load fails, with the reason, instead of leaving them loading', async () => {
      const onFailure = vi.fn()
      const loader = createTemmlLoader(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')), onFailure)
      const waiting = vi.fn()
      loader.onSettled(waiting)

      await loader.settled

      expect(waiting).toHaveBeenCalledTimes(1)
      expect(loader.isSettled()).toBe(true)
      expect(loader.module()).toBeNull()
      expect(loader.failure()).toBe('Failed to fetch dynamically imported module')
      expect(onFailure).toHaveBeenCalledTimes(1)
   })

   it('hands over the module of a load that worked, default export or not', async () => {
      const fromDefault = createTemmlLoader(async () => ({ default: TEMML }), () => {})
      const fromModule = createTemmlLoader(async () => TEMML, () => {})
      await Promise.all([fromDefault.settled, fromModule.settled])
      expect(fromDefault.module()).toBe(TEMML)
      expect(fromModule.module()).toBe(TEMML)
      expect(fromDefault.failure()).toBeNull()
   })

   it('calls a late subscriber at once', async () => {
      const loader = createTemmlLoader(async () => TEMML, () => {})
      await loader.settled
      const late = vi.fn()
      loader.onSettled(late)
      expect(late).toHaveBeenCalledTimes(1)
   })
})
