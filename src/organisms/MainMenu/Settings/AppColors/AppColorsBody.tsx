// -- React Imports --
import type { CSSProperties } from 'react'

// -- Icon Imports --
import { Contrast, Palette, RotateCcw } from 'lucide-react'

// -- Lib Imports --
import { clsx } from '../../../../lib/clsx'
import {
   DEFAULT_INPUTS, PRESETS, ROLES, hexToOklch, isDefaultPalette, oklchToHex, roleVariable, sameColors,
   setAppPalette, solvePalette,
   type ContrastStep, type PaletteInputs, type PaletteTheme, type PresetId,
} from '../../../../lib/palette'

// -- Hook Imports --
import { useAppPalette } from '../../../../hooks/useAppPalette'

// -- Context Imports --
import { useLang } from '../../../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../../../atoms/Button'
import { Checkbox } from '../../../../atoms/Checkbox'
import { SegmentedIconToggle } from '../../../../atoms/SegmentedIconToggle'
import { Slider } from '../../../../atoms/Slider'
import { Switch } from '../../../../atoms/Switch'
import { PaletteMiniShell } from '../../../../molecules/PaletteMiniShell'
import { SettingsGroup, SettingsRow } from '../SettingsParts'
import { isShown, type SettingsFilter } from '../settingsFilter'
import { PaletteAccentField } from './PaletteAccentField'
import { PaletteShareField } from './PaletteShareField'
import { PaletteSolverSummary } from './PaletteSolverSummary'

// -- Style Imports --
import './appColors.css'

// -- Type Imports --
import type { T } from '../../../../lib/i18n'
import type { SettingsRowId } from '../settingsIndex'

// #############
// # CONSTANTS #
// #############

const QUICK_ACCENTS = ['#2dcea8', '#4c9a2a', '#1f8a96', '#3b82f6', '#8b5cf6', '#d9468f', '#e4572e', '#f5b316', '#7c8798', '#111827']
// Lighter picks for the dark accent: what a color too deep for a dark surface becomes.
const DARK_QUICK_ACCENTS = ['#3fe0b8', '#6cc04a', '#3fb8c4', '#7cb4ff', '#f08cc0', '#ff8a65', '#ffd25c', '#a3adbd']

const ROW_IDS: readonly SettingsRowId[] = [
   'colorsPresets', 'colorsAccent', 'colorsBandMode', 'colorsTint', 'colorsStrength', 'colorsAccentTint', 'colorsContrast', 'colorsPreview', 'colorsShare', 'colorsReset',
]

type ContrastValue = '-1' | '0' | '1'
type BandValue = 'color' | 'mono'

// ###########
// # HELPERS #
// ###########

function presetName(id: PresetId, t: T): string {
   switch (id) {
      case 'mint':     return t.presetMint
      case 'sage':     return t.presetSage
      case 'graphite': return t.presetGraphite
      case 'rose':     return t.presetRose
      case 'forest':   return t.presetForest
      case 'high':     return t.presetHigh
   }
}

/** A first dark accent when the option is turned on: the same color, lighter, so it reads on dark surfaces. */
function lighterAccent(hex: string): string {
   const color = hexToOklch(hex)
   return oklchToHex(Math.min(0.85, color.l + 0.12), color.c, color.h)
}

/** The dark palette's roles as inline variables, so the dark accent field is drawn on the dark panel. */
function darkGround(inputs: PaletteInputs): CSSProperties {
   const table = solvePalette(inputs, 'dark').table
   return Object.fromEntries(ROLES.map(role => [roleVariable(role), table[role]])) as CSSProperties
}

// #############
// # COMPONENT #
// #############

/** The App colors rows of the Appearance page: presets, the inputs, both themes checked, the share line, Back to Mint.
 *  Every change applies at once, so the band and the chrome around the page repaint as you go and the mini shells
 *  show the pick in both themes. A search draws only the rows it matched. */
export function AppColorsBody({ theme, filter }: { theme: PaletteTheme; filter: SettingsFilter }) {
   const { t } = useLang()
   const { inputs } = useAppPalette()
   const otherTheme: PaletteTheme = theme === 'dark' ? 'light' : 'dark'
   const solvedHere = solvePalette(inputs, theme)
   const solvedOther = solvePalette(inputs, otherTheme)

   function update(patch: Partial<PaletteInputs>): void {
      setAppPalette({ ...inputs, ...patch })
   }

   const shown = (id: SettingsRowId): boolean => isShown(filter, id)
   if (!ROW_IDS.some(shown)) return null

   return (
      <SettingsGroup title={t.appColorsTitle} filter={filter}>
         {filter.ids === null && <div className="px-4 py-3 text-xs leading-[1.4] text-muted">{t.paletteScope}</div>}

         {shown('colorsPresets') && (
            <SettingsRow id="colorsPresets" label={t.palettePresets} filter={filter} stacked>
               <div className="palette-preset-grid">
                  {PRESETS.map(preset => {
                     const selected = sameColors(preset.inputs, inputs)
                     return (
                        <button
                           key={preset.id}
                           type="button"
                           className={clsx('palette-preset-card', selected && 'is-selected')}
                           aria-pressed={selected}
                           data-palette-preset={preset.id}
                           onClick={() => update(preset.inputs)}
                        >
                           <PaletteMiniShell table={solvePalette({ ...preset.inputs, mono: inputs.mono, accentTint: inputs.accentTint }, theme).table} />
                           <span>{presetName(preset.id, t)}</span>
                        </button>
                     )
                  })}
               </div>
            </SettingsRow>
         )}

         {shown('colorsAccent') && (
            <SettingsRow id="colorsAccent" label={t.paletteCustom} filter={filter} stacked>
               <PaletteAccentField label={t.accent} value={inputs.accent} quickPicks={QUICK_ACCENTS} onChange={accent => update({ accent })} />

               <Checkbox
                  checked={inputs.darkAccent !== null}
                  label={<span className="text-xs text-text">{t.paletteDarkAccent}</span>}
                  onChange={checked => update({ darkAccent: checked ? lighterAccent(inputs.accent) : null })}
               />
               {inputs.darkAccent !== null && (
                  <div className="palette-dark-accent" style={darkGround(inputs)} data-palette-dark-accent="">
                     <PaletteAccentField
                        label={t.paletteDarkAccentLabel}
                        value={inputs.darkAccent}
                        quickPicks={DARK_QUICK_ACCENTS}
                        help={t.paletteDarkAccentHint}
                        onChange={darkAccent => update({ darkAccent })}
                     />
                  </div>
               )}
            </SettingsRow>
         )}

         {shown('colorsBandMode') && (
            <SettingsRow id="colorsBandMode" label={t.paletteBandMode} hint={t.paletteBandHint} filter={filter}>
               <SegmentedIconToggle<BandValue>
                  ariaLabel={t.paletteBandMode}
                  value={inputs.mono ? 'mono' : 'color'}
                  onChange={value => update({ mono: value === 'mono' })}
                  options={[
                     { value: 'color', label: t.paletteBandColor, icon: <Palette size={13} /> },
                     { value: 'mono',  label: t.paletteBandMono,  icon: <Contrast size={13} /> },
                  ]}
               />
            </SettingsRow>
         )}

         {shown('colorsTint') && (
            <SettingsRow id="colorsTint" label={t.paletteTint} filter={filter}>
               <div className="w-[300px] max-w-full">
                  <Slider
                     className="palette-hue-slider"
                     ariaLabel={t.paletteTint}
                     value={inputs.tintHue}
                     min={0}
                     max={359}
                     onChange={tintHue => update({ tintHue })}
                  />
               </div>
            </SettingsRow>
         )}

         {shown('colorsStrength') && (
            <SettingsRow id="colorsStrength" label={t.paletteStrength} filter={filter}>
               <div className="palette-range-row w-[300px] max-w-full">
                  <span className="app-colors-help">{t.paletteStrengthNone}</span>
                  <Slider
                     ariaLabel={t.paletteStrength}
                     value={inputs.tintStrength}
                     min={0}
                     max={100}
                     step={5}
                     onChange={tintStrength => update({ tintStrength })}
                  />
                  <span className="app-colors-help">{t.paletteStrengthMax}</span>
               </div>
            </SettingsRow>
         )}

         {shown('colorsAccentTint') && (
            <SettingsRow id="colorsAccentTint" label={t.paletteAccentTint} hint={t.paletteAccentTintHint} filter={filter}>
               <Switch checked={inputs.accentTint} onChange={accentTint => update({ accentTint })} ariaLabel={t.paletteAccentTint} />
            </SettingsRow>
         )}

         {shown('colorsContrast') && (
            <SettingsRow id="colorsContrast" label={t.paletteContrast} filter={filter}>
               <SegmentedIconToggle<ContrastValue>
                  ariaLabel={t.paletteContrast}
                  value={String(inputs.contrast) as ContrastValue}
                  onChange={value => update({ contrast: Number(value) as ContrastStep })}
                  options={[
                     { value: '-1', label: t.paletteSoft },
                     { value: '0',  label: t.paletteStandard },
                     { value: '1',  label: t.paletteHigh },
                  ]}
               />
            </SettingsRow>
         )}

         {shown('colorsPreview') && (
            <SettingsRow id="colorsPreview" label={t.palettePreview} filter={filter} stacked>
               <div className="palette-both-themes">
                  <figure>
                     <PaletteMiniShell table={solvedHere.table} />
                     <figcaption>{theme === 'dark' ? t.dark : t.light}</figcaption>
                  </figure>
                  <figure>
                     <PaletteMiniShell table={solvedOther.table} />
                     <figcaption>{otherTheme === 'dark' ? t.dark : t.light}</figcaption>
                  </figure>
               </div>
               <PaletteSolverSummary solved={[solvedHere, solvedOther]} />
            </SettingsRow>
         )}

         {shown('colorsShare') && (
            <SettingsRow id="colorsShare" label={t.paletteShare} filter={filter} stacked>
               <PaletteShareField inputs={inputs} onApply={setAppPalette} />
            </SettingsRow>
         )}

         {shown('colorsReset') && (
            <div data-setting-id="colorsReset" className="px-4 py-3">
               <Button
                  variant="ghost"
                  size="sm"
                  disabled={isDefaultPalette(inputs) && !inputs.mono}
                  onClick={() => setAppPalette(DEFAULT_INPUTS)}
               >
                  <RotateCcw size={13} />
                  {t.paletteReset}
               </Button>
            </div>
         )}
      </SettingsGroup>
   )
}
