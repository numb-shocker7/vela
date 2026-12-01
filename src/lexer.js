// Tokeniser for Vela. It tracks line and column so every later phase can point
// at the exact character that caused a problem.

export class VelaError extends Error {
  constructor(message, line, column, phase = 'error') {
    super(message);
    this.name = 'VelaError';
    this.line = line;
    this.column = column;
    this.phase = phase;
  }
  toString() {
    return `${this.phase} error at ${this.line}:${this.column}: ${this.message}`;
  }
}

const KEYWORDS = new Set(['let', 'in', 'fn', 'if', 'then', 'else', 'true', 'false', 'print']);
const TWO_CHAR = ['=>', '==', '!=', '<=', '>=', '&&', '||'];
const ONE_CHAR = '+-*/%<>()[]{},=!';

export function tokenize(source) {
  const tokens = [];
  let i = 0;
  let line = 1;
  let column = 1;

  const advance = (n = 1) => {
    for (let k = 0; k < n; k++) {
      if (source[i] === '\n') { line += 1; column = 1; } else { column += 1; }
      i += 1;
    }
  };

  while (i < source.length) {
    const ch = source[i];

    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') { advance(); continue; }

    if (ch === '#' || (ch === '/' && source[i + 1] === '/')) {
      while (i < source.length && source[i] !== '\n') advance();
      continue;
    }

    if (ch >= '0' && ch <= '9') {
      const startLine = line;
      const startCol = column;
      let text = '';
      while (i < source.length && /[0-9._]/.test(source[i])) { text += source[i]; advance(); }
      const value = Number(text.replace(/_/g, ''));
      if (Number.isNaN(value)) throw new VelaError(`bad number literal ${text}`, startLine, startCol, 'lex');
      tokens.push({ type: 'number', value, line: startLine, column: startCol });
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      const startLine = line;
      const startCol = column;
      let text = '';
      while (i < source.length && /[A-Za-z0-9_]/.test(source[i])) { text += source[i]; advance(); }
      tokens.push({ type: KEYWORDS.has(text) ? 'keyword' : 'ident', value: text, line: startLine, column: startCol });
      continue;
    }

    if (ch === '"') {
      const startLine = line;
      const startCol = column;
      advance();
      let text = '';
      while (i < source.length && source[i] !== '"') {
        if (source[i] === '\\') {
          const map = { n: '\n', t: '\t', '"': '"', '\\': '\\' };
          const escaped = source[i + 1];
          if (!(escaped in map)) throw new VelaError(`unknown escape \\${escaped}`, line, column, 'lex');
          text += map[escaped];
          advance(2);
          continue;
        }
        text += source[i];
        advance();
      }
      if (source[i] !== '"') throw new VelaError('unterminated string', startLine, startCol, 'lex');
      advance();
      tokens.push({ type: 'string', value: text, line: startLine, column: startCol });
      continue;
    }

    const two = source.slice(i, i + 2);
    if (TWO_CHAR.includes(two)) {
      tokens.push({ type: 'punct', value: two, line, column });
      advance(2);
      continue;
    }

    if (ONE_CHAR.includes(ch)) {
      tokens.push({ type: 'punct', value: ch, line, column });
      advance();
      continue;
    }

    throw new VelaError(`unexpected character ${JSON.stringify(ch)}`, line, column, 'lex');
  }

  tokens.push({ type: 'eof', value: '<eof>', line, column });
  return tokens;
}
