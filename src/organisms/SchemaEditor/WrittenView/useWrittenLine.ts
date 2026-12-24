/*
 * The line being written. It keeps its raw text here and writes the field each time the text reads right; anything
 * else leaves the field as it was. Everything typed in one line is one step of undo, made again at each letter from
 * the draft the line was opened on, so a type passed through on the way to another loses nothing.
 */

// -- React Imports --
import { useState } from 'react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { messageText, moveProblemMessage } from '../../../lib/typst/press/fieldMoveText'
import { addLine, applyLine, draftFieldsOf, draftRows, moveRow, planRowMove, removeRow, takenNames } from '../../../lib/typst/schemas/schemaDraft'
import { newLineSettings, readLine, suggestionsAt, withSuggestion } from '../../../lib/typst/schemas/writtenNotation'
import { isGroupField, rowSettings, rowText, writtenItems } from './writtenItems'
import { lineProblemText } from './writtenWords'

// -- Type Imports --
import type { OpenSchema, SchemaSession } from '../../../lib/schemaSession'
import type { DraftRow } from '../../../lib/typst/schemas/schemaDraft'
import type { LineSettings, LineSuggestions, SuggestedWord } from '../../../lib/typst/schemas/writtenNotation'
import type { LinePlace } from './writtenItems'

// #########
// # TYPES #
// #########

export interface OpenLine {
   /** The schema id of the field, chosen beforehand for a field that is not there yet. */
   id:         string
   /** Where a new field goes. Null on the line of a field that was there. */
   place:      LinePlace | null
   before:     LineSettings
   text:       string
   caret:      number
   /** Goes up each time the caret is to be put at `caret`, the text not being typed. */
   caretMoves: number
   isListOpen: boolean
   /** The word of the list the keys are on, -1 for none. */
   choice:     number
   problem:    string | null
   step:       string
   /** The draft the line belongs to: an undo closes it (OpenSchema.replaced). */
   replaced:   number
}

export interface WrittenLineActions {
   line:        OpenLine | null
   suggestions: LineSuggestions | null
   /** The line whose field takes the focus back once it is closed. */
   restingId:   string | null
   openRow:     (id: string, caret: number, isListOpen?: boolean) => void
   openNew:     (place: LinePlace) => void
   /** Opens the line with a comma after its type, and the formats it may take. */
   addFormat:   (id: string) => void
   type:        (text: string, caret: number) => void
   moveCaret:   (caret: number) => void
   openList:    (caret: number, isKeyboard: boolean) => void
   take:        (option: SuggestedWord) => void
   /** The keys of the line. True when the key was one of its own. */
   press:       (key: LineKey) => boolean
}

export interface LineKey {
   key:     string
   isCtrl:  boolean
   isShift: boolean
   caret:   number
}

// ########
// # HOOK #
// ########

export function useWrittenLine(session: SchemaSession, open: OpenSchema): WrittenLineActions {
   const { t } = useLang()
   const [state, setLine] = useState<OpenLine | null>(null)
   const [restingId, setRestingId] = useState<string | null>(null)
   const line = state !== null && state.replaced === open.replaced ? state : null

   // The draft as it is now, an edit of this same key press included.
   const now = (): OpenSchema => session.getOpen() ?? open
   const rowsNow = (): DraftRow[] => draftRows(now().draft)

   function listAroundOf({ id, place }: Pick<OpenLine, 'id' | 'place'>): string | null {
      const rows = rowsNow()
      const row = rows.find(candidate => candidate.id === id)
      if (row !== undefined) return row.listAround
      const parent = rows.find(candidate => candidate.id === place?.parentId)
      return parent === undefined ? null : parent.field.type === 'array' ? parent.field.key : parent.listAround
   }

   const suggestions = line === null || !line.isListOpen ? null : suggestionsAt(line.text, line.caret, listAroundOf(line))

   // ===========
   // = OPENING =
   // ===========

   function close(focusId: string | null): void {
      setLine(null)
      setRestingId(focusId)
   }

   function openRow(id: string, caret: number, isListOpen = false): void {
      const row = rowsNow().find(candidate => candidate.id === id)
      if (row === undefined) return close(null)
      const text = rowText(row)
      setLine({
         id, place: null, before: rowSettings(row), text, caret: Math.min(caret, text.length),
         caretMoves: (state?.caretMoves ?? 0) + 1, isListOpen, choice: -1, problem: null, step: crypto.randomUUID(), replaced: now().replaced,
      })
   }

   function openNew(place: LinePlace): void {
      setLine({
         id: crypto.randomUUID(), place, before: newLineSettings(''), text: '', caret: 0,
         caretMoves: (state?.caretMoves ?? 0) + 1, isListOpen: false, choice: -1, problem: null, step: crypto.randomUUID(), replaced: now().replaced,
      })
   }

   function addFormat(id: string): void {
      const row = rowsNow().find(candidate => candidate.id === id)
      if (row === undefined) return
      const text = rowText(row)
      const type = /^\S+\s+\S+/.exec(text)?.[0] ?? text
      openRow(id, 0)
      setLine(opened => (opened === null ? null : { ...opened, text: `${type}, ${text.slice(type.length)}`, caret: type.length + 2, isListOpen: true }))
   }

   // ===========
   // = WRITING =
   // ===========

   /** Writes the field the text describes, and says what stands in the way when it describes none. */
   function write(target: OpenLine, text: string): string | null {
      const { id, place, before, step } = target
      const putBack = (): void => { session.edit(draft => draft, step) }
      if (text.trim() === '') {
         putBack()
         return null
      }
      const { draft } = now()
      const parentId = place === null ? rowsNow().find(row => row.id === id)?.parentId ?? null : place.parentId
      const reading = readLine(text, { takenNames: takenNames(draftFieldsOf(draft), parentId, id), listAround: listAroundOf(target) })
      if (reading.status === 'unfinished') return null
      if (reading.status === 'problem') {
         // The letters before it made a name of their own, which nobody meant.
         if (reading.problem.code === 'name' || reading.problem.code === 'taken') putBack()
         return lineProblemText(reading.problem, t)
      }
      const { settings } = reading
      const outcome = session.edit(base => (place === null ? applyLine(base, id, before, settings) : addLine(base, place.parentId, place.index, id, settings)), step)
      if (outcome !== 'refused') return null
      putBack()
      return t.typstDataFieldNameConflict
   }

   function type(text: string, caret: number): void {
      if (line === null) return
      const problem = write(line, text)
      const found = suggestionsAt(text, caret, listAroundOf(line))
      const isPartial = found?.isPartial === true
      // Half a word that the list completes is no mistake yet.
      setLine({ ...line, text, caret, isListOpen: true, choice: isPartial ? 0 : -1, problem: isPartial ? null : problem })
   }

   function take(option: SuggestedWord): void {
      if (line === null || suggestions === null) return
      const { text, caret } = withSuggestion(line.text, suggestions, option)
      setLine({ ...line, text, caret, caretMoves: line.caretMoves + 1, isListOpen: false, choice: -1, problem: write(line, text) })
   }

   // ========
   // = KEYS =
   // ========

   /** Down and up through the list, or through the lines. */
   function step(direction: 1 | -1, caret: number): void {
      if (line === null) return
      if (suggestions !== null) {
         const count = suggestions.options.length
         setLine({ ...line, choice: line.choice === -1 && direction === -1 ? count - 1 : (line.choice + direction + count) % count })
         return
      }
      const { draft, record } = now()
      const items = writtenItems({ draft, folded: record.folded, published: [], newLine: line.place === null ? null : { id: line.id, place: line.place } })
      const next = items[items.findIndex(item => item.id === line.id) + direction]
      if (next !== undefined) openRow(next.id, caret)
   }

   function enter(): void {
      if (line === null || line.problem !== null) return
      const row = rowsNow().find(candidate => candidate.id === line.id)
      if (row === undefined) return
      const opensInside = isGroupField(row.field) && !now().record.folded.includes(row.id)
      openNew(opensInside ? { parentId: row.id, index: 0 } : { parentId: row.parentId, index: row.index + 1 })
   }

   function erase(): void {
      if (line === null) return
      const { draft, record } = now()
      const items = writtenItems({ draft, folded: record.folded, published: [], newLine: line.place === null ? null : { id: line.id, place: line.place } })
      const previous = items[items.findIndex(item => item.id === line.id) - 1]
      session.edit(base => (line.place === null ? removeRow(base, line.id) : base), line.step)
      if (previous === undefined) close(null)
      else openRow(previous.id, Number.MAX_SAFE_INTEGER)
   }

   /** Into the group above, or out after the one around. False when there is none, which leaves the key to the page. */
   function indent(isOut: boolean, caret: number): boolean {
      if (line === null) return false
      const rows = rowsNow()
      const row = rows.find(candidate => candidate.id === line.id)
      const place = row ?? line.place
      if (place === null) return false
      let target: LinePlace
      if (isOut) {
         const parent = rows.find(candidate => candidate.id === place.parentId)
         if (parent === undefined) return false
         target = { parentId: parent.parentId, index: parent.index + 1 }
      } else {
         const above = rows.find(candidate => candidate.parentId === place.parentId && candidate.index === place.index - 1)
         if (above === undefined || !isGroupField(above.field)) return false
         target = { parentId: above.id, index: above.field.fields?.length ?? 0 }
         if (now().record.folded.includes(above.id)) session.setFolded(now().record.folded.filter(id => id !== above.id))
      }
      if (line.place !== null) {
         const moved = { ...line, place: target, caret, caretMoves: line.caretMoves + 1 }
         session.edit(base => base, line.step)
         setLine({ ...moved, problem: write(moved, line.text) })
         return true
      }
      if (line.problem !== null) return true
      const plan = planRowMove(now().draft, line.id, target.parentId, target.index)
      if (plan === null) return true
      if (plan.problem !== null) {
         const message = moveProblemMessage(plan.problem, plan.path, plan.parentPath, t)
         setLine({ ...line, problem: message === null ? null : messageText(message) })
         return true
      }
      session.edit(base => moveRow(base, line.id, target.parentId, target.index))
      openRow(line.id, caret)
      return true
   }

   function undoOrRedo(isRedo: boolean, caret: number): void {
      if (line === null) return
      if (!isRedo && line.problem !== null) {
         // Text that describes no field was never a step: taking it back is all there is to undo.
         session.edit(base => base, line.step)
         if (line.place !== null) return openNew(line.place)
      } else if (isRedo) session.redo()
      else session.undo()
      openRow(line.id, caret)
   }

   function openList(caret: number, isKeyboard: boolean): void {
      if (line !== null) setLine({ ...line, caret, isListOpen: true, choice: isKeyboard ? 0 : -1 })
   }

   function press({ key, isCtrl, isShift, caret }: LineKey): boolean {
      if (line === null) return false
      if (isCtrl) {
         const letter = key.toLowerCase()
         if (key === ' ') openList(caret, true)
         else if (letter === 'z' || letter === 'y') {
            undoOrRedo(letter === 'y' || isShift, caret)
         } else return false
         return true
      }
      switch (key) {
         case 'ArrowDown': step(1, caret); return true
         case 'ArrowUp':   step(-1, caret); return true
         case 'Tab':       return indent(isShift, caret)
         case 'Enter':
            if (suggestions !== null && line.choice >= 0) take(suggestions.options[line.choice])
            else enter()
            return true
         case 'Escape':
            if (suggestions === null) close(line.id)
            else setLine({ ...line, isListOpen: false, choice: -1 })
            return true
         case 'Backspace':
            if (line.text !== '') return false
            erase()
            return true
         default: return false
      }
   }

   function moveCaret(caret: number): void {
      if (line !== null && caret !== line.caret) setLine({ ...line, caret })
   }

   return { line, suggestions, restingId: line === null ? restingId : null, openRow, openNew, addFormat, type, moveCaret, openList, take, press }
}
