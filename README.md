# vela

A small functional language with a real type system, built from scratch in plain JavaScript with no dependencies.

vela is the whole pipeline, not a toy evaluator: source text goes through a lexer, a recursive-descent parser, a Hindley-Milner type checker with let-generalisation, a bytecode compiler, and a stack virtual machine with closure cells. The browser playground runs the exact same modules the CLI does.

![vela playground](docs/screenshot.png)

## What it does

```vela
let map = fn(f, xs) =>
  if len(xs) == 0 then [] else cons(f(head(xs)), map(f, tail(xs))) in
let keep = fn(p, xs) =>
  if len(xs) == 0 then [] else
    if p(head(xs)) then cons(head(xs), keep(p, tail(xs))) else keep(p, tail(xs)) in
let xs = range(1, 11) in
print(map(fn(x) => x * x, keep(fn(x) => x % 2 == 0, xs)))
```

```
[4, 16, 36, 64, 100]
```

Closures keep their environment alive:

```vela
let adder = fn(n) => fn(x) => x + n in
let add10 = adder(10) in
print(add10(32))   # 42
```

## The pieces

| Stage | File | What is interesting about it |
| --- | --- | --- |
| Lexer | `src/lexer.js` | Tracks line/column on every token so errors point at the exact character. |
| Parser | `src/parser.js` | Recursive descent with correct operator precedence and associativity, `let ... in`, `if/then/else`, lambdas, calls, lists. |
| Types | `src/types.js` | Full Hindley-Milner: unification with occurs check, substitution composition, let-generalisation so `fn(x) => x` can be used at two different types in one program. |
| Compiler | `src/compiler.js` | Resolves lexical scope into slot indices and upvalue captures, emits closures, jumps and calls. `disassemble()` prints readable bytecode. |
| VM | `src/vm.js` | Stack machine over cells, so a binding can be referenced inside its own definition (recursion) and captured by a closure after its frame is gone, with a call-frame stack and a recursion guard. |
| CLI / REPL | `bin/vela.js` | `vela file.vela`, `vela -e '<src>'`, `--types`, `--bytecode`, or a REPL with a `:type <expr>` command. |

## Try it

```bash
node bin/vela.js examples/higher-order.vela
node bin/vela.js --types -e 'fn(x) => x'        # ('t1) -> 't1
node bin/vela.js --bytecode examples/closures.vela
node bin/vela.js                                 # REPL
node --test test/*.test.js                       # 22 tests
```

Open `index.html` over any static server (`python3 -m http.server`) for the playground: editor, output, inferred type and the compiled bytecode side by side.

## The type checker earns its keep

```vela
let id = fn(x) => x in
id(1) + len(id([true]))
```

That type-checks, because `id` is generalised at its `let` binding and instantiated separately at `Int` and at `List Bool`. Without generalisation the second use would unify `Int` with `List Bool` and fail.

```
$ node bin/vela.js -e 'let f = fn(x) => x + 1 in f("no")'
type error at line 1, column 28: type mismatch: expected num, found str
$ echo $?
1
```

Errors carry the phase (`lex`, `parse`, `type`, `runtime`) and the position, and the checker runs before the VM, so a type error never produces partial output.

## Tests

`test/` covers the lexer, parser round-trips, inference (generalisation, occurs check, unification failures), compilation, and end-to-end VM behaviour: recursion, closures capturing and mutating shared cells, list builtins, shadowing, and error phases.

## License

MIT
