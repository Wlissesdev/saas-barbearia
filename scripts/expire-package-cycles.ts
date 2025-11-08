/*
  Cron job: expirar ciclos de pacotes e aguardar renovação
  - Executar 1x por dia (via cron do servidor ou PM2)
  - Regra ATUALIZADA: para ClientPackage recorrente (billingType='RECURRING') com paymentStatus='PAID' cujo currentCycleEndDate < agora
    * Não zera créditos aqui (não cumulativos já foram consumidos no ciclo).
    * Apenas marcar paymentStatus='PENDING' para exigir confirmação do mês seguinte.
*/

import { prisma } from '@/lib/prisma'

async function main() {
  const now = new Date()
  const packages = await (prisma.clientPackage as any).findMany({
    where: {
      billingType: 'RECURRING',
      paymentStatus: 'PAID',
      currentCycleEndDate: { lt: now }
    } as any,
    select: { id: true }
  })

  console.log(`[expire-package-cycles] Encontrados ${packages.length} pacotes com ciclo encerrado.`)

  for (const p of packages) {
    try {
      await prisma.$transaction(async (tx) => {
        // Apenas marca como pendente de novo pagamento mensal (regime de caixa)
        await (tx.clientPackage as any).update({ where: { id: p.id }, data: { paymentStatus: 'PENDING' } as any })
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
