import { defineConfig } from 'vite'

// host: true binds 0.0.0.0 so any device on your network can watch the build live.
// HMR pushes every src/ edit, so the scene fills in as each module lands.
export default defineConfig({
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    // fresh loads every time while building
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    }
  },
})
