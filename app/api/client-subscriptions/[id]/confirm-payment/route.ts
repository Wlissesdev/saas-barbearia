import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { verifyToken } from '@/lib/auth'
import { getBrazilEndOfDay } from '@/lib/timezone'

function nextOccurrenceOfDay(base: Date, day: number): Date {
  const d = new Date(base)
  const year = d.getFullYear()
  const month = d.getMonth()
  if (d.getDate() < day) {
    return new Date(year, month, day, 0, 0, 0, 0)
  }
  return new Date(year, month + 1, day, 0, 0, 0, 0)
}

// POST /api/client-subscriptions/[id]/confirm-payment
// body: { paymentMethod?: import('@prisma/client').PaymentMethod, paymentDate?: string, amountOverride?: number, cycleStartDate?: string }
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = verifyToken(request)
    if (user.role !== 'OWNER') {
      return NextResponse.json({ message: 'Apenas o dono pode confirmar pagamento' }, { status: 403 })
    }

    const id = params?.id
    if (!id) return NextResponse.json({ message: 'ID da assinatura é obrigatório' }, { status: 400 })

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

    const sub = await (prisma as any).clientSubscription.findUnique({ where: { id }, include: { plan: true, client: true } })
    if (!sub) return NextResponse.json({ message: 'Assinatura não encontrada' }, { status: 404 })

    // Multi-tenant (via plano)
    const plan = sub.plan
    if (!plan || plan.tenantId !== user.tenantId) {
      return NextResponse.json({ message: 'Assinatura não pertence ao seu estabelecimento' }, { status: 403 })
    }

    const client = sub.client!
    if (sub.paymentStatus === 'PAID') {
      return NextResponse.json({ message: 'Esta parcela já foi confirmada' }, { status: 409 })
    }
    const baseAmount = Number((plan as any).price ?? 0)
    const amount = amountOverride != null ? Number(amountOverride) : baseAmount
    if (!Number.isFinite(baseAmount) || baseAmount < 0 || !Number.isFinite(amount) || amount < 0 || amount > baseAmount) {
      return NextResponse.json({ message: 'Valor de pagamento inválido' }, { status: 400 })
    }

    const existing = await prisma.financialRecord.findFirst({
      where: { tenantId: plan.tenantId, reference: { startsWith: `clientSubscription:${sub.id}` }, type: 'INCOME' },
      orderBy: { date: 'asc' }
    })
    const isFirst = !existing
  const recordSource = isFirst ? 'SUBSCRIPTION_SALE_INCOME' : 'SUBSCRIPTION_RENEWAL_INCOME'
  const reference = isFirst ? `clientSubscription:${sub.id}` : `clientSubscription:${sub.id}:renewal`

    const updated = await prisma.$transaction(async (tx) => {
      // Se é a primeira confirmação, definir janela de ciclo agora
      let upd
      if (isFirst) {
        const preferredDay = (sub as any).preferredRenewalDay as number | undefined
        const start = cycleStartDate ? new Date(cycleStartDate) : new Date()
        if (isNaN(start.getTime())) {
          throw new Error('cycleStartDate inválido')
        }
        let end: Date
        if (preferredDay) {
          const base = new Date(start.getTime() + (plan as any).cycleInDays * 24 * 60 * 60 * 1000)
          const nextPref = nextOccurrenceOfDay(base, preferredDay)
          const dayBefore = new Date(nextPref)
          dayBefore.setDate(dayBefore.getDate() - 1)
          end = getBrazilEndOfDay(dayBefore)
        } else {
          end = new Date(start.getTime() + (plan as any).cycleInDays * 24 * 60 * 60 * 1000)
        }
        upd = await ((tx as any).clientSubscription).update({
          where: { id: sub.id },
          data: { paymentStatus: 'PAID', startDate: start, endDate: end } as any
        })
      } else {
        upd = await ((tx as any).clientSubscription).update({
          where: { id: sub.id },
          data: { paymentStatus: 'PAID' } as any
        })
      }

      await ((tx as any).financialRecord).create({
        data: ({
          tenantId: plan.tenantId,
          type: 'INCOME',
          amount,
          description: `${isFirst ? 'Venda de assinatura' : 'Renovação de assinatura'}: ${plan.name} para ${client.name}`,
          category: 'Assinaturas',
          recordSource: recordSource,
          reference,
          paymentMethod: paymentMethod ?? null,
          date: parsedPaymentDate,
          endUserId: client.id
        } as any)
      })

      return upd
    })

  return NextResponse.json({ clientSubscription: updated, message: 'Pagamento confirmado' })
  } catch (error: any) {
    console.error('Erro em confirm-payment (assinatura):', error)
    const status = error?.status || (error?.message?.includes('Token') ? 401 : 500)
    return NextResponse.json({ message: error?.message || 'Erro interno' }, { status })
  }
}
