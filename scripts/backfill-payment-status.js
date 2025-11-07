/**
 * Backfill de paymentStatus e FinancialRecords para pacotes e assinaturas pré-existentes
 *
 * Objetivo:
 *  - Marcar registros antigos (antes da migração de regime de caixa) como PAID onde fizer sentido
 *  - Criar um FinancialRecord de "venda" para cada contrato que ainda não possui registro
 *
 * Critérios adotados (simplificados):
 *  - ClientSubscription: se endDate >= hoje => marcar PAID (assumir ativo) e criar registro se não existir
 *  - ClientPackage: se (creditsTotal - usedCredits) > 0 OU expiresAt futuro OU ciclo atual futuro => marcar PAID e criar registro se não existir
 *  - Não cria registros de renovação retroativos (apenas 1 registro de venda inicial por contrato)
 *  - Não mexe em registros já PAID / OVERDUE
 *
 * Segurança:
 *  - Executa em modo dry-run por padrão. Para aplicar, defina APPLY=1
 *  - Para evitar execução acidental, exija BACKFILL_CONFIRM=YES quando APPLY=1
 *
 * Uso:
 *  - node scripts/backfill-payment-status.js            (dry-run)
 *  - BACKFILL_CONFIRM=YES APPLY=1 node scripts/backfill-payment-status.js
 *
 * Ajuste manual pós-backfill:
 *  - Se houver contratos que não foram realmente pagos, altere manualmente para PENDING ou OVERDUE via endpoints de confirmação/cancelamento.
 */

const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function main() {
  const args = new Set(process.argv.slice(2))
  const APPLY = process.env.APPLY === '1' || args.has('--apply')
  const CONFIRM = process.env.BACKFILL_CONFIRM === 'YES' || args.has('--confirm')
  const today = new Date()

  console.log('\n🔧 Backfill paymentStatus (dry-run? ' + (!APPLY) + ')')
  if (!APPLY) {
    console.log('ℹ️  Dica: você pode executar com flags cross‑platform:')
    console.log('   node scripts/backfill-payment-status.js --apply --confirm')
  }

  // Map para evitar criação duplicada
  const existingFRRefs = new Set()
  const frExisting = await prisma.financialRecord.findMany({
    where: {
      recordSource: { in: ['PACKAGE_SALE_INCOME', 'SUBSCRIPTION_SALE_INCOME'] }
    },
    select: { reference: true }
  })
  frExisting.forEach(r => { if (r.reference) existingFRRefs.add(r.reference) })

  // ===========================
  // Assinaturas
  // ===========================
  const subs = await prisma.clientSubscription.findMany({
    where: { paymentStatus: 'PENDING' },
    include: { plan: true, client: true }
  })

  const subActions = []
  for (const s of subs) {
    const active = s.endDate >= today
    if (!active) continue // ignora assinaturas já expiradas
    const ref = `clientSubscription:${s.id}`
    const willCreateFR = !existingFRRefs.has(ref)
    subActions.push({ id: s.id, ref, createFR: willCreateFR, amount: Number(s.plan.price), clientId: s.clientId, planId: s.planId })
  }

  // ===========================
  // Pacotes
  // ===========================
  const pkgs = await prisma.clientPackage.findMany({
    where: { paymentStatus: 'PENDING' },
    include: { package: true, client: true }
  })

  const pkgActions = []
  function nextMonthPreferredDay(base, day) {
    const d = new Date(base)
    let year = d.getFullYear()
    let month = d.getMonth() + 1
    if (month > 11) { month = 0; year += 1 }
    const lastDay = new Date(year, month + 1, 0).getDate()
    const clamped = Math.min(Math.max(1, Math.floor(day || 1)), lastDay)
    return new Date(year, month, clamped, 23, 59, 59, 999)
  }

  for (const p of pkgs) {
    const remaining = (Number(p.creditsTotal) || 0) - (Number(p.usedCredits) || 0)
    const future = (p.expiresAt && p.expiresAt >= today) || (!p.expiresAt) // sem expiresAt conta como ainda válido
    const cycleOk = (!p.currentCycleEndDate) || p.currentCycleEndDate >= today
    const isRecurring = String(p.billingType || 'PREPAID') === 'RECURRING'
    const needsCycleInit = isRecurring && (!p.currentCycleStartDate || !p.currentCycleEndDate)
    let cycleStart = p.currentCycleStartDate || p.purchasedAt
    let cycleEnd = p.currentCycleEndDate || (p.preferredRenewalDay
      ? nextMonthPreferredDay(cycleStart, p.preferredRenewalDay)
      : new Date((cycleStart?.getTime() || Date.now()) + ((Number(p.creditCycleInDays) || 30) * 24 * 60 * 60 * 1000)))

    if (remaining > 0 || future || cycleOk) {
      const ref = `clientPackage:${p.id}`
      const willCreateFR = !existingFRRefs.has(ref)
      pkgActions.push({ id: p.id, ref, createFR: willCreateFR, amount: Number(p.package.totalPrice), clientId: p.clientId, packageId: p.packageId, needsCycleInit, cycleStart, cycleEnd })
    }
  }

  console.log(`🧾 Assinaturas pendentes elegíveis: ${subActions.length}`)
  console.log(`🧾 Pacotes pendentes elegíveis: ${pkgActions.length}`)

  if (!APPLY) {
    console.log('\n=== DRY RUN ===')
    console.table(subActions.slice(0, 10))
    console.table(pkgActions.slice(0, 10))
    console.log('Total previsto para registros de venda (assinaturas): R$', subActions.reduce((s, a) => s + a.amount, 0).toFixed(2))
    console.log('Total previsto para registros de venda (pacotes): R$', pkgActions.reduce((s, a) => s + a.amount, 0).toFixed(2))
    console.log('Defina APPLY=1 BACKFILL_CONFIRM=YES para aplicar.')
    return
  }

  if (!CONFIRM) {
    console.error('⚠️ Confirmação obrigatória para aplicar. Use BACKFILL_CONFIRM=YES ou a flag --confirm')
    process.exit(1)
  }

  // Transação para aplicar mudanças
  await prisma.$transaction(async (tx) => {
    // Assinaturas
    for (const a of subActions) {
      await tx.clientSubscription.update({ where: { id: a.id }, data: { paymentStatus: 'PAID' } })
      if (a.createFR) {
        await tx.financialRecord.create({
          data: {
            tenantId: (await tx.clientSubscription.findUnique({ where: { id: a.id }, select: { client: { select: { tenantId: true } } } })).client.tenantId,
            type: 'INCOME',
            amount: a.amount,
            description: 'Backfill venda assinatura',
            recordSource: 'SUBSCRIPTION_SALE_INCOME',
            reference: a.ref,
            endUserId: a.clientId,
            paymentMethod: 'PREPAID'
          }
        })
      }
    }
    // Pacotes
    for (const a of pkgActions) {
      const data = { paymentStatus: 'PAID' }
      if (a.needsCycleInit) {
        data.currentCycleStartDate = a.cycleStart
        data.currentCycleEndDate = a.cycleEnd
      }
      await tx.clientPackage.update({ where: { id: a.id }, data })
      if (a.createFR) {
        await tx.financialRecord.create({
          data: {
            tenantId: (await tx.clientPackage.findUnique({ where: { id: a.id }, select: { client: { select: { tenantId: true } } } })).client.tenantId,
            type: 'INCOME',
            amount: a.amount,
            description: 'Backfill venda pacote',
            recordSource: 'PACKAGE_SALE_INCOME',
            reference: a.ref,
            endUserId: a.clientId,
            paymentMethod: 'PREPAID'
          }
        })
      }
    }
  })

  console.log('✅ Backfill aplicado com sucesso.')
}

main().catch(e => {
  console.error(e)
}).finally(async () => {
  await prisma.$disconnect()
})
