/*
 * A sample's problems against the fields, worded for the Sample data window: what was expected and what was
 * found, with the value path the line links to.
 */

// -- Type Imports --
import type { T } from '../../i18n'
import type { SampleProblem } from '../model/pressData'

type ValueProblem = Extract<SampleProblem, { kind: 'missing' | 'type' | 'unknownImage' }>

export function isValueProblem(problem: SampleProblem): problem is ValueProblem {
   return problem.kind === 'missing' || problem.kind === 'type' || problem.kind === 'unknownImage'
}

function foundText(problem: Extract<SampleProblem, { kind: 'type' }>, t: T): string {
   if (problem.found === 'object') return t.typstDataFoundObject
   if (problem.found === 'array') return t.typstDataFoundArray
   if (typeof problem.value === 'string') return `"${problem.value}"`
   return String(problem.value)
}

export function problemMessage(problem: ValueProblem, t: T): string {
   if (problem.kind === 'missing') return t.typstDataProblemMissing.replace('{path}', () => problem.path)
   if (problem.kind === 'unknownImage') return t.typstUnknownImage.replace('{path}', () => problem.path).replace('{file}', () => problem.file)
   const template = {
      string:  t.typstDataProblemString,
      number:  t.typstDataProblemNumber,
      date:    t.typstDataProblemDate,
      boolean: t.typstDataProblemBoolean,
      color:   t.typstDataProblemColor,
      image:   t.typstDataProblemImage,
      object:  t.typstDataProblemObject,
      array:   t.typstDataProblemArray,
   }[problem.expected]
   return template.replace('{path}', () => problem.path).replace('{found}', () => foundText(problem, t))
}
