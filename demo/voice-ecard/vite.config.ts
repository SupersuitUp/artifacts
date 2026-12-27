// The voice eCard demo: the scene straight from src/, with a sample Thanksgiving card.
//   ./make-audio.sh            (once: the sample voice and its timings, into public/)
//   npx vite demo/voice-ecard --config demo/voice-ecard/vite.config.ts --port 5199
// Query: ?brand=1 (envelope: brand with a seal), ?envelope=royal-red (any named paper), ?nocover=1, ?bg=<BlessOut background name>,
// ?nogift=1 (no gift in the pocket), ?poem=1 (a short poem, layout: verse).
// The art is read from a BlessOut checkout beside this repo (BLESSOUT, default github-repos/other-repos/blesscompanion).
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

const blessout = process.env.BLESSOUT ?? resolve(__dirname, '../../../../../../other-repos/blesscompanion')
export default defineConfig({
  root: __dirname,
  plugins: [react()],
  resolve: { alias: [{ find: /^.*\/default-share\.js$/, replacement: resolve(__dirname, 'default-share-stub.ts') }] },
  define: { __BLESSOUT__: JSON.stringify(`/@fs${blessout}/public`) },
  // Polling: on a busy Mac the file events arrive late or never, and the demo served stale code.
  server: { fs: { allow: [resolve(__dirname, '../..'), blessout] }, watch: { usePolling: true, interval: 500 } },
})
