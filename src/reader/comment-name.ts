/** Where a reader's declared name is remembered, so their next comment is already signed. */
export const NAME_KEY = 'artifacts:comment-name'
export const recallName = () => { try { return localStorage.getItem(NAME_KEY) ?? '' } catch { return '' } }
export const rememberName = (name: string) => { try { localStorage.setItem(NAME_KEY, name) } catch { /* a browser that keeps nothing still comments */ } }
