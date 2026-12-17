import i18nPlugin from 'plugin-react-i18n';
import postcss from 'rollup-plugin-postcss';
import {buildPackage} from '../../scripts/rollup-package.mjs';

export default buildPackage({
  input: ['./src/index.ts'],
  before: () => [i18nPlugin(require('./i18nConfig'))],
  after: () => [postcss({minimize: true})]
});
