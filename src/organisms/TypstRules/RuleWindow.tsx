/*
 * The Rule window: one rule at a time, a window of its own beside the table window. It edits a draft of the
 * rule and writes the draft back each time it reads as a whole rule, so every change commits like the rest of
 * the app and there is no OK or Cancel; a half-built rule stays in the window only. An undo or an edit
 * elsewhere reloads the draft, and the window closes when its rule or its target is gone, or when the table
 * holding its row or cell by index gains or loses a row or a column (the index would then name another row). A
 * new rule nobody gave a field is never written, so closing it leaves nothing behind.
 */

// -- React Imports --
import { useEffect, useState } from 'react'

// -- Library Imports --
import { PopAWindow, computeAnchoredPosition, usePopAWindowBounds } from 'react-pop-a-window'

// -- Icon Imports --
import { Database, Eye, EyeOff, Grid2x2, Paintbrush, Table, TextSelect, Trash2 } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useRuleBuilder } from '../../contexts/ruleBuilder'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useRuleActions } from '../../hooks/useRuleActions'

// -- Lib Imports --
import { kindOfNode } from '../../lib/typst/blockKinds'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { tableShapeKey } from '../../lib/typst/model/tableShape'
import { draftFromStyleRule, draftFromVisibility, newStyleDraft, ruleFromDraft, setEffect } from '../../lib/typst/rules/ruleDraft'
import { indexedTableOf, partScope, ruleOfPart, subjectSite, writeRule, writeUndoKind } from '../../lib/typst/rules/ruleSubject'
import { ownerLabel, targetLabel } from '../../lib/typst/rules/ruleTargets'
import { conflictHint, effectsWords } from '../../lib/typst/rules/ruleText'
import { ruleNameFromTyped, ruleTypstPreview } from '../../lib/typst/rules/ruleTypstPreview'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { TypstBlockIcon } from '../../atoms/TypstBlockIcon'
import { RuleStyleStrip } from '../../molecules/RuleStyleStrip'
import { WindowTitleIcon } from '../../molecules/WindowTitleIcon'
import { RuleConditions } from './RuleConditions'
import { RuleSamples } from './RuleSamples'
import { RuleTypstCode } from './RuleTypstCode'
import { FloatingWindowBoundary } from '../errors/FloatingWindowBoundary'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { WindowSize } from 'react-pop-a-window'
import type { RuleWindowRequest } from '../../contexts/ruleBuilder'
import type { RuleTarget } from '../../lib/typst/model/ruleSites'
import type { StyleRule, Visibility } from '../../lib/typst/model/ruleTypes'
import type { TypstDocument } from '../../lib/typst/model/types'
import type { RuleDraft } from '../../lib/typst/rules/ruleDraft'

// #############
// # CONSTANTS #
// #############

const SIZE: WindowSize = { width: 590, height: 560 }
const ANCHOR_GAP = 16
const MARGIN = 12
const TOP = 92
// Room kept for the right dock, so a window with no anchor opens beside the page rather than over the panel.
const RIGHT_DOCK_ROOM = 320

// ###########
// # HELPERS #
// ###########

function draftOf(rule: Visibility | StyleRule | null): RuleDraft {
   if (rule === null) return newStyleDraft()
   return 'mode' in rule ? draftFromVisibility(rule) : draftFromStyleRule(rule)
}

/** The glyph of what a rule is set on: the node's kind, a row, a cell, a chip, a range of text. */
function targetIcon(document: TypstDocument, target: RuleTarget | null): ReactNode {
   if (target === null) return <TextSelect size={13} />
   switch (target.kind) {
      case 'rows':  return <Table size={13} />
      case 'cell':  return <Grid2x2 size={13} />
      case 'chip':  return <Database size={13} />
      case 'range': return <TextSelect size={13} />
      case 'items':
      case 'filter': return <TypstBlockIcon kind="repeat" size={13} />
      case 'node': {
         const node = findNode(document, target.nodeId)?.node
         return node === undefined ? null : <TypstBlockIcon kind={kindOfNode(node)} size={13} />
      }
   }
}

function jsonOf(rule: Visibility | StyleRule | null): string | null {
   return rule === null ? null : JSON.stringify(rule)
}

// #############
// # COMPONENT #
// #############

export function RuleWindow() {
   const builder = useRuleBuilder()
   if (builder.request === null) return null
   return (
      <FloatingWindowBoundary operation="render.typst-press" surface="typst-press" onClose={builder.closeRule} resetKey={builder.request.serial}>
         <OpenRuleWindow key={builder.request.serial} request={builder.request} />
      </FloatingWindowBoundary>
   )
}

function OpenRuleWindow({ request }: { request: RuleWindowRequest }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const builder = useRuleBuilder()
   const actions = useRuleActions()
   const bounds = usePopAWindowBounds()
   const { document } = editing
   const { subject, part } = request
   const site = subjectSite(document, subject)
   const modelRule = ruleOfPart(document, subject, part)
   const modelJson = jsonOf(modelRule)
   const [initialPosition] = useState(() => (request.anchorRect === null
      ? { top: TOP, left: Math.max(MARGIN, bounds.width - SIZE.width - RIGHT_DOCK_ROOM) }
      : computeAnchoredPosition(request.anchorRect, SIZE, bounds, { gap: ANCHOR_GAP, margin: MARGIN })))
   const [state, setState] = useState(() => ({ draft: draftOf(modelRule), syncedJson: modelJson }))
   const [nameDraft, setNameDraft] = useState<string | null>(null)
   // The table the rule is held in by index, as it was when the window opened.
   const [indexed] = useState(() => {
      const tableId = indexedTableOf(subject)
      return tableId === null ? null : { tableId, shape: tableShapeKey(document, tableId) }
   })
   const isReshaped = indexed !== null && tableShapeKey(document, indexed.tableId) !== indexed.shape

   // An undo, or an edit made elsewhere, changed the rule under the window: the draft follows it.
   if (modelJson !== state.syncedJson && modelRule !== null) setState({ draft: draftOf(modelRule), syncedJson: modelJson })

   // Gone: its target deleted, its table reshaped, or the rule itself removed (a written rule, not the new one
   // being built).
   const isGone = site === null || isReshaped || (part.kind !== 'newStyle' && subject.kind === 'target' && modelRule === null)
   const { closeRule } = builder
   useEffect(() => { if (isGone) closeRule() }, [isGone, closeRule])
   if (site === null || isGone) return null

   const { draft } = state
   const rule = ruleFromDraft(draft)
   const scope = partScope(site, part)
   const isStyle = draft.kind === 'style'
   const targetKind = subject.kind === 'span' ? 'range' : subject.target.kind
   const isInline = targetKind === 'chip' || targetKind === 'range'

   /** Takes a new draft and writes it when it reads as a whole rule the model takes where it sits. */
   function change(next: RuleDraft): void {
      const written = ruleFromDraft(next)
      if (written === null || jsonOf(written) === modelJson) {
         setState({ draft: next, syncedJson: modelJson })
         return
      }
      const write = writeRule(document, subject, part, written)
      if (write.result.document === document) {
         setState({ draft: next, syncedJson: modelJson })
         return
      }
      const undo = writeUndoKind(document, subject, part)
      editing.commit(undo.kind, current => writeRule(current, subject, part, written).result, { coalesce: undo.coalesce })
      setState({ draft: next, syncedJson: jsonOf(written) })
      if (JSON.stringify(write.subject) !== JSON.stringify(subject) || JSON.stringify(write.part) !== JSON.stringify(part)) builder.retarget(write.subject, write.part)
   }

   function commitName(): void {
      if (nameDraft === null) return
      const name = ruleNameFromTyped(nameDraft)
      setNameDraft(null)
      if (name !== draft.name) change({ ...draft, name })
   }

   const target = subject.kind === 'span' ? null : subject.target
   const label = target === null ? t.typstRuleTargetText : targetLabel(document, target, t)
   const on = target === null || target.kind === 'node' ? label : t.typstRuleInBlock.replace('{target}', () => label).replace('{block}', () => ownerLabel(document, target.nodeId, t))
   const generatedName = rule === null ? '' : ruleTypstPreview(document, subject, part, draft.name === '' ? rule : { ...rule, name: undefined })?.name ?? ''
   const styleIndex = part.kind === 'style' ? part.index : site.rules.styles?.length ?? 0
   const conflict = isStyle ? conflictHint(site.rules.styles ?? [], styleIndex, draft.effects, isInline, t) : null
   const title = isStyle ? t.typstRuleWindowStyle : draft.mode === 'hideWhen' ? t.typstHideWhen : t.typstShowWhen
   const icon = isStyle ? <Paintbrush size={15} /> : draft.mode === 'hideWhen' ? <EyeOff size={15} /> : <Eye size={15} />
   const effectWords = effectsWords(draft.effects, isInline, t)

   return (
      <PopAWindow
         title={title}
         icon={<WindowTitleIcon icon={icon} />}
         initialPosition={initialPosition}
         initialSize={SIZE}
         bodyClassName="rule-window-body"
         closeLabel={t.blockWindowClose}
         resizeLabel={t.blockWindowResize}
         stopContextMenuPropagation={true}
         onClose={closeRule}
      >
         <div className="rule-window">
            <div className="rule-scroll">
               <div className="rule-target">{targetIcon(document, target)}<span>{t.typstRuleOn.replace('{target}', () => on)}</span></div>

               <div className="rule-name-row">
                  <span className="rule-section-label">{t.typstRuleName}</span>
                  <input
                     type="text"
                     className="rule-name rounded-md border border-border bg-control text-text outline-none focus:border-accent-fill/60"
                     value={nameDraft ?? draft.name}
                     placeholder={generatedName}
                     aria-label={t.typstRuleName}
                     spellCheck={false}
                     autoComplete="off"
                     onChange={event => setNameDraft(event.target.value)}
                     onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commitName() } }}
                     onBlur={commitName}
                  />
                  <span className="rule-name-hint">{t.typstRuleNameHint}</span>
               </div>

               <RuleConditions site={site} scope={scope} draft={draft} onChange={change} pickFirst={request.pickFirstField} />

               {isStyle && (
                  <div className="rule-section">
                     <div className="rule-section-head"><span className="rule-section-label">{t.typstRuleThen}</span></div>
                     <RuleStyleStrip effects={draft.effects} inline={isInline} onChange={(key, value) => change(setEffect(draft, key, value))} />
                     <div className={effectWords === '' ? 'effects-words is-warning' : 'effects-words'}>{effectWords === '' ? t.typstRuleNoEffect : effectWords}</div>
                     {conflict !== null && <div className="rule-conflict">{conflict}</div>}
                  </div>
               )}

               <RuleSamples site={site} rule={rule} perItem={scope.array !== null} />
               <RuleTypstCode subject={subject} part={part} rule={rule ?? modelRule} />
            </div>
            <div className="rule-footer">
               <Button variant="danger" size="sm" onClick={() => (part.kind === 'newStyle' ? closeRule() : actions.deleteRule(subject, part))}>
                  <Trash2 size={13} />{t.typstRuleDelete}
               </Button>
            </div>
         </div>
      </PopAWindow>
   )
}
