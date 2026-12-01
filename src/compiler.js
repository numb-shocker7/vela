// Compiles the AST to stack bytecode.
//
// Closures are flat: a function records the free variables it needs, and at the
// CLOSURE instruction the enclosing frame pushes each captured cell. Let-bound
// variables live in cells, so a recursive function can capture the cell before
// it is filled in.

import { VelaError } from './lexer.js';
import { BUILTIN_TYPES } from './types.js';

const BINARY_OPS = {
  '+': 'ADD', '-': 'SUB', '*': 'MUL', '/': 'DIV', '%': 'MOD',
  '==': 'EQ', '!=': 'NE', '<': 'LT', '<=': 'LE', '>': 'GT', '>=': 'GE',
};

export function compile(ast) {
  const functions = [];
  const main = { name: '<main>', arity: 0, code: [], consts: [], upvalues: [], slotCount: 0 };
  const root = { fn: main, locals: new Map(), parent: null };

  const emit = (ctx, op, arg = null) => ctx.fn.code.push({ op, arg });

  const constant = (ctx, value) => {
    const existing = ctx.fn.consts.findIndex((c) => Object.is(c, value));
    if (existing >= 0) return existing;
    ctx.fn.consts.push(value);
    return ctx.fn.consts.length - 1;
  };

  function resolve(ctx, name) {
    if (ctx.locals.has(name)) return { kind: 'local', index: ctx.locals.get(name) };
    const existing = ctx.fn.upvalues.findIndex((u) => u.name === name);
    if (existing >= 0) return { kind: 'upval', index: existing };
    if (ctx.parent) {
      const found = resolve(ctx.parent, name);
      if (found) {
        ctx.fn.upvalues.push({ name, from: found });
        return { kind: 'upval', index: ctx.fn.upvalues.length - 1 };
      }
    }
    return null;
  }

  function compileExpr(node, ctx) {
    switch (node.type) {
      case 'Literal':
        emit(ctx, 'PUSH_CONST', constant(ctx, node.value));
        return;

      case 'Variable': {
        const found = resolve(ctx, node.name);
        if (found) {
          emit(ctx, found.kind === 'local' ? 'LOAD_LOCAL' : 'LOAD_UPVAL', found.index);
          return;
        }
        if (node.name in BUILTIN_TYPES) {
          emit(ctx, 'PUSH_BUILTIN', node.name);
          return;
        }
        throw new VelaError(`unbound variable ${node.name}`, node.line, node.column, 'compile');
      }

      case 'Function': {
        const childFn = {
          name: `fn@${node.line}:${node.column}`,
          arity: node.params.length,
          code: [],
          consts: [],
          upvalues: [],
          slotCount: node.params.length,
        };
        functions.push(childFn);
        const fnIndex = functions.length - 1;
        const childCtx = {
          fn: childFn,
          locals: new Map(node.params.map((name, i) => [name, i])),
          parent: ctx,
        };
        compileExpr(node.body, childCtx);
        emit(childCtx, 'RET');

        for (const upvalue of childFn.upvalues) {
          if (upvalue.from.kind === 'local') emit(ctx, 'LOAD_LOCAL_RAW', upvalue.from.index);
          else emit(ctx, 'LOAD_UPVAL_RAW', upvalue.from.index);
        }
        emit(ctx, 'CLOSURE', { index: fnIndex, upvalues: childFn.upvalues.length });
        return;
      }

      case 'Call': {
        compileExpr(node.callee, ctx);
        for (const arg of node.args) compileExpr(arg, ctx);
        emit(ctx, 'CALL', node.args.length);
        return;
      }

      case 'If': {
        compileExpr(node.condition, ctx);
        const elseJump = ctx.fn.code.length;
        emit(ctx, 'JUMP_IF_FALSE_POP', -1);
        compileExpr(node.thenBranch, ctx);
        const endJump = ctx.fn.code.length;
        emit(ctx, 'JUMP', -1);
        ctx.fn.code[elseJump].arg = ctx.fn.code.length;
        compileExpr(node.elseBranch, ctx);
        ctx.fn.code[endJump].arg = ctx.fn.code.length;
        return;
      }

      case 'Binary': {
        if (node.op === '&&' || node.op === '||') {
          compileExpr(node.left, ctx);
          const jump = ctx.fn.code.length;
          emit(ctx, node.op === '&&' ? 'JUMP_IF_FALSE_KEEP' : 'JUMP_IF_TRUE_KEEP', -1);
          compileExpr(node.right, ctx);
          ctx.fn.code[jump].arg = ctx.fn.code.length;
          return;
        }
        compileExpr(node.left, ctx);
        compileExpr(node.right, ctx);
        emit(ctx, BINARY_OPS[node.op]);
        return;
      }

      case 'Unary':
        compileExpr(node.operand, ctx);
        emit(ctx, node.op === '-' ? 'NEG' : 'NOT');
        return;

      case 'List':
        for (const element of node.elements) compileExpr(element, ctx);
        emit(ctx, 'MAKE_LIST', node.elements.length);
        return;

      case 'Index':
        compileExpr(node.target, ctx);
        compileExpr(node.index, ctx);
        emit(ctx, 'INDEX');
        return;

      case 'Print':
        compileExpr(node.value, ctx);
        emit(ctx, 'PRINT');
        return;

      case 'Let': {
        // The cell exists before the value is compiled, so a recursive function
        // captures the same cell that is filled in a moment later.
        const slot = ctx.fn.slotCount++;
        const previous = ctx.locals.get(node.name);
        ctx.locals.set(node.name, slot);
        emit(ctx, 'NEW_CELL');
        emit(ctx, 'STORE_LOCAL', slot);
        compileExpr(node.value, ctx);
        emit(ctx, 'STORE_CELL_LOCAL', slot);
        compileExpr(node.body, ctx);
        if (previous === undefined) ctx.locals.delete(node.name);
        else ctx.locals.set(node.name, previous);
        return;
      }

      default:
        throw new VelaError(`cannot compile ${node.type}`, node.line ?? 0, node.column ?? 0, 'compile');
    }
  }

  for (const statement of ast.body) compileExpr(statement, root);
  emit(root, 'HALT');

  return { main, functions };
}

export function disassemble(compiled) {
  const lines = [];
  const format = (fn, title) => {
    lines.push(`${title}  (arity ${fn.arity}, ${fn.slotCount} slots, ${fn.upvalues.length} upvalues)`);
    fn.code.forEach((instr, i) => {
      const arg = instr.arg === null || instr.arg === undefined ? ''
        : typeof instr.arg === 'object' ? JSON.stringify(instr.arg) : ` ${instr.arg}`;
      lines.push(`  ${String(i).padStart(3, '0')}  ${instr.op}${arg}`);
    });
    lines.push('');
  };
  format(compiled.main, '<main>');
  compiled.functions.forEach((fn, i) => format(fn, `fn#${i} ${fn.name}`));
  return lines.join('\n');
}
