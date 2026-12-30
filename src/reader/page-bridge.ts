// Small bridges between the page menu and the parts of the page it drives, so neither has to
// import the other. Both run in the same window; a window event is the whole wire.

/** The menu asks the comment layer to show (true) or hide (false) its pins. */
export const PINS_SET = 'artifact:pins-set'
/** The comment layer says whether its pins are showing, on mount and on every change. */
export const PINS_STATE = 'artifact:pins-state'

export function requestPins(show: boolean): void {
  window.dispatchEvent(new CustomEvent<boolean>(PINS_SET, { detail: show }))
}
export function announcePins(show: boolean): void {
  window.dispatchEvent(new CustomEvent<boolean>(PINS_STATE, { detail: show }))
}

/** A recording's "Note at 0:14" button asks the comment layer to open a note at that second.
 *  Detail: { block: string; at: number }. */
export const NOTE_AT = 'artifact:note-at'
/** A comment's "At 0:14" line asks the recording in that block to move there. Same detail. */
export const SEEK_TO = 'artifact:seek-to'

/** The sign-in link, returning to this exact address, hash included, so a reader who signs in
 *  lands where they were (a linked comment, a section). */
export function signInBack(signIn: string): string {
  try {
    const u = new URL(signIn)
    u.searchParams.set('to', window.location.href)
    return u.toString()
  } catch { return signIn }
}

/** A voice eCard's recording reached its last word (0.74.0): the page's quiet view tells the host.
 *  Detail: { media: string } (the stored file's name, as a play names it). */
export const LISTENED = 'artifact:listened'

/** Where a reader is in a deck, dispatched on `document` for every slide change, every claim
 *  opened and every claim closed. */
export const PLACE_EVENT = 'artifact:place'
/** `at` is `<slide>/<claim>` while a claim is open, else `<slide>`. `slide` is its number, from 1. */
export type PlaceDetail = { at: string; slide: number; of: number; how: 'move' | 'tap' | 'key' | 'search' | 'link' | 'close' }
export function announcePlace(detail: PlaceDetail): void {
  document.dispatchEvent(new CustomEvent<PlaceDetail>(PLACE_EVENT, { detail }))
}
/** A part of the page that started after the deck asks it where it is. The deck writes its last word into the
 *  event's own detail while it is dispatched. */
export const PLACE_ASK = 'artifact:place-ask'
/** Null while no deck has started. */
export function askPlace(): PlaceDetail | null {
  const detail: Partial<PlaceDetail> = {}
  document.dispatchEvent(new CustomEvent(PLACE_ASK, { detail }))
  return detail.at ? (detail as PlaceDetail) : null
}
/** A deck's "Ask a question" button, dispatched on `document`. Detail: { page: string; at: string }. */
export const ASK_EVENT = 'artifact:ask'

/** A part of the page asks the quiet view which visit this is, for a request made as the same reader. The
 *  answer is written into the event's own detail while it is dispatched, so it is there on the next line. */
export const VISIT_ASK = 'artifact:visit'
/** Empty where nothing counts the visit, as on the owner's own page, or while it has not counted yet. */
export type Visit = { session?: string; beat?: string }
export function askVisit(): Visit {
  const detail: Visit = {}
  document.dispatchEvent(new CustomEvent<Visit>(VISIT_ASK, { detail }))
  return detail
}

/** Films and recordings that the page is starting again by itself. The quiet view counts a reader's own
 *  press as a play, and takes each of these off as it starts. */
export const playsAgain = new WeakSet<EventTarget>()
