import path from 'node:path';
import postcss from 'rollup-plugin-postcss';
import postcssImport from 'postcss-import';
import minify from 'postcss-minify';
import autoprefixer from 'autoprefixer';
import cssUrl from 'postcss-url';
import terser from '@rollup/plugin-terser';
import i18nPlugin from 'plugin-react-i18n';
import {buildPackage} from '../../scripts/rollup-package.mjs';

export default buildPackage({
  input: ['./src/index.ts'],
  cjsOnly: ['./scss/editor.scss'],
  preserveModules: false,
  before: () => [i18nPlugin(require('./i18nConfig'))],
  after: format => [
    terser({format: {quote_style: 1}}),
    format === 'cjs' &&
      postcss({
        include: 'scss/editor.scss',
        extract: path.resolve('lib/style.css'),
        plugins: [
          postcssImport(),
          autoprefixer(),
          minify(),
          cssUrl({url: 'inline', maxSize: 10})
        ]
      })
  ]
});
