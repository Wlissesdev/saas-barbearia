import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { verifyToken } from '@/lib/auth'

// POST /api/client-packages/[id]/cancel
// body: { refund?: boolean, amountOverride?: number }
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = verifyToken(request)
    if (user.role !== 'OWNER') {
      return NextResponse.json({ message: 'Apenas o dono pode cancelar pacotes' }, { status: 403 })
    }
    const id = params?.id
    if (!id) return NextResponse.json({ message: 'ID do pacote é obrigatório' }, { status: 400 })

    const { refund, amountOverride } = await request.json().catch(() => ({ refund: false }))

    const cp = await prisma.clientPackage.findUnique({ where: { id }, include: { client: true, package: true } })
    if (!cp) return NextResponse.json({ message: 'Pacote não encontrado' }, { status: 404 })

    // Segurança multi-tenant
    const client = await prisma.endUser.findFirst({ where: { id: cp.clientId, tenantId: user.tenantId } })
    if (!client) return NextResponse.json({ message: 'Pacote não pertence ao seu estabelecimento' }, { status: 403 })

    const updated = await prisma.$transaction(async (tx) => {
      // status é um campo novo; usar cast para manter compatibilidade de tipos
      const upd = await (tx.clientPackage as any).update({ where: { id: cp.id }, data: { status: 'CANCELED' } as any })

      if (refund) {
        // Buscar a venda original deste pacote (ou última renovação)
        const original = await tx.financialRecord.findFirst({
          where: {
            tenantId: user.tenantId,
            type: 'INCOME',
            OR: [
              { reference: `clientPackage:${cp.id}` },
              { reference: { startsWith: `clientPackage:${cp.id}:renewal` } }
            ]
          },
          orderBy: { date: 'desc' }
        })

        const originalAmount = Number(amountOverride ?? (original?.amount ?? 0))
        if (!isNaN(originalAmount) && originalAmount !== 0) {
          await (tx.financialRecord as any).create({
            data: {
              tenantId: user.tenantId,
              type: 'INCOME', // manter em INCOME com valor negativo para refletir no dashboard
              amount: Number((-Math.abs(originalAmount)).toFixed(2)),
              description: `Estorno referente ao cancelamento do Pacote ${(cp as any).package?.name || ''} do cliente ${client.name}`,
              category: 'Estornos de Pacotes',
              reference: `clientPackage:${cp.id}:refund`,
              recordSource: 'PACKAGE_REFUND',
              endUserId: client.id
            } as any
          })
        }
      }

      return upd
    })

    return NextResponse.json({ clientPackage: updated, message: 'Pacote cancelado com sucesso' })
  } catch (error: any) {
    console.error('Erro ao cancelar pacote:', error)
    const status = error?.status || (error?.message?.includes('Token') ? 401 : 500)
    return NextResponse.json({ message: error?.message || 'Erro interno' }, { status })
  }
}
