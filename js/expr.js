/**
 * Tiny safe arithmetic evaluator for answer boxes and the scratch calculator.
 * Supports + − * / ( ), unary minus, decimals (".", or "," as decimal comma),
 * × and ÷ symbols. Returns NaN for anything else — never uses eval().
 *   evaluate('(17 + 21) / 2')  -> 19
 */
export function evaluate(input) {
  if (input === null || input === undefined) return NaN;
  let s = String(input).trim();
  if (!s) return NaN;
  s = s.replace(/^=/, '').replace(/[×xX]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-');
  // a lone decimal comma like "1,5" -> 1.5
  s = s.replace(/(\d),(\d)/g, '$1.$2');
  const tokens = s.match(/\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+|[-+*/()]|\S/g);
  if (!tokens) return NaN;
  let pos = 0;
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '-') { const op = take(); const r = term(); v = op === '+' ? v + r : v - r; }
    return v;
  }
  function term() {
    let v = factor();
    while (peek() === '*' || peek() === '/') { const op = take(); const r = factor(); v = op === '*' ? v * r : v / r; }
    return v;
  }
  function factor() {
    const t = take();
    if (t === '-') return -factor();
    if (t === '+') return factor();
    if (t === '(') { const v = expr(); if (take() !== ')') throw new Error('paren'); return v; }
    if (t !== undefined && /^(\d|\.)/.test(t)) return Number(t);
    throw new Error('token');
  }
  try {
    const v = expr();
    if (pos !== tokens.length || !Number.isFinite(v)) return NaN;
    return v;
  } catch {
    return NaN;
  }
}

/** True when the text is more than a plain number (so we can show "= value"). */
export function isExpression(input) {
  return /[-+*/×÷()]/.test(String(input).trim().replace(/^[-+]/, ''));
}
