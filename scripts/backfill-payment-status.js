/**
 * Backfill de paymentStatus para pacotes e assinaturas pré‑existentes (SEM criar FinancialRecord)
 *
 * Objetivo:
 *  - Marcar registros antigos (antes da migração de regime de caixa) como PAID onde fizer sentido
 *  - NÃO criar FinancialRecord (evitar receita falsa). O registro de caixa deve vir apenas da confirmação de pagamento real.
 *
 * Critérios adotados (simplificados):
 *  - ClientSubscription: se startDate <= hoje E endDate >= hoje => marcar PAID (ativo no período)
 *  - ClientPackage: considerar ATIVO se: saldo de créditos > 0 E (expiresAt nulo ou futuro) E (ciclo atual nulo ou abrangendo hoje)
 *  - NÃO cria registros de renovação retroativos, nem FinancialRecords
 *  - Não mexe em registros já PAID / OVERDUE
 *
 * Segurança:
 *  - Executa em modo dry-run por padrão. Para aplicar, use --apply
 *  - Para evitar execução acidental, exija --confirm quando --apply for usado
 *
 * Uso:
 *  - node scripts/backfill-payment-status.js            (dry-run)
 *  - node scripts/backfill-payment-status.js --apply --confirm
 *
 * Ajuste manual pós-backfill:
 *  - Se houver contratos que não foram realmente pagos, deixe como PENDING. Para vencidos, avalie marcar OVERDUE por processo próprio.
 */

const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function main() {
  const args = new Set(process.argv.slice(2))
  const APPLY = args.has('--apply')
  const CONFIRM = args.has('--confirm')
  const today = new Date()

  console.log('\n🔧 Backfill paymentStatus (sem FinancialRecord) — dry-run? ' + (!APPLY))
  if (!APPLY) {
    console.log('ℹ️  Dica: você pode executar com flags cross‑platform:')
    console.log('   node scripts/backfill-payment-status.js --apply --confirm')
  }

  // Nenhum FinancialRecord será criado por este backfill.

  // ===========================
  // Assinaturas
  // ===========================
  const subs = await prisma.clientSubscription.findMany({
    where: { paymentStatus: 'PENDING' },
    include: { plan: true, client: true }
  })

  const subActions = []
  for (const s of subs) {
    // Ativa hoje se dentro da janela [startDate, endDate]
    const active = (s.startDate <= today) && (s.endDate >= today)
    if (!active) continue
    subActions.push({ id: s.id, clientId: s.clientId, planId: s.planId })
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
    const notExpired = (p.expiresAt == null) || (p.expiresAt > today)
    const cycleOk = (p.currentCycleEndDate == null) || (p.currentCycleEndDate >= today)
    const isRecurring = String(p.billingType || 'PREPAID') === 'RECURRING'
    const needsCycleInit = isRecurring && (!p.currentCycleStartDate || !p.currentCycleEndDate)
    let cycleStart = p.currentCycleStartDate || p.purchasedAt
    let cycleEnd = p.currentCycleEndDate || (p.preferredRenewalDay
      ? nextMonthPreferredDay(cycleStart, p.preferredRenewalDay)
      : new Date((cycleStart?.getTime() || Date.now()) + ((Number(p.creditCycleInDays) || 30) * 24 * 60 * 60 * 1000)))

    // ATIVO: saldo > 0, não expirado e ciclo válido (ou sem ciclo)
    const active = (remaining > 0) && notExpired && cycleOk
    if (!active) continue
    pkgActions.push({ id: p.id, clientId: p.clientId, packageId: p.packageId, needsCycleInit, cycleStart, cycleEnd })
  }

  console.log(`🧾 Assinaturas pendentes elegíveis: ${subActions.length}`)
  console.log(`🧾 Pacotes pendentes elegíveis: ${pkgActions.length}`)

  if (!APPLY) {
    console.log('\n=== DRY RUN ===')
    console.table(subActions.slice(0, 10).map(x => ({ id: x.id, clientId: x.clientId, planId: x.planId })))
    console.table(pkgActions.slice(0, 10).map(x => ({ id: x.id, clientId: x.clientId, needsCycleInit: x.needsCycleInit })))
    console.log('Para aplicar:')
    console.log('  node scripts/backfill-payment-status.js --apply --confirm')
    return
  }

  if (!CONFIRM) {
    console.error('⚠️ Confirmação obrigatória para aplicar. Use a flag --confirm')
    process.exit(1)
  }

  // Transação para aplicar mudanças
  await prisma.$transaction(async (tx) => {
    // Assinaturas
    for (const a of subActions) {
      await tx.clientSubscription.update({ where: { id: a.id }, data: { paymentStatus: 'PAID' } })
    }
    // Pacotes
    for (const a of pkgActions) {
      const data = { paymentStatus: 'PAID' }
      if (a.needsCycleInit) {
        data.currentCycleStartDate = a.cycleStart
        data.currentCycleEndDate = a.cycleEnd
      }
      await tx.clientPackage.update({ where: { id: a.id }, data })
    }
  })

  console.log('✅ Backfill aplicado com sucesso.')
}

main().catch(e => {
  console.error(e)
}).finally(async () => {
  await prisma.$disconnect()
})
