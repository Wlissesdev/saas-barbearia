import { NextRequest } from 'next/server'
import { refreshCookieSession } from '@/lib/auth-session'

export async function GET(request: NextRequest) {
  try {
    return await refreshCookieSession(request)
  } catch (error) {
    console.error('[auth/refresh-token] request failed', error instanceof Error ? error.name : 'unknown')
    return new Response(JSON.stringify({ message: 'Não foi possível renovar a sessão' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    })
  }
}
