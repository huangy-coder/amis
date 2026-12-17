const ts = require('typescript');

// FIS consumes CommonJS and resolves asset paths inside JSX before transpiling.
// Let the workspace's TypeScript compiler use the same automatic JSX runtime
// as Vite and Rollup. Type checking runs separately against the whole project.
module.exports = function parseScript(options = {}) {
  const compilerOptions = {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES5,
    jsx: ts.JsxEmit.ReactJSX,
    importHelpers: true,
    esModuleInterop: true,
    experimentalDecorators: true,
    ...options
  };

  return function transpile(content, file) {
    const jsx = file.isJsXLike || /\.[jt]sx$/.test(file.ext);
    if (jsx) {
      content = fis.compile.partial(content, file, {
        ext: '.html',
        isHtmlLike: true
      });
    }
    // An .mjs filename makes TypeScript preserve imports even for CommonJS.
    // The FIS loader wraps these files in module factories.
    const fileName = jsx
      ? file.realpath.replace(/\.[^.]+$/, '.tsx')
      : file.realpath.replace(/\.mjs$/, '.js');
    const result = ts.transpileModule(content, {
      fileName,
      compilerOptions,
      reportDiagnostics: true
    });
    const error = result.diagnostics.find(
      d => d.category === ts.DiagnosticCategory.Error
    );
    if (error) {
      const position = error.file?.getLineAndCharacterOfPosition(error.start);
      const location = position
        ? `:${position.line + 1}:${position.character + 1}`
        : '';
      const message = ts.flattenDiagnosticMessageText(error.messageText, '\n');
      throw new Error(file.realpath + location + ' ' + message);
    }
    return result.outputText;
  };
};
