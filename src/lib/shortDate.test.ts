import { describe, it, expect } from 'vitest'
import { dayMonthTime, localDateAndClock, shortWhen } from './shortDate'

describe('shortDate', () => {
   it('writes the day and a short month name, never a numeric month', () => {
      expect(dayMonthTime('2026-10-05', '14:32', 'en')).toBe('5 Oct 14:32')
      expect(dayMonthTime('2026-10-05', '14:32', 'fr')).toBe('5 oct. 14:32')
      expect(dayMonthTime('2026-02-28', '09:07', 'fr')).toBe('28 févr. 09:07')
      expect(dayMonthTime('2026-08-01', '00:00', 'fr')).toBe('1 août 00:00')
      expect(dayMonthTime('2026-12-31', '23:59', 'en')).toBe('31 Dec 23:59')
   })

   it('reads an instant on the local clock', () => {
      expect(localDateAndClock(new Date(2026, 9, 3, 9, 12).getTime())).toEqual({ date: '2026-10-03', clock: '09:12' })
   })

   it('says the clock alone for today and the date before, in both languages', () => {
      const now = new Date(2026, 9, 5, 15, 0).getTime()
      expect(shortWhen(new Date(2026, 9, 5, 14, 36).getTime(), now, 'en')).toBe('14:36')
      expect(shortWhen(new Date(2026, 9, 3, 9, 12).getTime(), now, 'en')).toBe('3 Oct 09:12')
      expect(shortWhen(new Date(2026, 9, 3, 9, 12).getTime(), now, 'fr')).toBe('3 oct. 09:12')
   })
})
