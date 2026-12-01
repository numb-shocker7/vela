// Stack virtual machine for Vela bytecode.
//
// Values are plain JS values: numbers, strings, booleans, arrays, closures and
// null for unit. Let-bound variables are stored in cells so a closure can share
// them with the frame that created it.

import { VelaError } from './lexer.js';

export class Cell {
  constructor(value) { this.value = value; }
}

const isCell = (value) => value instanceof Cell;
const unbox = (value) => (isCell(value) ? value.value : value);
const isClosure = (value) => Boolean(value && value.__closure);
const isBuiltin = (value) => Boolean(value && value.__builtin);

export function formatValue(value) {
  const v = unbox(value);
  if (v === null || v === undefined) return 'unit';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(10)));
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return `[${v.map(formatValue).join(', ')}]`;
  if (isClosure(v)) return `<fn ${v.fn.name}>`;
  if (isBuiltin(v)) return `<builtin ${v.name}>`;
  return String(v);
}

function deepEqual(a, b) {
  const left = unbox(a);
  const right = unbox(b);
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, i) => deepEqual(item, right[i]));
  }
  return Object.is(left, right);
}

const runtimeError = (message) => {
  throw new VelaError(message, 0, 0, 'runtime');
};

const BUILTINS = {
  len: (args) => {
    const [list] = args.map(unbox);
    if (!Array.isArray(list)) runtimeError('len expects a list');
    return list.length;
  },
  head: (args) => {
    const [list] = args.map(unbox);
    if (!Array.isArray(list)) runtimeError('head expects a list');
    if (!list.length) runtimeError('head of an empty list');
    return list[0];
  },
  tail: (args) => {
    const [list] = args.map(unbox);
    if (!Array.isArray(list)) runtimeError('tail expects a list');
    if (!list.length) runtimeError('tail of an empty list');
    return list.slice(1);
  },
  cons: (args) => {
    const [value, list] = args.map(unbox);
    if (!Array.isArray(list)) runtimeError('cons expects a list as its second argument');
    return [value, ...list];
  },
  str: (args) => formatValue(args[0]),
  num: (args) => {
    const [text] = args.map(unbox);
    const parsed = Number(text);
    if (Number.isNaN(parsed)) runtimeError(`cannot read ${formatValue(text)} as a number`);
    return parsed;
  },
  range: (args) => {
    const [from, to] = args.map(unbox);
    const out = [];
    for (let i = from; i < to; i++) out.push(i);
    return out;
  },
  abs: (args) => Math.abs(args.map(unbox)[0]),
};

export function builtinValue(name) {
  return { __builtin: true, name, fn: BUILTINS[name] };
}

export const BUILTIN_NAMES = Object.keys(BUILTINS);

export function run(compiled, options = {}) {
  const output = [];
  const print = options.onPrint ?? ((text) => output.push(text));
  const stack = [];
  const frames = [{
    fn: compiled.main,
    ip: 0,
    locals: new Array(compiled.main.slotCount).fill(null),
    upvalues: [],
  }];

  const push = (value) => stack.push(value);
  const pop = () => stack.pop();
  const stepLimit = options.stepLimit ?? 5_000_000;
  let steps = 0;
  let result = null;

  while (frames.length) {
    if (++steps > stepLimit) runtimeError(`program exceeded ${stepLimit} steps`);

    const frame = frames[frames.length - 1];
    const instr = frame.fn.code[frame.ip++];
    if (!instr) runtimeError('instruction pointer ran past the end of the program');

    switch (instr.op) {
      case 'PUSH_CONST': push(frame.fn.consts[instr.arg]); break;
      case 'PUSH_BUILTIN': push(builtinValue(instr.arg)); break;

      case 'LOAD_LOCAL': push(unbox(frame.locals[instr.arg])); break;
      case 'LOAD_LOCAL_RAW': push(frame.locals[instr.arg]); break;
      case 'LOAD_UPVAL': push(unbox(frame.upvalues[instr.arg])); break;
      case 'LOAD_UPVAL_RAW': push(frame.upvalues[instr.arg]); break;
      case 'STORE_LOCAL': frame.locals[instr.arg] = pop(); break;
      case 'NEW_CELL': push(new Cell(null)); break;
      case 'STORE_CELL_LOCAL': {
        const value = pop();
        const cell = frame.locals[instr.arg];
        if (!isCell(cell)) runtimeError('internal: slot is not a cell');
        cell.value = value;
        break;
      }

      case 'CLOSURE': {
        const { index, upvalues } = instr.arg;
        const captured = [];
        for (let i = 0; i < upvalues; i++) captured.unshift(pop());
        push({ __closure: true, fn: compiled.functions[index], upvalues: captured });
        break;
      }

      case 'CALL': {
        const args = [];
        for (let i = 0; i < instr.arg; i++) args.unshift(pop());
        const callee = unbox(pop());
        if (isClosure(callee)) {
          const { fn } = callee;
          if (fn.arity !== args.length) runtimeError(`expected ${fn.arity} arguments, got ${args.length}`);
          const locals = new Array(fn.slotCount).fill(null);
          args.forEach((arg, i) => { locals[i] = arg; });
          frames.push({ fn, ip: 0, locals, upvalues: callee.upvalues });
        } else if (isBuiltin(callee)) {
          push(callee.fn(args));
        } else {
          runtimeError(`cannot call ${formatValue(callee)}`);
        }
        break;
      }

      case 'RET': {
        const value = pop();
        frames.pop();
        if (frames.length === 0) result = value;
        else push(value);
        break;
      }

      case 'HALT':
        result = stack.length ? pop() : null;
        frames.length = 0;
        break;

      case 'JUMP': frame.ip = instr.arg; break;
      case 'JUMP_IF_FALSE_POP':
        if (!unbox(pop())) frame.ip = instr.arg;
        break;
      case 'JUMP_IF_FALSE_KEEP':
        if (!unbox(stack[stack.length - 1])) frame.ip = instr.arg;
        else pop();
        break;
      case 'JUMP_IF_TRUE_KEEP':
        if (unbox(stack[stack.length - 1])) frame.ip = instr.arg;
        else pop();
        break;

      case 'ADD': { const b = pop(); const a = pop(); push(unbox(a) + unbox(b)); break; }
      case 'SUB': { const b = pop(); const a = pop(); push(unbox(a) - unbox(b)); break; }
      case 'MUL': { const b = pop(); const a = pop(); push(unbox(a) * unbox(b)); break; }
      case 'DIV': {
        const b = pop(); const a = pop();
        const divisor = unbox(b);
        if (divisor === 0) runtimeError('division by zero');
        push(unbox(a) / divisor);
        break;
      }
      case 'MOD': {
        const b = pop(); const a = pop();
        const divisor = unbox(b);
        if (divisor === 0) runtimeError('division by zero');
        push(unbox(a) % divisor);
        break;
      }
      case 'NEG': push(-unbox(pop())); break;
      case 'NOT': push(!unbox(pop())); break;
      case 'EQ': { const b = pop(); const a = pop(); push(deepEqual(a, b)); break; }
      case 'NE': { const b = pop(); const a = pop(); push(!deepEqual(a, b)); break; }
      case 'LT': { const b = unbox(pop()); const a = unbox(pop()); push(a < b); break; }
      case 'LE': { const b = unbox(pop()); const a = unbox(pop()); push(a <= b); break; }
      case 'GT': { const b = unbox(pop()); const a = unbox(pop()); push(a > b); break; }
      case 'GE': { const b = unbox(pop()); const a = unbox(pop()); push(a >= b); break; }

      case 'MAKE_LIST': {
        const items = [];
        for (let i = 0; i < instr.arg; i++) items.unshift(pop());
        push(items);
        break;
      }

      case 'INDEX': {
        const index = unbox(pop());
        const target = unbox(pop());
        if (!Array.isArray(target)) runtimeError('indexing a value that is not a list');
        if (!Number.isInteger(index) || index < 0 || index >= target.length) {
          runtimeError(`index ${index} is outside a list of length ${target.length}`);
        }
        push(target[index]);
        break;
      }

      case 'PRINT':
        print(formatValue(pop()));
        push(null);
        break;

      default:
        runtimeError(`unknown instruction ${instr.op}`);
    }
  }

  return { value: result, output };
}
