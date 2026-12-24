// -- Utils Imports --
import { clsx } from '../../../lib/clsx'
import { lineTokens } from '../../../lib/typst/schemas/writtenNotation'

// -- Type Imports --
import type { LineToken } from '../../../lib/typst/schemas/writtenNotation'

const TOKEN_CLASS: Record<LineToken['kind'], string> = {
   name:    'font-semibold text-text',
   mark:    'text-muted',
   keyword: 'text-[var(--tok-kw)]',
   format:  'text-[var(--tok-num)]',
   comma:   'text-muted',
   note:    'text-muted',
   plain:   'text-text',
}

interface PaintedLineProps {
   text:     string
   /** Marks the types and the formats as ones a press opens the list of. */
   isChoice?: boolean
}

/** A line of the notation in its colors, letter for letter as wide as the text itself. */
export function PaintedLine({ text, isChoice = false }: PaintedLineProps) {
   return lineTokens(text).map((token, index) => {
      const isWord = isChoice && (token.kind === 'keyword' || token.kind === 'format')
      return <span key={index} data-choice={isWord ? '' : undefined} className={clsx(TOKEN_CLASS[token.kind], isWord && 'underline-offset-4 hover:underline')}>{token.text}</span>
   })
}
