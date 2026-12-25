# TymerBook — Security baseline

## Referências
- OWASP ASVS 5.0.0
- OWASP Top 10 2025
- NIST SP 800-218 (Secure Software Development Framework)

## Controles presentes no repositório
- Senhas de contas são armazenadas usando bcrypt.
- JWT assinado com NEXTAUTH_SECRET; login, cadastro e refresh falham sem esse segredo em produção.
- Cookie de sessão definido pelo servidor com HttpOnly, Secure em produção e SameSite=Lax.
- Autorização multi-tenant centralizada em lib/auth.
- Instância WhatsApp é vinculada ao tenant autenticado por consulta ao banco; nome de instância enviado pela URL não é aceito.
- Desconexão WhatsApp só limpa o vínculo local após confirmação da API externa ou HTTP 404.
- Cadastro não envia a senha original por e-mail.
- Recuperação de senha não confirma se um e-mail existe.
- Health check não devolve mensagem interna do banco nem detalhes do ambiente.
- Headers básicos: nosniff, frame deny, referrer policy, permissions policy e HSTS.

## Configuração obrigatória na Vercel
Cadastre secrets privados em Production, Preview e Development conforme a necessidade:
- DATABASE_URL
- NEXTAUTH_URL
- NEXTAUTH_SECRET (aleatório, mínimo recomendado de 32 caracteres)
- APP_URL
- EVOLUTION_API_URL e EVOLUTION_API_KEY
- SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS e SMTP_FROM_EMAIL
- KIRVANO_WEBHOOK_SECRET, KIRVANO_WEBHOOK_SECRET_PATH e credenciais da API se usadas

Nunca use NEXT_PUBLIC_ para segredos. Não copie valores reais para .env.example.

## Limitações conhecidas — não declarar como resolvidas
- O cliente ainda mantém o JWT em localStorage por compatibilidade com chamadas antigas que enviam Authorization: Bearer. O cookie HttpOnly protege o middleware, mas o token em localStorage continua exposto a JavaScript executado na origem. A próxima etapa é migrar toda a API para sessão cookie-only com proteção CSRF e então remover o token do localStorage.
- Não há rate limit compartilhado/persistente para login, registro e reset-password. Configure regras de WAF/rate-limit no provedor ou integre armazenamento distribuído antes de expor a tráfego alto.
- O projeto ainda possui tarefas longas com node-cron. Não execute um scheduler infinito dentro de Vercel Functions. Use worker persistente externo ou endpoints Cron protegidos por CRON_SECRET; não execute os dois ao mesmo tempo para evitar mensagens duplicadas.
- Não há push mobile implementado. Alertas de login, sessão nova ou falha de autenticação precisam de canal real, credenciais privadas, consentimento do usuário e testes em dispositivo.
- Esta documentação não é certificação nem garantia de ausência de vulnerabilidades.

## Verificação antes de produção
1. Configurar todas as variáveis privadas na Vercel.
2. Aplicar e verificar migrações no banco de staging e depois no banco de produção.
3. Executar npm install, npm run typecheck, npm run lint, npm test, npx prisma validate e npm run build em CI.
4. Testar login, recuperação de senha, refresh, logout, isolamento entre tenants e fluxos de WhatsApp.
5. Confirmar deployment READY na Vercel e verificar logs de runtime após testes sintéticos autorizados.
