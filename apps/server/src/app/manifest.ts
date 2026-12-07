import type { MetadataRoute } from 'next';

/** Web app manifest enabling installable PWA companion behavior (T5.5). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Tallyo Finance Companion',
    short_name: 'Tallyo',
    description: 'Read-only personal finance companion dashboard',
    start_url: '/',
    display: 'standalone',
    background_color: '#0B1120',
    theme_color: '#0F766E',
  };
}
