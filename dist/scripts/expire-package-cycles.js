// Compiled-like JS version of scripts/expire-package-cycles.ts
// Run daily via cron/PM2: `node dist/scripts/expire-package-cycles.js`

const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function main() {
  const now = new Date()
  const packages = await prisma.clientPackage.findMany({
    where: {
      status: 'ACTIVE',
      currentCycleEndDate: { lt: now }
    },
    select: { id: true }
  })

  console.log(`[expire-package-cycles] Encontrados ${packages.length} pacotes com ciclo encerrado.`)

  for (const p of packages) {
    try {
      await prisma.$transaction(async (tx) => {
        // Não zerar créditos no cron. Apenas bloquear uso até o pagamento do mês.
        await tx.clientPackage.update({ where: { id: p.id }, data: { status: 'PENDING_PAYMENT' } })
      })
      console.log(`[expire-package-cycles] Pacote ${p.id}: status=PENDING_PAYMENT (uso bloqueado até pagamento)`) 
    } catch (e) {
      console.error(`[expire-package-cycles] Falha ao processar pacote ${p.id}`, e)
    }
  }
}

main()
  .then(() => { console.log('[expire-package-cycles] Finalizado'); process.exit(0) })
  .catch((e) => { console.error(e); process.exit(1) })
