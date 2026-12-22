import { describe, it, expect } from 'vitest'

import { panesForKind } from './workspacePanes'
import { applicablePanels } from './panelRegistry'

describe('what a document kind offers', () => {
   it('offers a Typst document its page and its source, a Documint document its editor, source and Typst preview', () => {
      expect(panesForKind('typst')).toEqual(['typst-canvas', 'typst-source'])
      expect(panesForKind('documint')).toEqual(['wysiwyg', 'markdown', 'typst'])
   })

   it('offers a Typst document Structure, Templates, the block catalog, the Block panel, the Outline, the Data panel, the Conditionals and the Styles', () => {
      expect(applicablePanels({ documentKind: 'typst', formatKind: 'a4-portrait', readOnly: false }))
         .toEqual(['structure', 'templates', 'blocks', 'block', 'outline', 'data', 'conditionals', 'styles'])
      expect(applicablePanels({ documentKind: 'documint', formatKind: 'a4-portrait', readOnly: false }))
         .toEqual(['structure', 'pages', 'anchors', 'pagesetup', 'presentation', 'documentnav', 'templates', 'blocks'])
   })
})
