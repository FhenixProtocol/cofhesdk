/**
 * `true` in a browser page (both `window` and `document` exist), `false` on a server or in a worker.
 * Exported so that `@cofhe/react` decides "is this a browser" the same way the SDK does.
 *
 * @internal Used internally; not a supported API. Undocumented and may change in any release.
 */
export const hasDOM =
  typeof (globalThis as any)?.document !== 'undefined' && typeof (globalThis as any)?.window !== 'undefined';
