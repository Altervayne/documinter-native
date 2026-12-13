import { describe, expect, it } from 'vitest'

import { compileStatusView } from './compileStatusView'
import { translations } from '../i18n'
import { failedPreviewResult, type TypstPreviewResult } from './compilePreview'

const t = translations.en
const GOOD: TypstPreviewResult = { ok: true, pages: [], errors: [], warnings: [], clickMap: [] }

describe('compileStatusView while the pending chip shows', () => {
   it('reads Compiling... with the yellow dot, and Up to date once it goes', () => {
      expect(compileStatusView({ result: GOOD, hasLastGoodResult: true, isCompileSlow: false, isTypingBehind: true }, t)).toEqual({ text: 'Compiling...', dot: 'yellow', isError: false })
      expect(compileStatusView({ result: GOOD, hasLastGoodResult: true, isCompileSlow: false, isTypingBehind: false }, t)?.text).toBe('Up to date')
   })

   it('stays the failure after a failed compile, which the chip does not cover', () => {
      const view = compileStatusView({ result: failedPreviewResult(['unknown variable']), hasLastGoodResult: true, isCompileSlow: false, isTypingBehind: true }, t)
      expect(view).toEqual({ text: 'Failed: showing last good version', dot: 'red', isError: true })
   })
})
