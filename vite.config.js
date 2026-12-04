import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages serves the built site from /colorcraft-studio/ (dev server stays at /)
  base: command === 'build' || isPreview ? '/colorcraft-studio/' : '/',
  server: {
    // port: 3000,
    // strictPort: true,
    host: true
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        editor: resolve(__dirname, 'editor.html'),
        vectorEditor: resolve(__dirname, 'vector-editor.html'),
        nonogramEditor: resolve(__dirname, 'nonogram-editor.html'),
        pixelRevealEditor: resolve(__dirname, 'pixel-reveal-editor.html'),
        chessEditor: resolve(__dirname, 'chess-editor.html')
      }
    }
  }
}));
