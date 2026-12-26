/*
 * How an entry reads in the error toast and the Error log section: the headline the writer saw, the area of
 * the app it came from, its times, and the name of its operation in the app language.
 * Pure, so the toast and the log show the same words.
 */

// -- Utils Imports --
import { describeOperation, isErrorOperation } from './errorOperations'
import { localParts } from './errorReport'
import { dayMonthTime } from '../shortDate'

// -- Type Imports --
import type { ErrorEntry } from './errorEntry'
import type { ErrorOperation } from './errorOperations'
import type { Lang } from '../i18n'

// ####################
// # TYPES            #
// ####################

/** The operation names of the app language, read by their i18n keys. */
export type OperationNames = Record<OperationLabelKey, string>

/** The part of the app an entry is filed under in the log. */
export type ErrorArea = 'binder' | 'panel' | 'export' | 'page'

/** The i18n keys of the operation names, in the app language. */
export type OperationLabelKey =
   | 'opSave'
   | 'opSaveSync'
   | 'opSaveAs'
   | 'opRestoreTitle'
   | 'opOpen'
   | 'opDuplicateTab'
   | 'opReloadFromDisk'
   | 'opCheckAgainstDisk'
   | 'opKeepMine'
   | 'opLoadDiskVersion'
   | 'opPromote'
   | 'opPromotePreview'
   | 'opRestoreTabs'
   | 'opMigrateSession'
   | 'opKeepTabsOnSwitch'
   | 'opKeepTabsOnClose'
   | 'opMeasurePages'
   | 'opPaginate'
   | 'opBinderRestore'
   | 'opBinderCreate'
   | 'opBinderOpen'
   | 'opBinderSwitch'
   | 'opBinderDelete'
   | 'opBinderLocate'
   | 'opBinderClose'
   | 'opBinderWatch'
   | 'opBinderSync'
   | 'opBinderSyncRead'
   | 'opLocateDocument'
   | 'opListDocuments'
   | 'opListFolders'
   | 'opDeleteDocument'
   | 'opRestoreDeleted'
   | 'opDuplicateDocument'
   | 'opMoveDocument'
   | 'opReorderDocuments'
   | 'opCreateFolder'
   | 'opRenameFolder'
   | 'opDeleteFolder'
   | 'opMoveFolder'
   | 'opReorderFolders'
   | 'opImportJson'
   | 'opImportIntoBinder'
   | 'opListTemplates'
   | 'opSaveTemplate'
   | 'opSaveTypstTemplate'
   | 'opRenameTemplate'
   | 'opDeleteTemplate'
   | 'opDuplicateTemplate'
   | 'opImportTemplate'
   | 'opExportTemplate'
   | 'opTemplateThumbnail'
   | 'opReadSchemas'
   | 'opOpenSchema'
   | 'opReadSchemaJson'
   | 'opSaveSchema'
   | 'opRenameSchema'
   | 'opDuplicateSchema'
   | 'opDeleteSchema'
   | 'opUpdateToSchema'
   | 'opOpenTin'
   | 'opMergeTin'
   | 'opReplaceWithTin'
   | 'opSaveBinderTin'
   | 'opSaveFolderTin'
   | 'opOpenLaunched'
   | 'opOpenOutsideBinder'
   | 'opOpenLaunchedTin'
   | 'opOpenLaunchedTemplate'
   | 'opOpenFile'
   | 'opImportBinder'
   | 'opExportHtml'
   | 'opCopyHtml'
   | 'opExportPdf'
   | 'opPrintPdf'
   | 'opExportMarkdown'
   | 'opExportMint'
   | 'opExportBinderHtml'
   | 'opExportBinderMarkdown'
   | 'opExportLayout'
   | 'opExportFonts'
   | 'opExportTypstFile'
   | 'opExportTypstFolder'
   | 'opPreviewTypstFolder'
   | 'opPrepareTypstExport'
   | 'opCompilePreview'
   | 'opCompileMath'
   | 'opRegisterImage'
   | 'opReleaseImages'
   | 'opDrawPageImage'
   | 'opLiftItem'
   | 'opInsertImage'
   | 'opShowTypstSource'
   | 'opImportSample'
   | 'opExportSample'
   | 'opLoadPickedImage'
   | 'opOpenLink'
   | 'opLoadMathRenderer'
   | 'opShowApp'
   | 'opShowPartOfApp'
   | 'opShowAppRecovered'
   | 'opShowWorkspace'
   | 'opShowMenuBar'
   | 'opShowTabs'
   | 'opShowBinder'
   | 'opShowTemplates'
   | 'opShowSchemas'
   | 'opShowMainMenu'
   | 'opShowPage'
   | 'opShowPanel'
   | 'opShowWindow'
   | 'opShowDialog'
   | 'opShowTypstEditor'
   | 'opShowNotifications'
   | 'opUnhandled'
   | 'opScriptError'
   | 'opNativeCrash'
   | 'opShowData'
   | 'opReadRecoveryCopies'
   | 'opCompareRecoveryCopy'
   | 'opUpdateRecoveryCopy'
   | 'opDeleteRecoveryCopy'
   | 'opRestoreRecoveryCopy'

// ####################
// # HEADLINE         #
// ####################

/** The first sentence the writer saw: the rest of a toast ("still here, not saved yet") goes stale in the
 *  log. An entry nobody was shown reads as its operation, named in `names` when given. */
export function logHeadline(entry: ErrorEntry, names?: OperationNames): string {
   if (entry.shown === undefined) return names === undefined ? describeOperation(entry.operation) : operationName(entry, names)
   const end = entry.shown.indexOf('. ')
   return end === -1 ? entry.shown : entry.shown.slice(0, end + 1)
}

// ####################
// # AREA             #
// ####################

const BINDER_PREFIXES = ['binder.', 'document.', 'session.', 'template.', 'schema.', 'tin.', 'launch.', 'import.', 'recovery.']
const PAGE_PREFIXES = ['typst.', 'pagination.']

export function errorArea(entry: ErrorEntry): ErrorArea | null {
   const { operation } = entry
   if (operation === 'render.dock-panel' || operation === 'render.window' || operation === 'render.typst-press') return 'panel'
   if (operation === 'render.workspace-pane') return 'page'
   if (operation === 'render.binder' || operation === 'render.templates' || operation === 'render.schemas') return 'binder'
   if (operation.startsWith('export.')) return 'export'
   if (PAGE_PREFIXES.some(prefix => operation.startsWith(prefix))) return 'page'
   if (BINDER_PREFIXES.some(prefix => operation.startsWith(prefix))) return 'binder'
   return null
}

// ####################
// # OPERATION NAME   #
// ####################

/** The translated name of every operation, keyed by its id. Operations that read the same in English share
 *  a name. */
const OPERATION_LABELS: Record<ErrorOperation, OperationLabelKey> = {
   'document.save.autosave':      'opSave',
   'document.save.manual':        'opSave',
   'document.save.sync':          'opSaveSync',
   'document.save-as':            'opSaveAs',
   'document.rename.revert':      'opRestoreTitle',
   'document.open':               'opOpen',
   'document.duplicate-tab':      'opDuplicateTab',
   'document.reload-from-disk':   'opReloadFromDisk',
   'document.disk-reconcile':     'opCheckAgainstDisk',
   'document.conflict.keep-mine': 'opKeepMine',
   'document.conflict.load-disk': 'opLoadDiskVersion',
   'document.promote':            'opPromote',
   'document.promote.preview':    'opPromotePreview',
   'session.restore-tabs':        'opRestoreTabs',
   'session.migrate-legacy':      'opMigrateSession',
   'recovery.read':               'opReadRecoveryCopies',
   'recovery.compare':            'opCompareRecoveryCopy',
   'recovery.update':             'opUpdateRecoveryCopy',
   'recovery.delete':             'opDeleteRecoveryCopy',
   'recovery.restore':            'opRestoreRecoveryCopy',
   'recovery.keep-on-switch':     'opKeepTabsOnSwitch',
   'recovery.keep-on-close':      'opKeepTabsOnClose',
   'pagination.measure':          'opMeasurePages',
   'pagination.paginate':         'opPaginate',
   'binder.restore':              'opBinderRestore',
   'binder.create':               'opBinderCreate',
   'binder.open':                 'opBinderOpen',
   'binder.switch':               'opBinderSwitch',
   'binder.delete':               'opBinderDelete',
   'binder.locate':               'opBinderLocate',
   'binder.dispose':              'opBinderClose',
   'binder.watch.start':          'opBinderWatch',
   'binder.watch.reconcile':      'opBinderSync',
   'binder.reconcile.read':       'opBinderSyncRead',
   'binder.locate-document':      'opLocateDocument',
   'binder.list-documents':       'opListDocuments',
   'binder.list-folders':         'opListFolders',
   'binder.document.delete':      'opDeleteDocument',
   'binder.document.delete-undo': 'opRestoreDeleted',
   'binder.document.duplicate':   'opDuplicateDocument',
   'binder.document.move':        'opMoveDocument',
   'binder.document.reorder':     'opReorderDocuments',
   'binder.folder.create':        'opCreateFolder',
   'binder.folder.rename':        'opRenameFolder',
   'binder.folder.delete':        'opDeleteFolder',
   'binder.folder.move':          'opMoveFolder',
   'binder.folder.reorder':       'opReorderFolders',
   'binder.import.json':          'opImportJson',
   'binder.import.file':          'opImportIntoBinder',
   'template.list':               'opListTemplates',
   'template.save':               'opSaveTemplate',
   'template.save-typst':         'opSaveTypstTemplate',
   'template.rename':             'opRenameTemplate',
   'template.delete':             'opDeleteTemplate',
   'template.duplicate':          'opDuplicateTemplate',
   'template.import':             'opImportTemplate',
   'template.export':             'opExportTemplate',
   'template.thumbnail':          'opTemplateThumbnail',
   'schema.list':                 'opReadSchemas',
   'schema.open':                 'opOpenSchema',
   'schema.save':                 'opSaveSchema',
   'schema.rename':               'opRenameSchema',
   'schema.duplicate':            'opDuplicateSchema',
   'schema.delete':               'opDeleteSchema',
   'schema.update':               'opUpdateToSchema',
   'schema.import':               'opReadSchemaJson',
   'tin.open':                    'opOpenTin',
   'tin.import.merge':            'opMergeTin',
   'tin.import.replace':          'opReplaceWithTin',
   'tin.export.binder':           'opSaveBinderTin',
   'tin.export.folder':           'opSaveFolderTin',
   'launch.open':                 'opOpenLaunched',
   'launch.open-loose':           'opOpenOutsideBinder',
   'launch.tin':                  'opOpenLaunchedTin',
   'launch.template':             'opOpenLaunchedTemplate',
   'import.file':                 'opOpenFile',
   'import.binder':               'opImportBinder',
   'export.html':                 'opExportHtml',
   'export.html-copy':            'opCopyHtml',
   'export.pdf':                  'opExportPdf',
   'export.pdf.native':           'opExportPdf',
   'export.typst.pdf':            'opExportPdf',
   'export.pdf.print':            'opPrintPdf',
   'export.markdown':             'opExportMarkdown',
   'export.mint':                 'opExportMint',
   'export.binder.html':          'opExportBinderHtml',
   'export.binder.markdown':      'opExportBinderMarkdown',
   'export.layout':               'opExportLayout',
   'export.fonts':                'opExportFonts',
   'export.typst.file':           'opExportTypstFile',
   'export.typst.folder':         'opExportTypstFolder',
   'export.typst.folder-preview': 'opPreviewTypstFolder',
   'export.typst.promote':        'opPrepareTypstExport',
   'typst.compile.preview':       'opCompilePreview',
   'typst.compile.math':          'opCompileMath',
   'typst.assets.register':       'opRegisterImage',
   'typst.assets.retain':         'opReleaseImages',
   'typst.page-image':            'opDrawPageImage',
   'typst.lift':                  'opLiftItem',
   'typst.image.insert':          'opInsertImage',
   'typst.source-pane':           'opShowTypstSource',
   'typst.sample.import':         'opImportSample',
   'typst.sample.export':         'opExportSample',
   'image.pick':                  'opLoadPickedImage',
   'link.open':                   'opOpenLink',
   'math.temml-load':             'opLoadMathRenderer',
   'render.uncaught':             'opShowApp',
   'render.root':                 'opShowApp',
   'render.caught':               'opShowPartOfApp',
   'render.recoverable':          'opShowAppRecovered',
   'render.app-body':             'opShowWorkspace',
   'render.header':               'opShowMenuBar',
   'render.tab-strip':            'opShowTabs',
   'render.binder':               'opShowBinder',
   'render.templates':            'opShowTemplates',
   'render.schemas':              'opShowSchemas',
   'render.main-menu':            'opShowMainMenu',
   'render.workspace-pane':       'opShowPage',
   'render.dock-panel':           'opShowPanel',
   'render.window':               'opShowWindow',
   'render.dialog':               'opShowDialog',
   'render.typst-press':          'opShowTypstEditor',
   'render.toasts':               'opShowNotifications',
   'unhandled.rejection':         'opUnhandled',
   'window.error':                'opScriptError',
   'rust.panic':                  'opNativeCrash',
}

/** The translated name of the entry's operation, or null for an operation this build does not know (an entry
 *  another build wrote to the log). */
export function operationLabelKey(entry: ErrorEntry): OperationLabelKey | null {
   if (entry.operation === 'render.dock-panel' && entry.context.panelId === 'data') return 'opShowData'
   return isErrorOperation(entry.operation) ? OPERATION_LABELS[entry.operation] : null
}

/** The name of the entry's operation in the app language, or its English description for an operation this
 *  build does not know. */
export function operationName(entry: ErrorEntry, names: OperationNames): string {
   const key = operationLabelKey(entry)
   return key === null ? describeOperation(entry.operation) : names[key]
}

// ####################
// # TIMES            #
// ####################

/** `hh:mm:ss` of the latest occurrence, as the writer's clock read it. */
export function lastSeenClock(entry: ErrorEntry): string {
   return localParts(entry.lastSeen, entry.utcOffsetMinutes).time
}

/** `hh:mm:ss` of the first occurrence. */
export function firstSeenClock(entry: ErrorEntry): string {
   return localParts(entry.firstSeen, entry.utcOffsetMinutes).time
}

/** The time a log row shows: the clock for this session, the day, the month and the clock for an earlier one
 *  (`5 Oct 14:32` / `5 oct. 14:32`). */
export function logRowTime(entry: ErrorEntry, earlierSession: boolean, lang: Lang): string {
   const { date, time } = localParts(entry.lastSeen, entry.utcOffsetMinutes)
   if (!earlierSession) return time
   return dayMonthTime(date, time.slice(0, 5), lang)
}

// ####################
// # COUNTS           #
// ####################

/** "1 error" / "3 errors" in the app language. */
export function errorCountText(count: number, labels: { logCountOne: string; logCountMany: string }): string {
   return count === 1 ? labels.logCountOne : labels.logCountMany.replace('{count}', String(count))
}
