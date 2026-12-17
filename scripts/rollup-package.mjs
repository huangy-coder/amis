import {readFileSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import commonjs from '@rollup/plugin-commonjs';
import json from '@rollup/plugin-json';
import {nodeResolve} from '@rollup/plugin-node-resolve';
import replace from '@rollup/plugin-replace';
import typescript from '@rollup/plugin-typescript';
import svgr from '@svgr/rollup';
import {transform} from 'esbuild';

// Keep dynamic imports for browser bundlers and Node. FIS adapts these only
// when building the legacy SDK. A CJS namespace can wrap an ES module twice.
function preserveImports() {
  return {
    name: 'amis-preserve-imports',
    renderDynamicImport({format}) {
      if (format === 'cjs') {
        return {
          left: 'import(',
          right: ').then(mod => mod.default?.__esModule ? mod.default : mod)'
        };
      }
    }
  };
}

// Treat bare module specifiers as external. Scanning node_modules conflates
// similarly named packages and makes the bundle depend on hoisting.
function external(id) {
  return (
    !id.startsWith('.') &&
    !id.startsWith('\0') &&
    !isAbsolute(id) &&
    id !== 'style-inject'
  );
}

function svg() {
  return [
    svgr({
      babel: false,
      jsxRuntime: 'automatic',
      svgProps: {className: 'icon'},
      prettier: false,
      dimensions: false
    }),
    {
      name: 'amis-svg-jsx',
      async transform(code, id) {
        if (!id.endsWith('.svg')) return null;
        const result = await transform(code, {
          loader: 'jsx',
          jsx: 'automatic',
          target: 'es2020'
        });
        return {code: result.code, map: null};
      },
      generateBundle(_, bundle) {
        for (const fileName of Object.keys(bundle)) {
          if (!fileName.endsWith('.svg.js')) continue;
          this.emitFile({
            type: 'asset',
            fileName: fileName.slice(0, -3) + '.d.ts',
            source:
              "import type {FunctionComponent, SVGProps} from 'react';\ndeclare const Icon: FunctionComponent<SVGProps<SVGSVGElement>>;\nexport default Icon;\n"
          });
        }
      }
    }
  ];
}

export function buildPackage({
  input,
  cjsOnly = [],
  preserveModules = true,
  before = () => [],
  after = () => []
}) {
  const {name, version, author} = JSON.parse(
    readFileSync('package.json', 'utf8')
  );
  const year = new Date().getFullYear();
  const since = name === 'amis-formula' ? 2021 : 2018;
  return ['cjs', 'esm'].map(format => {
    const cjs = format === 'cjs';
    const dir = cjs ? 'lib' : 'esm';
    return {
      input: [...input, ...(cjs ? cjsOnly : [])],
      external,
      output: {
        dir,
        format,
        exports: 'named',
        interop: 'compat',
        preserveModules,
        ...(preserveModules ? {preserveModulesRoot: './src'} : {}),
        banner:
          '/** ' +
          name +
          ' v' +
          version +
          ' | Copyright ' +
          since +
          '-' +
          year +
          ' ' +
          author +
          ' */'
      },
      treeshake: {
        // Renderers register themselves when their module is evaluated.
        moduleSideEffects(id) {
          return id.includes('/src/renderers/') ? 'no-treeshake' : true;
        }
      },
      plugins: [
        ...before(format),
        ...svg(),
        preserveImports(),
        json(),
        nodeResolve({browser: name === 'amis-formula'}),
        replace({
          preventAssignment: true,
          __buildVersion: version,
          __buildTime: new Date().toISOString()
        }),
        typescript({
          outputToFilesystem: true,
          compilerOptions: {
            rootDir: './src',
            outDir: dir,
            paths: {},
            // Keep package specifiers in emitted declarations, including inferred types.
            preserveSymlinks: true,
            composite: false,
            declaration: true,
            noEmitOnError: true,
            target: 'es2020',
            module: 'esnext',
            sourceMap: false,
            useDefineForClassFields: false
          },
          include: ['src/**/*.ts', 'src/**/*.tsx'],
          filterRoot: process.cwd()
        }),
        commonjs({sourceMap: false, include: /node_modules/}),
        ...after(format)
      ]
    };
  });
}
