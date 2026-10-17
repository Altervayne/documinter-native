// -- React Imports --
import { useState } from 'react'

// -- Atom Imports --
import { SegmentedIconToggle } from '../../../atoms/SegmentedIconToggle'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import {
   readNewDocumentKindPreference, readNewDocumentPaperPreference, readTypstExportFilesPreference,
   writeNewDocumentKindPreference, writeNewDocumentPaperPreference, writeTypstExportFilesPreference,
   type NewDocumentPaper, type OrLastUsed,
} from '../../../lib/appSettings'
import { PAPER_CATALOG } from '../../../lib/typst/paperCatalog'

// -- Component Imports --
import { SettingsGroup, SettingsRow } from './SettingsParts'
import { isShown, type SettingsFilter } from './settingsFilter'

// -- Type Imports --
import type { DocumentKind } from '../../../types'
import type { TypstExportFiles } from '../../../lib/typst/exportFilesChoice'

/** New documents and export: what the New document dialog and the Export dialog start on. Each offers "Last used"
 *  first (the dialog opens on what was picked last, as it always did) or one fixed choice; either way the dialog still
 *  lets you change it. A fixed paper is portrait: the choice names a paper, not a shape. */
export function NewDocumentsCategory({ filter }: { filter: SettingsFilter }) {
   const { t } = useLang()
   const [kind, setKind] = useState(readNewDocumentKindPreference)
   const [paper, setPaper] = useState(readNewDocumentPaperPreference)
   const [files, setFiles] = useState(readTypstExportFilesPreference)
   if (!isShown(filter, 'newDocumentKind') && !isShown(filter, 'newDocumentPaper') && !isShown(filter, 'typstExportFiles')) return null

   return (
      <SettingsGroup filter={filter}>
         {isShown(filter, 'newDocumentKind') && (
            <SettingsRow id="newDocumentKind" label={t.newDocType} hint={t.newDocTypeHint} filter={filter}>
               <SegmentedIconToggle<OrLastUsed<DocumentKind>>
                  ariaLabel={t.newDocType}
                  value={kind}
                  onChange={value => { setKind(value); writeNewDocumentKindPreference(value) }}
                  options={[
                     { value: 'last',     label: t.lastUsed },
                     { value: 'documint', label: 'Documint' },
                     { value: 'typst',    label: 'Typst' },
                  ]}
               />
            </SettingsRow>
         )}
         {isShown(filter, 'newDocumentPaper') && (
            <SettingsRow id="newDocumentPaper" label={t.newDocPaper} filter={filter}>
               <SegmentedIconToggle<OrLastUsed<NewDocumentPaper>>
                  ariaLabel={t.newDocPaper}
                  value={paper}
                  onChange={value => { setPaper(value); writeNewDocumentPaperPreference(value) }}
                  options={[
                     { value: 'last',      label: t.lastUsed },
                     { value: 'a4',        label: PAPER_CATALOG['a4'].name },
                     { value: 'us-letter', label: `US ${PAPER_CATALOG['us-letter'].name}` },
                  ]}
               />
            </SettingsRow>
         )}
         {isShown(filter, 'typstExportFiles') && (
            <SettingsRow id="typstExportFiles" label={t.settingsExportTypstFiles} hint={t.exportTypstHint} filter={filter}>
               <SegmentedIconToggle<OrLastUsed<TypstExportFiles>>
                  ariaLabel={t.settingsExportTypstFiles}
                  value={files}
                  onChange={value => { setFiles(value); writeTypstExportFilesPreference(value) }}
                  options={[
                     { value: 'last',   label: t.lastUsed },
                     { value: 'single', label: t.exportTypstSingle },
                     { value: 'folder', label: t.exportTypstFolder },
                  ]}
               />
            </SettingsRow>
         )}
      </SettingsGroup>
   )
}
