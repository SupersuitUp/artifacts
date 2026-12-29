import { NextResponse, type NextRequest } from 'next/server'

// As in template/hub/proxy.ts: a shut link answers 410 before its page is drawn.
export async function proxy(request: NextRequest) {
  const { hub } = await import('./hub')
  return (await hub.shutPageResponse(request)) ?? NextResponse.next()
}

export const config = { matcher: ['/:id([a-z0-9]{8})'] }
