import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { verifyToken } from '@/lib/auth'

// GET /api/client-coverage-combo?clientId=&serviceIds=a,b,c
// Retorna cobertura por assinatura (prioridade) ou pacote (combo exato) com saldo
export async function GET(request: NextRequest) {
  try {
    const user = verifyToken(request)
    if (!['OWNER', 'COLLABORATOR'].includes(user.role)) {
      return NextResponse.json({ message: 'Acesso negado' }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const clientId = searchParams.get('clientId')
    const rawServiceIds = searchParams.get('serviceIds') // csv
    if (!clientId || !rawServiceIds) {
      return NextResponse.json({ message: 'clientId e serviceIds são obrigatórios' }, { status: 400 })
    }
    const serviceIds = rawServiceIds.split(',').filter(Boolean)
    if (serviceIds.length === 0) {
      return NextResponse.json({ message: 'serviceIds inválido' }, { status: 400 })
    }

    // Valida cliente do tenant
    const client = await prisma.endUser.findFirst({ where: { id: clientId, tenantId: user.tenantId } })
    if (!client) return NextResponse.json({ message: 'Cliente não encontrado' }, { status: 404 })

  const now = new Date()

    // 1) Cobertura por assinatura ativa (plano inclui todos os serviços)
    // Removido caminho Prisma (delegate pode não existir localmente); usar somente SQL determinístico

    // Fallback SQL: checar assinatura ativa e serviços via join table
    try {
      const planRows = await prisma.$queryRaw<Array<{ planId: string }>>`
        SELECT cs.planId as planId
        FROM client_subscriptions cs
        JOIN subscription_plans sp ON sp.id = cs.planId AND sp.isActive = 1 AND sp.tenantId = ${user.tenantId}
        WHERE cs.clientId = ${clientId}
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
            return NextResponse.json({ covered: true, coveredBy: 'subscription', subscription: { planId: pid }, message: 'Coberto pela assinatura' })
          }
        }
      }
    } catch (e) {
      // Ignora e segue para checagem de pacotes
    }

    // 2) Cobertura por pacote (combo exato) com saldo > 0
    const packagesBase = await prisma.$queryRaw<Array<{ id: string, purchasedAt: Date, expiresAt: Date | null, creditsTotal: number, usedCredits: number, currentCycleEndDate: Date | null }>>`
      FROM client_packages
      WHERE clientId = ${clientId}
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
    // Verificar créditos por serviço (não cumulativos): para ser elegível, deve ter todos os serviços permitidos e com saldo por serviço
    const selectedSet = new Set(serviceIds)
  const eligible: Array<{ id: string, purchasedAt: Date, expiresAt: Date | null, creditsTotal: number, usedCredits: number, currentCycleEndDate: Date | null }> = []
    for (const p of packagesBase) {
      const allowed = new Set(allowedMap.get(p.id) || [])
      let ok = true
      for (const id of selectedSet) {
        if (!allowed.has(id)) { ok = false; break }
      }
      if (!ok) continue
      // Checar saldo por serviço
      const credits = await prisma.clientPackageCredit.findMany({ where: { clientPackageId: p.id, serviceId: { in: serviceIds } }, select: { serviceId: true, totalCredits: true, usedCredits: true } })
      const byId = new Map(credits.map(c => [c.serviceId, c]))
      for (const sid of serviceIds) {
        const c = byId.get(sid)
        if (!c || (c.totalCredits || 0) <= (c.usedCredits || 0)) { ok = false; break }
      }
      if (ok) eligible.push(p)
    }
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
  } catch (error: any) {
    console.error('Erro em /api/client-coverage-combo:', error)
    const status = error?.status || (error?.message?.includes('Token') ? 401 : 500)
    return NextResponse.json({ message: error?.message || 'Erro interno' }, { status })
  }
}
