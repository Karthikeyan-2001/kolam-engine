/** `import 'kolam-engine/react'` registers both elements and types them in JSX. */
import type { ClassAttributes, HTMLAttributes } from 'react';
import type { KolamArt, KolamArtAttributes } from './element.js';
import type { KolamFrame, KolamFrameAttributes } from './frame.js';
import './element.js';
import './frame.js';

type Props<E, A> = A & Omit<HTMLAttributes<E>, keyof A> & ClassAttributes<E> & { class?: string };

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'kolam-art': Props<KolamArt, KolamArtAttributes>;
      'kolam-frame': Props<KolamFrame, KolamFrameAttributes>;
    }
  }
}
