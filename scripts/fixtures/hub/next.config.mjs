import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// The hub is copied to test/.deck-hub-<n>/ to be built, so the repository, with next and react in it, is two up.
const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
export default { turbopack: { root: repository }, outputFileTracingRoot: repository }
