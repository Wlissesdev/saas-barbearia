import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { sendEmail } from '@/lib/email'
import { welcomeTrialEmail } from '@/utils/emailTemplates'
import { getJwtSecret } from '@/lib/auth'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 100) : ''
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    const businessName = typeof body?.businessName === 'string' ? body.businessName.trim().slice(0, 120) : undefined
    const phone = typeof body?.phone === 'string' ? body.phone.trim().slice(0, 30) : undefined

    if (name.length < 2 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || email.length > 254 || !password || Buffer.byteLength(password, 'utf8') > 72) {
      return NextResponse.json(
        { message: 'Nome, email e senha são obrigatórios' },
        { status: 400 }
      )
    }

    // Verificar se tenant já existe
    const existingTenant = await prisma.tenant.findUnique({
      where: { email }
    })

    if (existingTenant) {
      return NextResponse.json(
        { message: 'Usuário já existe com este email' },
        { status: 409 }
      )
    }

    // Hash da senha
    const hashedPassword = await bcrypt.hash(password, 12)

    // Calcular data de término do TRIAL (15 dias a partir de agora)
    const trialEnd = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000)

    // Criar tenant (dono da barbearia) em modo de teste
    const tenant = await prisma.tenant.create({
      data: {
        name,
        email,
        password: hashedPassword,
        businessName,
        phone,
        role: 'OWNER',
        // Plano e status do trial
        businessPlan: 'TRIAL',
        subscriptionStatus: 'TRIAL',
        subscriptionEnd: trialEnd,
        // Ativo durante o período de teste
        isActive: true
      }
    })

    // Disparar e-mail de boas-vindas e onboarding (agradecimento + próximos passos)
    try {
      const html = welcomeTrialEmail({ tenantName: tenant.name })
      await sendEmail({
        to: tenant.email,
        subject: `🎉 Bem-vindo ao TymerBook, ${tenant.name}!`,
        html
      })
      console.log(`✅ E-mail de boas-vindas (onboarding) enviado para ${tenant.email}`)
    } catch (emailError) {
      console.error('⚠️ Falha ao enviar e-mail de boas-vindas (onboarding), mas o registro foi criado:', emailError)
      // Não retornar erro: o usuário já foi criado com sucesso
    }

    // Gerar JWT token enriquecido (inclui status da assinatura)
    const token = jwt.sign(
      { 
        userId: tenant.id, 
        tenantId: tenant.id,
        email: tenant.email,
        role: tenant.role,
        isActive: tenant.isActive,
        businessPlan: tenant.businessPlan,
        subscriptionEnd: tenant.subscriptionEnd ? tenant.subscriptionEnd.toISOString() : null,
        subscriptionStatus: 'TRIAL'
      },
      getJwtSecret(),
      { expiresIn: '7d' }
    )

    const userResponse = {
      id: tenant.id,
      name: tenant.name,
      email: tenant.email,
      businessName: tenant.businessName,
      phone: tenant.phone,
      role: tenant.role,
      tenantId: tenant.id,
      isActive: tenant.isActive,
      businessPlan: tenant.businessPlan,
      subscriptionEnd: tenant.subscriptionEnd,
      subscriptionStatus: 'TRIAL'
    }

    // A senha original nunca deve ser enviada por e-mail.
    const response = NextResponse.json({
      user: userResponse,
      token,
      message: 'Conta criada com sucesso'
    })
    response.cookies.set('auth_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    })
    return response
  } catch (error) {
    console.error('Erro no registro:', error instanceof Error ? error.name : 'unknown')
    return NextResponse.json(
      { message: 'Erro interno do servidor' },
      { status: 500 }
    )
  }
}
