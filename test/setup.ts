import { afterEach } from 'bun:test';
import { Window } from 'happy-dom';

const PRESERVED_GLOBALS = new Set<string>([
  'global',
  'globalThis',
  'self',
  'console',
  'process',
  'Buffer',
  'Bun',
  'crypto',
  'fetch',
  'Request',
  'Response',
  'Headers',
  'FormData',
  'Blob',
  'File',
  'URL',
  'URLSearchParams',
  'AbortController',
  'AbortSignal',
  'TextEncoder',
  'TextDecoder',
  'ReadableStream',
  'WritableStream',
  'TransformStream',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'setImmediate',
  'clearImmediate',
  'queueMicrotask',
  'structuredClone',
  'atob',
  'btoa',
  'performance',
]);

if (typeof globalThis.document === 'undefined') {
  const happyWindow = new Window({ url: 'http://localhost:3000/' });

  const registerProperty = (key: string, value: unknown) => {
    if (PRESERVED_GLOBALS.has(key) || key in globalThis) {
      return;
    }
    try {
      Object.defineProperty(globalThis, key, {
        value,
        configurable: true,
        writable: true,
      });
    } catch {
      // Ignore non-configurable properties
    }
  };

  Object.defineProperty(globalThis, 'window', {
    value: happyWindow,
    configurable: true,
    writable: true,
  });

  Object.defineProperty(globalThis, 'document', {
    value: happyWindow.document,
    configurable: true,
    writable: true,
  });

  const ownKeys = [
    ...Object.getOwnPropertyNames(happyWindow),
    ...Object.getOwnPropertyNames(Object.getPrototypeOf(happyWindow) ?? {}),
  ];

  for (const key of ownKeys) {
    if (key === 'constructor' || key.startsWith('_')) {
      continue;
    }
    try {
      const value = (happyWindow as unknown as Record<string, unknown>)[key];
      if (value !== undefined) {
        registerProperty(key, typeof value === 'function' && !/^[A-Z]/.test(key) ? value.bind(happyWindow) : value);
      }
    } catch {
      // Ignore inaccessible window getters
    }
  }

  const domGlobals: Record<string, unknown> = {
    Window,
    Document: happyWindow.Document,
    HTMLElement: happyWindow.HTMLElement,
    SVGElement: happyWindow.SVGElement,
    Element: happyWindow.Element,
    Node: happyWindow.Node,
    Text: happyWindow.Text,
    Comment: happyWindow.Comment,
    DocumentFragment: happyWindow.DocumentFragment,
    Event: happyWindow.Event,
    CustomEvent: happyWindow.CustomEvent,
    MouseEvent: happyWindow.MouseEvent,
    KeyboardEvent: happyWindow.KeyboardEvent,
    InputEvent: happyWindow.InputEvent,
    FocusEvent: happyWindow.FocusEvent,
    MutationObserver: happyWindow.MutationObserver,
    ResizeObserver: happyWindow.ResizeObserver,
    DOMParser: happyWindow.DOMParser,
    HTMLInputElement: happyWindow.HTMLInputElement,
    HTMLButtonElement: happyWindow.HTMLButtonElement,
    HTMLSelectElement: happyWindow.HTMLSelectElement,
    HTMLTextAreaElement: happyWindow.HTMLTextAreaElement,
    HTMLFormElement: happyWindow.HTMLFormElement,
    HTMLAnchorElement: happyWindow.HTMLAnchorElement,
    navigator: happyWindow.navigator,
    location: happyWindow.location,
    localStorage: happyWindow.localStorage,
    sessionStorage: happyWindow.sessionStorage,
    getComputedStyle: happyWindow.getComputedStyle.bind(happyWindow),
    requestAnimationFrame: happyWindow.requestAnimationFrame.bind(happyWindow),
    cancelAnimationFrame: happyWindow.cancelAnimationFrame.bind(happyWindow),
  };

  for (const [key, value] of Object.entries(domGlobals)) {
    if (value !== undefined) {
      registerProperty(key, value);
    }
  }
}

const { cleanup } = await import('@testing-library/react');

afterEach(() => {
  cleanup();
});
