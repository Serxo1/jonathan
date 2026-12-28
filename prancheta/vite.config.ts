import { openPencil } from '@open-pencil/core/node/vite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { FONTES } from '../core/material.ts';

/** As licenças do que vai embutido acompanham o app. */
const licencas = {
  name: 'licencas',
  generateBundle(this: { emitFile(f: { type: 'asset'; fileName: string; source: string }): void }) {
    const modulos = fileURLToPath(new URL('../node_modules', import.meta.url));
    const pastas = [...readdirSync(join(modulos, '@open-pencil')).map((n) => `@open-pencil/${n}`), 'vue', 'react', 'react-dom', 'sucrase', 'tailwindcss', 'tailwind-merge', ...FONTES.flatMap((f) => f.pacote || [])];
    const textos = pastas.map((n) => {
      const { version, license } = JSON.parse(readFileSync(join(modulos, n, 'package.json'), 'utf8'));
      const arquivo = readdirSync(join(modulos, n)).find((f) => /^licen[cs]e/i.test(f));
      const texto = arquivo ? readFileSync(join(modulos, n, arquivo), 'utf8').trim() : '';
      if (!texto) throw new Error(`Falta o texto da licença de ${n}.`);
      return `${n} ${version} (${license})\n\n${texto}`;
    });
    const ler = (pasta: string, qual: RegExp) => readdirSync(pasta).filter((f) => qual.test(f)).map((f) => `${f.replace(/(-OFL)?\.txt$/, '')}\n\n${readFileSync(join(pasta, f), 'utf8').trim()}`);
    // O que foi adaptado para dentro do código e as fontes que vêm com o editor.
    textos.push(...ler(fileURLToPath(new URL('./licencas', import.meta.url)), /\.txt$/), ...ler(join(modulos, '@open-pencil/core/assets'), /-OFL\.txt$/));
    this.emitFile({ type: 'asset', fileName: 'LICENCAS.txt', source: textos.join('\n\n----------\n\n') });
  },
};

// A prancheta é uma página à parte, servida por prancheta://app. O desenho que as IAs escrevem roda aqui dentro, longe do app.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [openPencil(), licencas],
  resolve: { alias: { pptxgenjs: fileURLToPath(new URL('./vazio.ts', import.meta.url)) } },
  define: { __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' },
  build: { outDir: fileURLToPath(new URL('../out/prancheta', import.meta.url)), emptyOutDir: true, target: 'esnext', chunkSizeWarningLimit: 9_000 },
});
