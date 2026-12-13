import { readFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'

// Use the same entry point for the served exhibit and the portable file.
// Both editions carry the exhibit and Three.js license notices.
const licenses = await Promise.all(['../LICENSE', '../node_modules/three/LICENSE'].map(path =>
  readFile(new URL(path, import.meta.url), 'utf8')))
const result = await build({
  base: './',
  plugins: [{
    name: 'case-license',
    transformIndexHtml: html => html.replace('</head>', () => `<!--\n${licenses.join('\n')}\n-->\n</head>`),
  }],
  build: {
    modulePreload: false,
    // The complete renderer and world ship together for use from file URLs.
    chunkSizeWarningLimit: 1280
  }
})
const html = result.output.find(o => o.fileName === 'index.html')
const script = result.output.find(o => o.type === 'chunk' && o.isEntry)
const style = result.output.find(o => o.fileName.endsWith('.css'))
if (!script || !style || !html || script.imports.length || script.dynamicImports.length) {
  throw Error('The offline case must fit in one module and one stylesheet.')
}
const standalone = html.source
  .replace(/<script [^>]*src="[^"]+\.js"[^>]*><\/script>/, () =>
    '<script type="module">' + script.code.replaceAll(/<\/script/gi, '<\\/script') + '</script>')
  .replace(/<link [^>]*href="[^"]+\.css"[^>]*>/, () => '<style>' + style.source + '</style>')
if (standalone.includes(script.fileName) || standalone.includes(style.fileName) ||
    !licenses.every(license => standalone.includes(license))) throw Error('Failed to inline exhibit.')
await writeFile('dist/Cloud-Forest.html', standalone)
console.log('Portable exhibit saved in dist/Cloud-Forest.html')
