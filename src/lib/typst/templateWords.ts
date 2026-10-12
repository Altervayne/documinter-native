/*
 * The words page template chrome shares across the page, the Block panel and Structure: the pages a template
 * list prints on, the chip naming them, a lock and what it leaves the filler, and a template's paper.
 */

// -- Utils Imports --
import { formatSize } from '../lengthUnits'
import { isCustomPaper, paperChoiceName } from './paperCatalog'

// -- Type Imports --
import type { PaperSize, PlacedLock } from './model/types'
import type { ShowsOn } from './templateMode'
import type { T } from '../i18n'
import type { LengthFormat } from '../lengthUnits'

/** A lock as the three-way control names it; Free is no lock. */
export type LockChoice = PlacedLock | 'free'

/** What a template node holds, for the lock's help line. */
export type LockedContent = 'slot' | 'image' | 'other'

export function showsOnLabel(showsOn: ShowsOn, t: T): string {
   switch (showsOn) {
      case 'every':     return t.typstTemplateEveryPage
      case 'first':     return t.typstTemplateFirstPage
      case 'following': return t.typstTemplateFollowingPages
   }
}

/** The chip naming the pages a template item prints on ("On every following page: page 2 and after"). */
export function scopeChipText(showsOn: ShowsOn, t: T): string {
   switch (showsOn) {
      case 'every':     return t.typstTemplateScopeEvery
      case 'first':     return t.typstTemplateScopeFirst
      case 'following': return t.typstTemplateScopeFollowing.replace('{page}', '2')
   }
}

export function lockLabel(lock: LockChoice, t: T): string {
   switch (lock) {
      case 'locked':   return t.typstTemplateLockLocked
      case 'position': return t.typstTemplateLockPosition
      case 'free':     return t.typstTemplateLockFree
   }
}

/** What a lock leaves the person filling the document in: nothing, typing or replacing, or everything. */
export function lockHelp(lock: LockChoice, content: LockedContent, t: T): string {
   if (lock === 'locked') return t.typstTemplateLockHelpLocked
   if (lock === 'free') return content === 'slot' ? t.typstTemplateLockHelpFreeSlot : t.typstTemplateLockHelpFree
   if (content === 'slot') return t.typstTemplateLockHelpSlot
   return content === 'image' ? t.typstTemplateLockHelpImage : t.typstTemplateLockHelpText
}

/** The lock after this one in the toolbar's cycle: Free, Position locked, Locked, and round again. */
export function nextLock(lock: LockChoice): LockChoice {
   return lock === 'free' ? 'position' : lock === 'position' ? 'locked' : 'free'
}

/** A template's paper and orientation as a tag ("A4 portrait"); a custom paper by its size ("Custom, 170 x 240 mm"). */
export function paperTag(paper: PaperSize, landscape: boolean, t: T, format: LengthFormat): string {
   if (isCustomPaper(paper)) return t.typstPaperCustomTag.replace('{size}', () => formatSize(paper.width, paper.height, format))
   return (landscape ? t.typstTemplateTagLandscape : t.typstTemplateTagPortrait).replace('{paper}', paperChoiceName(paper, t))
}
