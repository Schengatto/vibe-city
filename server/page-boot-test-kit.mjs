import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.join(import.meta.dirname, '..');
const NOOP = () => {};
const PAGE_SCRIPTS = [...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/<script src="(js\/[^"]+)"/g)].map(match => match[1]);
const compiledScripts = PAGE_SCRIPTS.map(file => new vm.Script(fs.readFileSync(path.join(ROOT, file), 'utf8'), { filename: file }));

function anyValue() {
  return new Proxy(function () {}, {
    get: (target, property) => {
      if (property === Symbol.toPrimitive) return () => 0;
      if (property === Symbol.iterator) return () => [][Symbol.iterator]();
      return property === 'length' ? 0 : anyValue();
    },
    set: () => true,
    apply: () => anyValue(),
    construct: () => anyValue(),
  });
}

function pageElement() {
  const own = {
    style: { setProperty: NOOP, removeProperty: NOOP }, dataset: {}, children: [], childNodes: [], value: '', textContent: '', innerHTML: '', width: 0, height: 0,
    classList: { add: NOOP, remove: NOOP, toggle: NOOP, contains: () => false }, addEventListener: NOOP, removeEventListener: NOOP,
    getContext: () => anyValue(), querySelector: () => pageElement(), querySelectorAll: () => [], closest: () => null, contains: () => false,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }), getAttribute: () => null, hasAttribute: () => false,
  };
  return new Proxy(own, { get: (target, property) => property in target ? target[property] : NOOP });
}

function pageStorage(entries) {
  const stored = new Map(Object.entries(entries).map(([key, value]) => ['vibeCity.' + key, JSON.stringify(value)]));
  return { getItem: key => stored.has(key) ? stored.get(key) : null, setItem: (key, value) => { stored.set(key, String(value)); }, removeItem: key => { stored.delete(key); } };
}

function pageGlobals({ view, hash, profile, listeners }) {
  const document = Object.assign(pageElement(), {
    querySelector: selector => selector.startsWith('meta') ? null : pageElement(), getElementById: () => pageElement(), createElement: () => pageElement(), createElementNS: () => pageElement(), createDocumentFragment: () => pageElement(),
    body: pageElement(), head: pageElement(), documentElement: pageElement(), activeElement: null, hidden: false, visibilityState: 'visible', readyState: 'complete',
  });
  const globals = {
    document, navigator: { language: 'en', userAgent: 'test', maxTouchPoints: 0 }, console, innerWidth: view[0], innerHeight: view[1], devicePixelRatio: 1,
    location: { hash, search: '', pathname: '/', href: 'http://localhost/', origin: 'http://localhost', host: 'localhost', hostname: 'localhost', protocol: 'http:', reload: NOOP },
    history: { replaceState: NOOP, pushState: NOOP }, localStorage: pageStorage(profile), sessionStorage: pageStorage({}), performance: { now: () => 0 },
    addEventListener: (type, handler) => { (listeners[type] = listeners[type] || []).push(handler); }, removeEventListener: NOOP, dispatchEvent: NOOP, requestAnimationFrame: () => 0, cancelAnimationFrame: NOOP,
    setTimeout: () => 0, clearTimeout: NOOP, setInterval: () => 0, clearInterval: NOOP, queueMicrotask: NOOP,
    matchMedia: () => ({ matches: false, addEventListener: NOOP, addListener: NOOP }), getComputedStyle: () => anyValue(), fetch: () => new Promise(NOOP),
    Image: function () { return pageElement(); }, OffscreenCanvas: function () { return pageElement(); }, Path2D: function () { return anyValue(); }, ImageData: function () { return anyValue(); }, MutationObserver: function () { return pageElement(); }, ResizeObserver: function () { return pageElement(); }, IntersectionObserver: function () { return pageElement(); },
    URL, URLSearchParams, TextEncoder, TextDecoder, AbortController, Blob, crypto, btoa, atob, CompressionStream, DecompressionStream, Response,
  };
  globals.window = globals.self = globals;
  return globals;
}

export function bootRealPage({ runConfig, view = [1280, 720], profile = {} }) {
  const spIntent = { code: runConfig.roomCode, mins: runConfig.minutes, violence: true, name: 'Tester', runConfig };
  const listeners = {};
  const context = vm.createContext(pageGlobals({ view, hash: '#room=' + runConfig.roomCode, profile: { name: 'Tester', ...profile, spIntent }, listeners }));
  vm.runInContext('globalThis.window = globalThis; globalThis.self = globalThis;', context);
  for (const script of compiledScripts) script.runInContext(context);
  const dispatchKey = (type, code) => {
    for (const handler of listeners[type] || []) handler({ type, code, key: code, repeat: false, shiftKey: false, target: null, preventDefault: NOOP, stopPropagation: NOOP });
  };
  const resizeTo = ([width, height]) => {
    context.innerWidth = width;
    context.innerHeight = height;
    for (const handler of listeners.resize || []) handler({ type: 'resize' });
  };
  return {
    read: expression => vm.runInContext(expression, context),
    press: code => dispatchKey('keydown', code),
    release: code => dispatchKey('keyup', code),
    resizeTo,
  };
}
