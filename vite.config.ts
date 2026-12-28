import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

const license = (name: string, file: string): string => readFileSync(new URL(`./node_modules/${name}/${file}`, import.meta.url), 'utf8').replace(/^\uFEFF/, '').trim();

const NOTICES = [
  'Đổ Cả Dàn dùng các phần mềm và phông chữ mã nguồn mở sau đây.',
  `three.js — https://threejs.org\n\n${license('three', 'LICENSE')}`,
  `Baloo 2 — https://github.com/EkType/Baloo2\n\n${license('@fontsource-variable/baloo-2', 'LICENSE')}`,
].join('\n\n----------------------------------------\n\n');

/** Makes the license notices importable, so the game can show them. */
function licenses(): Plugin {
  const id = 'virtual:licenses';
  return {
    name: 'licenses',
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    load: (source) => (source === `\0${id}` ? `export default ${JSON.stringify(NOTICES)}` : undefined),
  };
}

/** Folds the bundle and the styles into index.html, which then runs straight from disk without a network. */
function singleFile(): Plugin {
  // No request of any kind may leave the page.
  const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'";
  return {
    name: 'single-file',
    enforce: 'post',
    apply: 'build',
    generateBundle(_, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') throw new Error('index.html is missing from the bundle');
      let html = String(page.source);
      const drop = (name: string): void => { delete bundle[name]; };
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'chunk') {
          const code = file.code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
          html = html.replace(/\s*<script type="module"[^>]*src="[^"]*"[^>]*><\/script>/, '');
          html = html.replace('</body>', () => `<script type="module">${code}</script>\n</body>`);
          drop(name);
        } else if (name.endsWith('.css')) {
          html = html.replace(/\s*<link rel="stylesheet"[^>]*>/, () => `\n<style>${String(file.source)}</style>`);
          drop(name);
        }
      }
      html = html.replace('<meta charset="utf-8">', () => `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">`);
      html = html.replace('<html', () => `<!--\n${NOTICES.replace(/-->/g, '-- >').replace(/--/g, '- -')}\n-->\n<html`);
      page.source = html;
      const extra = Object.keys(bundle).filter((n) => n !== 'index.html');
      if (extra.length > 0) throw new Error(`not inlined: ${extra.join(', ')}`);
    },
  };
}

export default defineConfig({
  plugins: [licenses(), singleFile()],
  build: { target: 'es2022', assetsInlineLimit: () => true, cssCodeSplit: false, modulePreload: false, chunkSizeWarningLimit: 2000 },
});
