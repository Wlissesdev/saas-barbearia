/*
  Cron job: expirar ciclos de pacotes e aguardar renovação
  - Executar 1x por dia (via cron do servidor ou PM2)
  - Regra: para ClientPackage com status 'ACTIVE' e currentCycleEndDate < agora
    * Zerar usedCredits de todos os ClientPackageCredit vinculados
    * Atualizar status para 'PENDING_PAYMENT'
*/

import { prisma } from '@/lib/prisma'

async function main() {
  const now = new Date()
  const packages = await (prisma.clientPackage as any).findMany({
    where: {
      status: 'ACTIVE',
      currentCycleEndDate: { lt: now }
    } as any,
    select: { id: true }
  })

  console.log(`[expire-package-cycles] Encontrados ${packages.length} pacotes com ciclo encerrado.`)

  for (const p of packages) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.clientPackageCredit.updateMany({ where: { clientPackageId: p.id }, data: { usedCredits: 0 } })
        await (tx.clientPackage as any).update({ where: { id: p.id }, data: { status: 'PENDING_PAYMENT' } as any })
      })
      console.log(`[expire-package-cycles] Pacote ${p.id}: créditos zerados e status=PENDING_PAYMENT`)
    } catch (e) {
      console.error(`[expire-package-cycles] Falha ao processar pacote ${p.id}`, e)
    }
  }
}

main()
  .then(() => { console.log('[expire-package-cycles] Finalizado'); process.exit(0) })
  .catch((e) => { console.error(e); process.exit(1) })
