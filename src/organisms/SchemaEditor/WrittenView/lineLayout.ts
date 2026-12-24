/** The columns every line and the head above them share: uses, change bar, fold, text, value. */
export const LINE_GRID = 'grid grid-cols-[62px_3px_22px_minmax(0,1fr)_280px] items-center pr-5'

/** The values are shown in the documents' serif. */
export const PAPER_FONT = { fontFamily: "'Libertinus Serif', Georgia, serif" }

export function indentOf(depth: number): string {
   return `${depth * 2}ch`
}
