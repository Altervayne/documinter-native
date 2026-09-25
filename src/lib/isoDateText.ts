/*
 * A calendar date typed as ISO text (YYYY-MM-DD), the only form a date field takes, so a day and a month are
 * never read in the wrong order. A date that does not exist (the 30th of February) is refused.
 */

export type IsoDateReading =
   | { kind: 'empty' }
   | { kind: 'date'; value: string }
   | { kind: 'invalid' }

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isExistingIsoDate(text: string): boolean {
   const match = ISO_DATE.exec(text)
   if (match === null) return false
   const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
   const date = new Date(Date.UTC(year, month - 1, day))
   return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function readIsoDateText(text: string): IsoDateReading {
   const trimmed = text.trim()
   if (trimmed === '') return { kind: 'empty' }
   return isExistingIsoDate(trimmed) ? { kind: 'date', value: trimmed } : { kind: 'invalid' }
}
