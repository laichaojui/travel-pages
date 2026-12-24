import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs/promises';
import path from 'node:path';

export default defineConfig({
  base: './', publicDir: false,
  plugins: [react(), {
    name: 'shared-reader-licenses',
    async closeBundle() {
      const folder = path.resolve('dist/shared/licenses');
      await fs.mkdir(folder, { recursive: true });
      await fs.copyFile(path.resolve('src/map-data-license.txt'),path.join(folder,'Natural-Earth.txt'));
      await fs.copyFile(path.resolve('src/city-data-license.txt'),path.join(folder,'GeoNames.txt'));
      for (const name of ['d3-geo', 'd3-array', 'internmap', 'react', 'react-dom', 'page-flip', '@phosphor-icons/react', '@fontsource/noto-serif-tc']) {
        await fs.copyFile(path.resolve('node_modules', name, 'LICENSE'), path.join(folder, name.replaceAll('/', '-').replaceAll('@', '') + '.txt'));
      }
    }
  }],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: 'dist/shared', emptyOutDir: true, cssCodeSplit: false, assetsInlineLimit: 0, modulePreload: false,
    rollupOptions: {
      input: 'src/shared-entry.jsx',
      output: {
        format: 'iife', name: 'TravelPagesReader', inlineDynamicImports: true, entryFileNames: 'reader.js',
        assetFileNames: asset => (asset.names?.[0] || asset.name || '').endsWith('.css') ? 'reader.css' : 'fonts/[name]-[hash][extname]'
      }
    }
  }
});
