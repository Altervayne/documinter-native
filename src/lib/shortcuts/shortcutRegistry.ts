/*
 * Every keyboard shortcut the app lists, as data: the chords that trigger an action, its wording and where it
 * applies. The Settings list, the menu hints and the pane toggles read it. It describes chords for display and for
 * the parity tests; each handler keeps its own matching rules (a letter by its character, then by its place on a
 * layout without Latin letters). Framework free.
 */

// -- Type Imports --
import type { T } from '../i18n'

// #########
// # TYPES #
// #########

export type ShortcutKey =
   // Matched by its character, then by its place on a layout without Latin letters.
   | { kind: 'letter'; letter: string }
   | { kind: 'char'; char: string }
   | { kind: 'named'; name: 'Enter' | 'Escape' | 'Delete' | 'Backspace' | 'Tab' | 'F10' | 'Menu' | 'ArrowUp' | 'ArrowDown' | 'Arrows' }
   // A pointer gesture: no key matcher reads it.
   | { kind: 'click' }

export interface ShortcutChord {
   ctrl?:  true
   shift?: true
   alt?:   true
   key:    ShortcutKey
}

export type ShortcutGroupId = 'app' | 'page' | 'documint' | 'clipboard' | 'zoom' | 'guides' | 'sample' | 'binder'

export type ShortcutId =
   | 'newDocument' | 'settings' | 'backToDocuments' | 'save' | 'export' | 'undo' | 'redo'
   | 'toggleWysiwyg' | 'toggleMarkdown' | 'toggleTypstCanvas' | 'toggleTypstSource'
   | 'nodeMenu' | 'editInWindow' | 'duplicate' | 'moveUp' | 'moveDown' | 'bringForward' | 'sendBackward' | 'bringToFront' | 'sendToBack'
   | 'delete' | 'rulers' | 'penTool' | 'pickStacked' | 'nextField' | 'previousField' | 'bold' | 'italic' | 'link'
   | 'blockSelectGrip' | 'blockSelectFromText' | 'blockPrevious' | 'blockNext' | 'blockEdit' | 'blockDelete'
   | 'cut' | 'copy' | 'paste'
   | 'zoomIn' | 'zoomOut' | 'zoomFitWidth' | 'zoomActual'
   | 'guides' | 'guideDelete' | 'guideNudge' | 'guideNudgeTen' | 'guideLetGo'
   | 'sampleAddBelow' | 'sampleIndent' | 'sampleOutdent' | 'sampleMoveUp' | 'sampleMoveDown' | 'sampleDelete'
   | 'sampleNewLine' | 'sampleRevert'
   | 'openBinder' | 'switchBinder' | 'folderConfirm' | 'folderCancel'

export interface ShortcutDefinition {
   id:        ShortcutId
   group:     ShortcutGroupId
   actionKey: keyof T
   /** Where the action applies, when that is narrower than its group. */
   hintKey?:  keyof T
   /** The alternatives, in the order they are listed; the first one is the hint a menu prints. */
   bindings:  readonly ShortcutChord[]
   /** Only the desktop app has the action. */
   nativeOnly?: true
}

export interface ShortcutGroup {
   id:       ShortcutGroupId
   titleKey: keyof T
   hintKey?: keyof T
}

// ###########
// # HELPERS #
// ###########

const letter = (value: string): ShortcutKey => ({ kind: 'letter', letter: value })
const char = (value: string): ShortcutKey => ({ kind: 'char', char: value })
const named = (name: Extract<ShortcutKey, { kind: 'named' }>['name']): ShortcutKey => ({ kind: 'named', name })
const click = (): ShortcutKey => ({ kind: 'click' })

// #############
// # CONSTANTS #
// #############

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
   { id: 'app',       titleKey: 'shortcutGroupApp' },
   { id: 'page',      titleKey: 'shortcutGroupPage', hintKey: 'shortcutGroupPageHint' },
   { id: 'documint',  titleKey: 'shortcutGroupDocumint', hintKey: 'shortcutGroupDocumintHint' },
   { id: 'clipboard', titleKey: 'shortcutGroupClipboard', hintKey: 'shortcutGroupClipboardHint' },
   { id: 'zoom',      titleKey: 'shortcutGroupZoom' },
   { id: 'guides',    titleKey: 'shortcutGroupGuides', hintKey: 'shortcutGroupGuidesHint' },
   { id: 'sample',    titleKey: 'shortcutGroupSample', hintKey: 'shortcutGroupSampleHint' },
   { id: 'binder',    titleKey: 'shortcutGroupBinder' },
]

/** Every shortcut, grouped and in the order the Settings list shows them. */
export const SHORTCUTS: readonly ShortcutDefinition[] = [
   { id: 'newDocument',     group: 'app', actionKey: 'shortcutActionNewDocument', bindings: [{ ctrl: true, key: letter('n') }] },
   { id: 'settings',        group: 'app', actionKey: 'shortcutActionSettings', bindings: [{ ctrl: true, key: char(',') }] },
   { id: 'backToDocuments', group: 'app', actionKey: 'shortcutActionBackToDocuments', hintKey: 'shortcutHintMainMenu', bindings: [{ key: named('Escape') }] },
   { id: 'save',            group: 'app', actionKey: 'shortcutActionSave', bindings: [{ ctrl: true, key: letter('s') }] },
   { id: 'export',          group: 'app', actionKey: 'shortcutActionExport', bindings: [{ ctrl: true, key: letter('e') }] },
   { id: 'undo',            group: 'app', actionKey: 'shortcutActionUndo', bindings: [{ ctrl: true, key: letter('z') }] },
   { id: 'redo',            group: 'app', actionKey: 'shortcutActionRedo', bindings: [{ ctrl: true, shift: true, key: letter('z') }, { ctrl: true, key: letter('y') }] },
   { id: 'toggleWysiwyg',   group: 'app', actionKey: 'shortcutActionToggleWysiwyg', hintKey: 'shortcutHintDocumint', bindings: [{ ctrl: true, shift: true, key: letter('d') }] },
   { id: 'toggleMarkdown',  group: 'app', actionKey: 'shortcutActionToggleMarkdown', hintKey: 'shortcutHintDocumint', bindings: [{ ctrl: true, shift: true, key: letter('k') }] },
   { id: 'toggleTypstCanvas', group: 'app', actionKey: 'shortcutActionToggleTypstCanvas', bindings: [{ ctrl: true, shift: true, key: letter('e') }] },
   { id: 'toggleTypstSource', group: 'app', actionKey: 'shortcutActionToggleTypstSource', hintKey: 'shortcutHintPreview', bindings: [{ ctrl: true, shift: true, key: letter('t') }] },

   { id: 'nodeMenu',     group: 'page', actionKey: 'shortcutActionNodeMenu', bindings: [{ shift: true, key: named('F10') }, { key: named('Menu') }] },
   { id: 'editInWindow', group: 'page', actionKey: 'shortcutActionEditText', bindings: [{ key: named('Enter') }] },
   { id: 'duplicate',    group: 'page', actionKey: 'shortcutActionDuplicate', bindings: [{ ctrl: true, key: letter('d') }] },
   { id: 'moveUp',       group: 'page', actionKey: 'shortcutActionMoveUp', bindings: [{ alt: true, key: named('ArrowUp') }] },
   { id: 'moveDown',     group: 'page', actionKey: 'shortcutActionMoveDown', bindings: [{ alt: true, key: named('ArrowDown') }] },
   { id: 'bringForward', group: 'page', actionKey: 'typstArrangeForward', bindings: [{ ctrl: true, key: named('ArrowUp') }, { ctrl: true, key: char(']') }] },
   { id: 'sendBackward',  group: 'page', actionKey: 'typstArrangeBackward', bindings: [{ ctrl: true, key: named('ArrowDown') }, { ctrl: true, key: char('[') }] },
   { id: 'bringToFront',  group: 'page', actionKey: 'typstArrangeFront', bindings: [{ ctrl: true, shift: true, key: named('ArrowUp') }, { ctrl: true, shift: true, key: char(']') }] },
   { id: 'sendToBack',    group: 'page', actionKey: 'typstArrangeBack', bindings: [{ ctrl: true, shift: true, key: named('ArrowDown') }, { ctrl: true, shift: true, key: char('[') }] },
   { id: 'delete',       group: 'page', actionKey: 'shortcutActionDelete', bindings: [{ key: named('Delete') }] },
   { id: 'rulers',       group: 'page', actionKey: 'shortcutActionRulers', bindings: [{ ctrl: true, key: letter('r') }] },
   { id: 'penTool',      group: 'page', actionKey: 'shortcutActionPenTool', bindings: [{ key: letter('p') }] },
   { id: 'pickStacked',  group: 'page', actionKey: 'shortcutActionPickStacked', bindings: [{ ctrl: true, key: click() }] },
   { id: 'nextField',     group: 'page', actionKey: 'shortcutActionNextField', hintKey: 'shortcutHintTypedText', bindings: [{ key: named('Tab') }] },
   { id: 'previousField', group: 'page', actionKey: 'shortcutActionPreviousField', hintKey: 'shortcutHintTypedText', bindings: [{ shift: true, key: named('Tab') }] },
   { id: 'bold',          group: 'page', actionKey: 'shortcutActionBold', hintKey: 'shortcutHintTypedText', bindings: [{ ctrl: true, key: letter('b') }] },
   { id: 'italic',        group: 'page', actionKey: 'shortcutActionItalic', hintKey: 'shortcutHintTypedText', bindings: [{ ctrl: true, key: letter('i') }] },
   { id: 'link',          group: 'page', actionKey: 'shortcutActionLink', hintKey: 'shortcutHintTypedText', bindings: [{ ctrl: true, key: letter('k') }] },

   { id: 'blockSelectGrip',     group: 'documint', actionKey: 'shortcutActionBlockSelectGrip', bindings: [{ key: click() }] },
   { id: 'blockSelectFromText', group: 'documint', actionKey: 'shortcutActionBlockSelectFromText', hintKey: 'shortcutHintTypingInBlock', bindings: [{ key: named('Escape') }] },
   { id: 'blockPrevious',       group: 'documint', actionKey: 'shortcutActionBlockPrevious', bindings: [{ key: named('ArrowUp') }] },
   { id: 'blockNext',           group: 'documint', actionKey: 'shortcutActionBlockNext', bindings: [{ key: named('ArrowDown') }] },
   { id: 'blockEdit',           group: 'documint', actionKey: 'shortcutActionBlockEdit', bindings: [{ key: named('Enter') }] },
   { id: 'blockDelete',         group: 'documint', actionKey: 'shortcutActionBlockDelete', bindings: [{ key: named('Delete') }] },

   { id: 'cut',   group: 'clipboard', actionKey: 'shortcutActionCut', bindings: [{ ctrl: true, key: letter('x') }] },
   { id: 'copy',  group: 'clipboard', actionKey: 'shortcutActionCopy', bindings: [{ ctrl: true, key: letter('c') }] },
   { id: 'paste', group: 'clipboard', actionKey: 'shortcutActionPaste', bindings: [{ ctrl: true, key: letter('v') }] },

   { id: 'zoomIn',       group: 'zoom', actionKey: 'shortcutActionZoomIn', bindings: [{ ctrl: true, key: char('=') }, { ctrl: true, key: char('+') }] },
   { id: 'zoomOut',      group: 'zoom', actionKey: 'shortcutActionZoomOut', bindings: [{ ctrl: true, key: char('-') }] },
   { id: 'zoomFitWidth', group: 'zoom', actionKey: 'shortcutActionZoomFitWidth', bindings: [{ ctrl: true, key: char('0') }] },
   { id: 'zoomActual',   group: 'zoom', actionKey: 'shortcutActionZoomActual', bindings: [{ ctrl: true, key: char('1') }] },

   { id: 'guides',        group: 'guides', actionKey: 'shortcutActionGuides', bindings: [{ ctrl: true, key: char(';') }] },
   { id: 'guideDelete',   group: 'guides', actionKey: 'shortcutActionGuideDelete', bindings: [{ key: named('Delete') }, { key: named('Backspace') }] },
   { id: 'guideNudge',    group: 'guides', actionKey: 'shortcutActionGuideNudge', hintKey: 'shortcutHintGuideArrows', bindings: [{ key: named('Arrows') }] },
   { id: 'guideNudgeTen', group: 'guides', actionKey: 'shortcutActionGuideNudgeTen', hintKey: 'shortcutHintGuideArrows', bindings: [{ shift: true, key: named('Arrows') }] },
   { id: 'guideLetGo',    group: 'guides', actionKey: 'shortcutActionGuideLetGo', bindings: [{ key: named('Escape') }] },

   { id: 'sampleAddBelow', group: 'sample', actionKey: 'shortcutActionSampleAddBelow', bindings: [{ key: named('Enter') }] },
   { id: 'sampleIndent',   group: 'sample', actionKey: 'shortcutActionSampleIndent', bindings: [{ key: named('Tab') }] },
   { id: 'sampleOutdent',  group: 'sample', actionKey: 'shortcutActionSampleOutdent', bindings: [{ shift: true, key: named('Tab') }] },
   { id: 'sampleMoveUp',   group: 'sample', actionKey: 'shortcutActionSampleMoveUp', bindings: [{ alt: true, key: named('ArrowUp') }] },
   { id: 'sampleMoveDown', group: 'sample', actionKey: 'shortcutActionSampleMoveDown', bindings: [{ alt: true, key: named('ArrowDown') }] },
   { id: 'sampleDelete',   group: 'sample', actionKey: 'shortcutActionSampleDelete', bindings: [{ key: named('Delete') }, { key: named('Backspace') }] },
   { id: 'sampleNewLine',  group: 'sample', actionKey: 'shortcutActionSampleNewLine', bindings: [{ shift: true, key: named('Enter') }] },
   { id: 'sampleRevert',   group: 'sample', actionKey: 'shortcutActionSampleRevert', bindings: [{ key: named('Escape') }] },

   { id: 'openBinder',    group: 'binder', actionKey: 'shortcutActionOpenBinder', bindings: [{ ctrl: true, key: letter('o') }] },
   { id: 'switchBinder',  group: 'binder', actionKey: 'shortcutActionSwitchBinder', hintKey: 'shortcutHintDesktop', bindings: [{ ctrl: true, shift: true, key: letter('o') }], nativeOnly: true },
   { id: 'folderConfirm', group: 'binder', actionKey: 'shortcutActionFolderConfirm', bindings: [{ key: named('Enter') }] },
   { id: 'folderCancel',  group: 'binder', actionKey: 'shortcutActionFolderCancel', bindings: [{ key: named('Escape') }] },
]

// ##########
// # LOOKUP #
// ##########

export function shortcutById(id: ShortcutId): ShortcutDefinition {
   const found = SHORTCUTS.find(definition => definition.id === id)
   if (found === undefined) throw new Error(`Unknown shortcut ${id}`)
   return found
}
