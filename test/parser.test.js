import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/parser.js';

test('let binds and nests', () => {
  const ast = parse('let x = 1 in let y = 2 in x + y');
  assert.equal(ast.body[0].type, 'Let');
  assert.equal(ast.body[0].body.type, 'Let');
});

test('operators respect precedence', () => {
  const ast = parse('1 + 2 * 3');
  const binary = ast.body[0];
  assert.equal(binary.op, '+');
  assert.equal(binary.right.op, '*');
});

test('calls and indexing chain', () => {
  const ast = parse('f(1)(2)[3]');
  const index = ast.body[0];
  assert.equal(index.type, 'Index');
  assert.equal(index.target.type, 'Call');
});

test('if/then/else and functions', () => {
  const ast = parse('fn(x) => if x > 0 then x else 0');
  assert.equal(ast.body[0].type, 'Function');
  assert.equal(ast.body[0].body.type, 'If');
});

test('parse errors point at the offending token', () => {
  assert.throws(() => parse('let x = in x'), /unexpected token|expected ident/);
  assert.throws(() => parse('1 +'), /unexpected token/);
});
