// -- Lib Imports --
import type { RoleTable } from '../lib/palette'

// -- Style Imports --
import './paletteMiniShell.css'

// #############
// # COMPONENT #
// #############

/**
 * A small picture of the app in a palette: the band over the title bar and the tab strip (the active tab in the
 * surface below it, an inactive one as its dull chip), the dock rail in the front surface, a grey panel with text
 * lines and a card holding a primary button, the canvas with a page. The page stays white and gray: a palette never
 * reaches the document.
 */
export function PaletteMiniShell({ table }: { table: RoleTable }) {
   return (
      <span className="palette-mini-shell" style={{ background: table.frame }} aria-hidden="true">
         <span className="palette-mini-band" style={{ background: table.band }} />
         <span className="palette-mini-strip" style={{ background: table.band }}>
            <i className="is-active" style={{ background: table.tabActive }} />
            <i style={{ background: table.tabIdle }} />
         </span>
         <span className="palette-mini-body">
            <span className="palette-mini-rail" style={{ background: table.frame }} />
            <span className="palette-mini-panel" style={{ background: table.panel }}>
               <i style={{ background: table.text, width: '70%' }} />
               <i style={{ background: table.muted, width: '55%' }} />
               <span className="palette-mini-card" style={{ background: table.raised }} data-palette-mini-card="">
                  <i style={{ background: table.muted, width: '80%' }} />
                  <span className="palette-mini-button" style={{ background: table.accentFill }} />
               </span>
            </span>
            <span className="palette-mini-canvas" style={{ background: table.canvas }}>
               <span className="palette-mini-page"><i style={{ width: '80%' }} /><i /><i style={{ width: '60%' }} /></span>
            </span>
         </span>
      </span>
   )
}
