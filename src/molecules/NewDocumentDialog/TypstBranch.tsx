// -- Icon Imports --
import { RectangleHorizontal, RectangleVertical } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useLengthUnit } from '../../contexts/LengthUnitContext'

// -- Lib Imports --
import { pageOrientation, paperChoiceIdOf } from '../../lib/typst/paperCatalog'
import { chooseTypstTemplate, pickTypstPaper, setTypstCustomSide, templateHasFields, turnTypstPage, typstMarginsNote } from '../../lib/typst/newTypstChoice'
import { templatePage } from '../../lib/typst/templateLibrary/templatePaper'

// -- Component Imports --
import { PaperCardGrid } from '../PaperCards/PaperCardGrid'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstFieldsChoice } from './TypstFieldsChoice'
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
   onChooseSchema: () => void
}

/**
 * The Typst body of the New document dialog: the template library on the left; on the right the paper cards with
 * the orientation beside their label, Custom's fields under them, the margins line, then the data fields. The chosen template's
 * paper card wears the template mark.
 */
export function TypstBranch({ templates, isLoading, value, onChange, onCreate, onChooseSchema }: TypstBranchProps) {
   const { t } = useLang()
   const lengthUnit = useLengthUnit().unit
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

         <div className="flex-1 min-w-0 overflow-y-auto bg-window px-4 py-3.5 flex flex-col gap-2.5">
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

            <TypstMarginsLine note={typstMarginsNote(value, template, lengthUnit)} onScaleMargins={() => onChange({ ...value, scaledMargins: true })} />

            <TypstFieldsChoice
               schema={value.schema}
               isOff={templateHasFields(template)}
               isBlank={template === null}
               onChoose={onChooseSchema}
               onClear={() => onChange({ ...value, schema: undefined })}
            />
         </div>
      </>
   )
}
