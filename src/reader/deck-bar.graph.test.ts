// What a page loads. A host's bundler puts every module that a page reaches by a plain import in that
// page's own script, so a page that is no deck must not reach the player that way.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../..')
const { config } = ts.readConfigFile(join(root, 'tsconfig.json'), ts.sys.readFile)
const { options } = ts.convertCompilerOptionsFromJson(config.compilerOptions, root)

/** The modules that one file reaches as the package's build writes it: by a plain import, and later. */
function reaches(file: string): { now: string[]; later: string[] } {
  const built = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { ...options, declaration: false }, fileName: file }).outputText
  const now: string[] = [], later: string[] = []
  const add = (list: string[], node?: ts.Node) => {
    if (!node || !ts.isStringLiteral(node) || !node.text.startsWith('.')) return
    const to = resolve(dirname(file), node.text)
    const source = [to, to.replace(/\.js$/, '.ts'), to.replace(/\.js$/, '.tsx')].find((f) => existsSync(f))
    if (source && /\.tsx?$/.test(source)) list.push(source)
  }
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) add(now, n.moduleSpecifier)
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) add(later, n.arguments[0])
    ts.forEachChild(n, visit)
  }
  visit(ts.createSourceFile('built.js', built, ts.ScriptTarget.ES2022))
  return { now, later }
}
const walk = (entries: string[]) => {
  const now = new Set(entries), later = new Set<string>()
  for (const file of now) {
    const r = reaches(file)
    r.now.forEach((f) => now.add(f))
    r.later.forEach((f) => later.add(f))
  }
  return { now, later }
}
const PLAYER = ['deck-player.tsx', 'deck-js.ts', 'deck-search.ts', 'deck-films.ts', 'deck-questions.tsx', 'question-book.ts'].map((f) => join(root, 'src/reader', f))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { exports: Record<string, { default?: string }> }
const entries = Object.values(pkg.exports).flatMap((e) => (e.default ? [e.default] : []))
  .map((f) => join(root, f.replace('./lib/', 'src/').replace(/\.js$/, '')))
  .map((f) => [`${f}.ts`, `${f}.tsx`].find((s) => existsSync(s))!)

describe('the deck\'s player', () => {
  it('is loaded by a deck only, and by nothing that every page loads', () => {
    expect(entries.length).toBeGreaterThan(5)
    const { now, later } = walk(entries)
    expect(now).toContain(join(root, 'src/routes/artifacts.tsx'))
    expect(PLAYER.filter((f) => now.has(f))).toEqual([])
    expect(later).toContain(PLAYER[0])
  }, 60_000)
  it('is there without the clock of a visit, which only a reader\'s own link to a deck loads', () => {
    const CLOCK = ['deck-visit.ts', 'place-clock.ts'].map((f) => join(root, 'src/reader', f))
    const { now, later } = walk(entries)
    expect(now).toContain(join(root, 'src/reader/quiet-view.tsx'))
    expect(CLOCK.filter((f) => now.has(f))).toEqual([])
    expect(later).toContain(CLOCK[0])
    const player = walk(PLAYER)
    expect(CLOCK.filter((f) => player.now.has(f) || player.later.has(f))).toEqual([])
  }, 60_000)
  it("leaves the screen of a deck's numbers to an owner who opens them", () => {
    const [SCREEN, LIST] = ['deck-readers.tsx', 'deck-reader-list.tsx'].map((f) => join(root, 'src/owner', f))
    // The menu is in the script of every page.
    const { now, later } = walk([join(root, 'src/reader/page-menu.tsx')])
    expect(now).toContain(join(root, 'src/reader/owner-panel.tsx'))
    expect([SCREEN, LIST].filter((f) => now.has(f))).toEqual([])
    expect(later).toContain(LIST)
  }, 60_000)
  it("never brings the presenter's notes, to a page or to a deck", () => {
    const NOTES = join(root, 'src/reader/deck-notes.tsx')
    const { now, later } = walk(entries)
    expect([...now]).not.toContain(NOTES)
    expect(later).toContain(NOTES)
    const player = walk(PLAYER)
    expect([...player.now, ...player.later]).not.toContain(NOTES)
  }, 60_000)
})
