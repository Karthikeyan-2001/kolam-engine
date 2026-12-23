/** `import 'kolam-engine/vue'` registers both elements and types them in Vue templates. */
import type { DefineComponent, HTMLAttributes } from 'vue';
import type { KolamArtAttributes } from './element.js';
import type { KolamFrameAttributes } from './frame.js';
import './element.js';
import './frame.js';

type Element<A> = DefineComponent<A & Omit<HTMLAttributes, keyof A>>;

declare module 'vue' {
  interface GlobalComponents {
    'kolam-art': Element<KolamArtAttributes>;
    'kolam-frame': Element<KolamFrameAttributes>;
  }
}
