// -- Utils Imports --
import { matchRange } from '../../lib/native/binderSearch'

/** `text` with the part matching the search marked. */
export function HighlightedMatch({ text, query }: { text: string; query: string }) {
   const range = matchRange(text, query)
   if (range === null) return <>{text}</>
   return (
      <>
         {text.slice(0, range.start)}
         <mark className="rounded-sm bg-accent-fill/20 text-inherit">{text.slice(range.start, range.end)}</mark>
         {text.slice(range.end)}
      </>
   )
}
