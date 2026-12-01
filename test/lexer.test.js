import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize } from '../src/lexer.js';

test('tokenises numbers, strings and keywords', () => {
  const tokens = tokenize('let x = 12 + "hi"');
  assert.deepEqual(tokens.map((t) => t.type), ['keyword', 'ident', 'punct', 'number', 'punct', 'string', 'eof']);
  assert.equal(tokens[3].value, 12);
  assert.equal(tokens[5].value, 'hi');
});

test('tracks line and column', () => {
  const tokens = tokenize('let x =\n  5');
  const five = tokens.find((t) => t.type === 'number');
  assert.equal(five.line, 2);
  assert.equal(five.column, 3);
});

test('skips comments and handles escapes', () => {
  const tokens = tokenize('# a comment\n"a\\nb" // trailing');
  assert.equal(tokens[0].value, 'a\nb');
  assert.equal(tokens[1].type, 'eof');
});

test('reports a bad character with a position', () => {
  assert.throws(() => tokenize('let x = @'), /unexpected character/);
});
