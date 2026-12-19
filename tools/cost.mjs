// Marginal compressed cost of each top-level statement in the minified build (deflate of prefix i minus prefix i-1).
import fs from 'fs'; import * as acorn from 'acorn'; import zlib from 'zlib';
const code = fs.readFileSync(process.argv[2] || 'dist/game.oneclick.min.js', 'utf8');
const ast = acorn.parse(code, { ecmaVersion: 2022 });
const z = s => zlib.deflateRawSync(s, { level: 9 }).length;
let prev = 0, rows = [];
const parts = [];
for (const st of ast.body) {
  if (st.type === 'VariableDeclaration' || (st.type === 'ExpressionStatement' && st.expression.type === 'SequenceExpression')) {
    const items = st.type === 'VariableDeclaration' ? st.declarations : st.expression.expressions;
    for (const d of items) parts.push(d);
  } else parts.push(st);
}
for (const p of parts) {
  const c = z(code.slice(0, p.end)); const s = code.slice(p.start, p.end);
  rows.push([c - prev, s.length, s.slice(0, 70).replace(/\n/g, ' ')]); prev = c;
}
rows.sort((a, b) => b[0] - a[0]);
for (const r of rows.slice(0, +process.argv[3] || 40)) console.log(String(r[0]).padStart(5), String(r[1]).padStart(6), r[2]);
console.log('total', prev);
