import { runSource, explain } from './index.js';
import { EXAMPLES } from './examples.js';

const $ = (sel) => document.querySelector(sel);
const editor = $('#editor');
const output = $('#output');
const bytecode = $('#bytecode');
const status = $('#status');

function setStatus(text, kind = 'idle') {
  status.textContent = text;
  status.className = `status ${kind}`;
}

function run() {
  output.textContent = '';
  bytecode.textContent = '';
  try {
    const result = runSource(editor.value);
    bytecode.textContent = result.bytecode;
    setStatus(`ok · ${result.type} · ${result.elapsedMs} ms`, 'ok');
    output.textContent = result.output.length
      ? result.output.join('\n') + '\n'
      : '= ' + JSON.stringify(result.value ?? null) + '\n';
  } catch (error) {
    output.textContent = explain(error) + '\n';
    setStatus('failed', 'error');
  }
}

function init() {
  const select = $('#examples');
  Object.keys(EXAMPLES).forEach((name) => {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    select.appendChild(option);
  });
  select.addEventListener('change', () => {
    editor.value = EXAMPLES[select.value];
    run();
  });

  $('#run').addEventListener('click', run);
  editor.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      run();
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      const start = editor.selectionStart;
      editor.value = editor.value.slice(0, start) + '  ' + editor.value.slice(editor.selectionEnd);
      editor.selectionStart = start + 2;
      editor.selectionEnd = start + 2;
    }
  });

  editor.value = EXAMPLES['higher order'];
  run();
}

document.addEventListener('DOMContentLoaded', init);
