# Deploy do IDNails no Coolify (VPS)

O repositório já traz `Dockerfile` (multi-stage, `output: "standalone"`, porta 3000).
Nada precisa mudar no código para publicar.

## 1. Banco
Crie um PostgreSQL (recurso do próprio Coolify serve). Anote a URL de conexão.

## 2. Aplicação
No Coolify: **New Resource → Public/Private Repository** → `MxTxDEV/IDNails`, branch `main`,
**Build Pack: Dockerfile**, porta **3000**.

## 3. Variáveis
`DATABASE_URL` e `DIRECT_DATABASE_URL` precisam estar marcadas como **Build Variable**
também: o `pnpm build` roda `prisma migrate deploy`, então o build alcança o banco.
Sem pooler, as duas podem ter o mesmo valor.

| Variável | Obrigatória | Observação |
|---|---|---|
| `DATABASE_URL`, `DIRECT_DATABASE_URL` | sim | Também como Build Variable |
| `AUTH_SECRET` | sim | Segredo longo e aleatório (`openssl rand -hex 32`) |
| `APP_URL` | sim | URL pública, sem barra no final (usada nos links de WhatsApp) |
| `UPLOAD_DIR` | sim | `/app/uploads` |
| `CRON_SECRET` | recomendada | Protege as rotas `/api/system/cron/*` |
| `SEED_SECRET` | opcional | Só para popular o banco por HTTP |
| `SUPERADMIN_PASSWORD` | opcional | Em branco, o seed gera uma senha aleatória e mostra uma vez |
| `WHATSAPP_PROVIDER` | sim | `mock`, `evolution` ou `cloud_api` (escolha do IDNails: não documentada) |
| `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE` | se `evolution` | |
| `WHATSAPP_API_URL`, `WHATSAPP_API_KEY`, `WHATSAPP_PHONE_NUMBER_ID` | se `cloud_api` | |
| `STUDIO_WHATSAPP_NUMBER` | opcional | Recebe alertas internos de novos agendamentos |

## 4. Volume persistente
Monte um volume em `/app/uploads`. Sem ele, as logos enviadas somem a cada deploy.

## 5. Memória do build
O Dockerfile limita o heap do Node em 1536 MB. Com menos de ~2 GB livres, o build
pode ser morto pelo kernel (o Coolify mostra "exit code 255").

## 6. Primeiro acesso
A imagem final (standalone) não traz o `tsx`, então o seed roda por HTTP:

```bash
curl -X POST "https://SEU-DOMINIO/api/system/seed" -H "x-seed-secret: $SEED_SECRET"
```

Cria o SuperAdmin (`admin@nailpro.com`) e a empresa `IDNails Demo`. As senhas geradas
aparecem na resposta uma única vez. Para dados de demonstração, use `?mode=demo`.
Em produção real, depois remova `SEED_SECRET`.

## 7. Domínio
Aponte o domínio no Coolify e atualize `APP_URL` para a URL final.
