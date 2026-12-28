import { describe, expect, it } from 'vitest'

// The accent is a signal, not a decoration: it marks a selection, a focus ring, the one primary button of a
// surface, an active indicator, a link or progress. Every other surface, hover and resting icon is neutral.
// These checks read the sources, so a stray accent class fails here instead of turning the shell mint again.

const SCRIPTS = import.meta.glob<string>('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })

// The test runner hands a stylesheet back empty, so the stylesheets are read from disk; the glob only lists them.
const FILE_SYSTEM = 'node:fs'
const { readFileSync } = await import(/* @vite-ignore */ FILE_SYSTEM) as { readFileSync: (path: URL, encoding: 'utf8') => string }
const SOURCE_ROOT = new URL('../', import.meta.url)
const STYLES = Object.fromEntries(Object.keys(import.meta.glob('/src/**/*.css'))
   .map(path => [path, readFileSync(new URL(path.replace(/^\/src\//, ''), SOURCE_ROOT), 'utf8')]))

type Role =
   | 'selection'  // the selected item, row, card or region
   | 'focus'      // a focus ring or a focused field's border
   | 'primary'    // the one primary button of a surface
   | 'active'     // the on segment, a toggle that is on, the current item, a drop target or a dragged item
   | 'link'       // a link, or a text action that reads as one
   | 'progress'   // a progress bar or spinner
   | 'brand'      // the logo mark beside the app name
   | 'swatch'     // a sample of the accent itself, offered as a color choice

/** Every file allowed to use the accent, its exact number of uses and why. */
const ALLOWED: Record<string, { uses: number; roles: Role[] }> = {
   'lib/selectedRow.ts':                                     { uses: 2,  roles: ['selection'] },
   'atoms/Button.tsx':                                       { uses: 2,  roles: ['primary'] },
   'atoms/SetDot.tsx':                                       { uses: 1,  roles: ['active'] },
   'atoms/Switch.tsx':                                       { uses: 2,  roles: ['active', 'focus'] },
   'atoms/TextInput.tsx':                                    { uses: 2,  roles: ['focus'] },
   'atoms/Toast.tsx':                                        { uses: 1,  roles: ['link'] },
   'molecules/BinderList/BinderRow.tsx':                     { uses: 3,  roles: ['active'] },
   'molecules/BinderList/BinderSearchField.tsx':             { uses: 1,  roles: ['focus'] },
   'molecules/BinderList/HighlightedMatch.tsx':              { uses: 1,  roles: ['selection'] },
   'molecules/BinderSwitcher.tsx':                           { uses: 1,  roles: ['active'] },
   'molecules/BlockTypePicker.tsx':                          { uses: 1,  roles: ['focus'] },
   'molecules/CatalogCard/CatalogCard.tsx':                  { uses: 7,  roles: ['selection', 'active'] },
   'molecules/CatalogCard/CatalogSearchHead.tsx':            { uses: 1,  roles: ['focus'] },
   'molecules/CodeLangPicker.tsx':                           { uses: 1,  roles: ['active'] },
   'molecules/ContextMenu.tsx':                              { uses: 1,  roles: ['focus'] },
   'molecules/ExportTypstFilesGroup.tsx':                    { uses: 1,  roles: ['active'] },
   'molecules/FormatToolbar.tsx':                            { uses: 4,  roles: ['active', 'focus', 'primary'] },
   'molecules/GuidePositionField.tsx':                       { uses: 1,  roles: ['focus'] },
   'molecules/MenuEntryRow.tsx':                             { uses: 2,  roles: ['active', 'focus'] },
   'molecules/MetaFieldColorPopover.tsx':                    { uses: 3,  roles: ['selection', 'swatch'] },
   'molecules/NewDocumentDialog/NewDocumentTypeCards.tsx':   { uses: 6,  roles: ['focus', 'selection'] },
   'molecules/NewDocumentDialog/TypstLibraryList.tsx':       { uses: 2,  roles: ['selection'] },
   'molecules/PromptDialog.tsx':                             { uses: 1,  roles: ['focus'] },
   'molecules/SampleSetSwitcher.tsx':                        { uses: 1,  roles: ['active'] },
   'molecules/SearchSelectMenu.tsx':                         { uses: 1,  roles: ['active'] },
   'molecules/SelectMenu.tsx':                               { uses: 2,  roles: ['focus', 'active'] },
   'molecules/TypstAnchorPin.tsx':                           { uses: 7,  roles: ['selection'] },
   'molecules/TypstCanvasPage.tsx':                          { uses: 5,  roles: ['selection', 'focus'] },
   'molecules/TypstCaret.tsx':                               { uses: 1,  roles: ['focus'] },
   'molecules/TypstCellOutline.tsx':                         { uses: 1,  roles: ['selection'] },
   'molecules/TypstColumnDividers.tsx':                      { uses: 7,  roles: ['selection', 'active'] },
   'molecules/TypstEditableName.tsx':                        { uses: 1,  roles: ['focus'] },
   'molecules/TypstInspectorField.tsx':                      { uses: 1,  roles: ['active'] },
   'molecules/TypstFloatingToolbar.tsx':                     { uses: 2,  roles: ['active'] },
   'molecules/TypstGuideDragLabels.tsx':                     { uses: 1,  roles: ['active'] },
   'molecules/TypstKindLabel.tsx':                           { uses: 1,  roles: ['active'] },
   'molecules/TypstLinesBanner.tsx':                         { uses: 1,  roles: ['active'] },
   'molecules/TypstMenuTargetMarks.tsx':                     { uses: 1,  roles: ['selection'] },
   'molecules/TypstPageBreakMarker.tsx':                     { uses: 3,  roles: ['selection'] },
   'molecules/TypstPageMark.tsx':                            { uses: 8,  roles: ['selection', 'active'] },
   'molecules/TypstPanelSection.tsx':                        { uses: 1,  roles: ['active'] },
   'molecules/TypstPlacedChrome.tsx':                        { uses: 13, roles: ['selection', 'active'] },
   'molecules/TypstTableLinesChrome.tsx':                    { uses: 7,  roles: ['selection', 'active'] },
   'molecules/TypstTextSelection.tsx':                       { uses: 1,  roles: ['selection'] },
   'molecules/TypstWidthHandles.tsx':                        { uses: 3,  roles: ['selection', 'active'] },
   'molecules/ViewMenu.tsx':                                 { uses: 3,  roles: ['active'] },
   'molecules/ViewMenuFlyout.tsx':                           { uses: 1,  roles: ['active'] },
   'molecules/errors/ErrorToast.tsx':                        { uses: 1,  roles: ['link'] },
   'molecules/typstPanelClasses.ts':                         { uses: 2,  roles: ['focus'] },
   'organisms/Binder/BinderControls.tsx':                    { uses: 9,  roles: ['active', 'focus'] },
   'organisms/Binder/BinderNav.tsx':                         { uses: 3,  roles: ['active', 'selection'] },
   'organisms/Binder/BinderNavFolder.tsx':                   { uses: 6,  roles: ['focus', 'selection', 'active'] },
   'organisms/Binder/DocumentCard.tsx':                      { uses: 3,  roles: ['selection', 'active'] },
   'organisms/Binder/TemplateCard.tsx':                      { uses: 1,  roles: ['primary'] },
   'organisms/Binder/index.tsx':                             { uses: 5,  roles: ['active'] },
   'organisms/BinderManager.tsx':                            { uses: 1,  roles: ['link'] },
   'organisms/DockGroupHeader.tsx':                          { uses: 1,  roles: ['active'] },
   'organisms/DockHost.tsx':                                 { uses: 5,  roles: ['active'] },
   'organisms/DockedWorkspace.tsx':                          { uses: 4,  roles: ['active'] },
   'organisms/DocumentTitleBar.tsx':                         { uses: 1,  roles: ['focus'] },
   'organisms/ExportModal.tsx':                              { uses: 2,  roles: ['active'] },
   'organisms/MainMenu/Home/index.tsx':                      { uses: 1,  roles: ['link'] },
   'organisms/MainMenu/SectionParts.tsx':                    { uses: 1,  roles: ['focus'] },
   'organisms/MainMenu/Settings/SettingsParts.tsx':          { uses: 1,  roles: ['selection'] },
   'organisms/MainMenu/Settings/index.tsx':                  { uses: 1,  roles: ['active'] },
   'organisms/SampleDataWindow/ColorCell.tsx':               { uses: 2,  roles: ['active', 'focus'] },
   'organisms/SampleDataWindow/ImageCell.tsx':               { uses: 3,  roles: ['active', 'selection', 'focus'] },
   'organisms/SampleDataWindow/SampleOutline.tsx':           { uses: 1,  roles: ['selection', 'focus'] },
   'organisms/SampleDataWindow/SampleValueInput.tsx':        { uses: 2,  roles: ['focus'] },
   'organisms/SampleDataWindow/index.tsx':                   { uses: 1,  roles: ['focus'] },
   'organisms/SaveTypstTemplateDialog.tsx':                  { uses: 1,  roles: ['focus'] },
   'organisms/SchemaEditor/CasesView/MisfitNote.tsx':        { uses: 2,  roles: ['link'] },
   'organisms/SchemaEditor/CasesView/RemovedCaseRow.tsx':    { uses: 2,  roles: ['link'] },
   'organisms/SchemaEditor/TextLink.tsx':                    { uses: 2,  roles: ['link'] },
   'organisms/SchemaEditor/WrittenView/ActiveLine.tsx':      { uses: 1,  roles: ['active'] },
   'organisms/SchemaEditor/WrittenView/SuggestionList.tsx':  { uses: 1,  roles: ['active'] },
   'organisms/SchemaPicker/PickerRow.tsx':                    { uses: 1,  roles: ['selection'] },
   'organisms/SchemaPicker/PickerSide.tsx':                   { uses: 1,  roles: ['focus'] },
   'organisms/TypstBlockPanel/CalloutColorField.tsx':        { uses: 1,  roles: ['selection'] },
   'organisms/TypstBlockPanel/StylePicker.tsx':              { uses: 1,  roles: ['focus'] },
   'organisms/TypstBlocksPanel/CatalogDragOverlay.tsx':      { uses: 3,  roles: ['active'] },
   'organisms/TypstCanvasBar.tsx':                           { uses: 3,  roles: ['active'] },
   'organisms/TypstDataPanel/FieldDragOverlay.tsx':          { uses: 1,  roles: ['active'] },
   'organisms/TypstDataPanel/FieldDropMarks.tsx':            { uses: 2,  roles: ['active'] },
   'organisms/TypstDataPanel/FieldEditor.tsx':               { uses: 3,  roles: ['focus', 'link'] },
   'organisms/TypstDataPanel/FieldRow.tsx':                  { uses: 3,  roles: ['active'] },
   'organisms/TypstDataPanel/SampleImagesSection.tsx':       { uses: 2,  roles: ['active', 'focus'] },
   'organisms/TypstDataPanel/SchemaDifferencePopover.tsx':   { uses: 1,  roles: ['link'] },
   'organisms/TypstDataPanel/index.tsx':                     { uses: 1,  roles: ['focus'] },
   'organisms/TypstGuidesSection/GuideCategoryGroup.tsx':    { uses: 2,  roles: ['active', 'focus'] },
   'organisms/TypstNewGuideWindow/GuideCategoryPicker.tsx':  { uses: 2,  roles: ['focus'] },
   'organisms/TypstNewGuideWindow/index.tsx':                { uses: 1,  roles: ['focus'] },
   'organisms/TypstPreviewPanel.tsx':                        { uses: 4,  roles: ['selection'] },
   'organisms/TypstRules/HiddenInSampleLine.tsx':            { uses: 2,  roles: ['link'] },
   'organisms/TypstRules/RuleWindow.tsx':                    { uses: 1,  roles: ['focus'] },
   'organisms/TypstSourcePane.tsx':                          { uses: 3,  roles: ['active', 'selection'] },
   'organisms/TypstTemplateItemsSection/TemplateItemFace.tsx': { uses: 1, roles: ['active'] },
   'organisms/TypstTemplateItemsSection/TemplateItemRow.tsx':  { uses: 2, roles: ['active'] },
   'organisms/TypstShapeSection/GradientStopsBar.tsx':       { uses: 2, roles: ['selection', 'focus'] },
   'organisms/TypstShapeSection/TilingPresetTiles.tsx':      { uses: 2, roles: ['active'] },
   'molecules/TypstPenOverlay.tsx':                          { uses: 2, roles: ['active'] },
   'molecules/TypstPathPointChrome.tsx':                     { uses: 1, roles: ['active'] },
   'organisms/TypstFooterBar/index.tsx':                     { uses: 1, roles: ['active'] },
   'organisms/UpdateDialog.tsx':                             { uses: 1,  roles: ['progress'] },
   'organisms/WorkspaceLayout.tsx':                          { uses: 3,  roles: ['active'] },
   'organisms/WysiwygArea/index.tsx':                        { uses: 3,  roles: ['active'] },
}

// The page regions outline on hover to show what a click selects (the accepted canvas look); no other hover
// takes the accent.
const HOVER_ALLOWED: Record<string, number> = {
   'molecules/TypstCanvasPage.tsx':        1,
   'molecules/TypstPageBreakMarker.tsx':   1,
   'organisms/TypstPreviewPanel.tsx':      1,
}

// The document page reads its own theme: a list marker there keeps its alpha.
const MUTED_ALPHA_ALLOWED = ['organisms/WysiwygArea/blocks/ListBlock.tsx']

const VARIANTS = String.raw`((?:[\w/-]+:|\[[^\]]*\]:)*)`
const ALPHA = String.raw`(?:\/(?:\d+|\[[^\]]+\]))?`
const ACCENT_CLASS = new RegExp(`^${VARIANTS}[a-z][\\w-]*?-accent-(?:fill|text)${ALPHA}$`)
const COLOR_UTILITY = '(?:bg|text|border(?:-[trblxy])?|ring|ring-offset|outline|fill|stroke|decoration|shadow|from|to|via|divide|caret|placeholder)'
const RETIRED_CLASS = new RegExp(`^${VARIANTS}${COLOR_UTILITY}-(?:accent|el|bg)${ALPHA}$`)
const RETIRED_VAR = /var\(--color-(?:accent|bg|el)\)|'--color-accent'/

/** The document's own accent, falling back to the app's: it themes the page, not the shell. */
function withoutDocumentAccent(source: string): string {
   return source.replaceAll('var(--doc-accent, var(--color-accent-fill))', 'var(--doc-accent)')
}

function tokens(source: string): string[] {
   return (withoutDocumentAccent(source).match(/[^\s'"`{}]+/g) ?? []).map(token => token.replace(/[,;]+$/, ''))
}

function isAccentUse(token: string): boolean {
   return ACCENT_CLASS.test(token) || token.includes('var(--color-accent-') || isPaperAccent(token)
}

/** The accent of the marks on the white page, read through its own property. */
function isPaperAccent(text: string): boolean {
   return text.includes('var(--paper-accent') || text.includes('-(--paper-accent)')
}

function variantsOf(token: string): string {
   return new RegExp(`^${VARIANTS}`).exec(token)?.[1] ?? ''
}

const SCRIPT_ENTRIES = Object.entries(SCRIPTS)
   .filter(([path]) => !path.includes('.test.'))
   .map(([path, source]) => [path.replace(/^\/src\//, ''), source] as const)

const STYLE_ENTRIES = Object.entries(STYLES).map(([path, source]) => [path.replace(/^\/src\//, ''), source] as const)

/** The rules of a stylesheet as [selector, declarations], innermost blocks only, comments removed. */
function cssRules(source: string): Array<[string, string]> {
   const bare = source.replace(/\/\*[\s\S]*?\*\//g, '')
   return Array.from(bare.matchAll(/([^{}]+)\{([^{}]*)\}/g), match => [match[1].trim(), match[2]] as [string, string])
}

describe('the accent', () => {
   it('reads no retired token', () => {
      const offenders: string[] = []
      for (const [path, source] of SCRIPT_ENTRIES) {
         for (const token of tokens(source)) {
            if (RETIRED_CLASS.test(token) || RETIRED_VAR.test(token)) offenders.push(`${path}: ${token}`)
         }
      }
      for (const [path, source] of STYLE_ENTRIES) {
         if (RETIRED_VAR.test(withoutDocumentAccent(source).replace(/\/\*[\s\S]*?\*\//g, ''))) offenders.push(path)
      }
      expect(offenders).toEqual([])
   })

   it('never paints a hover', () => {
      const offenders: string[] = []
      for (const [path, source] of SCRIPT_ENTRIES) {
         const hovers = tokens(source).filter(token => isAccentUse(token) && variantsOf(token).includes('hover'))
         if (hovers.length !== (HOVER_ALLOWED[path] ?? 0)) offenders.push(`${path}: ${hovers.join(' ')}`)
      }
      for (const [path, source] of STYLE_ENTRIES) {
         for (const [selector, declarations] of cssRules(withoutDocumentAccent(source))) {
            if (selector.includes(':hover') && (declarations.includes('--color-accent-') || isPaperAccent(declarations))) offenders.push(`${path}: ${selector}`)
         }
      }
      expect(offenders).toEqual([])
   })

   it('appears only where a file is allowed to use it', () => {
      const found: Record<string, number> = {}
      for (const [path, source] of SCRIPT_ENTRIES) {
         const uses = tokens(source).filter(isAccentUse).length
         if (uses > 0) found[path] = uses
      }
      const expected = Object.fromEntries(Object.entries(ALLOWED).filter(([, entry]) => entry.uses > 0).map(([path, entry]) => [path, entry.uses]))
      expect(found).toEqual(expected)
   })

   it('names a role for every allowed file', () => {
      for (const [path, entry] of Object.entries(ALLOWED)) {
         if (entry.uses > 0) expect(entry.roles.length, path).toBeGreaterThan(0)
      }
   })
})

describe('the muted tone', () => {
   it('is never thinned with an alpha: faint is the quiet tone', () => {
      const offenders = SCRIPT_ENTRIES
         .filter(([path, source]) => !MUTED_ALPHA_ALLOWED.includes(path) && tokens(source).some(token => /^(?:[\w/-]+:|\[[^\]]*\]:)*text-muted\//.test(token)))
         .map(([path]) => path)
      expect(offenders).toEqual([])
   })
})
