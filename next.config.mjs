/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,
  experimental: {
    // Photos are shrunk in the browser first; this cap covers the no-JS fallback (lib/images.mjs allows 10 MB).
    serverActions: { bodySizeLimit: '11mb' },
  },
};
