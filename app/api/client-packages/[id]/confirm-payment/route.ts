import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { verifyToken } from '@/lib/auth'
import { getBrazilEndOfDay } from '@/lib/timezone'

function nextMonthPreferredDay(base: Date, day: number): Date {
  const d = new Date(base)
  let year = d.getFullYear()
  let month = d.getMonth() + 1
  if (month > 11) { month = 0; year += 1 }
  const lastDayNextMonth = new Date(year, month + 1, 0).getDate()
  const dayClamped = Math.min(Math.max(1, Math.floor(day)), lastDayNextMonth)
  const dt = new Date(year, month, dayClamped, 23, 59, 59, 999)
  return getBrazilEndOfDay(dt)
}

// POST /api/client-packages/[id]/confirm-payment
// body: { paymentMethod?: import('@prisma/client').PaymentMethod, paymentDate?: string, amountOverride?: number, cycleStartDate?: string }
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = verifyToken(request)
    if (user.role !== 'OWNER') {
      return NextResponse.json({ message: 'Apenas o dono pode confirmar pagamento' }, { status: 403 })
    }

    const id = params?.id
    if (!id) return NextResponse.json({ message: 'ID do pacote é obrigatório' }, { status: 400 })

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ message: 'Dados de pagamento inválidos' }, { status: 400 })
    }
    const { paymentMethod, paymentDate, amountOverride, cycleStartDate } = body
    const allowedPaymentMethods = ['CASH', 'CARD', 'PIX', 'PREPAID', 'TRANSFER', 'DEBIT', 'CREDIT']
    if (paymentMethod != null && !allowedPaymentMethods.includes(paymentMethod)) {
      return NextResponse.json({ message: 'Método de pagamento inválido' }, { status: 400 })
    }
    const parsedPaymentDate = paymentDate == null ? new Date() : new Date(paymentDate)
    if (!Number.isFinite(parsedPaymentDate.getTime()) || parsedPaymentDate.getTime() > Date.now() + 5 * 60 * 1000) {
      return NextResponse.json({ message: 'Data de pagamento inválida' }, { status: 400 })
    }

    const cp = await prisma.clientPackage.findUnique({ where: { id }, include: { client: true, package: true } })
    if (!cp) return NextResponse.json({ message: 'Pacote não encontrado' }, { status: 404 })

    // Multi-tenant
    const client = await prisma.endUser.findFirst({ where: { id: cp.clientId, tenantId: user.tenantId } })
    if (!client) return NextResponse.json({ message: 'Pacote não pertence ao seu estabelecimento' }, { status: 403 })

    const billingType = (cp as any).billingType || 'PREPAID'
    const preferredDay = (cp as any).preferredRenewalDay as number | undefined
    const creditCycleInDays = Number.isFinite(Number((cp as any).creditCycleInDays)) && Number((cp as any).creditCycleInDays) > 0
      ? Math.floor(Number((cp as any).creditCycleInDays))
      : 30

    const cycleStart = cycleStartDate ? new Date(cycleStartDate) : new Date()
    if (isNaN(cycleStart.getTime())) return NextResponse.json({ message: 'cycleStartDate inválido' }, { status: 400 })
    const cycleEnd = (billingType === 'RECURRING' && preferredDay)
      ? nextMonthPreferredDay(cycleStart, preferredDay)
      : new Date(cycleStart.getTime() + creditCycleInDays * 24 * 60 * 60 * 1000)

    // Definir valor a receber
    if ((cp as any).paymentStatus === 'PAID') {
      return NextResponse.json({ message: 'Este ciclo já foi confirmado' }, { status: 409 })
    }
    const baseAmount = Number(((cp as any).package?.totalPrice) ?? 0)
    const amount = amountOverride != null ? Number(amountOverride) : baseAmount
    if (!Number.isFinite(baseAmount) || baseAmount < 0 || !Number.isFinite(amount) || amount < 0 || amount > baseAmount) {
      return NextResponse.json({ message: 'Valor de pagamento inválido' }, { status: 400 })
    }
    const pkgName = (cp as any).package?.name || 'Pacote'

    // Detectar se é a primeira confirmação (venda) ou uma renovação
    const existing = await prisma.financialRecord.findFirst({
      where: { tenantId: user.tenantId, reference: { startsWith: `clientPackage:${cp.id}` }, type: 'INCOME' },
      orderBy: { date: 'asc' }
    })
    const isFirst = !existing
    const recordSource = isFirst ? 'PACKAGE_SALE_INCOME' : 'PACKAGE_RENEWAL_INCOME'
    const reference = isFirst
      ? `clientPackage:${cp.id}`
      : `clientPackage:${cp.id}:cycle:${cycleStart.toISOString().slice(0,7)}`

    const updated = await prisma.$transaction(async (tx) => {
      // Reset créditos (não cumulativos)
      await tx.clientPackageCredit.updateMany({ where: { clientPackageId: cp.id }, data: { usedCredits: 0 } })

      const upd = await (tx.clientPackage as any).update({
        where: { id: cp.id },
        data: {
          paymentStatus: 'PAID',
          currentCycleStartDate: cycleStart,
          currentCycleEndDate: cycleEnd,
          usedCredits: 0
        } as any
      })

      await (tx.financialRecord as any).create({
        data: {
          tenantId: user.tenantId,
          type: 'INCOME',
          amount,
          description: `${isFirst ? 'Venda de pacote' : 'Renovação de pacote'}: ${pkgName} para ${client.name}`,
          category: 'Pacotes de Serviços',
          recordSource,
          reference,
          paymentMethod: paymentMethod ?? null,
          date: parsedPaymentDate,
          endUserId: client.id
        } as any
      })

      return upd
    })

    return NextResponse.json({ clientPackage: updated, message: 'Pagamento confirmado e créditos liberados' })
  } catch (error: any) {
    console.error('Erro em confirm-payment (pacote):', error)
    const status = error?.status || (error?.message?.includes('Token') ? 401 : 500)
    return NextResponse.json({ message: error?.message || 'Erro interno' }, { status })
  }
}
