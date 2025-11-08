import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveCoverageForServices, buildCoverageToken, decideCoverage } from "@/lib/coverage-logic"

export async function POST(request: NextRequest) {
  try {
    const { appointmentId } = await request.json()
    if (!appointmentId) {
      return NextResponse.json({ error: 'appointmentId é obrigatório' }, { status: 400 })
    }

    const existingAppointment = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { services: { select: { id: true } }, endUser: { select: { id: true } } }
    })
    if (!existingAppointment) {
      return NextResponse.json({ error: 'Agendamento não encontrado' }, { status: 404 })
    }
    const clientId = existingAppointment.endUser?.id
    const tenantId = (existingAppointment as any).tenantId
    const serviceIdsSelected = existingAppointment.services.map(s => s.id)
    if (!clientId || !tenantId || serviceIdsSelected.length === 0) {
      return NextResponse.json({ covered: false })
    }

    // Utiliza lógica compartilhada que já aplica paymentStatus='PAID' e valida ciclo/validade
    const resolution = await resolveCoverageForServices(prisma, { tenantId, clientId, serviceIds: serviceIdsSelected })
    let hasActiveSubscriptionCoveringAll = resolution.coveredBy === 'subscription'
    let hasEligiblePackageCombo = resolution.coveredBy === 'package'
    let packageCreditsRemaining: number | undefined
    if (hasEligiblePackageCombo && resolution.clientPackageId) {
      // Buscar saldo restante para feedback
      const pkg = await prisma.clientPackage.findUnique({ where: { id: resolution.clientPackageId }, select: { creditsTotal: true, usedCredits: true } })
      if (pkg) packageCreditsRemaining = (Number(pkg.creditsTotal || 0) - Number(pkg.usedCredits || 0))
    }
    const decision = decideCoverage({ hasActiveSubscriptionCoveringAll, hasEligiblePackageCombo, packageCreditsRemaining })
    return NextResponse.json({ ...decision, coverageToken: buildCoverageToken(resolution) })
  } catch (error) {
    console.error('Erro na cobertura:', error)
    return NextResponse.json({ covered: false })
  }
}
