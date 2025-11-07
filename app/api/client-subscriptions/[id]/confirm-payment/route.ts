import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { verifyToken } from '@/lib/auth'

// POST /api/client-subscriptions/[id]/confirm-payment
// body: { paymentMethod?: import('@prisma/client').PaymentMethod, paymentDate?: string, amountOverride?: number }
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = verifyToken(request)
    if (user.role !== 'OWNER') {
      return NextResponse.json({ message: 'Apenas o dono pode confirmar pagamento' }, { status: 403 })
    }

    const id = params?.id
    if (!id) return NextResponse.json({ message: 'ID da assinatura é obrigatório' }, { status: 400 })

    const { paymentMethod, paymentDate, amountOverride } = await request.json().catch(() => ({}))

    const sub = await prisma.clientSubscription.findUnique({ where: { id }, include: { plan: true, client: true } })
    if (!sub) return NextResponse.json({ message: 'Assinatura não encontrada' }, { status: 404 })

    // Multi-tenant (via plano)
    const plan = sub.plan
    if (!plan || plan.tenantId !== (verifyToken(request).tenantId)) {
      return NextResponse.json({ message: 'Assinatura não pertence ao seu estabelecimento' }, { status: 403 })
    }

    const client = sub.client!
    const amount = amountOverride != null ? Number(amountOverride) : Number((plan as any).price ?? 0)

    const existing = await prisma.financialRecord.findFirst({
      where: { tenantId: plan.tenantId, reference: { startsWith: `clientSubscription:${sub.id}` }, type: 'INCOME' },
      orderBy: { date: 'asc' }
    })
    const isFirst = !existing
    const recordSource = isFirst ? 'SUBSCRIPTION_SALE_INCOME' : 'SUBSCRIPTION_RENEWAL_INCOME'
    const reference = isFirst ? `clientSubscription:${sub.id}` : `clientSubscription:${sub.id}:renewal`

    const updated = await prisma.$transaction(async (tx) => {
      const upd = await (tx.clientSubscription as any).update({
        where: { id: sub.id },
        data: { paymentStatus: 'PAID' } as any
      })

      await tx.financialRecord.create({
        data: {
          tenantId: plan.tenantId,
          type: 'INCOME',
          amount,
          description: `${isFirst ? 'Venda de assinatura' : 'Renovação de assinatura'}: ${plan.name} para ${client.name}`,
          category: 'Assinaturas',
          recordSource,
          reference,
          paymentMethod: paymentMethod ?? null,
          date: paymentDate ? new Date(paymentDate) : undefined,
          endUserId: client.id
        }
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
