import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// Só na versão compilada: o modo de desenvolvimento do Vite usa script embutido.
// Sem imagens externas, um texto gerado por IA não consegue vazar dados pela URL de uma imagem.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: artefato:; frame-src artefato: prancheta:; connect-src 'self'; base-uri 'none'; form-action 'none'";
const politica = {
  name: 'csp', apply: 'build' as const,
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' as const }],
};

export default defineConfig({
  main: { build: { rollupOptions: { input: { index: 'electron/main.ts' } } } },
  preload: { build: { rollupOptions: { input: { index: 'electron/preload.ts' }, output: { format: 'cjs', entryFileNames: '[name].cjs' } } } },
  renderer: { root: 'src', plugins: [react(), politica], build: { rollupOptions: { input: 'src/index.html' } } },
});
