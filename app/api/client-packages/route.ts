import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { randomUUID } from 'crypto'
import type { Prisma } from '@prisma/client'
import { verifyToken } from '@/lib/auth'

function clampPreferredDay(day?: any): number | undefined {
  const n = Number(day)
  if (!Number.isFinite(n)) return undefined
  if (n < 1 || n > 31) return undefined
  return Math.floor(n)
}


// POST /api/client-packages - vender um pacote para um cliente
// body: { clientId, packageId, expiresAt?, overridePrice?, preferredRenewalDay?: number, allowImmediateUse?: boolean, paymentMethod?: import('@prisma/client').PaymentMethod, paymentDate?: string }
export async function POST(request: NextRequest) {
  try {
    const user = verifyToken(request)
    if (user.role !== 'OWNER') {
      return NextResponse.json({ message: 'Apenas o dono pode vender pacotes' }, { status: 403 })
    }

    // Regime de caixa: inclusão simples (sem forma/data de pagamento, sem definir ciclo/validade agora)
    const { clientId, packageId, preferredRenewalDay: prefDayRaw } = await request.json()
    if (!clientId || !packageId) {
      return NextResponse.json({ message: 'clientId e packageId são obrigatórios' }, { status: 400 })
    }

    // Carrega o pacote com os serviços e valida tenant
    const pkg = await prisma.servicePackage.findFirst({
      where: { id: packageId, tenantId: user.tenantId, isActive: true },
      include: { services: true }
    })
    if (!pkg) return NextResponse.json({ message: 'Pacote não encontrado' }, { status: 404 })

    // Confere o cliente pertence ao tenant
    const client = await prisma.endUser.findFirst({ where: { id: clientId, tenantId: user.tenantId } })
    if (!client) return NextResponse.json({ message: 'Cliente não encontrado' }, { status: 404 })

    let preferredRenewalDay = clampPreferredDay(prefDayRaw)

    // Fallback: se não enviado, recuperar do último pacote deste cliente para o mesmo packageId
    if (preferredRenewalDay == null) {
      try {
        const last = await prisma.clientPackage.findFirst({
          where: { clientId, packageId },
          orderBy: { purchasedAt: 'desc' },
          select: { preferredRenewalDay: true } as any
        }) as any
        if (last?.preferredRenewalDay != null) preferredRenewalDay = last.preferredRenewalDay
      } catch {
        // fallback via SQL bruto, se necessário
        const rows = await prisma.$queryRaw<Array<{ preferredRenewalDay: number | null }>>`
          SELECT preferredRenewalDay FROM client_packages
          WHERE clientId = ${clientId} AND packageId = ${packageId}
          ORDER BY purchasedAt DESC
          LIMIT 1
        `
        if (rows.length && rows[0]?.preferredRenewalDay != null) preferredRenewalDay = rows[0].preferredRenewalDay as any
      }
    }

    // Snapshot do tipo de cobrança do pacote
    const billingType = (pkg as any)?.billingType || 'PREPAID'

    const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const cp = await tx.clientPackage.create({
        data: ({
          clientId,
          packageId,
          preferredRenewalDay: preferredRenewalDay,
          // Snapshot do tipo de cobrança do plano
          billingType,
          // Regime de caixa: marcar como pendente até confirmação do pagamento
          paymentStatus: 'PENDING',
          // Créditos unificados por pacote
          creditsTotal: Number.isFinite(Number((pkg as any).defaultCredits)) ? Math.max(parseInt(String((pkg as any).defaultCredits), 10) || 1, 1) : 1,
          usedCredits: 0
        } as any)
      })

      // Snapshot dos serviços permitidos para este ClientPackage
      if (Array.isArray(pkg.services) && pkg.services.length > 0) {
        const values = pkg.services.map((s: any) => {
          const id = randomUUID().replace(/-/g, '')
          return `('${id}', '${cp.id}', '${s.serviceId}')`
        }).join(',')
        // Inserir com id explícito para não violar PK sem default
        await tx.$executeRawUnsafe(`INSERT INTO client_package_allowed_services (id, clientPackageId, serviceId) VALUES ${values}`)
      }

      // Regime de caixa: NÃO criar FinancialRecord neste momento (somente na confirmação de pagamento)

      return cp
    })

    return NextResponse.json({ clientPackage: result, message: 'Pacote vendido com sucesso' })
  } catch (error: any) {
    console.error('Erro ao vender pacote:', error)
    const status = error?.status || (error?.message?.includes('Token') ? 401 : 500)
    return NextResponse.json({ message: error?.message || 'Erro interno' }, { status })
  }
}

// GET /api/client-packages?clientId=&page=&pageSize= - listar pacotes de um cliente (ativos e expirados) com paginação
export async function GET(request: NextRequest) {
  try {
    const user = verifyToken(request)
    const { searchParams } = new URL(request.url)
    const clientId = searchParams.get('clientId')
    if (!clientId) return NextResponse.json({ message: 'clientId é obrigatório' }, { status: 400 })

    // Confirma que pertence ao tenant
    const client = await prisma.endUser.findFirst({ where: { id: clientId, tenantId: user.tenantId } })
    if (!client) return NextResponse.json({ message: 'Cliente não encontrado' }, { status: 404 })

    const page = Math.max(parseInt(searchParams.get('page') || '1', 10), 1)
    const pageSize = Math.max(Math.min(parseInt(searchParams.get('pageSize') || '10', 10), 100), 1)

    const [total, items] = await Promise.all([
      prisma.clientPackage.count({ where: { clientId } }),
      prisma.clientPackage.findMany({
        where: { clientId },
        orderBy: { purchasedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { package: true, credits: { include: { service: { select: { id: true, name: true } } } } }
      })
    ])

    const hasNext = page * pageSize < total
    return NextResponse.json({ items, meta: { total, page, pageSize, hasNext } })
  } catch (error: any) {
    console.error('Erro ao listar pacotes do cliente:', error)
    const status = error?.status || (error?.message?.includes('Token') ? 401 : 500)
    return NextResponse.json({ message: error?.message || 'Erro interno' }, { status })
  }
}

// PUT /api/client-packages - desativar/estornar um pacote do cliente
// body: { id, action: 'deactivate', refundAmount? }
export async function PUT(request: NextRequest) {
  try {
    const user = verifyToken(request)
    if (user.role !== 'OWNER') {
      return NextResponse.json({ message: 'Apenas o dono pode alterar pacotes' }, { status: 403 })
    }

    const { id, action, refundAmount } = await request.json()
    if (!id || !action) {
      return NextResponse.json({ message: 'id e action são obrigatórios' }, { status: 400 })
    }

    const cp = await prisma.clientPackage.findFirst({
      where: { id },
      include: { client: true, package: true }
    })
    if (!cp) return NextResponse.json({ message: 'Pacote do cliente não encontrado' }, { status: 404 })

    // Segurança multi-tenant: garantir que pertence ao tenant
    const client = await prisma.endUser.findFirst({ where: { id: cp.clientId, tenantId: user.tenantId } })
    if (!client) return NextResponse.json({ message: 'Pacote não pertence ao seu estabelecimento' }, { status: 403 })

    if (action !== 'deactivate') {
      return NextResponse.json({ message: 'Ação não suportada' }, { status: 400 })
    }

    const now = new Date()
    const updated = await prisma.$transaction(async (tx) => {
      const upd = await tx.clientPackage.update({
        where: { id: cp.id },
        data: { expiresAt: now }
      })

      const refundValue = refundAmount != null ? Number(refundAmount) : 0
      if (Number.isFinite(refundValue) && refundValue > 0) {
        await tx.financialRecord.create({
          data: {
            tenantId: user.tenantId,
            type: 'EXPENSE',
            amount: refundValue,
            description: `Estorno de pacote: ${cp.package?.name || 'Pacote'} para ${client.name}`,
            category: 'Estornos de Pacotes',
            reference: `clientPackage:${cp.id}:refund`
          }
        })
      }

      return upd
    })

    return NextResponse.json({ clientPackage: updated, message: 'Pacote desativado com sucesso' })
  } catch (error: any) {
    console.error('Erro ao alterar pacote do cliente:', error)
    const status = error?.status || (error?.message?.includes('Token') ? 401 : 500)
    return NextResponse.json({ message: error?.message || 'Erro interno' }, { status })
  }
}
