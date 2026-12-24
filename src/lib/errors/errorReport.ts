/*
 * The plain-text report Copy details writes for one entry, and the log Copy all writes for many. Labels are
 * English whatever the app language, so a developer can read and search them; "Shown" keeps the words the
 * writer saw. A line with no value is left out. The log writes App, Platform and Language once in its head,
 * and an entry repeats its App line only when it came from another build.
 */

// -- Utils Imports --
import { currentErrorEnvironment } from './errorEnvironment'
import { describeOperation } from './errorOperations'

// -- Type Imports --
import type { ErrorContext, ErrorSurface, ErrorTarget } from './errorContext'
import type { ErrorEntry, ErrorEnvironment } from './errorEntry'
import type { PanelId } from '../dockLayout'
import type { PaneId } from '../../types'

// ####################
// # LABELS           #
// ####################

const LABEL_WIDTH = 13

const SURFACE_LABELS: Record<ErrorSurface, string> = {
   'app':            'App shell',
   'header':         'Menu bar',
   'tab-strip':      'Tab strip',
   'binder':         'Binder',
   'main-menu':      'Main menu',
   'welcome':        'Welcome screen',
   'workspace-pane': 'Page view',
   'dock-panel':     'Panel',
   'block-window':   'Block window',
   'panel-window':   'Panel window',
   'dialog':         'Dialog',
   'export-dialog':  'Export dialog',
   'typst-press':    'Typst editor',
   'toast':          'Toast',
}

const PANE_LABELS: Record<PaneId, string> = {
   'wysiwyg':      'Editor pane',
   'markdown':     'Markdown pane',
   'typst':        'Typst preview pane',
   'typst-canvas': 'Page view',
   'typst-source': 'Typst source pane',
}

const PANEL_LABELS: Record<PanelId, string> = {
   structure:    'Structure panel',
   pages:        'Pages panel',
   anchors:      'Anchors panel',
   pagesetup:    'Page setup panel',
   presentation: 'Presentation panel',
   documentnav:  'Navigation panel',
   templates:    'Templates panel',
   blocks:       'Blocks panel',
   block:        'Block panel',
   outline:      'Outline panel',
   data:         'Data panel',
   conditionals: 'Conditionals panel',
   styles:       'Styles panel',
}

const TARGET_LABELS: Record<ErrorTarget, string> = {
   pdf:      'PDF',
   html:     'HTML',
   markdown: 'Markdown',
   mint:     '.mint',
   typ:      '.typ',
   folder:   'Typst folder',
   tin:      'Tin',
   template: 'template',
   schema:   'schema',
   json:     'JSON',
   png:      'PNG',
}

// ####################
// # LINES            #
// ####################

/** `Label:` padded to the value column. Continuation lines of a multi-line value align under it. */
function reportLine(label: string, value: string): string {
   const head = `${label}:`.padEnd(LABEL_WIDTH, ' ')
   return head + value.split('\n').join(`\n${' '.repeat(LABEL_WIDTH)}`)
}

function plural(count: number, singular: string): string {
   return `${count} ${singular}${count === 1 ? '' : 's'}`
}

function twoDigits(value: number): string {
   return String(value).padStart(2, '0')
}

function offsetText(utcOffsetMinutes: number): string {
   const sign = utcOffsetMinutes < 0 ? '-' : '+'
   const absolute = Math.abs(utcOffsetMinutes)
   return `${sign}${twoDigits(Math.floor(absolute / 60))}:${twoDigits(absolute % 60)}`
}

/** The local date and time of `at` under `utcOffsetMinutes`, as `YYYY-MM-DD` and `hh:mm:ss`. */
export function localParts(at: number, utcOffsetMinutes: number): { date: string; time: string } {
   const shifted = new Date(at + utcOffsetMinutes * 60_000)
   const date = `${shifted.getUTCFullYear()}-${twoDigits(shifted.getUTCMonth() + 1)}-${twoDigits(shifted.getUTCDate())}`
   const time = `${twoDigits(shifted.getUTCHours())}:${twoDigits(shifted.getUTCMinutes())}:${twoDigits(shifted.getUTCSeconds())}`
   return { date, time }
}

/** `YYYY-MM-DD hh:mm:ss +hh:mm`. */
export function formatTimestamp(at: number, utcOffsetMinutes: number): string {
   const { date, time } = localParts(at, utcOffsetMinutes)
   return `${date} ${time} ${offsetText(utcOffsetMinutes)}`
}

function whenText(entry: ErrorEntry): string {
   const last = formatTimestamp(entry.lastSeen, entry.utcOffsetMinutes)
   if (entry.count <= 1) return last
   const first = localParts(entry.firstSeen, entry.utcOffsetMinutes)
   const lastDate = localParts(entry.lastSeen, entry.utcOffsetMinutes).date
   const since = first.date === lastDate ? first.time : `${first.date} ${first.time}`
   return `${last} (${entry.count} times since ${since})`
}

/** The message as a report prints it: prefixed with the error's name unless that adds nothing. */
export function messageText(entry: ErrorEntry): string {
   const plainName = entry.name === 'Error' || entry.name === 'NativeError' || entry.name === 'NonError'
   return plainName || entry.message.startsWith(`${entry.name}:`) ? entry.message : `${entry.name}: ${entry.message}`
}

function whereText(context: ErrorContext): string {
   const parts: string[] = []
   if (context.panelId) parts.push(PANEL_LABELS[context.panelId])
   else if (context.paneId) parts.push(PANE_LABELS[context.paneId])
   else if (context.surface) parts.push(SURFACE_LABELS[context.surface])
   if (context.target) parts.push(TARGET_LABELS[context.target])
   if (context.fileExtension && !context.target) parts.push(context.fileExtension)
   if (context.trigger) parts.push(context.trigger)
   return parts.join(', ')
}

function documentText(context: ErrorContext): string {
   const parts: string[] = []
   if (context.documentKind) parts.push(context.documentKind === 'typst' ? 'Typst' : 'Documint')
   if (context.documentTitle) parts.push(`"${context.documentTitle}"`)
   if (context.pageCount !== undefined) parts.push(plural(context.pageCount, 'page'))
   if (context.blockCount !== undefined) parts.push(plural(context.blockCount, 'block'))
   if (context.dataDriven) parts.push('data-driven')
   return parts.join(', ')
}

/** `Documinter 2.0.4 (desktop), build a446c9e`. */
export function appLine(environment: Pick<ErrorEnvironment, 'appVersion' | 'appBuild' | 'appTarget'>): string {
   const build = environment.appBuild ? `, build ${environment.appBuild}` : ''
   return `Documinter ${environment.appVersion} (${environment.appTarget})${build}`
}

function pushLine(lines: string[], label: string, value: string | undefined): void {
   if (value !== undefined && value !== '') lines.push(reportLine(label, value))
}

/** The lines of one entry. `logEnvironment` is the head of a Copy all log: the entry then drops the head's
 *  lines (keeping App only when it differs) and opens on its bare id. */
function entryLines(entry: ErrorEntry, logEnvironment: ErrorEnvironment | null): string[] {
   const lines = [logEnvironment === null ? `Documinter error report ${entry.id}` : entry.id]
   pushLine(lines, 'What failed', `${describeOperation(entry.operation)} (${entry.operation})`)
   pushLine(lines, 'Shown', entry.shown)
   pushLine(lines, 'Message', messageText(entry))
   for (const cause of entry.causes) pushLine(lines, 'Cause', cause)
   pushLine(lines, 'Where', whereText(entry.context))
   pushLine(lines, 'When', whenText(entry))
   pushLine(lines, 'Document', documentText(entry.context))
   const entryApp = appLine(entry)
   if (logEnvironment === null || entryApp !== appLine(logEnvironment)) pushLine(lines, 'App', entryApp)
   if (logEnvironment === null) {
      pushLine(lines, 'Platform', entry.platform)
      pushLine(lines, 'Language', entry.language)
   }
   if (entry.stack) {
      lines.push('', 'Stack:')
      for (const stackLine of entry.stack.split('\n')) lines.push(`  ${stackLine}`.trimEnd())
   }
   if (entry.componentStack && entry.componentStack.length > 0) {
      lines.push('', 'Component stack:')
      for (const name of entry.componentStack) lines.push(`  in ${name}`)
   }
   return lines
}

// ####################
// # REPORTS          #
// ####################

/** The exact text Copy details writes for one entry. */
export function formatReport(entry: ErrorEntry): string {
   return entryLines(entry, null).join('\n')
}

/** The exact text Copy all writes: a head with the copy time and this build, then each entry under an
 *  `== k of N ==` line. `copiedAt` is epoch milliseconds; the defaults are this run and now. */
export function formatReportLog(
   entries: readonly ErrorEntry[],
   environment: ErrorEnvironment = currentErrorEnvironment(),
   copiedAt: number = Date.now(),
   utcOffsetMinutes: number = -new Date(copiedAt).getTimezoneOffset(),
): string {
   const head = [
      `Documinter error log: ${plural(entries.length, 'error')}, copied ${formatTimestamp(copiedAt, utcOffsetMinutes)}`,
      reportLine('App', appLine(environment)),
      reportLine('Platform', environment.platform),
      reportLine('Language', environment.language),
   ]
   const blocks = entries.map((entry, entryIndex) =>
      [`== ${entryIndex + 1} of ${entries.length} ==`, ...entryLines(entry, environment)].join('\n'))
   return [head.join('\n'), ...blocks].join('\n\n')
}
