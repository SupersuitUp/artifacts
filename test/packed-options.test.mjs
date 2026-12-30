// check-packed --keep / --serve (issue #10): a green run used to delete the fixture's build, so it
// could be served only after a failure.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { packedOptions } from '../scripts/packed-options.mjs'

const root = join(import.meta.dirname, '..')
const script = readFileSync(join(root, 'scripts/check-packed.mjs'), 'utf8')

describe('check-packed options', () => {
  it('cleans up by default, keeps with --keep, and serves on a port with --serve', () => {
    expect(packedOptions([])).toEqual({ keep: false, serve: false, port: 3000 })
    expect(packedOptions(['--keep'])).toEqual({ keep: true, serve: false, port: 3000 })
    expect(packedOptions(['--serve'])).toEqual({ keep: true, serve: true, port: 3000 })
    expect(packedOptions(['--serve', '4123'])).toEqual({ keep: true, serve: true, port: 4123 })
    expect(() => packedOptions(['--kep'])).toThrow(/unknown option --kep/)
    expect(() => packedOptions(['--serve', '70000'])).toThrow(/port/)
  })
  it('the script reads them, and removes the build only when not keeping it', () => {
    expect(script).toMatch(/packedOptions\(process\.argv\.slice\(2\)\)/)
    const tail = script.slice(script.lastIndexOf('} finally {'))
    expect(tail).toMatch(/if \(!opts\.keep\)/)
    expect(tail.indexOf('if (!opts.keep)')).toBeLessThan(tail.indexOf("rmSync(join(fixture, '.next')"))
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts['serve:packed']).toBe('node scripts/check-packed.mjs --serve')
  })
  it('the fixture has a name of its own, so that it loads the unpacked package and not this repository', () => {
    const own = JSON.parse(readFileSync(join(root, 'test/fixture/package.json'), 'utf8')).name
    expect(own).toBeTruthy()
    expect(own).not.toBe(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).name)
  })
})
