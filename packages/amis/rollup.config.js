import {babel} from '@rollup/plugin-babel';
import {buildPackage} from '../../scripts/rollup-package.mjs';

function uiEntry(name) {
  if (name === 'NotFound') return 'amis-ui/lib/components/404';
  if (['withStore', 'withRemoteConfig'].includes(name))
    return 'amis-ui/lib/' + name;
  return 'amis-ui/lib/components/' + name;
}

export default buildPackage({
  input: ['./src/index.tsx', './src/minimal.ts'],
  after: format =>
    format === 'cjs'
      ? [
          babel({
            babelHelpers: 'bundled',
            babelrc: false,
            configFile: false,
            exclude: 'node_modules/**',
            extensions: ['.jsx', '.tsx', '.js', '.ts'],
            plugins: [
              [
                'import',
                {
                  libraryName: 'amis-ui',
                  libraryDirectory: 'lib',
                  camel2DashComponentName: false,
                  customName: uiEntry
                },
                'amis-ui'
              ]
            ]
          })
        ]
      : []
});
