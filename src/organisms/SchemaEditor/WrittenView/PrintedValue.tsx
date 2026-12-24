// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../../lib/clsx'
import { formatFieldValue } from '../../../lib/typst/model/pressFormat'
import { itemCountLabel } from '../../../lib/typst/press/dataLabels'
import { PAPER_FONT } from './lineLayout'

// -- Type Imports --
import type { JsonValue } from '../../../lib/typst/model/jsonText'
import type { DataField } from '../../../lib/typst/model/types'

interface PrintedValueProps {
   field:     DataField
   /** Its value in the sample shown, the first item's for a field of a list. */
   value:     JsonValue | undefined
   /** False where the sample has nothing to hold a value in: no sample, or a list without items. */
   isAwaited: boolean
   isMisfit:  boolean
}

/** What the sample shown prints in a field: the value in its format, or that there is none. */
export function PrintedValue({ field, value, isAwaited, isMisfit }: PrintedValueProps) {
   const { t, lang } = useLang()
   const isEmpty = value === undefined || value === null || value === ''
   let content
   if (field.type === 'object') content = null
   else if (isEmpty) content = isAwaited ? <span className="font-sans text-[12.5px] text-muted italic">{t.schemaValueEmpty}</span> : null
   else if (Array.isArray(value)) content = itemCountLabel(value.length, t)
   else {
      const text = formatFieldValue(field, value, lang) ?? (typeof value === 'object' ? '' : String(value))
      content = field.type === 'color' && !isMisfit
         ? <><i className="mr-1.5 inline-block h-3 w-3 rounded-[3px] border border-border align-[-1px]" style={{ background: text }} />{text}</>
         : text
   }
   return <span data-printed="" className={clsx('truncate pl-4 text-right text-base leading-[29px]', isMisfit ? 'text-yellow' : 'text-text')} style={PAPER_FONT}>{content}</span>
}
