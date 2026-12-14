const ts = require('typescript');
const fs = require('fs');
const src = fs.readFileSync('stage1.js', 'utf8');
const out = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES5, module: ts.ModuleKind.None, downlevelIteration: true, importHelpers: false, removeComments: false, allowJs: true }, reportDiagnostics: true });
if (out.diagnostics && out.diagnostics.length) console.log(out.diagnostics.map(d => d.messageText).slice(0, 5));
fs.writeFileSync('stage2.js', out.outputText);
