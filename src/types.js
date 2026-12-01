// Hindley-Milner type inference: unification with substitutions, let
// generalisation, and n-ary function types. Every failure carries the source
// position of the expression that caused it.

import { VelaError } from './lexer.js';

let counter = 0;

export const TNum = { kind: 'num' };
export const TBool = { kind: 'bool' };
export const TStr = { kind: 'str' };
export const TUnit = { kind: 'unit' };
export const tVar = () => ({ kind: 'var', id: counter++ });
export const tFun = (args, result) => ({ kind: 'fun', args, result });
export const tList = (of) => ({ kind: 'list', of });

export function typeName(t, subst = new Map()) {
  const resolved = prune(t, subst);
  switch (resolved.kind) {
    case 'num': return 'num';
    case 'bool': return 'bool';
    case 'str': return 'str';
    case 'unit': return 'unit';
    case 'list': return `[${typeName(resolved.of, subst)}]`;
    case 'fun': return `(${resolved.args.map((a) => typeName(a, subst)).join(', ')}) -> ${typeName(resolved.result, subst)}`;
    case 'var': return `'t${resolved.id}`;
    default: return '?';
  }
}

function prune(t, subst) {
  let current = t;
  while (current.kind === 'var' && subst.has(current.id)) current = subst.get(current.id);
  return current;
}

function occurs(id, t, subst) {
  const resolved = prune(t, subst);
  if (resolved.kind === 'var') return resolved.id === id;
  if (resolved.kind === 'fun') {
    return resolved.args.some((a) => occurs(id, a, subst)) || occurs(id, resolved.result, subst);
  }
  if (resolved.kind === 'list') return occurs(id, resolved.of, subst);
  return false;
}

function fail(node, message) {
  throw new VelaError(message, node?.line ?? 0, node?.column ?? 0, 'type');
}

function unify(a, b, subst, node) {
  const left = prune(a, subst);
  const right = prune(b, subst);
  if (left === right) return;
  if (left.kind === 'var') {
    if (occurs(left.id, right, subst)) fail(node, `infinite type: 't${left.id} occurs inside ${typeName(right, subst)}`);
    subst.set(left.id, right);
    return;
  }
  if (right.kind === 'var') {
    if (occurs(right.id, left, subst)) fail(node, `infinite type: 't${right.id} occurs inside ${typeName(left, subst)}`);
    subst.set(right.id, left);
    return;
  }
  if (left.kind === 'fun' && right.kind === 'fun') {
    if (left.args.length !== right.args.length) {
      fail(node, `function arity mismatch: ${typeName(left, subst)} vs ${typeName(right, subst)}`);
    }
    left.args.forEach((arg, i) => unify(arg, right.args[i], subst, node));
    unify(left.result, right.result, subst, node);
    return;
  }
  if (left.kind === 'list' && right.kind === 'list') {
    unify(left.of, right.of, subst, node);
    return;
  }
  if (left.kind === right.kind) return;
  fail(node, `type mismatch: expected ${typeName(left, subst)}, found ${typeName(right, subst)}`);
}

function freeTypeVars(t, subst, acc = new Set()) {
  const resolved = prune(t, subst);
  if (resolved.kind === 'var') acc.add(resolved.id);
  else if (resolved.kind === 'fun') {
    resolved.args.forEach((a) => freeTypeVars(a, subst, acc));
    freeTypeVars(resolved.result, subst, acc);
  } else if (resolved.kind === 'list') freeTypeVars(resolved.of, subst, acc);
  return acc;
}

function freeEnvVars(env, subst) {
  const acc = new Set();
  for (const scheme of env.values()) {
    for (const id of scheme.vars) if (!subst.has(id)) acc.add(id);
  }
  return acc;
}

function generalize(t, subst, env) {
  const typeVars = freeTypeVars(t, subst);
  const envVars = freeEnvVars(env, subst);
  const vars = new Set([...typeVars].filter((id) => !envVars.has(id)));
  return { vars, type: t };
}

function instantiate(scheme, subst) {
  const mapping = new Map();
  for (const id of scheme.vars) mapping.set(id, tVar());
  const copy = (t) => {
    const resolved = prune(t, subst);
    if (resolved.kind === 'var') return mapping.get(resolved.id) ?? resolved;
    if (resolved.kind === 'fun') return tFun(resolved.args.map(copy), copy(resolved.result));
    if (resolved.kind === 'list') return tList(copy(resolved.of));
    return resolved;
  };
  return copy(scheme.type);
}

export const BUILTIN_TYPES = {
  len: tFun([tList(tVar())], TNum),
  head: tFun([tList(tVar())], tVar()),
  tail: tFun([tList(tVar())], tList(tVar())),
  cons: tFun([tVar(), tList(tVar())], tList(tVar())),
  str: tFun([tVar()], TStr),
  num: tFun([TStr], TNum),
  range: tFun([TNum, TNum], tList(TNum)),
  abs: tFun([TNum], TNum),
};

export function infer(ast) {
  const subst = new Map();
  const env = new Map();
  for (const [name, type] of Object.entries(BUILTIN_TYPES)) {
    env.set(name, { vars: freeTypeVars(type, new Map()), type });
  }

  function inferExpr(node, scope) {
    switch (node.type) {
      case 'Literal':
        return node.literalType === 'number' ? TNum
          : node.literalType === 'string' ? TStr : TBool;

      case 'Variable': {
        const scheme = scope.get(node.name);
        if (!scheme) fail(node, `unbound variable ${node.name}`);
        return instantiate(scheme, subst);
      }

      case 'Function': {
        const params = node.params.map(() => tVar());
        const inner = new Map(scope);
        node.params.forEach((name, i) => inner.set(name, { vars: new Set(), type: params[i] }));
        const bodyType = inferExpr(node.body, inner);
        return tFun(params, bodyType);
      }

      case 'Call': {
        const callee = inferExpr(node.callee, scope);
        const argTypes = node.args.map((arg) => inferExpr(arg, scope));
        const result = tVar();
        unify(callee, tFun(argTypes, result), subst, node);
        return result;
      }

      case 'If': {
        unify(inferExpr(node.condition, scope), TBool, subst, node);
        const thenType = inferExpr(node.thenBranch, scope);
        const elseType = inferExpr(node.elseBranch, scope);
        unify(thenType, elseType, subst, node);
        return thenType;
      }

      case 'Binary': {
        const left = inferExpr(node.left, scope);
        const right = inferExpr(node.right, scope);
        if (['+', '-', '*', '/', '%'].includes(node.op)) {
          unify(left, TNum, subst, node);
          unify(right, TNum, subst, node);
          return TNum;
        }
        if (['<', '<=', '>', '>='].includes(node.op)) {
          unify(left, TNum, subst, node);
          unify(right, TNum, subst, node);
          return TBool;
        }
        if (node.op === '==' || node.op === '!=') {
          unify(left, right, subst, node);
          return TBool;
        }
        if (node.op === '&&' || node.op === '||') {
          unify(left, TBool, subst, node);
          unify(right, TBool, subst, node);
          return TBool;
        }
        fail(node, `unknown operator ${node.op}`);
        return TUnit;
      }

      case 'Unary': {
        const operand = inferExpr(node.operand, scope);
        if (node.op === '-') { unify(operand, TNum, subst, node); return TNum; }
        unify(operand, TBool, subst, node);
        return TBool;
      }

      case 'List': {
        const elementType = tVar();
        for (const element of node.elements) unify(inferExpr(element, scope), elementType, subst, node);
        return tList(elementType);
      }

      case 'Index': {
        const target = inferExpr(node.target, scope);
        unify(target, tList(tVar()), subst, node);
        unify(inferExpr(node.index, scope), TNum, subst, node);
        return prune(target, subst).of;
      }

      case 'Print':
        inferExpr(node.value, scope);
        return TUnit;

      case 'Let': {
        // The binding is visible inside its own definition, which is what makes
        // recursion type-check.
        const placeholder = tVar();
        const inner = new Map(scope);
        inner.set(node.name, { vars: new Set(), type: placeholder });
        const valueType = inferExpr(node.value, inner);
        unify(placeholder, valueType, subst, node);
        inner.set(node.name, generalize(valueType, subst, scope));
        return inferExpr(node.body, inner);
      }

      default:
        fail(node, `cannot infer ${node.type}`);
        return TUnit;
    }
  }

  let result = TUnit;
  for (const statement of ast.body) result = inferExpr(statement, env);
  return { type: prune(result, subst), subst };
}
