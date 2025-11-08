// Compiled-like JS version of scripts/expire-package-cycles.ts
// Run daily via cron/PM2: `node dist/scripts/expire-package-cycles.js`

const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function main() {
  const now = new Date()
  const packages = await prisma.clientPackage.findMany({
    where: {
      billingType: 'RECURRING',
      paymentStatus: 'PAID',
      currentCycleEndDate: { lt: now }
    },
    select: { id: true }
  })

  console.log(`[expire-package-cycles] Encontrados ${packages.length} pacotes com ciclo encerrado.`)

  for (const p of packages) {
    try {
      await prisma.$transaction(async (tx) => {
        // Regime de caixa: apenas marcar como pendente de novo pagamento mensal; não zera créditos aqui.
        await tx.clientPackage.update({ where: { id: p.id }, data: { paymentStatus: 'PENDING' } })
      })
      console.log(`[expire-package-cycles] Pacote ${p.id}: paymentStatus=PENDING (aguarda confirmação mensal)`) 
    } catch (e) {
      console.error(`[expire-package-cycles] Falha ao processar pacote ${p.id}`, e)
    }
  }
}

main()
  .then(() => { console.log('[expire-package-cycles] Finalizado'); process.exit(0) })
  .catch((e) => { console.error(e); process.exit(1) })
