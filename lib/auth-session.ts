import { NextRequest, NextResponse } from 'next/server'
import jwt from 'jsonwebtoken'
import { prisma } from '@/lib/prisma'
import { getJwtSecret } from '@/lib/auth'

function expiredResponse(status = 401) {
  const response = NextResponse.json(
    { message: 'Sessão inválida ou expirada' },
    { status, headers: { 'Cache-Control': 'no-store' } }
  )
  response.cookies.set('auth_token', '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  })
  return response
}

export async function refreshCookieSession(request: NextRequest) {
  const token = request.cookies.get('auth_token')?.value
  if (!token) return expiredResponse()

  let decoded: any
  try {
    decoded = jwt.verify(token, getJwtSecret())
  } catch {
    return expiredResponse()
  }

  const now = new Date()
  let payload: Record<string, any>
  let user: Record<string, any>
  let subscriptionEnd: Date | null
  let isActive: boolean
  let businessPlan: string

  if (decoded.professionalId) {
    const professional = await prisma.professional.findFirst({
      where: {
        id: decoded.professionalId,
        tenantId: decoded.tenantId,
      },
      include: { tenant: true },
    })
    if (!professional || !professional.tenant) return expiredResponse()

    const tenant = professional.tenant
    isActive = tenant.isActive
    subscriptionEnd = tenant.subscriptionEnd
    businessPlan = tenant.businessPlan

    payload = {
      userId: professional.id,
      tenantId: professional.tenantId,
      professionalId: professional.id,
      email: professional.email,
      role: professional.role || 'COLLABORATOR',
      isActive,
      businessPlan,
      subscriptionEnd: subscriptionEnd ? subscriptionEnd.toISOString() : null,
    }
    user = {
      id: professional.id,
      name: professional.name,
      email: professional.email,
      businessName: tenant.businessName,
      avatar: professional.avatar,
      role: professional.role || 'COLLABORATOR',
      tenantId: professional.tenantId,
      professionalId: professional.id,
      isActive,
      businessPlan,
      subscriptionEnd,
    }
  } else {
    const tenant = await prisma.tenant.findUnique({
      where: { id: decoded.tenantId },
    })
    if (!tenant) return expiredResponse()

    isActive = tenant.isActive
    subscriptionEnd = tenant.subscriptionEnd
    businessPlan = tenant.businessPlan

    payload = {
      userId: tenant.id,
      tenantId: tenant.id,
      email: tenant.email,
      role: 'OWNER',
      isActive,
      businessPlan,
      subscriptionEnd: subscriptionEnd ? subscriptionEnd.toISOString() : null,
    }
    user = {
      id: tenant.id,
      name: tenant.name,
      email: tenant.email,
      businessName: tenant.businessName,
      avatar: tenant.avatar,
      role: 'OWNER',
      tenantId: tenant.id,
      isActive,
      businessPlan,
      subscriptionEnd,
    }
  }

  const expired = subscriptionEnd ? subscriptionEnd < now : false
  const subscriptionStatus = !isActive ? 'inactive' : expired ? 'expired' : 'active'
  const renewedToken = jwt.sign(payload, getJwtSecret(), { expiresIn: '7d' })

  const response = NextResponse.json(
    { user, subscriptionStatus },
    { headers: { 'Cache-Control': 'no-store' } }
  )
  response.cookies.set('auth_token', renewedToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  })
  return response
}
