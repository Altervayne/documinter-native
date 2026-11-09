import { defineConfig } from 'vitest/config'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'

// The keystroke render measurement under the React Compiler, as the app is built: the default test config leaves
// the compiler out, so there a component renders whenever its parent does. Run with
// `npx vitest run --config vitest.compiler.config.ts`.
export default defineConfig({
   plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
   test: {
      environment: 'node',
      include: ['src/App.keystroke.dom.test.ts'],
   },
})
