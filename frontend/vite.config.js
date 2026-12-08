import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';

const CLEAN_PAGE_ROUTES = new Set(['/repository', '/workspace', '/review', '/architecture']);

/**
 * Rewrite clean HTML routes (`/repository`, `/workspace`, `/review`, `/architecture`)
 * to their `.html` entrypoints during Vite dev & preview.
 * @returns {import('vite').Plugin}
 */
function cleanHtmlRoutes() {
  const rewrite = (middlewares) => {
    middlewares.use((req, _res, next) => {
      const [pathname, query] = (req.url || '/').split('?');
      const normalized = pathname.replace(/\/+$/, '') || '/';
      if (CLEAN_PAGE_ROUTES.has(normalized)) {
        req.url = `${normalized}.html${query ? `?${query}` : ''}`;
      }
      next();
    });
  };
  return {
    name: 'clean-html-routes',
    configureServer(server) {
      rewrite(server.middlewares);
    },
    configurePreviewServer(server) {
      rewrite(server.middlewares);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [cleanHtmlRoutes(), react()],
  css: { postcss: { plugins: [tailwindcss()] } },
  build: {
    rollupOptions: {
      input: ['index.html', 'repository.html', 'workspace.html', 'review.html', 'architecture.html'],
    },
  },
});
