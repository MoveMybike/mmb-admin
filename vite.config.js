import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Build setup (replaces Create React App / react-scripts).
//
// - Env files: .env.localhost (mode "localhost"), .env.development, .env.production. Variables
//   starting with REACT_APP_ are exposed to the app as import.meta.env.REACT_APP_… (same names
//   as before), and can be used in index.html as %REACT_APP_…% (the CSP uses that).
// - The app's components are .js files containing JSX, so .js is compiled as JSX.
// - Output goes to build/ (same folder as before), without source maps.
// The dev server (npm run start:*) needs two things the strict policy forbids: a small inline
// script for live reload, and a websocket back to the dev server. Allow them only while the
// dev server runs; built files (npm run build:*) always keep the strict policy from the env file.
const relaxCspForDevServer = () => ({
  name: 'relax-csp-for-dev-server',
  apply: 'serve',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => html.replace(
      /(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")/,
      (m, start, policy, end) => {
        let p = policy.replace(/script-src ([^;]*)/, (s, v) => (v.includes("'unsafe-inline'") ? s : `script-src ${v} 'unsafe-inline'`));
        p = p.replace(/connect-src ([^;]*)/, (s, v) => (v.includes('ws://localhost') ? s : `connect-src ${v} ws://localhost:*`));
        p = p.replace(/;\s*upgrade-insecure-requests/, '');
        return start + p + end;
      },
    ),
  },
});

export default defineConfig({
  plugins: [react({ include: /\.(js|jsx)$/ }), relaxCspForDevServer()],
  envPrefix: 'REACT_APP_',
  esbuild: {
    loader: 'jsx',
    include: /src\/.*\.jsx?$/,
    exclude: [],
  },
  optimizeDeps: {
    esbuildOptions: {
      loader: { '.js': 'jsx' },
    },
  },
  server: {
    port: 3000,
    strictPort: true,
    // Dev server only listens on this computer (not the local network).
    host: 'localhost',
  },
  preview: {
    port: 3000,
    host: 'localhost',
  },
  build: {
    outDir: 'build',
    emptyOutDir: true,
    sourcemap: false,
    // Libraries in their own files: they rarely change, so browsers keep them cached and only
    // re-download the (small) app code after an update.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules[\\/](@mui|@emotion)[\\/]/.test(id)) return 'mui';
          if (/node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) return 'react';
          return 'vendor';
        },
      },
    },
  },
});
