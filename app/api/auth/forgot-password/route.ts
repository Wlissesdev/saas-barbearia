import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { sendPasswordResetEmail } from '@/lib/email'
import crypto from 'crypto'

export async function POST(request: NextRequest) {
  try {
    const { email } = await request.json()

    // Validação básica
    if (!email || typeof email !== 'string') {
      return NextResponse.json(
        { error: 'Email é obrigatório' },
        { status: 400 }
      )
    }

    // Normalizar email
    const normalizedEmail = email.toLowerCase().trim()


    // Buscar tenant pelo email
    const tenant = await prisma.tenant.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        name: true,
        email: true,
        isActive: true
      }
    })

    // Nova regra: informar explicitamente quando o email não existe ou está inativo
    if (!tenant) {
      return NextResponse.json({ message: 'Se a conta estiver cadastrada, enviaremos instruções de redefinição.' })
    }

    if (!tenant.isActive) {
      return NextResponse.json({ message: 'Se a conta estiver cadastrada, enviaremos instruções de redefinição.' })
    }

    // Gerar token seguro
    const resetToken = crypto.randomBytes(32).toString('hex')
    const resetExpires = new Date()
    resetExpires.setHours(resetExpires.getHours() + 1) // 1 hora de validade


    // Salvar token no banco de dados
    await prisma.$executeRaw`
      UPDATE tenants 
      SET 
        passwordResetToken = ${resetToken},
        passwordResetExpires = ${resetExpires},
        updatedAt = ${new Date()}
      WHERE id = ${tenant.id}
    `

    // Enviar email de redefinição
    const emailSent = await sendPasswordResetEmail(
      tenant.name,
      tenant.email,
      resetToken
    )

    if (!emailSent) {
      console.error(`❌ Falha ao enviar email para: ${normalizedEmail}`)
      // Limpar token se o email falhar
      await prisma.$executeRaw`
        UPDATE tenants 
        SET 
          passwordResetToken = NULL,
          passwordResetExpires = NULL
        WHERE id = ${tenant.id}
      `
      
      return NextResponse.json(
        { error: 'Erro interno. Tente novamente mais tarde.' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      message: 'Se a conta estiver cadastrada, enviaremos instruções de redefinição.'
    })

  } catch (error) {
    console.error('❌ Erro ao processar solicitação de redefinição:', error)
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    )
  }
}
