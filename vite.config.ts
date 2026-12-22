import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Link previews need absolute URLs. Use VITE_SITE_URL when set; otherwise the production
 * domain Vercel reports at build time. With neither (local builds), paths stay relative.
 */
function siteUrl(mode: string): Plugin {
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), '') };
  const host = env.VERCEL_PROJECT_PRODUCTION_URL;
  const base = (env.VITE_SITE_URL || (host ? `https://${host}` : '')).replace(/\/+$/, '');
  return {
    name: 'site-url',
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', base),
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), siteUrl(mode)],
}));
