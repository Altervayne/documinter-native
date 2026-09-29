// -- Icon Imports --
import { Moon, RectangleHorizontal, RectangleVertical, Sun } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { pageOrientation, paperChoiceIdOf } from '../../lib/typst/paperCatalog'
import { chooseTypstTemplate, pickTypstPaper, setTypstCustomSide, turnTypstPage, typstMarginsNote } from '../../lib/typst/newTypstChoice'
import { templatePage } from '../../lib/typst/templateLibrary/templatePaper'

// -- Component Imports --
import { ColorSwatchField } from '../ColorSwatchField'
import { PaperCardGrid } from '../PaperCards/PaperCardGrid'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstLibraryList } from './TypstLibraryList'
import { TypstMarginsLine } from './TypstMarginsLine'

// -- Type Imports --
import type { Orientation } from '../../lib/typst/paperCatalog'
import type { NewTypstChoice } from '../../lib/typst/newTypstChoice'
import type { TypstTemplate } from '../../lib/typst/templateLibrary/typstTemplate'

interface TypstBranchProps {
   templates: TypstTemplate[]
   isLoading: boolean
   value:     NewTypstChoice
   onChange:  (next: NewTypstChoice) => void
   onCreate:  () => void
}

/**
 * The Typst body of the New document dialog: the template library on the left; on the right the paper cards with
 * the orientation beside their label, Custom's fields under them, the margins line, then the accent and theme.
 * The chosen template's paper card wears the template mark.
 */
export function TypstBranch({ templates, isLoading, value, onChange, onCreate }: TypstBranchProps) {
   const { t } = useLang()
   const template = value.templateId === null ? null : templates.find(candidate => candidate.id === value.templateId) ?? null

   return (
      <>
         <TypstLibraryList
            templates={templates}
            isLoading={isLoading}
            selectedId={template?.id ?? null}
            page={value.page}
            onSelect={next => onChange(chooseTypstTemplate(value, next))}
            onCreate={onCreate}
         />

         <div className="flex-1 min-w-0 overflow-y-auto px-4 py-3.5 flex flex-col gap-2.5">
            <div className="shrink-0 flex items-center justify-between gap-3">
               <span className="text-xs font-medium text-text">{t.typstTemplatePaper}</span>
               <SegmentedIconToggle<Orientation>
                  ariaLabel={t.typstTemplateOrientation}
                  value={pageOrientation(value.page)}
                  onChange={orientation => onChange(turnTypstPage(value, orientation))}
                  options={[
                     { value: 'portrait',  label: t.typstTemplatePortrait,  icon: <RectangleVertical size={13} /> },
                     { value: 'landscape', label: t.typstTemplateLandscape, icon: <RectangleHorizontal size={13} /> },
                  ]}
               />
            </div>

            <PaperCardGrid
               page={value.page}
               ariaLabel={t.typstTemplatePaper}
               onPick={id => onChange(pickTypstPaper(value, id))}
               onCustomSide={(side, millimetres) => onChange(setTypstCustomSide(value, side, millimetres))}
               templateMark={template === null ? undefined : { id: paperChoiceIdOf(templatePage(template.typst).paper), hint: t.newDocTemplatePaper }}
            />

            <TypstMarginsLine note={typstMarginsNote(value, template)} onScaleMargins={() => onChange({ ...value, scaledMargins: true })} />

            <div className="shrink-0 mt-auto grid grid-cols-2 gap-6 items-center">
               <div className="flex items-center gap-3">
                  <span className="text-xs font-medium text-text">{t.accent}</span>
                  <ColorSwatchField value={value.docAccent} title={t.accent} ariaLabel={t.accent} onChange={hex => onChange({ ...value, docAccent: hex })} />
               </div>
               <div className="flex items-center gap-3">
                  <span className="text-xs font-medium text-text">{t.theme}</span>
                  <SegmentedIconToggle
                     ariaLabel={t.theme}
                     value={value.docTheme}
                     onChange={docTheme => onChange({ ...value, docTheme })}
                     options={[
                        { value: 'light', label: t.light, icon: <Sun size={13} /> },
                        { value: 'dark',  label: t.dark,  icon: <Moon size={13} /> },
                     ]}
                  />
               </div>
            </div>
         </div>
      </>
   )
}
