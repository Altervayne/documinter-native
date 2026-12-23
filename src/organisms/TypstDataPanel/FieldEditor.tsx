// -- React Imports --
import { Fragment, useState } from 'react'
import type { ReactNode } from 'react'

// -- Icon Imports --
import { Table, Trash2 } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstShell } from '../../contexts/typstShell'

// -- Lib Imports --
import { arrayAncestors, childPath, fieldAt, lastKey, parentOf } from '../../lib/typst/model/dataPath'
import { readJsonObject } from '../../lib/typst/model/jsonText'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { fieldUsages, renameFieldProblem } from '../../lib/typst/model/pressFieldOperations'
import { ARRAY_ITEM_TYPES, DATA_FIELD_TYPES, canBeRecursive, effectiveFormat, printedType } from '../../lib/typst/model/pressFields'
import { retypeConsequences } from '../../lib/typst/model/pressFieldRetype'
import { proposeRecursion } from '../../lib/typst/model/pressInference'
import { dataTypeLabel, placeName } from '../../lib/typst/press/dataLabels'
import { fieldUses } from '../../lib/typst/press/fieldUses'

// -- Hook Imports --
import { usePressActions } from '../../hooks/usePressActions'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { DataTypeIcon } from '../../atoms/DataTypeIcon'
import { NumberField } from '../../atoms/NumberField'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { RetypeDialog } from './RetypeDialog'

// -- Type Imports --
import type { FieldPropertiesPatch, RetypeConsequences } from '../../lib/typst/model/pressFieldRetype'
import type { ArrayItemType, DataField, DataFieldFormat, DataFieldType, DataPath, NodeId, TypstDocument } from '../../lib/typst/model/types'
import type { T } from '../../lib/i18n'

// #########
// # TYPES #
// #########

type NumberStyle = 'plain' | 'currency' | 'percent'

type DateFormat = Extract<DataFieldFormat, 'date' | 'shortDate' | 'isoDate'>

/** A change of type waiting for its confirm: the toggle keeps the current type meanwhile. */
interface PendingRetype {
   patch:        FieldPropertiesPatch
   type:         DataFieldType
   /** Set when the change makes the field something that is not a type ("Same as lines"). */
   typeName?:    string
   consequences: RetypeConsequences
}

interface FieldEditorProps {
   path:       DataPath
   field:      DataField
   /** Required as the samples settle it when the typographer has not said. */
   isRequired: boolean
   /** How the active sample's value prints in this format, or ''. */
   example:    string
   onRenamed:  (path: DataPath) => void
   onDelete:   () => void
}

// ###########
// # HELPERS #
// ###########

const MAX_DECIMALS = 15
const INPUT_CLASS = 'w-full rounded-md border border-border bg-control px-2 py-1 text-xs text-text outline-none focus:border-accent-fill/60'

function numberStyleOf(format: DataFieldFormat | null): NumberStyle {
   if (format === 'money') return 'currency'
   if (format === 'percent') return 'percent'
   return 'plain'
}

/** A typed key cleaned as it is typed: a space becomes _, anything a key cannot hold is dropped. */
function cleanKey(typed: string): { key: string; refused: boolean } {
   const spaced = typed.replace(/ /g, '_')
   const key = spaced.replace(/[^A-Za-z0-9_-]/g, '')
   return { key, refused: key.length < spaced.length }
}

function Field({ label, children }: { label: string; children: ReactNode }) {
   return (
      <div className="flex flex-col gap-1">
         <span className="text-[0.68rem] font-medium uppercase tracking-wide text-muted">{label}</span>
         {children}
      </div>
   )
}

// #############
// # COMPONENT #
// #############

/** A field's settings, opened in place under its row: name, type (and what an array holds), presence, number
 *  or date format, the example in the document language, the note for the developer, where it is used, and delete. */
export function FieldEditor({ path, field, isRequired, example, onRenamed, onDelete }: FieldEditorProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const actions = usePressActions()
   const [nameDraft, setNameDraft] = useState<string | null>(null)
   const [refused, setRefused] = useState(false)
   const [noteDraft, setNoteDraft] = useState<string | null>(null)
   const [currencyDraft, setCurrencyDraft] = useState<string | null>(null)
   const [pendingRetype, setPendingRetype] = useState<PendingRetype | null>(null)

   const name = nameDraft ?? field.key
   const problem = nameDraft === null || nameDraft === field.key ? null : renameFieldProblem(editing.document, path, nameDraft)
   const hint = problem === 'takenKey' ? t.typstDataFieldNameTaken : problem === 'sampleConflict' ? t.typstDataFieldNameConflict : t.typstDataFieldNameHint
   const isHintWarning = refused || problem === 'takenKey' || problem === 'sampleConflict' || problem === 'invalidKey'
   const format = effectiveFormat(field)
   const printsNumber = printedType(field) === 'number'
   const numberStyle = numberStyleOf(format)
   const printsDate = printedType(field) === 'date'
   const dateFormat: DateFormat = format === 'shortDate' || format === 'isoDate' ? format : 'date'
   const fields = editing.document.press?.fields ?? []
   const enclosingArray = arrayAncestors(path).at(-1) ?? null
   const canRecurse = canBeRecursive(fields, path)
   const isSame = field.recursive === true
   const sameLabel = t.typstTreeItemsSame.replace('{array}', () => enclosingArray === null ? '' : lastKey(enclosingArray))
   const proposesSame = canRecurse && !isSame && enclosingArray !== null && proposesRecursion(editing.document, path)

   function commitName(): void {
      if (nameDraft === null) return
      if (nameDraft !== field.key && renameFieldProblem(editing.document, path, nameDraft) === null) {
         actions.renameField(path, nameDraft)
         const parent = parentOf(path)
         onRenamed(childPath(parent?.path ?? null, parent?.isArray ?? false, nameDraft))
      }
      setNameDraft(null)
      setRefused(false)
   }

   function setNumberStyle(style: NumberStyle): void {
      if (style === 'currency') actions.updateField(path, { format: 'money', currency: field.currency ?? 'EUR' }, 'format')
      else if (style === 'percent') actions.updateField(path, { format: 'percent' }, 'format')
      // An amount is a plain number with two decimals: Plain keeps the decimals it showed.
      else actions.updateField(path, { format: 'number', digits: field.digits ?? (format === 'amount' ? 2 : undefined) }, 'format')
   }

   /** A type change that takes something with it asks first; a change of shape is one structural step. */
   function changeType(patch: FieldPropertiesPatch, property: 'type' | 'itemType'): void {
      const consequences = retypeConsequences(editing.document, path, patch)
      if (consequences === null) return
      if (consequences.asks) setPendingRetype({ patch, type: patch.type ?? field.type, consequences })
      else if (consequences.before !== consequences.after) actions.retypeField(path, patch)
      else actions.updateField(path, patch, property)
   }

   /** Declares the array's items the same as the enclosing array's, or its own type again: one structural step, asking
    *  first only when fields of its own would go. */
   function setSame(same: boolean): void {
      const patch: FieldPropertiesPatch = same ? { recursive: true } : { recursive: undefined }
      const consequences = retypeConsequences(editing.document, path, patch)
      if (consequences === null) return
      if (consequences.asks) setPendingRetype({ patch, type: field.type, typeName: sameLabel, consequences })
      else actions.setFieldSame(path, same)
   }

   function optionTitle(label: string, patch: FieldPropertiesPatch): string {
      return retypeConsequences(editing.document, path, patch)?.asks ? `${label} ${t.typstDataTypeAsksFirst}` : label
   }

   const typeOptions = DATA_FIELD_TYPES.map(type => ({
      value: type,
      label: dataTypeLabel(type, t),
      icon:  <DataTypeIcon type={type} />,
      title: type === field.type ? undefined : optionTitle(dataTypeLabel(type, t), { type }),
   }))
   const itemOptions = ARRAY_ITEM_TYPES.map(type => ({
      value: type,
      label: dataTypeLabel(type, t),
      icon:  <DataTypeIcon type={type} />,
      title: type === field.itemType ? undefined : optionTitle(dataTypeLabel(type, t), { itemType: type }),
   }))

   return (
      <div className="mb-1.5 flex flex-col gap-3 rounded-b-md border border-t-0 border-data/30 bg-[color-mix(in_srgb,var(--color-data)_5%,var(--color-panel))] px-2.5 pb-3 pt-2.5">
         <Field label={t.typstDataFieldName}>
            <input
               type="text"
               value={name}
               spellCheck={false}
               autoComplete="off"
               aria-label={t.typstDataFieldName}
               className={`${INPUT_CLASS} font-mono`}
               onChange={event => {
                  const cleaned = cleanKey(event.target.value)
                  setNameDraft(cleaned.key)
                  setRefused(cleaned.refused)
               }}
               onKeyDown={event => {
                  if (event.key === 'Enter') { event.preventDefault(); commitName() }
                  if (event.key === 'Escape') { setNameDraft(null); setRefused(false) }
               }}
               onBlur={commitName}
            />
            <span className={`text-[11px] leading-[15px] ${isHintWarning ? 'text-yellow' : 'text-muted'}`}>{hint}</span>
         </Field>

         <Field label={t.typstDataFieldType}>
            <SegmentedIconToggle<DataFieldType>
               options={typeOptions}
               value={field.type}
               onChange={type => changeType({ type }, 'type')}
               ariaLabel={t.typstDataFieldType}
            />
         </Field>

         {field.type === 'array' && (
            <Field label={t.typstDataArrayItems}>
               {canRecurse && (
                  <SegmentedIconToggle<'own' | 'same'>
                     options={[{ value: 'own', label: t.typstTreeItemsOwn }, { value: 'same', label: sameLabel }]}
                     value={isSame ? 'same' : 'own'}
                     onChange={choice => setSame(choice === 'same')}
                     ariaLabel={t.typstDataArrayItems}
                  />
               )}
               {isSame ? (
                  <SameHelp array={enclosingArray === null ? '' : lastKey(enclosingArray)} fields={fieldAt(fields, enclosingArray ?? '')?.fields ?? []} />
               ) : (
                  <>
                     <SegmentedIconToggle<ArrayItemType>
                        options={itemOptions}
                        value={field.itemType ?? 'object'}
                        onChange={itemType => changeType({ itemType }, 'itemType')}
                        ariaLabel={canRecurse ? t.typstDataFieldType : t.typstDataArrayItems}
                     />
                     {canRecurse && (field.itemType ?? 'object') === 'object' && (
                        <span className="text-[11px] leading-[15px] text-muted">{t.typstTreeItemsOwnHelp.replace('{field}', () => field.key)}</span>
                     )}
                  </>
               )}
            </Field>
         )}

         {proposesSame && enclosingArray !== null && (
            <div data-recursion-proposal="" className="flex flex-col gap-1.5 rounded-md border border-data/30 bg-data/6 px-2 py-1.5 text-xs leading-4 text-text">
               <span>{t.typstTreeProposal.replace('{field}', () => field.key).replace('{array}', () => lastKey(enclosingArray))}</span>
               <div><Button size="sm" onClick={() => setSame(true)}>{sameLabel}</Button></div>
            </div>
         )}

         <Field label={t.typstDataPresence}>
            <SegmentedIconToggle<'required' | 'optional'>
               options={[{ value: 'required', label: t.typstDataRequired }, { value: 'optional', label: t.typstDataOptional }]}
               value={isRequired ? 'required' : 'optional'}
               onChange={presence => actions.updateField(path, { required: presence === 'required' }, 'required')}
               ariaLabel={t.typstDataPresence}
            />
         </Field>

         {isSame && <NestedUseLine path={path} />}

         {printsNumber && (
            <>
               <Field label={t.typstDataFormat}>
                  <SegmentedIconToggle<NumberStyle>
                     options={[
                        { value: 'plain',    label: t.typstDataFormatPlain },
                        { value: 'currency', label: t.typstDataFormatCurrency },
                        { value: 'percent',  label: t.typstDataFormatPercent },
                     ]}
                     value={numberStyle}
                     onChange={setNumberStyle}
                     ariaLabel={t.typstDataFormat}
                  />
               </Field>
               <div className="grid grid-cols-2 gap-2">
                  <Field label={t.typstDataDecimals}>
                     <NumberField
                        value={field.digits ?? (format === 'amount' || format === 'money' ? 2 : null)}
                        min={0}
                        max={MAX_DECIMALS}
                        integer
                        allowEmpty
                        ariaLabel={t.typstDataDecimals}
                        invalidHint={t.fieldNotANumber}
                        onCommit={digits => actions.updateField(path, { digits: digits ?? undefined }, 'digits')}
                        className="w-full"
                     />
                  </Field>
                  {numberStyle === 'currency' && (
                     <Field label={t.typstDataCurrencyCode}>
                        <input
                           type="text"
                           maxLength={3}
                           spellCheck={false}
                           autoComplete="off"
                           aria-label={t.typstDataCurrencyCode}
                           value={currencyDraft ?? field.currency ?? 'EUR'}
                           className={`${INPUT_CLASS} font-mono uppercase`}
                           onChange={event => setCurrencyDraft(event.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                           onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
                           onBlur={() => {
                              if (currencyDraft !== null && /^[A-Z]{3}$/.test(currencyDraft)) actions.updateField(path, { currency: currencyDraft }, 'currency')
                              setCurrencyDraft(null)
                           }}
                        />
                     </Field>
                  )}
               </div>
            </>
         )}

         {printsDate && (
            <Field label={t.typstDataFormat}>
               <SegmentedIconToggle<DateFormat>
                  options={[
                     { value: 'date',      label: t.typstDataDateLong },
                     { value: 'shortDate', label: t.typstDataDateShort },
                     { value: 'isoDate',   label: t.typstDataDateIso },
                  ]}
                  value={dateFormat}
                  // The long form is the date's own, so it is stored as no format at all.
                  onChange={next => actions.updateField(path, { format: next === 'date' ? undefined : next }, 'format')}
                  ariaLabel={t.typstDataFormat}
               />
            </Field>
         )}

         {example !== '' && (
            <div className="text-xs leading-4 text-text">
               {t.typstDataExample.split('{value}').map((part, index) => (
                  <Fragment key={index}>{index > 0 && <b className="font-semibold">{example}</b>}{part}</Fragment>
               ))}
            </div>
         )}

         <Field label={t.typstDataNote}>
            <textarea
               rows={2}
               value={noteDraft ?? field.note ?? ''}
               aria-label={t.typstDataNote}
               className={`${INPUT_CLASS} min-h-[3rem] resize-y leading-relaxed`}
               onChange={event => setNoteDraft(event.target.value)}
               onBlur={() => {
                  if (noteDraft !== null && noteDraft !== (field.note ?? '')) actions.updateField(path, { note: noteDraft.trim() === '' ? undefined : noteDraft }, 'note')
                  setNoteDraft(null)
               }}
            />
         </Field>

         <UsedLine path={path} />

         <div className="flex justify-start">
            <Button variant="danger" size="sm" onClick={onDelete}><Trash2 size={13} />{t.typstDataDeleteField}</Button>
         </div>

         {pendingRetype !== null && (
            <RetypeDialog
               path={path}
               type={pendingRetype.type}
               typeName={pendingRetype.typeName}
               consequences={pendingRetype.consequences}
               onConfirm={() => {
                  actions.retypeField(path, pendingRetype.patch)
                  setPendingRetype(null)
               }}
               onCancel={() => setPendingRetype(null)}
            />
         )}
      </div>
   )
}

// #############
// # RECURSION #
// #############

/** Whether the samples suggest the array at `path` holds items shaped like the enclosing array's (TR1's offer). */
function proposesRecursion(document: TypstDocument, path: DataPath): boolean {
   const press = document.press
   if (press === undefined) return false
   const roots = press.samples.flatMap(sample => {
      const read = readJsonObject(sample.json)
      return read === null ? [] : [read.value]
   })
   return proposeRecursion(press.fields, roots).includes(path)
}

/** Under "Same as lines": the fields every item holds, at any depth. */
function SameHelp({ array, fields }: { array: string; fields: readonly DataField[] }) {
   const { t } = useLang()
   const [before, after = ''] = t.typstTreeItemsSameHelp.replace('{array}', () => array).split('{fields}')
   return (
      <span className="text-[11px] leading-[15px] text-muted">
         {before}<b className="font-mono font-medium text-text">{fields.map(child => child.key).join(', ')}</b>{after}
      </span>
   )
}

/** The tables nesting their items from this field: the declaration and the table cannot disagree, so it says so. */
function NestedUseLine({ path }: { path: DataPath }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const tables = [...new Set(fieldUsages(editing.document, path).flatMap(usage => usage.kind === 'nested' && usage.nodeId !== null ? [usage.nodeId] : []))]
   if (tables.length === 0) return null
   const names = tables.map(nodeId => {
      const node = findNode(editing.document, nodeId)?.node
      return node === undefined ? '' : placeName(node, t)
   }).filter(name => name !== '')
   const text = names.length === 0 ? t.typstTreeUsedNestedUnnamed : t.typstTreeUsedNested.replace('{table}', () => names.join(', '))
   return (
      <div data-nested-use="" className="flex items-start gap-1.5 text-[11px] leading-[15px] text-muted">
         <Table size={12} className="mt-px shrink-0 text-data" /><span>{text}</span>
      </div>
   )
}

// ########
// # USES #
// ########

/** "Used in 2 places: Bill to, Running header", each place a link that selects it on the page. A place is a node
 *  printing the field, repeating over it or reading a property from it, or the accent, whose link opens its card. */
function UsedLine({ path }: { path: DataPath }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const shell = useTypstShell()
   const uses = fieldUses(editing.document, path)
   const nodeName = (nodeId: NodeId | null): string => {
      if (nodeId === null) return t.accent
      const node = findNode(editing.document, nodeId)?.node
      return node === undefined ? '' : placeName(node, t)
   }
   // A node whose property reads the field is one more place it is used in.
   const places = [...new Set([...uses.places, ...uses.bindings])]
   const links = [
      ...places.map(nodeId => ({ nodeId, name: nodeName(nodeId) })),
      ...uses.rules.map(target => ({ nodeId: target.nodeId, name: nodeName(target.nodeId) })),
   ]
   const sentence = usedSentence(places.length, uses.rules.length, t)
   const [before, after = ''] = sentence.split('{places}')
   return (
      <div className="text-xs leading-[17px] text-muted">
         {before}
         {links.map((link, index) => (
            <Fragment key={`${link.nodeId}-${index}`}>
               {index > 0 && ', '}
               <button
                  type="button"
                  onClick={() => { if (link.nodeId === null) shell?.requestStyleCard('accent'); else editing.reveal(link.nodeId) }}
                  className="cursor-pointer text-accent-text underline decoration-accent-text/40 underline-offset-2 hover:decoration-current"
               >
                  {link.name}
               </button>
            </Fragment>
         ))}
         {after}
      </div>
   )
}

function usedSentence(places: number, rules: number, t: T): string {
   if (places === 0 && rules === 0) return t.typstDataUsedNone
   if (rules === 0) return places === 1 ? t.typstDataUsedOne : t.typstDataUsedMany.replace('{count}', String(places))
   if (places === 0) return rules === 1 ? t.typstDataUsedRuleOnly : t.typstDataUsedRulesOnly.replace('{count}', String(rules))
   const placePart = places === 1 ? t.typstDataUsedPlacesOne : t.typstDataUsedPlacesMany.replace('{count}', String(places))
   const rulePart = rules === 1 ? t.typstDataUsedAndRuleOne : t.typstDataUsedAndRulesMany.replace('{count}', String(rules))
   const colon = t.typstDataUsedOne.includes(' : ') ? ' : ' : ': '
   return `${placePart} ${rulePart}${colon}{places}`
}

