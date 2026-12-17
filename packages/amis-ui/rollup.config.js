import path from 'node:path';
import postcss from 'rollup-plugin-postcss';
import postcssImport from 'postcss-import';
import autoprefixer from 'autoprefixer';
import {buildPackage} from '../../scripts/rollup-package.mjs';
import {rollupCompiler} from '../../scripts/react-compiler.mjs';

const styles = [
  'themes/antd',
  'themes/ang',
  'themes/cxd',
  'themes/dark',
  'themes/default',
  'helper'
];

export default buildPackage({
  input: [
    './src/index.tsx',
    // Public entries loaded on demand by applications and the SDK.
    './src/components/ColorPicker.tsx',
    './src/components/BarCode.tsx',
    './src/components/Markdown.tsx',
    './src/components/Tinymce.tsx',
    './src/components/RichText.tsx',
    './src/components/CityDB.ts',
    './src/components/PdfViewer.tsx'
  ],
  cjsOnly: styles.map(name => './scss/' + name + '.scss'),
  before: () => [rollupCompiler()],
  after: format =>
    format === 'cjs'
      ? styles.map(name =>
          postcss({
            include: '**/scss/' + name + '.scss',
            extract: path.resolve('lib/' + name + '.css'),
            plugins: [postcssImport(), autoprefixer()]
          })
        )
      : []
});
