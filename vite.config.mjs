import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { startPreview } from './desktop/preview.mjs';

export default defineConfig({
  base: './',
  build: {
    outDir: "dist/client",
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    host: "127.0.0.1",
    allowedHosts: ["terminal.local"],
    watch: { ignored: ['**/release/**', '**/release-final/**', '**/delivery/**', '**/dist/**'] },
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [react(), { name: 'travel-pages-local-preview', async configureServer(server) { const preview = await startPreview(); server.middlewares.use(preview.api); const close = server.close.bind(server); server.close = async () => { preview.library.close(); return close(); }; server.httpServer?.once('close', () => preview.library.close()); } }],
});
