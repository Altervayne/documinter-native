/*
 * The operations an app failure can be reported under. Each id is a stable dotted name: release stacks are
 * minified, so the operation is what tells a reader where a failure happened, and the log and the reports
 * search on it. Ids are never renamed once shipped; a new failure point adds a new id.
 *
 * Every id carries an English description for the "What failed" line of a report. Report labels stay in
 * English whatever the app language, so a developer can read and search them.
 */

// ####################
// # OPERATIONS       #
// ####################

/** English description of each operation, keyed by its id. The keys are the closed set of operations. */
const OPERATION_DESCRIPTIONS = {
   // ==== Documents: save, open, session ====
   'document.save.autosave':        'Saving a document',
   'document.save.manual':          'Saving a document',
   'document.save.sync':            'Reading back a saved document',
   'document.save-as':              'Saving a document under a new name',
   'document.rename.revert':        'Restoring a document title',
   'document.open':                 'Opening a document',
   'document.duplicate-tab':        'Duplicating a tab',
   'document.reload-from-disk':     'Reloading a document from disk',
   'document.disk-reconcile':       'Checking a document against the disk',
   'document.conflict.keep-mine':   'Keeping my version of a document',
   'document.conflict.load-disk':   'Loading the disk version of a document',
   'document.promote':              'Converting a document to Typst',
   'document.promote.preview':      'Previewing a conversion to Typst',
   'session.restore-tabs':          'Restoring the open tabs',
   'session.migrate-legacy':        'Migrating the saved session',
   'recovery.read':                 'Reading the recovery copies',
   'recovery.compare':              'Comparing a recovery copy with its file',
   'recovery.update':               'Updating a recovery copy',
   'recovery.delete':               'Deleting a recovery copy',
   'recovery.restore':              'Restoring a recovery copy',
   'recovery.keep-on-switch':       'Keeping the never-saved tabs for a Binder switch',
   'recovery.keep-on-close':        'Keeping unsaved work while the app closes',
   'pagination.measure':            'Measuring the pages',
   'pagination.paginate':           'Laying out the pages',

   // ==== Binder ====
   'binder.restore':                'Reopening the Binder',
   'binder.create':                 'Creating a Binder',
   'binder.open':                   'Opening a Binder',
   'binder.switch':                 'Switching Binders',
   'binder.delete':                 'Deleting a Binder',
   'binder.locate':                 'Locating a moved Binder folder',
   'binder.dispose':                'Closing a Binder',
   'binder.watch.start':            'Watching the Binder folder',
   'binder.watch.reconcile':        'Syncing the Binder with the folder',
   'binder.reconcile.read':         'Reading a document file while syncing the Binder',
   'binder.locate-document':        'Finding the folder of a document',
   'binder.list-documents':         'Listing the documents',
   'binder.list-folders':           'Listing the folders',
   'binder.document.delete':        'Deleting a document',
   'binder.document.delete-undo':   'Restoring a deleted document',
   'binder.document.duplicate':     'Duplicating a document',
   'binder.document.move':          'Moving a document',
   'binder.document.reorder':       'Reordering documents',
   'binder.folder.create':          'Creating a folder',
   'binder.folder.rename':          'Renaming a folder',
   'binder.folder.delete':          'Deleting a folder',
   'binder.folder.move':            'Moving a folder',
   'binder.folder.reorder':         'Reordering folders',
   'binder.import.json':            'Importing a JSON document',
   'binder.import.file':            'Importing a file into the Binder',

   // ==== Templates ====
   'template.list':                 'Listing the templates',
   'template.save':                 'Saving a template',
   'template.save-typst':           'Saving a Typst template',
   'template.rename':               'Renaming a template',
   'template.delete':               'Deleting a template',
   'template.duplicate':            'Duplicating a template',
   'template.import':               'Importing a template',
   'template.export':               'Exporting a template',
   'template.thumbnail':            'Drawing a template thumbnail',

   // ==== Schemas ====
   'schema.list':                   'Reading the schemas',
   'schema.open':                   'Opening a schema',
   'schema.save':                   'Saving a schema',
   'schema.rename':                 'Renaming a schema',
   'schema.duplicate':              'Duplicating a schema',
   'schema.delete':                 'Deleting a schema',
   'schema.update':                 'Updating a document to its schema',
   'schema.import':                 'Reading the fields of a schema from a JSON file',

   // ==== Tins ====
   'tin.open':                      'Opening a Tin',
   'tin.import.merge':              'Merging a Tin into the Binder',
   'tin.import.replace':            'Replacing the Binder with a Tin',
   'tin.export.binder':             'Saving the Binder as a Tin',
   'tin.export.folder':             'Saving a folder as a Tin',

   // ==== Launch and file imports ====
   'launch.open':                   'Opening a launched file',
   'launch.open-loose':             'Opening a file outside the Binder',
   'launch.tin':                    'Opening a launched Tin',
   'launch.template':               'Opening a launched template',
   'import.file':                   'Opening a file',
   'import.binder':                 'Importing into the Binder',

   // ==== Exports ====
   'export.html':                   'Exporting to HTML',
   'export.html-copy':              'Copying the HTML',
   'export.pdf':                    'Exporting to PDF',
   'export.pdf.native':             'Exporting to PDF',
   'export.pdf.print':              'Printing to PDF',
   'export.markdown':               'Exporting to Markdown',
   'export.mint':                   'Exporting the document file',
   'export.binder.html':            'Exporting a Binder document to HTML',
   'export.binder.markdown':        'Exporting a Binder document to Markdown',
   'export.layout':                 'Laying out the export',
   'export.fonts':                  'Loading the export fonts',
   'export.typst.pdf':              'Exporting to PDF',
   'export.typst.file':             'Exporting the Typst source',
   'export.typst.folder':           'Exporting the Typst folder',
   'export.typst.folder-preview':   'Previewing the Typst folder',
   'export.typst.promote':          'Preparing the Typst export',

   // ==== Typst pipeline (system failures, never the document's own errors) ====
   'typst.compile.preview':         'Compiling the page preview',
   'typst.compile.math':            'Compiling an equation',
   'typst.assets.register':         'Loading an image into the compiler',
   'typst.assets.retain':           'Releasing unused images',
   'typst.page-image':              'Drawing a page image',
   'typst.lift':                    'Lifting an item off the page',
   'typst.image.insert':            'Inserting an image',
   'typst.source-pane':             'Showing the Typst source',
   'typst.sample.import':           'Importing sample data',
   'typst.sample.export':           'Exporting sample data',

   // ==== Other content ====
   'image.pick':                    'Loading a picked image',
   'link.open':                     'Opening a link',
   'math.temml-load':               'Loading the equation renderer',

   // ==== Rendering (React roots and surface boundaries) ====
   'render.uncaught':               'Showing the app',
   'render.caught':                 'Showing part of the app',
   'render.recoverable':            'Showing the app (recovered)',
   'render.root':                   'Showing the app',
   'render.app-body':               'Showing the workspace',
   'render.header':                 'Showing the menu bar',
   'render.tab-strip':              'Showing the tabs',
   'render.binder':                 'Showing the Binder',
   'render.templates':              'Showing the Templates',
   'render.schemas':                'Showing the Schemas',
   'render.main-menu':              'Showing the Main menu',
   'render.workspace-pane':         'Showing the page',
   'render.dock-panel':             'Showing a panel',
   'render.window':                 'Showing a window',
   'render.dialog':                 'Showing a dialog',
   'render.typst-press':            'Showing the Typst editor',
   'render.toasts':                 'Showing the notifications',

   // ==== Global capture and native ====
   'unhandled.rejection':           'An unhandled failure',
   'window.error':                  'An unexpected script error',
   'rust.panic':                    'A crash in the native side',
} as const satisfies Record<string, string>

/** A stable operation id: what was being done when a failure happened. */
export type ErrorOperation = keyof typeof OPERATION_DESCRIPTIONS

/** Every operation id, in declaration order. */
export const ERROR_OPERATIONS = Object.keys(OPERATION_DESCRIPTIONS) as ErrorOperation[]

/** True when `value` is a known operation id. Entries read back from the log may carry an id a newer or
 *  older build used. */
export function isErrorOperation(value: string): value is ErrorOperation {
   return Object.hasOwn(OPERATION_DESCRIPTIONS, value)
}

/** The English description of an operation, or the id itself for one this build does not know. */
export function describeOperation(operation: string): string {
   return isErrorOperation(operation) ? OPERATION_DESCRIPTIONS[operation] : operation
}
