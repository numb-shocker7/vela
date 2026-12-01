#!/usr/bin/env node
// Run a Vela file or expression, inspect the pipeline, or drop into a REPL.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { runSource, explain, check } from '../src/index.js';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('-')));
const rest = args.filter((a) => !a.startsWith('-'));

function usage() {
  console.log(`vela <file.vela>
vela -e '<source>'
vela --types -e '<source>'      infer and print the type, do not run
vela --bytecode -e '<source>'   compile and print bytecode, do not run
vela                            interactive REPL`);
}

function sourceFrom() {
  const exprAt = args.indexOf('-e') !== -1 ? args.indexOf('-e') : args.indexOf('--expr');
  if (exprAt !== -1) return args[exprAt + 1] ?? '';
  if (rest[0]) return readFileSync(rest[0], 'utf8');
  return null;
}

if (flags.has('-h') || flags.has('--help')) {
  usage();
  process.exit(0);
}

let source;
try {
  source = sourceFrom();
} catch (error) {
  console.error(`vela: cannot read ${rest[0]}: ${error.message}`);
  process.exit(1);
}

if (source !== null) {
  try {
    if (flags.has('--types')) {
      console.log(check(source).typeLabel);
    } else if (flags.has('--bytecode')) {
      console.log(runSource(source).bytecode);
    } else {
      const result = runSource(source);
      if (result.output.length) console.log(result.output.join('\n'));
      else if (result.value !== undefined && result.value !== null) {
        console.log('= ' + JSON.stringify(result.value));
      }
    }
  } catch (error) {
    console.error(explain(error));
    process.exit(1);
  }
} else {
  const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: 'vela> ' });
  let buffer = [];
  console.log('vela repl — blank line runs the buffer, :type <expr> shows a type, ^D exits');
  rl.prompt();
  rl.on('line', (line) => {
    if (line.trim() === '') {
      if (buffer.length) {
        const text = buffer.join('\n');
        buffer = [];
        try {
          const result = runSource(text);
          if (result.output.length) console.log(result.output.join('\n'));
          else console.log('= ' + JSON.stringify(result.value));
        } catch (error) {
          console.error(explain(error));
        }
      }
      rl.prompt();
      return;
    }
    if (line.startsWith(':type ')) {
      try { console.log(check(line.slice(6)).typeLabel); }
      catch (error) { console.error(explain(error)); }
      rl.prompt();
      return;
    }
    buffer.push(line);
    rl.prompt();
  });
}
