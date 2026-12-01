// The whole pipeline behind one call: source -> tokens -> AST -> types ->
// bytecode -> result.

import { parse } from './parser.js';
import { infer, typeName } from './types.js';
import { compile, disassemble } from './compiler.js';
import { run } from './vm.js';
import { VelaError } from './lexer.js';

export { VelaError };

export function check(source) {
  const ast = parse(source);
  const { type, subst } = infer(ast);
  return { ast, type, typeLabel: typeName(type, subst) };
}

export function runSource(source, options = {}) {
  const started = Date.now();
  const ast = parse(source);
  const inferred = infer(ast);
  const compiled = compile(ast);
  const { value, output } = run(compiled, options);
  return {
    value,
    output,
    type: typeName(inferred.type, inferred.subst),
    bytecode: disassemble(compiled),
    compiled,
    elapsedMs: Date.now() - started,
  };
}

export function explain(error) {
  if (error instanceof VelaError) {
    return `${error.phase} error at line ${error.line}, column ${error.column}: ${error.message}`;
  }
  return String(error && error.message ? error.message : error);
}
