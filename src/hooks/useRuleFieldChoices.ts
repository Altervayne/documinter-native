/*
 * What the rule field picker lists where a rule is tested: the fields in reach there ("This row" inside a
 * repeat), filtered by what was typed, and what each row shows of the active sample (a value, an item count,
 * the number of fields of an object).
 */

// -- Context Imports --
import { useFieldChips } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { fieldAt } from '../lib/typst/model/dataPath'
import { matchRank } from '../lib/typst/press/fieldPicker'
import { itemCountLabel } from '../lib/typst/press/dataLabels'
import { ruleFieldEntries } from '../lib/typst/rules/ruleFieldEntries'

// -- Type Imports --
import type { RuleScope } from '../lib/typst/model/ruleChecks'
import type { DataFieldType, DataPath } from '../lib/typst/model/types'
import type { RuleFieldEntry } from '../lib/typst/rules/ruleFieldEntries'

export interface RuleFieldChoices {
   entriesFor: (query: string) => RuleFieldEntry[]
   valueOf:    (entry: RuleFieldEntry) => string
}

export function useRuleFieldChoices(scope: RuleScope, filter: { onlyType?: DataFieldType; exclude?: DataPath } = {}): RuleFieldChoices {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const chips = useFieldChips()
   const fields = document.press?.fields ?? []
   return {
      entriesFor: query => ruleFieldEntries(fields, query, {
         repeated:         scope.array,
         numbered:         scope.numbered,
         onlyType:         filter.onlyType,
         exclude:          filter.exclude,
         rowNumberMatches: matchRank(t.typstFieldRowNumber, query) > 0,
         outlineMatches:   matchRank(t.typstRuleOutlinePath, query) > 0,
         levelMatches:     matchRank(t.typstTreeChipLevel, query) > 0,
      }),
      valueOf: entry => {
         if (entry.isRowNumber) return '1, 2, 3'
         if (entry.builtIn === 'outline') return `${t.typstRuleOutlinePath}, ${t.typstRuleOutlinePathMeta}`
         if (entry.builtIn === 'level') return `${t.typstTreeChipLevel}, ${t.typstTreeChipLevelMeta}`
         if (entry.type === 'array') return itemCountLabel(chips?.itemCount(entry.path) ?? 0, t)
         if (entry.type === 'object') return t.typstRuleObjectFields.replace('{count}', String(fieldAt(fields, entry.path)?.fields?.length ?? 0))
         return chips?.valueOf(entry.path) ?? ''
      },
   }
}
