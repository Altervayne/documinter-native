import { describe, it, expect } from 'vitest'

import { panesForKind } from './workspacePanes'
import { applicablePanels } from './panelRegistry'

describe('what a document kind offers', () => {
   it('offers a Typst document its page alone, a Documint document its editor, source and Typst preview', () => {
      expect(panesForKind('typst')).toEqual(['typst-canvas'])
      expect(panesForKind('documint')).toEqual(['wysiwyg', 'markdown', 'typst'])
   })

   it('keeps only Structure among the dock panels of a Typst document', () => {
      expect(applicablePanels({ documentKind: 'typst', formatKind: 'a4-portrait', readOnly: false })).toEqual(['structure'])
      expect(applicablePanels({ documentKind: 'documint', formatKind: 'a4-portrait', readOnly: false }))
         .toEqual(['structure', 'pages', 'anchors', 'pagesetup', 'presentation', 'documentnav', 'templates'])
   })
})
