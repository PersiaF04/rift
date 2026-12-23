export const WEB_SHELL_MAX_WIDTH = 430;
export const WEB_SHELL_ID = 'rift-web-shell';
export const SCREEN_TEST_ID = 'rift-screen';
export const SCREEN_BODY_TEST_ID = 'rift-screen-body';

export type WebShellFrame = { framed: boolean; maxWidth: number; width: number };

// On wide web viewports, centre the app in a phone-width column instead of stretching edge to edge.
export function webShellFrame(viewportWidth: number): WebShellFrame {
  const safe = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : WEB_SHELL_MAX_WIDTH;
  return { framed: safe > WEB_SHELL_MAX_WIDTH, maxWidth: WEB_SHELL_MAX_WIDTH, width: Math.min(safe, WEB_SHELL_MAX_WIDTH) };
}

// On web, let the document body scroll instead of locking body overflow and scrolling inside an inner ScrollView.
export function webBodyScrollCss(): string {
  return [
    'html { height: auto !important; min-height: 100%; overflow-y: auto !important; overflow-x: clip; }',
    'body { height: auto !important; min-height: 100%; overflow: visible !important; }',
    '#root { height: auto !important; min-height: 100vh; }',
    `#${WEB_SHELL_ID} { min-height: 100vh; overflow: visible !important; }`,
    `#${WEB_SHELL_ID} div:has([data-testid="${SCREEN_TEST_ID}"]) { position: relative !important; inset: auto !important; height: auto !important; min-height: 100vh; }`,
    `#${WEB_SHELL_ID} [data-testid="${SCREEN_TEST_ID}"] { min-height: 100vh; }`,
    `#${WEB_SHELL_ID} [data-testid="${SCREEN_BODY_TEST_ID}"], #${WEB_SHELL_ID} [data-testid="${SCREEN_BODY_TEST_ID}"] > div { overflow: visible !important; flex-basis: auto !important; height: auto !important; }`,
  ].join('\n');
}
