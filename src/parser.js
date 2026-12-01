// Recursive-descent parser producing an AST with source positions. Expressions
// are the only statement form: `let ... in ...` binds, `print` is a keyword, and
// a program is a sequence of expressions evaluated in order.

import { tokenize, VelaError } from './lexer.js';

const PRECEDENCE = {
  '||': 1,
  '&&': 2,
  '==': 3, '!=': 3,
  '<': 4, '<=': 4, '>': 4, '>=': 4,
  '+': 5, '-': 5,
  '*': 6, '/': 6, '%': 6,
};

export function parse(source) {
  const tokens = tokenize(source);
  let pos = 0;

  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const check = (type, value) => peek().type === type && (value === undefined || peek().value === value);
  const accept = (type, value) => (check(type, value) ? next() : null);
  const expect = (type, value) => {
    if (!check(type, value)) {
      const token = peek();
      throw new VelaError(`expected ${value ?? type} but found ${token.value}`, token.line, token.column, 'parse');
    }
    return next();
  };

  function parseProgram() {
    const body = [];
    while (!check('eof')) body.push(parseExpression());
    return { type: 'Program', body };
  }

  function parseExpression() {
    return parseLet();
  }

  function parseLet() {
    if (check('keyword', 'let')) {
      const start = next();
      const name = expect('ident').value;
      expect('punct', '=');
      const value = parseExpression();
      expect('keyword', 'in');
      const body = parseExpression();
      return { type: 'Let', name, value, body, line: start.line, column: start.column };
    }
    return parseBinary(0);
  }

  function parseBinary(minPrecedence) {
    let left = parseUnary();
    for (;;) {
      const token = peek();
      const precedence = token.type === 'punct' ? PRECEDENCE[token.value] : undefined;
      if (precedence === undefined || precedence < minPrecedence) break;
      next();
      const right = parseBinary(precedence + 1);
      left = { type: 'Binary', op: token.value, left, right, line: token.line, column: token.column };
    }
    return left;
  }

  function parseUnary() {
    const token = peek();
    if (token.type === 'punct' && (token.value === '-' || token.value === '!')) {
      next();
      return { type: 'Unary', op: token.value, operand: parseUnary(), line: token.line, column: token.column };
    }
    return parseCall();
  }

  function parseCall() {
    let expr = parsePrimary();
    for (;;) {
      if (check('punct', '(')) {
        const token = next();
        const args = [];
        if (!check('punct', ')')) {
          args.push(parseExpression());
          while (accept('punct', ',')) args.push(parseExpression());
        }
        expect('punct', ')');
        expr = { type: 'Call', callee: expr, args, line: token.line, column: token.column };
        continue;
      }
      if (check('punct', '[')) {
        const token = next();
        const index = parseExpression();
        expect('punct', ']');
        expr = { type: 'Index', target: expr, index, line: token.line, column: token.column };
        continue;
      }
      break;
    }
    return expr;
  }

  function parsePrimary() {
    const token = peek();

    if (token.type === 'number' || token.type === 'string') {
      next();
      return { type: 'Literal', value: token.value, literalType: token.type, line: token.line, column: token.column };
    }

    if (token.type === 'keyword') {
      if (token.value === 'true' || token.value === 'false') {
        next();
        return { type: 'Literal', value: token.value === 'true', literalType: 'bool', line: token.line, column: token.column };
      }
      if (token.value === 'if') {
        next();
        const condition = parseExpression();
        expect('keyword', 'then');
        const thenBranch = parseExpression();
        expect('keyword', 'else');
        const elseBranch = parseExpression();
        return { type: 'If', condition, thenBranch, elseBranch, line: token.line, column: token.column };
      }
      if (token.value === 'fn') {
        next();
        expect('punct', '(');
        const params = [];
        if (!check('punct', ')')) {
          params.push(expect('ident').value);
          while (accept('punct', ',')) params.push(expect('ident').value);
        }
        expect('punct', ')');
        expect('punct', '=>');
        const body = parseExpression();
        return { type: 'Function', params, body, line: token.line, column: token.column };
      }
      if (token.value === 'print') {
        next();
        const value = parseExpression();
        return { type: 'Print', value, line: token.line, column: token.column };
      }
      if (token.value === 'let') {
        throw new VelaError('a let binding cannot start here; wrap it in parentheses or use it as a body', token.line, token.column, 'parse');
      }
    }

    if (token.type === 'ident') {
      next();
      return { type: 'Variable', name: token.value, line: token.line, column: token.column };
    }

    if (check('punct', '(')) {
      next();
      const inner = parseExpression();
      expect('punct', ')');
      return inner;
    }

    if (check('punct', '[')) {
      next();
      const elements = [];
      if (!check('punct', ']')) {
        elements.push(parseExpression());
        while (accept('punct', ',')) elements.push(parseExpression());
      }
      expect('punct', ']');
      return { type: 'List', elements, line: token.line, column: token.column };
    }

    throw new VelaError(`unexpected token ${token.value}`, token.line, token.column, 'parse');
  }

  return parseProgram();
}
