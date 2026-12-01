export const EXAMPLES = {
  'higher order': `let map = fn(f, xs) =>
  if len(xs) == 0 then [] else cons(f(head(xs)), map(f, tail(xs))) in
let keep = fn(p, xs) =>
  if len(xs) == 0 then [] else if p(head(xs)) then cons(head(xs), keep(p, tail(xs))) else keep(p, tail(xs)) in
let xs = range(1, 11) in
print(map(fn(x) => x * x, keep(fn(x) => x % 2 == 0, xs)))
`,
  'factorial': `let fact = fn(n) => if n == 0 then 1 else n * fact(n - 1) in
print(fact(10))
`,
  'closures': `# the environment is captured by cell, so this survives the call
let make_adder = fn(n) => fn(x) => x + n in
let add10 = make_adder(10) in
print(add10(32))
`,
  'type error': `let f = fn(x) => x + 1 in
print(f("not a number"))
`,
};
