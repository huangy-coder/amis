import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {createRequire} from 'node:module';
import {build} from 'esbuild';

// The CJS entry must support import() without the FIS browser loader.
const require = createRequire(import.meta.url);
assert.ok((await require('amis-formula').getFunctionsDoc()).length > 0);

// A hoisted punycode package can hide the Node-only import in markdown-it 12.
// The published direct entry must resolve the self-contained browser build.
const markdown = await build({
  stdin: {
    contents: "export {markdown} from 'amis-ui/components/Markdown';",
    resolveDir: process.cwd()
  },
  tsconfigRaw: {},
  platform: 'browser',
  bundle: true,
  write: false,
  metafile: true
});
assert.ok(
  Object.keys(markdown.metafile.inputs).some(file =>
    file.endsWith('markdown-it/dist/markdown-it.min.js')
  ),
  'Markdown must bundle without a Node punycode dependency'
);

// Resolve the published exports, not the source aliases in the workspace.
// Only count amis-ui modules so third-party version changes cannot mask a
// regression in tree shaking.
async function measure(entry) {
  const result = await build({
    stdin: {
      contents: entry + 'window.Button = Button',
      resolveDir: process.cwd()
    },
    tsconfigRaw: {},
    bundle: true,
    treeShaking: true,
    minify: true,
    write: false,
    metafile: true,
    plugins: [
      {
        name: 'only-amis-ui',
        setup(build) {
          build.onResolve({filter: /^[a-zA-Z@]/}, ({path}) =>
            path.startsWith('amis-ui') ? undefined : {path, external: true}
          );
        }
      }
    ]
  });
  const inputs = Object.keys(Object.values(result.metafile.outputs)[0].inputs);
  assert.ok(inputs.some(path => path.endsWith('/esm/components/Button.js')));
  assert.ok(
    !inputs.some(path =>
      /\/(PdfViewer|RichText|Tinymce|DatePicker)\.js$/.test(path)
    )
  );
  return {
    modules: inputs.length,
    gzipBytes: gzipSync(result.outputFiles[0].contents).length
  };
}

const [index, direct] = await Promise.all([
  measure("import {Button} from 'amis-ui';"),
  measure("import Button from 'amis-ui/components/Button';")
]);
console.table({index, direct});
assert.ok(index.gzipBytes <= 50000, 'amis-ui Button import exceeds 50 kB gzip');
assert.ok(direct.gzipBytes <= 30000, 'Direct Button import exceeds 30 kB gzip');

await Promise.all(
  ['lib', 'esm'].map(async dir => {
    const grid = await readFile(
      'packages/amis-ui/' + dir + '/components/GridNav.js',
      'utf8'
    );
    assert.match(
      grid,
      /react-compiler-runtime/,
      'GridNav was not compiled in ' + dir
    );
  })
);
