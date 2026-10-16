/*
 * The Typst a rule becomes, read-only in the Rule window: its condition as the export defines it (by the
 * developer's name, or the generated rule-N it gets among the document's rules) and the line that uses it
 * where the rule sits. It is written from a copy of the document with the rule in place, through the exporter's
 * own rule emitter, so the words are the exported ones.
 */

// -- Utils Imports --
import { documentRuleSites } from '../model/ruleSites'
import { conditionIdentifier, fillSpread, hideOpening, looksOpening, ruleEmitter, shownTest } from '../ruleEmit'
import { repeatScope, testScope } from '../pressEmit'
import { ruleOfPart, subjectSite, writeRule } from './ruleSubject'

// -- Type Imports --
import type { RuleScope } from '../model/ruleChecks'
import type { StyleRule, Visibility } from '../model/ruleTypes'
import type { TypstDocument } from '../model/types'
import type { TestScope } from '../ruleEmit'
import type { RulePart, RuleSubject } from './ruleSubject'

export interface RuleTypstPreview {
   /** The name the condition is defined under. */
   name:       string
   definition: string
   usage:      string
}

function scopeOfTest(scope: RuleScope): TestScope {
   return testScope(scope.array === null ? null : repeatScope(scope.array), !scope.numbered)
}

function usageLine(test: string, rule: Visibility | StyleRule, subject: RuleSubject, repeated: boolean): string {
   const target = subject.kind === 'span' ? 'range' : subject.target.kind
   const inline = target === 'chip' || target === 'range'
   if ('mode' in rule) {
      if (target === 'node') return `#if ${shownTest(test, rule.mode)} [ ... ]`
      if (target === 'rows' || target === 'items' || target === 'filter') return repeated ? `rows(...).filter(item => ${shownTest(test, rule.mode)})` : `..if ${shownTest(test, rule.mode)} {( ... )},`
      return `${hideOpening(test, rule.mode)} ... ]`
   }
   const lines: string[] = []
   const looks = looksOpening(test, rule.effects, inline)
   if (looks !== null) lines.push(`${looks} ... ]`)
   if (!inline && rule.effects.background !== undefined) lines.push(fillSpread(test, rule.effects.background))
   return lines.join('\n')
}

/** The Typst of a rule written at a subject's part, or null when the model does not take it there. */
export function ruleTypstPreview(document: TypstDocument, subject: RuleSubject, part: RulePart, rule: Visibility | StyleRule): RuleTypstPreview | null {
   const write = writeRule(document, subject, part, rule)
   const written = write.result.document
   if (written === document && ruleOfPart(document, subject, part) === null) return null
   const site = subjectSite(written, write.subject)
   const placed = ruleOfPart(written, write.subject, write.part)
   if (site === null || placed === null) return null
   const scope = 'mode' in placed ? site.visibilityScope : site.scope
   const emitter = ruleEmitter(written.press?.fields ?? [], documentRuleSites(written))
   const test = emitter.test(placed, scopeOfTest(scope))
   if (test === null) return null
   const name = test.replace(/\(.*$/, '')
   const definition = emitter.definitions.find(candidate => candidate.name === name)
   if (definition === undefined) return null
   const parameters = definition.parameters.length === 0 ? '' : `(${definition.parameters.join(', ')})`
   return {
      name,
      definition: `#let ${name}${parameters} = ${definition.expression}`,
      usage:      usageLine(test, placed, write.subject, scope.array !== null && !scope.numbered),
   }
}

/** The name typed in the Name field as the export writes it: a Typst identifier of lowercase words joined by
 *  '-', never a keyword or a name the source uses; '' for an empty name (a generated one is used). */
export function ruleNameFromTyped(typed: string): string {
   return typed.trim() === '' ? '' : conditionIdentifier(typed)
}
