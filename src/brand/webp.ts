// WebP decoding for the share image (issue #24), on any host, with nothing to mount or trace.
//
// Satori (next/og) cannot draw WebP: it throws on one. So card art in WebP is decoded here and
// re-encoded as PNG (card-share.tsx). The decoder is libwebp v1.6.0 compiled to WebAssembly
// (vendor/libwebp-wasm/: its build recipe, its licence) and carried as base64 in webp-wasm.ts, so
// no file is read at run time and no bundler or file tracer can lose it. The calling code follows
// @cwasm/webp (MIT, Linus Unnebaeck), which exports the same three functions from an older libwebp.
//
// Each image gets a fresh instance of the compiled module: whatever one image does to the decoder's
// memory ends with that image.
import { WEBP_WASM } from './webp-wasm.js'

type Exports = {
  memory: WebAssembly.Memory
  malloc(n: number): number
  free(p: number): void
  WebPDecodeRGBA(data: number, size: number, width: number, height: number): number
}

let compiled: WebAssembly.Module | null = null
let imports: WebAssembly.Imports | null = null

function decoder(): Exports {
  if (!compiled) {
    compiled = new WebAssembly.Module(Buffer.from(WEBP_WASM, 'base64'))
    // Decoding makes no system calls; any WASI import the C library links is answered "not here".
    const wasi: Record<string, () => number> = {}
    for (const i of WebAssembly.Module.imports(compiled)) if (i.kind === 'function') wasi[i.name] = () => 52
    imports = { wasi_snapshot_preview1: wasi }
  }
  return new WebAssembly.Instance(compiled, imports!).exports as unknown as Exports
}

/** A WebP's pixels as RGBA, or null when libwebp cannot decode it. */
export function decodeWebp(bytes: Uint8Array): { width: number; height: number; data: Uint8Array } | null {
  const x = decoder()
  const input = x.malloc(bytes.byteLength)
  const dims = x.malloc(8)
  if (!input || !dims) return null
  new Uint8Array(x.memory.buffer, input, bytes.byteLength).set(bytes)
  const out = x.WebPDecodeRGBA(input, bytes.byteLength, dims, dims + 4)
  if (!out) return null
  const [width, height] = new Uint32Array(x.memory.buffer, dims, 2)
  // A copy out of the instance's memory, which is dropped with the instance.
  const data = new Uint8Array(new Uint8Array(x.memory.buffer, out, width * height * 4))
  return { width, height, data }
}
