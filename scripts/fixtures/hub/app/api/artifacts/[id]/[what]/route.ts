import type { NextRequest } from 'next/server'
import { hub } from '../../../../../hub'

type Ctx = { params: Promise<{ id: string; what: string }> }
type Answer = (request: NextRequest, ctx: { params: Promise<{ id: string }> }) => Promise<Response | undefined>

// A hub has a file for each of these. Here one file has them all.
const GETS: Record<string, Answer> = { state: hub.STATE_GET, views: hub.VIEWS, recipients: hub.RECIPIENTS, responses: hub.RESPONSES, versions: hub.VERSIONS }
const POSTS: Record<string, Answer> = { state: hub.STATE_POST, seen: hub.SEEN, recipients: hub.RECIPIENTS }

export const dynamic = 'force-dynamic'
const answer = (all: Record<string, Answer>) => async (request: NextRequest, ctx: Ctx) => {
  const to = all[(await ctx.params).what]
  return (await to?.(request, ctx)) ?? new Response('no such route', { status: 404 })
}
export const GET = answer(GETS)
export const POST = answer(POSTS)
