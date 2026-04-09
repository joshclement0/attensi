import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    watch: {
      // Docker on Windows (WSL2) doesn't propagate inotify events — polling ensures HMR works
      usePolling: true,
    },
  },
});
