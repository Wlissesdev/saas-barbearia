import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { jwtVerify } from 'jose'
import { getBrazilNow } from '@/lib/timezone'

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Rotas públicas que não precisam de autenticação
  const publicRoutes = ['/login', '/register', '/']
  
  // Se é uma rota pública, permitir acesso
  if (publicRoutes.includes(pathname)) {
    return NextResponse.next()
  }

  // Cookie-authenticated mutations must originate from this exact origin.
  // Requests authenticated with explicit Bearer tokens and provider webhooks
  // do not rely on browser cookies and are checked by their route-level auth.
  if (pathname.startsWith('/api/')) {
    const unsafeMethod = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method.toUpperCase())
    const cookieToken = request.cookies.get('auth_token')?.value
    const bearerToken = request.headers.get('authorization')?.startsWith('Bearer ')
    const authEntryPoint = pathname.startsWith('/api/auth/')
    if (unsafeMethod && ((cookieToken && !bearerToken) || authEntryPoint)) {
      const originHeader = request.headers.get('origin')
      const refererHeader = request.headers.get('referer')
      let requestOrigin: string | null = null
      try {
        if (originHeader) requestOrigin = new URL(originHeader).origin
        else if (refererHeader) requestOrigin = new URL(refererHeader).origin
      } catch {
        requestOrigin = null
      }
      if (!requestOrigin || requestOrigin !== request.nextUrl.origin) {
        return NextResponse.json(
          { message: 'Origem não autorizada.' },
          { status: 403, headers: { 'Cache-Control': 'no-store' } }
        )
      }
    }
  }

  // Para rotas do dashboard, verificar token e estado da assinatura
  if (pathname.startsWith('/dashboard')) {
    const token = request.cookies.get('auth_token')?.value
    if (!token) {
      return NextResponse.redirect(new URL('/login', request.url))
    }

    try {
  const secretValue = process.env.NEXTAUTH_SECRET
  if (!secretValue) {
    console.error('[middleware] NEXTAUTH_SECRET não configurado no ambiente.')
    return NextResponse.redirect(new URL('/login', request.url))
  }
  const secret = new TextEncoder().encode(secretValue)
  const { payload } = await jwtVerify(token, secret)
  const isActive = (payload as any).isActive
  const subscriptionEndIso = (payload as any).subscriptionEnd as string | undefined
  const subscriptionEndDate = subscriptionEndIso ? new Date(subscriptionEndIso) : null
  const now = getBrazilNow() // alinhado com lib/subscription
  // Se não houver subscriptionEnd, considerar expirado forçando renovação
  const notExpired = subscriptionEndDate ? subscriptionEndDate.getTime() > now.getTime() : false
  const isSubscriptionActive = !!isActive && notExpired

      const isOnBillingPage = pathname.startsWith('/dashboard/assinatura')

      if (!isSubscriptionActive) {
        if (!isOnBillingPage) {
          const url = new URL('/dashboard/assinatura', request.url)
          if (!url.searchParams.get('reason')) {
            url.searchParams.set('reason', !isActive ? 'inativa' : 'expirada')
          }
          return NextResponse.redirect(url)
        }
        // Já está na página de assinatura: não fazer nada para evitar loop; token será sincronizado client-side
      }
    } catch (e) {
      // Token inválido => redirecionar login
      return NextResponse.redirect(new URL('/login', request.url))
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/api/:path*',
    '/((?!api|_next/static|_next/image|favicon.ico|public).*)',
  ],
}
