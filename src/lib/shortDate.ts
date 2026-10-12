/*
 * The short dates the error and recovery screens show the writer: the day and a short month name from a fixed
 * table, so "5 Oct 14:32" / "5 oct. 14:32" reads the same way in both languages, where "10/05" does not. The
 * reports copied for a developer keep ISO dates.
 */

// -- Type Imports --
import type { Lang } from './i18n'

// ####################
// # MONTHS           #
// ####################

const MONTH_NAMES: Record<Lang, readonly string[]> = {
   en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
   fr: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
}

function twoDigits(value: number): string {
   return String(value).padStart(2, '0')
}

// ####################
// # FORMATS          #
// ####################

/** `5 Oct 14:32` from an ISO date `YYYY-MM-DD` and a clock `hh:mm`. */
export function dayMonthTime(isoDate: string, clock: string, lang: Lang): string {
   const [, month, day] = isoDate.split('-').map(Number)
   return `${day} ${MONTH_NAMES[lang][month - 1]} ${clock}`
}

/** The local `YYYY-MM-DD` and `hh:mm` of an instant. */
export function localDateAndClock(at: number): { date: string; clock: string } {
   const local = new Date(at)
   return {
      date:  `${local.getFullYear()}-${twoDigits(local.getMonth() + 1)}-${twoDigits(local.getDate())}`,
      clock: `${twoDigits(local.getHours())}:${twoDigits(local.getMinutes())}`,
   }
}

/** The clock alone for an instant of the same local day as `now`, else the day, the month and the clock. */
export function shortWhen(at: number, now: number, lang: Lang): string {
   const then = localDateAndClock(at)
   if (then.date === localDateAndClock(now).date) return then.clock
   return dayMonthTime(then.date, then.clock, lang)
}
