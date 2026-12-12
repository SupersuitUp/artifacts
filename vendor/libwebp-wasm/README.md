# libwebp decoder, compiled to WebAssembly

The share image draws card art that is WebP by decoding it here and re-encoding it as PNG, because
Satori (next/og) cannot draw WebP (issue #24). `src/brand/webp.ts` loads this build;
`src/brand/webp-wasm.ts` carries it as base64 so nothing is read from disk at run time.

- Library: libwebp v1.6.0 (https://chromium.googlesource.com/webm/libwebp, tag `v1.6.0`,
  commit `4fa21912338357f89e4fd51cf2368325b59e9bd9`). 1.6.0 includes the fix for CVE-2023-4863
  (fixed in 1.3.2); the prebuilt `@cwasm/webp` on npm is libwebp 1.1.0, which does not, so it is
  not used.
- File: `webp.wasm`, 77211 bytes, SHA-256
  `b293900b4aadf92a857c84ce722761bf8760ba59a924574e24aa0a44ad3bee24`. It imports nothing and
  exports `memory`, `malloc`, `free` and `WebPDecodeRGBA`: decoding only, no system calls.
- License: BSD-3-Clause with Google's patent grant, `LICENSE` (libwebp's `COPYING` and `PATENTS`,
  unchanged).
- The export set and the calling code follow `@cwasm/webp` (MIT), which builds an older libwebp the
  same way.

Each decode runs in a fresh instance of the module, so one image cannot leave anything behind in the
decoder's memory for the next. `card-share.tsx` also refuses a WebP whose header claims more than
16 megapixels before decoding it.

## Rebuilding

Needs LLVM clang, `wasm-ld` and a WASI sysroot (on macOS: `brew install llvm lld wasi-libc
wasi-runtimes`). From a clone of libwebp at the tag above:

```sh
clang --target=wasm32-wasip1 --sysroot=/opt/homebrew/share/wasi-sysroot \
  -fuse-ld=/opt/homebrew/opt/lld/bin/wasm-ld -I. -flto -Oz -nostartfiles -fvisibility=hidden -DNDEBUG \
  -Wl,--no-entry,--export=malloc,--export=free,--export=WebPDecodeRGBA,--strip-all \
  -o webp.wasm src/dec/*.c src/dsp/*.c src/utils/*.c sharpyuv/*.c
```

Built with Homebrew clang 23.1.7. Copy `webp.wasm` here, run `node scripts/build-webp-wasm.mjs`,
and change the numbers above.
