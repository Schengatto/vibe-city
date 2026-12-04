import fs from 'node:fs';
import path from 'node:path';
import runtime from './sim-runtime.js';

const JS_DIR = path.join(import.meta.dirname, '..', 'js');

export const readSource = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8').replace(/\r\n/g, '\n');
export const readGameplaySource = () => runtime.GAMEPLAY_FILES.map(readSource).join('\n');
export const readCitySource = () => runtime.SIM_FILES.filter(file => file.startsWith('world/city-')).map(readSource).join('\n');
const RENDER_FILES = [...fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8').matchAll(/<script src="js\/(render\/render-[^"]+\.js)"><\/script>/g)].map(match => match[1]);
export const readRenderSource = () => RENDER_FILES.map(readSource).join('\n');
const NET_FILES = [...fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8').matchAll(/<script src="js\/(net\/net-[^"]+\.js)"><\/script>/g)].map(match => match[1]);
export const readNetSource = () => NET_FILES.map(readSource).join('\n');
const UI_FILES = [...fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8').matchAll(/<script src="js\/(ui\/ui-[^"]+\.js)"><\/script>/g)].map(match => match[1]);
export const readUiSource = () => UI_FILES.map(readSource).join('\n');

export function extractTopLevel(source, name) {
  const start = source.search(new RegExp(`^(function ${name}\\(|const ${name}\\b)`, 'm'));
  if (start < 0) throw new Error(`declaration not found: ${name}`);
  const firstLineEnd = source.indexOf('\n', start);
  if (/;\s*(\/\/.*)?$/.test(source.slice(start, firstLineEnd)) && !source.slice(start, firstLineEnd).startsWith('function')) {
    return source.slice(start, firstLineEnd);
  }
  const close = source.slice(start).search(/^};?\s*$/m);
  return source.slice(start, start + close + 2);
}

export function createRecordingContext() {
  const calls = [];
  const state = {};
  const gradient = { addColorStop: (...args) => calls.push(['addColorStop', args]) };
  const context = new Proxy(state, {
    get: (target, property) => property in target ? target[property]
      : (...args) => { calls.push([property, args]); return gradient; },
    set: (target, property, value) => { target[property] = value; calls.push(['set:' + String(property), [value]]); return true; },
  });
  return { context, calls };
}
