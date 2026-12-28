// -- Icon Imports --
import { ArrowRight, CircleCheck, TriangleAlert } from 'lucide-react'

// -- Lib Imports --
import { clsx } from '../../../../lib/clsx'

// -- Context Imports --
import { useLang } from '../../../../contexts/LangContext'

// -- Type Imports --
import type { T } from '../../../../lib/i18n'
import type { PaletteTheme, Role, SolvedPalette } from '../../../../lib/palette'

// ###########
// # HELPERS #
// ###########

/** What a role is to the user: the solver moves roles, the window names what they paint. */
function roleLabel(role: Role, t: T): string {
   switch (role) {
      case 'accentFill':
      case 'onAccent':    return t.roleButtons
      case 'accentText':  return t.roleLinks
      case 'muted':       return t.roleMuted
      case 'faint':       return t.roleFaint
      case 'bandText':
      case 'bandMuted':   return t.roleBand
      case 'tabIdle':
      case 'tabIdleText': return t.roleTabs
      case 'template':
      case 'onTemplate':  return t.roleTemplate
      case 'data':        return t.roleData
      case 'red':         return t.roleRed
      case 'yellow':      return t.roleYellow
      case 'green':       return t.roleGreen
      case 'frame':
      case 'canvas':
      case 'start':
      case 'panel':
      case 'panelHead':
      case 'dialog':
      case 'dialogSide':
      case 'strip':
      case 'footer':
      case 'window':
      case 'sheet':
      case 'raised':
      case 'control':
      case 'hover':
      case 'border':
      case 'tabActive':   return t.roleSurfaces
      default:            return t.roleText
   }
}

// #############
// # COMPONENT #
// #############

/**
 * What the solver did for both themes: either every pair passes, or what stays under its minimum and how close it
 * got (never a pass it did not reach); then every color it moved, from what to what.
 */
export function PaletteSolverSummary({ solved }: { solved: readonly SolvedPalette[] }) {
   const { t, lang } = useLang()
   const themeName = (theme: PaletteTheme): string => theme === 'dark' ? t.dark : t.light
   const ratioText = (ratio: number): string => `${ratio.toLocaleString(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}:1`
   const unmet = solved.flatMap(palette => palette.unmet.map(check => ({ check, theme: palette.theme })))
   const adjustments = solved.flatMap(palette => palette.adjustments)

   return (
      <div className="palette-solver-list" data-palette-solver="">
         {unmet.length === 0 ? (
            <div className="palette-solver-heading" data-palette-legible="">
               <CircleCheck size={13} />
               <span>{t.paletteLegible}</span>
            </div>
         ) : (
            <>
               <div className={clsx('palette-solver-heading', 'is-unsolved')} data-palette-unsolved="">
                  <TriangleAlert size={13} />
                  <span>{t.paletteUnsolved}</span>
               </div>
               {unmet.map(({ check, theme }) => (
                  <div key={`${theme}-${check.id}`}>
                     <span>{roleLabel(check.foreground, t)} ({themeName(theme)})</span>
                     <span className="palette-solver-value">{ratioText(check.ratio)} / {ratioText(check.minimum)}</span>
                  </div>
               ))}
            </>
         )}
         {adjustments.length > 0 && (
            <>
               <div className="palette-solver-heading mt-1"><span>{t.paletteAdjusted}</span></div>
               {adjustments.map(adjustment => (
                  <div key={`${adjustment.theme}-${adjustment.role}`} data-palette-adjustment={adjustment.role}>
                     <span className="palette-solver-swatch" style={{ background: adjustment.from }} />
                     <ArrowRight size={11} className="shrink-0" />
                     <span className="palette-solver-swatch" style={{ background: adjustment.to }} />
                     <span className="min-w-0 truncate">{roleLabel(adjustment.role, t)} ({themeName(adjustment.theme)})</span>
                     <span className="palette-solver-value">{adjustment.to}</span>
                  </div>
               ))}
            </>
         )}
      </div>
   )
}
