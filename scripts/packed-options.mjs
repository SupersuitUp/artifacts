// check-packed's options (issue #10). On success it used to delete the fixture's build, so the
// fixture could be served only after a FAILED run, and checking a change in a real browser meant
// repeating pack, unpack, build and start by hand.
//   --keep            leave test/fixture/.next and node_modules, and print how to serve them
//   --serve [port]    keep them, then `next start` the fixture on the port (default 3000) until stopped
/** The options in an argv (process.argv.slice(2)); throws in words on one it does not know. */
export function packedOptions(argv) {
  const o = { keep: false, serve: false, port: 3000 }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--keep') o.keep = true
    else if (a === '--serve') {
      o.serve = o.keep = true
      if (/^\d+$/.test(argv[i + 1] ?? '')) o.port = Number(argv[++i])
    } else throw new Error(`check-packed: unknown option ${a} (use --keep or --serve [port])`)
  }
  if (!(o.port > 0 && o.port < 65536)) throw new Error('check-packed: --serve takes a port from 1 to 65535')
  return o
}
