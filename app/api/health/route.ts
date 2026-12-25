import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  try {
    // Verificar conexão com o banco de dados
    await prisma.$queryRaw`SELECT 1`
    
    // Verificar se o sistema está funcionando
    const timestamp = new Date().toISOString()
    
    return NextResponse.json({
      status: 'healthy',
      timestamp,
      database: 'connected',
      version: process.env.npm_package_version || '1.0.0',
    })
    
  } catch (error) {
    console.error('Health check failed')
    
    return NextResponse.json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      database: 'disconnected'
    }, { status: 503 })
  }
}
