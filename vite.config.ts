import { crx } from '@crxjs/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { manifestFor } from './manifest.config';

// `vite build --mode debugger` genera en dist-debugger la versión con permiso `debugger`.
export default defineConfig(({ mode }) => {
  const withDebugger = mode === 'debugger';
  return {
    plugins: [react(), crx({ manifest: manifestFor(withDebugger) })],
    build: { outDir: withDebugger ? 'dist-debugger' : 'dist' },
  };
});
