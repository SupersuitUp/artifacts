// The host's own words around a page (the frame), in the page's `lang:`. A Spanish reader should
// never meet English chrome around Spanish text. One entry per language, keyed by the primary
// subtag; adding a language is adding one entry. English is exactly what the host drew before.
import { languageName } from './language.js'

export type FrameWords = {
  /** The link TO this language, in this language: what a page in another language shows. */
  readIn: string
  /** The contents list's label (rail and inline). */
  contents: string
  /** A pack kicker of the form "A page from X", in this language. */
  pageFrom: (name: string) => string
  /** The kicker's tail naming who the page is for, leading separator included. */
  forReader: (name: string) => string
  /** A callout's label (CSS uppercases it). */
  callout: { note: string; warning: string }
  /** A claim (claims-remark.ts): its spoken name, the name of the pages at the end, and the way back. */
  claim: { name: (words: string, n: number) => string; pages: string; back: (n: number) => string }
  /** The floating comment button, with no comments yet and with some. */
  comment: string
  comments: (n: number) => string
  /** A voice eCard's share image (brand/card-share.tsx): the line over the reader's name, by
   *  occasion; who sent it; and the cue that the card is read aloud in the sender's voice. */
  card: { cardFor: Record<'thanksgiving' | 'christmas' | 'newyear' | 'birthday' | 'other', string>; from: (n: string) => string; voice: (n: string) => string; madeWith: string }
}

export const FRAME_WORDS: Record<string, FrameWords> = {
  en: {
    readIn: 'Read in English',
    contents: 'Contents',
    pageFrom: (n) => `A page from ${n}`,
    forReader: (n) => ` · For ${n}`,
    callout: { note: 'note', warning: 'warning' },
    claim: { name: (w, n) => `${w}, claim ${n}`, pages: 'What is behind each claim', back: (n) => `Back to claim ${n}` },
    comment: 'Comment',
    comments: (n) => `Comments · ${n}`,
    card: {
      cardFor: { thanksgiving: 'A Thanksgiving card for', christmas: 'A Christmas card for', newyear: 'A New Year card for', birthday: 'A birthday card for', other: 'A card for' },
      from: (n) => `From ${n}`,
      voice: (n) => `Read to you in ${n}${/s$/i.test(n) ? '\u2019' : '\u2019s'} voice`,
      madeWith: 'Made with Supersuit',
    },
  },
  es: {
    readIn: 'Leer en español',
    contents: 'Contenido',
    pageFrom: (n) => `Una página de ${n}`,
    forReader: (n) => ` · Para ${n}`,
    callout: { note: 'Nota', warning: 'Aviso' },
    claim: { name: (w, n) => `${w}, afirmación ${n}`, pages: 'Lo que hay detrás de cada afirmación', back: (n) => `Volver a la afirmación ${n}` },
    comment: 'Comentar',
    comments: (n) => `Comentarios · ${n}`,
    card: {
      cardFor: { thanksgiving: 'Una tarjeta de Acción de Gracias para', christmas: 'Una tarjeta de Navidad para', newyear: 'Una tarjeta de Año Nuevo para', birthday: 'Una tarjeta de cumpleaños para', other: 'Una tarjeta para' },
      from: (n) => `De ${n}`,
      voice: (n) => `Leída con la voz de ${n}`,
      madeWith: 'Hecho con Supersuit',
    },
  },
}

const primary = (tag: string) => tag.split('-')[0].toLowerCase()

/** The frame words for a page's language; English when it has none or the table has no entry. */
export function frameWords(lang?: string): FrameWords {
  return (lang && FRAME_WORDS[primary(lang)]) || FRAME_WORDS.en
}

/** The label of a link to a page in `tag`, in that language's own words. */
export function readInLabel(tag: string): string {
  return FRAME_WORDS[primary(tag)]?.readIn ?? languageName(tag)
}

const PAGE_FROM = /^A page from (.+)$/

/** A pack's kicker in the page's language. Only the shell's own "A page from X" shape is known;
 *  any other kicker is the pack's own words and is left as written. */
export function kickerIn(kicker: string, lang?: string): string {
  const words = frameWords(lang)
  if (words === FRAME_WORDS.en) return kicker
  const m = PAGE_FROM.exec(kicker)
  return m ? words.pageFrom(m[1]) : kicker
}
