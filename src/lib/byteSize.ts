/*
 * A file size for a sentence: whole kilobytes under a megabyte, megabytes to one decimal above, in the units and
 * the decimal separator of the language ("48 KB" and "2.4 MB", "48 Ko" and "2,4 Mo"). The number and its unit
 * are held together by a no-break space so a line never splits them.
 */

const KILOBYTE = 1024
const MEGABYTE = 1024 * 1024

const NO_BREAK_SPACE = String.fromCodePoint(0xa0)

export interface ByteSizeWords {
   kilobytes:        string
   megabytes:        string
   decimalSeparator: string
}

export function formatByteSize(bytes: number, words: ByteSizeWords): string {
   if (bytes < MEGABYTE) return `${Math.max(1, Math.round(bytes / KILOBYTE))}${NO_BREAK_SPACE}${words.kilobytes}`
   return `${(bytes / MEGABYTE).toFixed(1).replace('.', words.decimalSeparator)}${NO_BREAK_SPACE}${words.megabytes}`
}
