import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, explain } from '../src/index.js';

const out = (src) => runSource(src).output.join('\n');

test('arithmetic and precedence', () => {
  assert.equal(out('print(1 + 2 * 3 - 4 / 2)'), '5');
  assert.equal(out('print(7 % 4)'), '3');
});

test('recursion: factorial and fibonacci', () => {
  assert.equal(out('let f = fn(n) => if n == 0 then 1 else n * f(n - 1) in print(f(10))'), '3628800');
  assert.equal(out('let fib = fn(n) => if n < 2 then n else fib(n - 1) + fib(n - 2) in print(fib(15))'), '610');
});

test('closures capture their environment', () => {
  assert.equal(out('let adder = fn(n) => fn(x) => x + n in let add5 = adder(5) in print(add5(37))'), '42');
});

test('higher-order functions over lists', () => {
  const map = 'let map = fn(f, xs) => if len(xs) == 0 then [] else cons(f(head(xs)), map(f, tail(xs))) in ';
  assert.equal(out(`${map}print(map(fn(x) => x * x, [1,2,3,4]))`), '[1, 4, 9, 16]');
  assert.equal(out(`${map}print(map(str, [1,2]))`), '["1", "2"]');
});

test('short circuit logic', () => {
  assert.equal(out('print(true && false)'), 'false');
  assert.equal(out('print(false || true)'), 'true');
  assert.equal(out('print(!false)'), 'true');
});

test('builtins', () => {
  assert.equal(out('print(len(range(0, 5)))'), '5');
  assert.equal(out('print(head([9, 8]))'), '9');
  assert.equal(out('print(tail([9, 8, 7]))'), '[8, 7]');
  assert.equal(out('print(num("12") + 1)'), '13');
});

test('runtime errors are reported, not thrown as crashes', () => {
  assert.throws(() => runSource('print(head([]))'), /head of an empty list/);
  assert.throws(() => runSource('print(1 / 0)'), /division by zero/);
  try {
    runSource('print(head([]))');
  } catch (error) {
    assert.match(explain(error), /runtime error/);
  }
});

test('the compiler emits a disassembly', () => {
  const result = runSource('let f = fn(x) => x + 1 in print(f(2))');
  assert.match(result.bytecode, /CLOSURE/);
  assert.match(result.bytecode, /<main>/);
});
