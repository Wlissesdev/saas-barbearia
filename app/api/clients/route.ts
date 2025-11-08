import { prisma } from '@/lib/prisma'
import { parseBirthDate, getBrazilNow } from '@/lib/timezone'
import { NextRequest, NextResponse } from 'next/server'
import { verifyToken } from '@/lib/auth'

// GET - Listar clientes (EndUsers) do tenant
export async function GET(request: NextRequest) {
  try {
    const user = verifyToken(request)
    const { searchParams } = new URL(request.url)
  const active = searchParams.get('active')
  const includeWalkIn = searchParams.get('includeWalkIn') === 'true'
  const search = (searchParams.get('search') || searchParams.get('q') || '').trim()
  const grouped = searchParams.get('grouped') === 'true'

    // Cláusula base multi-tenant
    const whereClause: any = {
      tenantId: user.tenantId,
      ...(active !== null && { isActive: active === 'true' })
    }

    // Filtro padrão: esconder walk-ins (clientes de balcão) se não solicitado
    if (!includeWalkIn) {
      whereClause.isWalkIn = false
    }

    // Busca por nome / telefone básica (caso exista parâmetro search)
    if (search) {
      // MySQL não suporta o argumento `mode` nos filtros de string do Prisma.
      // A sensibilidade de caixa depende da collation da coluna/tabela (ex: utf8mb4_general_ci é case-insensitive).
      whereClause.OR = [
        { name: { contains: search } },
        { phone: { contains: search } }
      ]
    }

    // MODO AGRUPADO: usado pelo modal de agendamento (busca inteligente)
    if (grouped && search) {
      const results = await prisma.endUser.findMany({
        where: {
          tenantId: user.tenantId,
          OR: [
            { name: { contains: search } },
            { phone: { contains: search } }
          ],
          ...(active !== null && { isActive: active === 'true' })
        },
        orderBy: { createdAt: 'desc' }
      }) as any[]

      const registeredClients = results.filter(r => r.isWalkIn === false)
      const walkInClients = results.filter(r => r.isWalkIn === true)
      return NextResponse.json({ registeredClients, walkInClients })
    }

    // Se for colaborador, filtrar clientes criados por ele OU que já tiveram atendimento com ele
  let clients
  const now = getBrazilNow()
    if (user.role === 'COLLABORATOR' && user.professionalId) {
      clients = await prisma.endUser.findMany({
        where: {
          ...whereClause,
          OR: [
            { appointments: { some: { professionalId: user.professionalId } } },
            { createdByProfessionalId: user.professionalId }
          ]
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          birthday: true,
          notes: true,
          isActive: true,
          // @ts-ignore campo existe no banco
          isWalkIn: true,
          createdAt: true,
          totalSpent: true,
          totalVisits: true,
          lastVisit: true,
          // Inclusões para status de fidelização
          // @ts-ignore relação existe no schema
          clientSubscriptions: ({
            where: ({
              // Regime de caixa: priorizar assinaturas realmente ativas/pagas
              paymentStatus: 'PAID',
              startDate: { lte: now as any },
              endDate: { gte: now as any }
            } as any),
            orderBy: { endDate: 'desc' },
            take: 1,
            select: ({
              id: true,
              endDate: true,
              // @ts-ignore campo no banco
              paymentStatus: true,
              planId: true,
            } as any)
          } as any),
          // @ts-ignore relação existe no schema
          clientPackages: ({
            where: ({
              paymentStatus: 'PAID',
              OR: [
                { expiresAt: null },
                { expiresAt: { gte: now as any } }
              ]
            } as any),
            orderBy: { expiresAt: 'desc' },
            take: 1,
            select: ({
              id: true,
              expiresAt: true,
              creditsTotal: true,
              usedCredits: true,
              // @ts-ignore campo no banco
              paymentStatus: true,
            } as any)
          } as any)
        }
      })
    } else {
      clients = await prisma.endUser.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          birthday: true,
          notes: true,
          isActive: true,
          // @ts-ignore campo existe no banco
          isWalkIn: true,
          createdAt: true,
          totalSpent: true,
          totalVisits: true,
          lastVisit: true,
          // Inclusões para status de fidelização
          // @ts-ignore relação existe no schema
          clientSubscriptions: ({
            where: ({
              paymentStatus: 'PAID',
              startDate: { lte: now as any },
              endDate: { gte: now as any }
            } as any),
            orderBy: { endDate: 'desc' },
            take: 1,
            select: ({
              id: true,
              endDate: true,
              // @ts-ignore campo no banco
              paymentStatus: true,
              planId: true,
            } as any)
          } as any),
          // @ts-ignore relação existe no schema
          clientPackages: ({
            where: ({
              paymentStatus: 'PAID',
              OR: [
                { expiresAt: null },
                { expiresAt: { gte: now as any } }
              ]
            } as any),
            orderBy: { expiresAt: 'desc' },
            take: 1,
            select: ({
              id: true,
              expiresAt: true,
              creditsTotal: true,
              usedCredits: true,
              // @ts-ignore campo no banco
              paymentStatus: true,
            } as any)
          } as any)
        }
      })
    }

    return NextResponse.json({ clients })
  } catch (error) {
    console.error('Erro ao buscar clientes:', error)
    return NextResponse.json(
      { message: error instanceof Error ? error.message : 'Erro interno do servidor' },
      { status: error instanceof Error && error.message.includes('Token') ? 401 : 500 }
    )
  }
}

// POST - Criar cliente (EndUser)
export async function POST(request: NextRequest) {
  try {
    const user = verifyToken(request)
    const { name, email, phone, birthday, notes, address, cpf } = await request.json()

    if (!name || !phone) {
      return NextResponse.json(
        { message: 'Nome e telefone são obrigatórios' },
        { status: 400 }
      )
    }

    // Verificar se já existe cliente com o mesmo telefone no tenant
    const existingClient = await prisma.endUser.findFirst({
      where: {
        tenantId: user.tenantId,
        phone
      }
    })

    if (existingClient) {
      return NextResponse.json(
        { message: 'Já existe um cliente com este telefone' },
        { status: 409 }
      )
    }

    const client = await prisma.endUser.create({
      data: {
        name,
        email,
        phone,
        birthday: birthday ? parseBirthDate(birthday) : null,
        notes,
        address,
        cpf,
        tenantId: user.tenantId, // Associar ao tenant
        isActive: true,
        // Visibilidade inicial: colaborador que criou
        createdByProfessionalId: user.role === 'COLLABORATOR' ? user.professionalId : null
      }
    })

    return NextResponse.json({ client, message: 'Cliente criado com sucesso' })
  } catch (error) {
    console.error('Erro ao criar cliente:', error)
    return NextResponse.json(
      { message: error instanceof Error ? error.message : 'Erro interno do servidor' },
      { status: error instanceof Error && error.message.includes('Token') ? 401 : 500 }
    )
  }
}

// PUT - Atualizar cliente (EndUser)
export async function PUT(request: NextRequest) {
  try {
    const user = verifyToken(request)
    const { id, name, email, phone, birthday, notes, isActive, address, cpf } = await request.json()

    if (!id) {
      return NextResponse.json(
        { message: 'ID do cliente é obrigatório' },
        { status: 400 }
      )
    }

    // Verificar se o cliente pertence ao tenant
    const existingClient = await prisma.endUser.findFirst({
      where: {
        id,
        tenantId: user.tenantId
      }
    })

    if (!existingClient) {
      return NextResponse.json(
        { message: 'Cliente não encontrado' },
        { status: 404 }
      )
    }

    const client = await prisma.endUser.update({
      where: { id },
      // Lógica de promoção de cliente de balcão:
      // Se cliente atual é walk-in e não tinha telefone (ou placeholder) e agora foi informado um telefone válido, converte para isWalkIn: false
      data: (() => {
        const phoneProvided = typeof phone === 'string' ? phone.trim() : ''
        const hadNoPhone = !existingClient.phone || existingClient.phone.trim() === '' || existingClient.phone === '---'
        const dataToUpdate: any = {
          name,
          email,
          phone,
          birthday: birthday ? parseBirthDate(birthday) : null,
          notes,
          isActive,
          address,
          cpf
        }
  if ((existingClient as any).isWalkIn && hadNoPhone && phoneProvided) {
          // Promover
          dataToUpdate.isWalkIn = false
        }
        return dataToUpdate
      })()
    })

    return NextResponse.json({ client, message: 'Cliente atualizado com sucesso' })
  } catch (error) {
    console.error('Erro ao atualizar cliente:', error)
    return NextResponse.json(
      { message: error instanceof Error ? error.message : 'Erro interno do servidor' },
      { status: error instanceof Error && error.message.includes('Token') ? 401 : 500 }
    )
  }
}

// DELETE - Remover cliente (EndUser)
export async function DELETE(request: NextRequest) {
  try {
    const user = verifyToken(request)
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')

    if (!id) {
      return NextResponse.json(
        { message: 'ID do cliente é obrigatório' },
        { status: 400 }
      )
    }

    // Verificar se o cliente pertence ao tenant
    const existingClient = await prisma.endUser.findFirst({
      where: {
        id,
        tenantId: user.tenantId
      }
    })

    if (!existingClient) {
      return NextResponse.json(
        { message: 'Cliente não encontrado' },
        { status: 404 }
      )
    }

    await prisma.endUser.delete({
      where: { id }
    })

    return NextResponse.json({ message: 'Cliente removido com sucesso' })
  } catch (error) {
    console.error('Erro ao remover cliente:', error)
    return NextResponse.json(
      { message: error instanceof Error ? error.message : 'Erro interno do servidor' },
      { status: error instanceof Error && error.message.includes('Token') ? 401 : 500 }
    )
  }
}
