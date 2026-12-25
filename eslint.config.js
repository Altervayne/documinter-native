import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // Honor the `_`-prefix "intentionally unused" convention, and allow rest-sibling
      // destructuring to discard fields (used by the migrate* helpers in lib/storage.ts).
      '@typescript-eslint/no-unused-vars': ['error', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        ignoreRestSiblings: true,
      }],
    },
  },
  {
    // The Sample data table, split by job: keep each part from regrowing into one file.
    files: [
      'src/organisms/SampleDataWindow/SampleGrid.tsx',
      'src/organisms/SampleDataWindow/SampleGridHeader.tsx',
      'src/organisms/SampleDataWindow/ColumnResizeHandle.tsx',
      'src/organisms/SampleDataWindow/WrappedTextCell.tsx',
      'src/hooks/useSampleTableLayout.ts',
    ],
    rules: {
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // The Guides section and the New guide window, split by job: keep each part from regrowing into one file.
    files: ['src/organisms/TypstGuidesSection/*.tsx', 'src/organisms/TypstNewGuideWindow/*.tsx'],
    rules: {
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // The Shape section, split by job: keep each part from regrowing into one file.
    files: ['src/organisms/TypstShapeSection/*.tsx', 'src/organisms/TypstShapeSection/use*.ts'],
    rules: {
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // The Schemas page and the schema editor, split by job: keep each part from regrowing into one file.
    files: [
      'src/organisms/MainMenu/Schemas/*.tsx',
      'src/organisms/SchemaEditor/**/*.{ts,tsx}', 'src/organisms/SchemaReview/**/*.{ts,tsx}',
      'src/molecules/SchemaMapStage/**/*.{ts,tsx}',
      'src/organisms/SaveAsSchemaDialog/**/*.{ts,tsx}',
      'src/organisms/SchemaPicker/**/*.{ts,tsx}',
      'src/lib/typst/schemas/*.ts',
    ],
    ignores: ['src/**/*.test.ts'],
    rules: {
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // The Template items section, split by job: keep each part from regrowing into one file.
    files: ['src/organisms/TypstTemplateItemsSection/*.tsx', 'src/organisms/TypstTemplateItemsSection/use*.ts'],
    rules: {
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // The position footer, split by job: keep each part from regrowing into one file.
    files: ['src/organisms/TypstFooterBar/*.tsx', 'src/organisms/TypstFooterBar/use*.ts', 'src/hooks/useTypstCanvasReadoutPublisher.ts'],
    rules: {
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // The Documint block clipboard, split by job: keep each part from regrowing into one file.
    files: ['src/lib/blockClipboard/*.ts'],
    ignores: ['src/lib/blockClipboard/*.test.ts'],
    rules: {
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
    },
  },
])
