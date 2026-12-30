import type { NextRequest } from 'next/server'
import { hub } from '../../../hub'

export const dynamic = 'force-dynamic'
export const POST = (request: NextRequest) => hub.POST(request)
