export const WEB_SHELL_MAX_WIDTH = 430;

export type WebShellFrame = { framed: boolean; maxWidth: number; width: number };

// On wide web viewports, centre the app in a phone-width column instead of stretching edge to edge.
export function webShellFrame(viewportWidth: number): WebShellFrame {
  const safe = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : WEB_SHELL_MAX_WIDTH;
  return { framed: safe > WEB_SHELL_MAX_WIDTH, maxWidth: WEB_SHELL_MAX_WIDTH, width: Math.min(safe, WEB_SHELL_MAX_WIDTH) };
}
