// -- React Imports --
import type { ComponentProps } from 'react'

// -- Library Imports --
import { ColorPicker as PiquaColorPicker } from 'react-piqua-color'
import type { ColorPickerLabels } from 'react-piqua-color'

// -- Context / Lib Imports --
import { useLang } from '../contexts/LangContext'
import type { T } from '../lib/i18n'

/** The package's accessible names in the app's language. Complete, so a name the package adds fails the build. */
function pickerLabels(t: T): Required<ColorPickerLabels> {
   return {
      saturationBrightness:      t.colorPickerSquare,
      saturationBrightnessValue: (saturation, brightness) => t.colorPickerSquareValue
         .replace('{saturation}', String(saturation))
         .replace('{brightness}', String(brightness)),
      hue:            t.colorPickerHue,
      opacity:        t.colorPickerOpacity,
      colorFormat:    t.colorPickerFormat,
      hexInput:       t.colorPickerHex,
      pickFromScreen: t.colorPickerFromScreen,
      copyHex:        t.colorPickerCopyHex,
      copied:         t.colorPickerCopied,
      red:            t.colorPickerRed,
      green:          t.colorPickerGreen,
      blue:           t.colorPickerBlue,
      saturation:     t.colorPickerSaturation,
      lightness:      t.colorPickerLightness,
      cyan:           t.colorPickerCyan,
      magenta:        t.colorPickerMagenta,
      yellow:         t.colorPickerYellow,
      black:          t.colorPickerBlack,
      clear:          t.colorPickerClear,
      noColor:        t.colorPickerNoColor,
   }
}

/** The one color picker of the app: the package's, named in the app's language. */
export function ColorPicker(props: Omit<ComponentProps<typeof PiquaColorPicker>, 'labels'>) {
   const { t } = useLang()
   return <PiquaColorPicker {...props} labels={pickerLabels(t)} />
}
