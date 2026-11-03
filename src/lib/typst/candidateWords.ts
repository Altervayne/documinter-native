/*
 * The words of a selection candidate row, shared by the picker popover and the Select submenu: the head its group is
 * listed under, its muted chips and its label. A row names what a plain click there would select.
 */

// -- Utils Imports --
import { blockKindLabel } from './blockKinds'
import { formatLength } from '../lengthUnits'

// -- Type Imports --
import type { LengthFormat } from '../lengthUnits'
import type { T } from '../i18n'
import type { CandidateChip, CandidateGroup, SelectionCandidate } from './selectionCandidates'

// #############
// # CONSTANTS #
// #############

// A name in a row stays this short.
const NAME_LENGTH = 40

// ##############
// # PUBLIC API #
// ##############

export function candidateGroupHead(group: CandidateGroup, t: T): string {
   switch (group) {
      case 'front':  return t.typstTemplateItemsFront
      case 'text':   return t.typstPickerGroupText
      case 'back':   return t.typstPickerGroupBack
      case 'guides': return t.typstPickerGroupGuides
   }
}

function chipLabel(chip: CandidateChip, t: T): string {
   switch (chip) {
      case 'template': return t.typstPickerChipTemplate
      case 'flow':     return t.typstTemplateItemsFlowChip
      case 'locked':   return t.typstTemplateLockLocked
      case 'position': return t.typstTemplateLockPosition
   }
}

export function candidateChipLabels(candidate: SelectionCandidate, t: T): string[] {
   return candidate.chips.map(chip => chipLabel(chip, t))
}

/** "Rectangle", "Paragraph" or the text of a block, "Placed item: Stamp", "Page template, Letterhead", "Vertical
 *  guide, 170 mm". */
export function candidateLabel(candidate: SelectionCandidate, t: T, format: LengthFormat): string {
   switch (candidate.kind) {
      case 'guide': {
         const name = candidate.axis === 'vertical' ? t.typstGuideVertical : t.typstGuideHorizontal
         return t.typstPickerGuideRow.replace('{name}', () => name).replace('{length}', () => formatLength(candidate.mm, format))
      }
      case 'template':
         return t.typstPickerTemplateRow.replace('{name}', () => candidate.name)
      case 'node': {
         const kind = candidate.blockKind === 'placed' && candidate.isPageItem ? t.typstPanelPageItem : blockKindLabel(candidate.blockKind, t)
         if (candidate.name === '') return kind
         const name = candidate.name.slice(0, NAME_LENGTH)
         return candidate.blockKind === 'placed' ? t.typstMenuTitleNamed.replace('{kind}', () => kind).replace('{name}', () => name) : name
      }
   }
}
