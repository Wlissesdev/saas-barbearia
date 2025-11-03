import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

// GET /api/public/client-coverage-combo?businessSlug=&phone=&serviceIds=a,b,c
// Retorna cobertura por assinatura (prioridade) ou pacote (combo exato) com saldo
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const businessSlug = searchParams.get('businessSlug')
    const phone = searchParams.get('phone')
    const rawServiceIds = searchParams.get('serviceIds')

    if (!businessSlug || !phone || !rawServiceIds) {
      return NextResponse.json({ message: 'Parâmetros obrigatórios: businessSlug, phone, serviceIds' }, { status: 400 })
    }
    const serviceIds = rawServiceIds.split(',').filter(Boolean)
    if (serviceIds.length === 0) {
      return NextResponse.json({ message: 'serviceIds inválido' }, { status: 400 })
    }

    // Encontrar tenant por slug
    const tenant = await prisma.tenant.findFirst({
      where: { isActive: true, businessConfig: { path: '$.customLink', equals: businessSlug } },
      select: { id: true }
    })
    if (!tenant) return NextResponse.json({ message: 'Estabelecimento não encontrado' }, { status: 404 })

    // Encontrar cliente por telefone
    const client = await prisma.endUser.findFirst({ where: { tenantId: tenant.id, phone, isActive: true }, select: { id: true } })
    if (!client) return NextResponse.json({ covered: false })

    const now = new Date()

    // 1) Assinatura ativa
    // Removido caminho Prisma; manter apenas SQL determinístico

    // Fallback SQL: checar assinatura ativa e serviços via join table
    try {
      const planRows = await prisma.$queryRaw<Array<{ planId: string }>>`
        SELECT cs.planId as planId
        FROM client_subscriptions cs
        JOIN subscription_plans sp ON sp.id = cs.planId AND sp.isActive = 1 AND sp.tenantId = ${tenant.id}
        WHERE cs.clientId = ${client.id}
          AND cs.status = 'ACTIVE'
          AND cs.startDate <= ${now}
          AND cs.endDate >= ${now}
      `
      if (planRows.length > 0) {
        const ids = [...new Set(planRows.map(r => r.planId))]
        const placeholders = ids.map(() => '?').join(',')
        const allowed = await prisma.$queryRawUnsafe<Array<{ planId: string, serviceId: string }>>(
          `SELECT link.B as planId, link.A as serviceId FROM _ServiceToSubscriptionPlan link WHERE link.B IN (${placeholders})`,
          ...ids
        )
        const byPlan = new Map<string, Set<string>>()
        for (const row of allowed) {
          const set = byPlan.get(row.planId) || new Set<string>()
          set.add(row.serviceId)
          byPlan.set(row.planId, set)
        }
        for (const pid of ids) {
          const set = byPlan.get(pid) || new Set<string>()
          if (serviceIds.every(id => set.has(id))) {
            return NextResponse.json({
              covered: true,
              coveredBy: 'subscription',
              subscription: { planId: pid },
              message: 'Coberto pela assinatura'
            })
          }
        }
      }
    } catch (e) {
      // Ignora e segue para checagem de pacotes
    }

    // 2) Pacote (combo exato) com saldo
    const packagesBase = await prisma.$queryRaw<Array<{ id: string, purchasedAt: Date, expiresAt: Date | null, creditsTotal: number, usedCredits: number, currentCycleStartDate: Date | null, currentCycleEndDate: Date | null, status: string }>>`
      SELECT id, purchasedAt, expiresAt, creditsTotal, usedCredits, currentCycleStartDate, currentCycleEndDate, status
      FROM client_packages
      WHERE clientId = ${client.id}
        AND status = 'ACTIVE'
        AND (currentCycleStartDate IS NULL OR currentCycleStartDate <= ${now})
        AND (currentCycleEndDate IS NULL OR currentCycleEndDate >= ${now})
        AND (expiresAt IS NULL OR expiresAt > ${now})
    `
    let allowedRows: Array<{ clientPackageId: string, serviceId: string }> = []
    if (packagesBase.length > 0) {
      const ids = packagesBase.map(p => p.id)
      const placeholders = ids.map(() => '?').join(',')
      allowedRows = await prisma.$queryRawUnsafe(
        `SELECT clientPackageId, serviceId FROM client_package_allowed_services WHERE clientPackageId IN (${placeholders})`,
        ...ids
      )
    }
    const allowedMap = new Map<string, string[]>()
    for (const row of allowedRows) {
      const arr = allowedMap.get(row.clientPackageId) || []
      arr.push(row.serviceId)
      allowedMap.set(row.clientPackageId, arr)
    }
    const withRemaining = packagesBase.filter(p => ((p.creditsTotal || 0) - (p.usedCredits || 0)) > 0)
    const selectedSet = new Set(serviceIds)
    const eligible = withRemaining.filter(p => {
      const allowed = allowedMap.get(p.id) || []
      if (allowed.length !== serviceIds.length) return false
      const allowedSet = new Set(allowed)
      for (const id of selectedSet) { if (!allowedSet.has(id)) return false }
      return true
    })
    if (eligible.length > 0) {
      eligible.sort((a, b) => {
        const aEnd = a.expiresAt ? a.expiresAt.getTime() : (a.currentCycleEndDate ? a.currentCycleEndDate.getTime() : Number.POSITIVE_INFINITY)
        const bEnd = b.expiresAt ? b.expiresAt.getTime() : (b.currentCycleEndDate ? b.currentCycleEndDate.getTime() : Number.POSITIVE_INFINITY)
        if (aEnd !== bEnd) return aEnd - bEnd
        return a.purchasedAt.getTime() - b.purchasedAt.getTime()
      })
      const best = eligible[0]
      const creditsRemaining = (best.creditsTotal || 0) - (best.usedCredits || 0)
      return NextResponse.json({
        covered: true,
        coveredBy: 'package',
        package: { id: best.id, creditsRemaining, expiresAt: best.expiresAt, cycleEndAt: best.currentCycleEndDate },
        message: `Coberto por pacote. Créditos restantes: ${creditsRemaining}`
      })
    }

    return NextResponse.json({ covered: false })
  } catch (error) {
    console.error('Erro em /api/public/client-coverage-combo:', error)
    return NextResponse.json({ message: 'Erro interno' }, { status: 500 })
  }
}
