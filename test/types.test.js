import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/parser.js';
import { infer, typeName } from '../src/types.js';

const inferSource = (src) => {
  const { type, subst } = infer(parse(src));
  return typeName(type, subst);
};

test('literal types', () => {
  assert.equal(inferSource('1'), 'num');
  assert.equal(inferSource('"a"'), 'str');
  assert.equal(inferSource('true'), 'bool');
  assert.equal(inferSource('[1, 2]'), '[num]');
});

test('functions and application', () => {
  assert.equal(inferSource('fn(x) => x + 1'), '(num) -> num');
  assert.match(inferSource('fn(x) => x'), /^\('t(\d+)\) -> 't\1$/);
  assert.equal(inferSource('let f = fn(x) => x * 2 in f(3)'), 'num');
});

test('let polymorphism: one identity function, two types', () => {
  assert.equal(inferSource('let id = fn(x) => x in id(1) + len(id([true]))'), 'num');
});

test('recursive functions type-check', () => {
  assert.equal(inferSource('let fact = fn(n) => if n == 0 then 1 else n * fact(n - 1) in fact(5)'), 'num');
});

test('type errors are caught with a position', () => {
  assert.throws(() => inferSource('1 + "a"'), /type mismatch/);
  assert.throws(() => inferSource('let f = fn(x) => x + x in f(true)'), /type mismatch/);
  assert.throws(() => inferSource('[1, "a"]'), /type mismatch/);
  assert.throws(() => inferSource('nope'), /unbound variable/);
});
