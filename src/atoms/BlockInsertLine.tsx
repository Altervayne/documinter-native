/*
 * The insertion line of the Documint canvas: 2 px of the document accent on the top edge of the element it sits in,
 * where a dragged block or catalog card lands. The element must be positioned.
 */

export function BlockInsertLine() {
   return (
      <div
         className="absolute -top-px left-0 right-0 h-0.5 rounded-sm opacity-70 pointer-events-none"
         style={{ background: 'var(--doc-accent, var(--color-accent-fill))' }}
      />
   )
}
