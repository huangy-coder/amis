// Keep the compiler opt-in. These modules contain pure function components.
// Both Vite and Rollup must see the original TSX before JSX lowering.
import {transformSync} from '@babel/core';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

function isPilot(id) {
  return /[/\\]amis-ui[/\\]src[/\\]components[/\\]GridNav\.tsx$/.test(id);
}

function compile(source, id) {
  const result = transformSync(source, {
    filename: id,
    babelrc: false,
    configFile: false,
    parserOpts: {plugins: ['typescript', 'jsx']},
    plugins: [
      [
        'babel-plugin-react-compiler',
        {
          compilationMode: 'annotation',
          target: '18',
          panicThreshold: 'all_errors'
        }
      ]
    ],
    sourceMaps: true
  });
  if (!result?.code?.includes('react-compiler-runtime')) {
    throw new Error('React Compiler did not compile ' + id);
  }
  return {code: result.code, map: result.map};
}

export function reactCompiler() {
  return {
    name: 'amis-react-compiler',
    enforce: /** @type {const} */ ('pre'),
    transform(code, id) {
      if (isPilot(id)) return compile(code, id);
    }
  };
}

// @rollup/plugin-typescript compiles in load(), before transform hooks run.
// Let it produce declarations from the source and supply JS only for the pilot.
export function rollupCompiler() {
  return {
    name: 'amis-react-compiler',
    async load(id) {
      if (!isPilot(id)) return null;
      const {code} = compile(await readFile(id, 'utf8'), id);
      return ts.transpileModule(code, {
        fileName: id,
        compilerOptions: {
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ES2020,
          module: ts.ModuleKind.ESNext,
          importHelpers: true
        }
      }).outputText;
    }
  };
}
