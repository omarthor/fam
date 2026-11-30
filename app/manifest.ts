import type { MetadataRoute } from 'next';

// Lets the site be added to the home screen as an app with its own icon.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Familieplanen',
    short_name: 'Fam',
    description: 'Middag, snacks og handleliste',
    start_url: '/',
    display: 'standalone',
    background_color: '#faf8f5',
    theme_color: '#2f6f4f',
    lang: 'nb',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
