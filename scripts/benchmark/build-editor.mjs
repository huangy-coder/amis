// Build the same editor demo for both checkouts without an external API.
import {build, loadConfigFromFile} from 'vite';
import {resolve} from 'node:path';

const mode = 'production';
const {config} = await loadConfigFromFile({command: 'build', mode});
// The demo's documentation pages use the dev server's Markdown transform.
const plugins = config.plugins.map(plugin =>
  plugin.name === 'markdown-as-js' ? {...plugin, apply: 'build'} : plugin
);
await build({
  ...config,
  plugins,
  configFile: false,
  mode,
  publicDir: false,
  logLevel: 'warn',
  build: {
    outDir: 'node_modules/.cache/amis-benchmark/editor',
    reportCompressedSize: false,
    target: 'es2020',
    rollupOptions: {input: resolve('packages/amis-editor/index.html')}
  }
});
