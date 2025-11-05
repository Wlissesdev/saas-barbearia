"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cleanupOrphanedInstances = cleanupOrphanedInstances;
const prisma_1 = require("../lib/prisma");
const EVOLUTION_API_URL = process.env.EVOLUTION_API_URL;
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY;
function cleanupOrphanedInstances() {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        console.log('[GARBAGE-COLLECTOR] 🧹 Iniciando limpeza diária de instâncias órfãs...');
        try {
            // Verificar configuração da Evolution API
            if (!EVOLUTION_API_URL || !EVOLUTION_API_KEY) {
                console.error('[GARBAGE-COLLECTOR] ❌ Configuração da Evolution API não encontrada');
                return;
            }
            console.log(`[GARBAGE-COLLECTOR] 🔗 Conectando com Evolution API: ${EVOLUTION_API_URL}`);
            // 1. Buscar instâncias válidas do banco de dados
            const tenantsWithInstance = yield prisma_1.prisma.tenant.findMany({
                where: {
                    whatsapp_instance_name: { not: null }
                },
                select: {
                    id: true,
                    businessName: true,
                    whatsapp_instance_name: true
                }
            });
            // Normalizamos os nomes (trim/lowercase) para comparação robusta
            const validInstances = new Set(tenantsWithInstance
                .filter(t => t.whatsapp_instance_name)
                .map(t => (t.whatsapp_instance_name || '').trim().toLowerCase()));
            console.log(`[GARBAGE-COLLECTOR] 📊 Encontradas ${validInstances.size} instâncias válidas no banco de dados:`);
            tenantsWithInstance.forEach(tenant => {
                console.log(`[GARBAGE-COLLECTOR]   - ${tenant.whatsapp_instance_name} (${tenant.businessName})`);
            });
            // 2. Buscar todas as instâncias da Evolution API
            const response = yield fetch(`${EVOLUTION_API_URL}/instance/all`, {
                method: 'GET',
                headers: {
                    'apikey': EVOLUTION_API_KEY,
                    'Accept': 'application/json'
                },
                signal: AbortSignal.timeout(30000) // 30 segundos timeout
            });
            if (!response.ok) {
                throw new Error(`Evolution API retornou ${response.status}: ${response.statusText}`);
            }
            const allEvolutionInstances = yield response.json();
            console.log(`[GARBAGE-COLLECTOR] 🔍 Encontradas ${allEvolutionInstances.length} instâncias na Evolution API.`);
            if (allEvolutionInstances.length === 0) {
                console.log('[GARBAGE-COLLECTOR] ✅ Nenhuma instância encontrada na Evolution API. Sistema limpo.');
                return;
            }
            // 3. Comparar e deletar instâncias órfãs
            let orphanCount = 0;
            let deletedCount = 0;
            let errorCount = 0;
            // Função utilitária para extrair o nome da instância considerando diferentes formatos da Evolution API
            const extractInstanceName = (it) => {
                if (!it)
                    return undefined;
                // Formato 1: { instance: { instanceName: 'foo', ... } }
                const nested = it.instance && typeof it.instance === 'object' ? it.instance.instanceName : undefined;
                if (nested)
                    return nested;
                // Formato 2: { instance: 'foo', ... }
                if (typeof it.instance === 'string')
                    return it.instance;
                // Formato 3: { instanceName: 'foo', ... }
                if (typeof it.instanceName === 'string')
                    return it.instanceName;
                // Possíveis chaves alternativas
                if (typeof it.name === 'string')
                    return it.name;
                if (typeof it.key === 'string')
                    return it.key;
                return undefined;
            };
            for (const evolutionInstance of allEvolutionInstances) {
                const instanceName = extractInstanceName(evolutionInstance);
                if (!instanceName) {
                    console.warn('[GARBAGE-COLLECTOR] ⚠️ Instância sem nome encontrada, pulando...');
                    continue;
                }
                const normalized = instanceName.trim().toLowerCase();
                if (!validInstances.has(normalized)) {
                    orphanCount++;
                    console.log(`[GARBAGE-COLLECTOR] 🗑️ Instância órfã encontrada: "${instanceName}". Removendo...`);
                    try {
                        const deleteResponse = yield fetch(`${EVOLUTION_API_URL}/instance/delete/${instanceName}`, {
                            method: 'DELETE',
                            headers: {
                                'apikey': EVOLUTION_API_KEY,
                                'Accept': 'application/json'
                            },
                            signal: AbortSignal.timeout(15000) // 15 segundos timeout
                        });
                        if (deleteResponse.ok) {
                            deletedCount++;
                            console.log(`[GARBAGE-COLLECTOR] ✅ Instância "${instanceName}" removida com sucesso.`);
                        }
                        else {
                            errorCount++;
                            console.error(`[GARBAGE-COLLECTOR] ❌ Falha ao remover instância "${instanceName}": ${deleteResponse.status} - ${deleteResponse.statusText}`);
                        }
                    }
                    catch (deleteError) {
                        errorCount++;
                        console.error(`[GARBAGE-COLLECTOR] ❌ Erro ao remover instância "${instanceName}":`, deleteError.message);
                    }
                    // Aguardar um pouco entre deletions para não sobrecarregar a API
                    yield new Promise(resolve => setTimeout(resolve, 1000));
                }
                else {
                    console.log(`[GARBAGE-COLLECTOR] ✅ Instância "${instanceName}" é válida - mantendo.`);
                }
            }
            // 4. Relatório final
            console.log('\n[GARBAGE-COLLECTOR] 📋 RELATÓRIO FINAL:');
            console.log(`[GARBAGE-COLLECTOR]   - Instâncias válidas no banco: ${validInstances.size}`);
            console.log(`[GARBAGE-COLLECTOR]   - Instâncias na Evolution API: ${allEvolutionInstances.length}`);
            console.log(`[GARBAGE-COLLECTOR]   - Instâncias órfãs encontradas: ${orphanCount}`);
            console.log(`[GARBAGE-COLLECTOR]   - Instâncias deletadas com sucesso: ${deletedCount}`);
            console.log(`[GARBAGE-COLLECTOR]   - Erros durante deleção: ${errorCount}`);
            if (orphanCount === 0) {
                console.log('[GARBAGE-COLLECTOR] 🎉 Nenhuma instância órfã encontrada. Sistema limpo!');
            }
            else if (deletedCount === orphanCount) {
                console.log('[GARBAGE-COLLECTOR] 🎉 Todas as instâncias órfãs foram removidas com sucesso!');
            }
            else if (deletedCount > 0) {
                console.log(`[GARBAGE-COLLECTOR] ⚠️ Limpeza parcial: ${deletedCount}/${orphanCount} instâncias órfãs removidas.`);
            }
            else {
                console.log('[GARBAGE-COLLECTOR] ❌ Nenhuma instância órfã pôde ser removida.');
            }
        }
        catch (error) {
            console.error('[GARBAGE-COLLECTOR] ❌ ERRO CRÍTICO durante limpeza de instâncias órfãs:', error.message);
            console.error('[GARBAGE-COLLECTOR] Stack trace:', error.stack);
        }
        console.log('[GARBAGE-COLLECTOR] 🏁 Limpeza diária finalizada.\n');
    });
}
