// -- React Imports --
import type { ReactNode } from 'react'

// ###########
// # HELPERS #
// ###########

/** Text lines of a paragraph, each as wide as its share of the column. */
export function Lines({ widths, variant }: { widths: readonly number[]; variant?: 'tinted' | 'tight' }) {
   return (
      <span className={`preview-lines${variant === undefined ? '' : ` is-${variant}`}`}>
         {widths.map((width, index) => <span key={index} className="preview-line" style={{ width: `${width}%` }} />)}
      </span>
   )
}

/** Rows of a list, a marker before each line. */
export function Rows({ widths, marker }: { widths: readonly number[]; marker: (index: number) => ReactNode }) {
   return (
      <span className="preview-rows">
         {widths.map((width, index) => (
            <span key={index} className="preview-row">
               {marker(index)}
               <span className="preview-row-line"><span className="preview-line" style={{ width: `${width}%` }} /></span>
            </span>
         ))}
      </span>
   )
}

export function Landscape() {
   return (
      <span className="preview-landscape">
         <span className="preview-sun" />
         <svg viewBox="0 0 120 60" preserveAspectRatio="none"><path d="M0 60 32 30 50 42 72 20 120 46 120 60z" /></svg>
      </span>
   )
}

export function CheckMark() {
   return <svg viewBox="0 0 10 10"><path d="M2 5.2 4.1 7.3 8 3" /></svg>
}
