/**
 * `true` in a browser page (both `window` and `document` exist), `false` on a server or in a worker.
 * Use it to guard browser-only calls, such as `createWebStorage`, in code that also runs during SSR.
 */
export const hasDOM =
  typeof (globalThis as any)?.document !== 'undefined' && typeof (globalThis as any)?.window !== 'undefined';
