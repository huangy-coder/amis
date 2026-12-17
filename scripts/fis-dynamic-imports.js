const ts = require('typescript');
const MagicString = require('magic-string');

// Only FIS's mod.js loader accepts require([id], success, error). Keep the
// published JS usable by Node and modern bundlers. Transform AST nodes rather
// than matching imports in example code, documentation or comments.
module.exports = function sdkImports(source) {
  if (!source.includes('import(')) return source;

  const file = ts.createSourceFile(
    'module.js',
    source,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.JS
  );
  const result = new MagicString(source);
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const [target] = node.arguments;
      if (!ts.isStringLiteralLike(target)) {
        throw new Error(
          'The SDK needs a static module name in ' + node.getText(file)
        );
      }
      result.overwrite(
        node.getStart(file),
        node.end,
        'new Promise(function(resolve, reject) {' +
          'require([' +
          target.getText(file) +
          ', "tslib"], function(mod, tslib) {' +
          'resolve(tslib.__importStar(mod));' +
          '}, reject);' +
          '})'
      );
      return;
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return result.toString();
};
