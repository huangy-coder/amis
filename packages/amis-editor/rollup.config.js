import i18nPlugin from 'plugin-react-i18n';
import {buildPackage} from '../../scripts/rollup-package.mjs';

export default buildPackage({
  input: ['./src/index.tsx', './src/minimal.ts'],
  before: () => [i18nPlugin(require('./i18nConfig'))]
});
