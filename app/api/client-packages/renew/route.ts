import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { randomUUID } from 'crypto'
import { verifyToken } from '@/lib/auth'
import { getBrazilEndOfDay, getBrazilNow } from '@/lib/timezone'

function clampPreferredDay(day?: any): number | undefined {
  const n = Number(day)
  if (!Number.isFinite(n)) return undefined
  if (n < 1 || n > 31) return undefined
  return Math.floor(n)
}

function nextOccurrenceOfDay(base: Date, day: number): Date {
  const d = new Date(base)
  const year = d.getFullYear()
  const month = d.getMonth()
  if (d.getDate() < day) {
    return new Date(year, month, day, 0, 0, 0, 0)
  }
  return new Date(year, month + 1, day, 0, 0, 0, 0)
}

// POST /api/client-packages/renew
// body: {
//   clientPackageId,
//   paymentMethod?: import('@prisma/client').PaymentMethod,
//   paymentDate?: string,
//   overridePrice?: number,
//   allowImmediateUse?: boolean,
//   renewalDate?: string // data escolhida para iniciar o novo ciclo (ISO). Se informado, sobrescreve o cálculo de início
// }
export async function POST(request: NextRequest) {
  try {
    const user = verifyToken(request)
    if (user.role !== 'OWNER') {
      return NextResponse.json({ message: 'Apenas o dono pode renovar pacotes' }, { status: 403 })
    }

  const { clientPackageId, paymentMethod, paymentDate, overridePrice, allowImmediateUse, renewalDate } = await request.json()
    if (!clientPackageId) {
      return NextResponse.json({ message: 'clientPackageId é obrigatório' }, { status: 400 })
    }

    const cp = await prisma.clientPackage.findFirst({
      where: { id: clientPackageId },
      include: { client: true, package: true }
    })
    if (!cp) return NextResponse.json({ message: 'Pacote do cliente não encontrado' }, { status: 404 })

    // Segurança multi-tenant: garantir que pertence ao tenant
    const client = await prisma.endUser.findFirst({ where: { id: cp.clientId, tenantId: user.tenantId } })
    if (!client) return NextResponse.json({ message: 'Pacote não pertence ao seu estabelecimento' }, { status: 403 })

    const pkg = cp.package!
    const cpAny = cp as any
    if ((cpAny.billingType || 'PREPAID') === 'RECURRING') {
      return NextResponse.json({ message: 'Este pacote é recorrente. Use "Confirmar pagamento do mês" em vez de Renovar.' }, { status: 400 })
    }

  let preferredRenewalDay = clampPreferredDay(cpAny.preferredRenewalDay)

    const now = getBrazilNow()
    // Início do novo ciclo
    let start = now
    if (renewalDate) {
      const rd = new Date(renewalDate)
      if (!isNaN(rd.getTime())) start = rd
    } else if (!allowImmediateUse && cpAny.currentCycleEndDate && now <= cpAny.currentCycleEndDate) {
      // Se não for uso imediato e o ciclo atual ainda está vigente, começa após terminar
      start = new Date(cpAny.currentCycleEndDate.getTime() + 1000)
    }

    // Fim do ciclo recorrente (não cumulativo) calculado a partir da data escolhida
    const creditCycleInDays = Number.isFinite(Number(cpAny.creditCycleInDays)) && Number(cpAny.creditCycleInDays) > 0
      ? Math.floor(Number(cpAny.creditCycleInDays))
      : 30
    const cycleStart = start
    const cycleEnd = new Date(cycleStart.getTime() + creditCycleInDays * 24 * 60 * 60 * 1000)

    // Fim da validade "visual" do pacote (campo legacy expiresAt) mantém lógica anterior baseada em validDays/dia preferido
    let expiresDate: Date | null
    if (preferredRenewalDay) {
      const base = pkg.validDays ? new Date(start.getTime() + pkg.validDays * 24 * 60 * 60 * 1000) : start
      const nextPref = nextOccurrenceOfDay(base, preferredRenewalDay)
      const dayBefore = new Date(nextPref)
      dayBefore.setDate(dayBefore.getDate() - 1)
      expiresDate = getBrazilEndOfDay(dayBefore)
    } else if (pkg.validDays) {
      expiresDate = new Date(start.getTime() + pkg.validDays * 24 * 60 * 60 * 1000)
    } else {
      expiresDate = cp.expiresAt || null
    }

    const priceToCharge = overridePrice != null ? Number(overridePrice) : Number(pkg.totalPrice)
    const result = await prisma.$transaction(async (tx) => {
      // Zerar créditos por serviço deste pacote
      await tx.clientPackageCredit.updateMany({ where: { clientPackageId: cp.id }, data: { usedCredits: 0 } })

      // Atualizar ciclo do pacote atual (não cria novo registro)
      const updatedCp = await (tx.clientPackage as any).update({
        where: { id: cp.id },
        data: {
          currentCycleStartDate: cycleStart,
          currentCycleEndDate: cycleEnd,
          status: 'ACTIVE',
          expiresAt: expiresDate,
          preferredRenewalDay,
          usedCredits: 0
        } as any
      })

      await (tx.financialRecord as any).create({
        data: {
          tenantId: user.tenantId,
          type: 'INCOME',
          amount: priceToCharge,
          description: `Renovação de pacote: ${pkg.name} para ${client.name}`,
          category: 'Pacotes de Serviços',
          reference: `clientPackage:${cp.id}:renewal`,
          recordSource: 'PACKAGE_RENEWAL_INCOME',
          paymentMethod: paymentMethod || null,
          date: paymentDate ? new Date(paymentDate) : undefined,
          endUserId: client.id
        } as any
      })

      return updatedCp
    })

    return NextResponse.json({ clientPackage: result, message: 'Pacote renovado com sucesso' })
  } catch (error: any) {
    console.error('Erro ao renovar pacote:', error)
    const status = error?.status || (error?.message?.includes('Token') ? 401 : 500)
    return NextResponse.json({ message: error?.message || 'Erro interno' }, { status })
  }
}
