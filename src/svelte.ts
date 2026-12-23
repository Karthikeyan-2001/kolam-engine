/** `import 'kolam-engine/svelte'` registers both elements and types them in Svelte templates. */
import type { HTMLAttributes } from 'svelte/elements';
import type { KolamArt, KolamArtAttributes } from './element.js';
import type { KolamFrame, KolamFrameAttributes } from './frame.js';
import './element.js';
import './frame.js';

declare module 'svelte/elements' {
  interface SvelteHTMLElements {
    'kolam-art': KolamArtAttributes & Omit<HTMLAttributes<KolamArt>, keyof KolamArtAttributes>;
    'kolam-frame': KolamFrameAttributes & Omit<HTMLAttributes<KolamFrame>, keyof KolamFrameAttributes>;
  }
}
