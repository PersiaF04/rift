import { JSDOM } from "jsdom";
import axe from "axe-core";

export async function runAxe(html) {
  const dom = new JSDOM(`<!doctype html><html lang="en"><head><title>RIFT</title></head><body>${html}</body></html>`, {
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const prev = { window: globalThis.window, document: globalThis.document, Node: globalThis.Node, Element: globalThis.Element, HTMLElement: globalThis.HTMLElement };
  Object.assign(globalThis, { window, document: window.document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement });
  try {
    // jsdom has no layout/CSS color engine, so disable color-contrast (tested via token WCAG checks) and run all DOM/ARIA/landmark rules.
    const results = await axe.run(window.document.documentElement, {
      rules: { "color-contrast": { enabled: false } },
    });
    return results.violations;
  } finally {
    Object.assign(globalThis, prev);
    window.close();
  }
}
