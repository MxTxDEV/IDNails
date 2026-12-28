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
| `AUTH_SECRET` | sim | Segredo longo e aleatório (`openssl rand -hex 32`). Também cifra a chave do WhatsApp salva no banco: trocá-lo exige informar a chave de novo |
| `APP_URL` | sim | URL pública, sem barra no final (usada nos links de WhatsApp) |
| `UPLOAD_DIR` | sim | `/app/uploads` |

Nada além disso é configurado por variável de ambiente: o agendador de lembretes liga sozinho em
produção, a conta Super Admin é criada na subida do servidor e o WhatsApp é configurado pelo painel
(passo 6).

## 4. Volume persistente
Monte um volume em `/app/uploads`. Sem ele, as logos enviadas somem a cada deploy.

## 5. Memória do build
O Dockerfile limita o heap do Node em 1536 MB. Com menos de ~2 GB livres, o build
pode ser morto pelo kernel (o Coolify mostra "exit code 255").

**Swap de 2 GB (recomendado).** O swap não pode ser criado pelo Dockerfile: é um
recurso do servidor. Entre no VPS por SSH, com este repositório clonado, e rode
uma vez (como root):

```bash
sudo bash scripts/setup-swap.sh
```

Cria `/swapfile` de 2 GB, ativa, grava no `/etc/fstab` (continua após reboot) e
deixa `vm.swappiness=10` (swap só quando a RAM aperta). É seguro rodar de novo.
Para outro tamanho: `sudo bash scripts/setup-swap.sh 4`. Confira com `free -h`.
O build do Coolify passa a usar o swap sozinho, sem mudar nada no Dockerfile.

## 6. Primeiro acesso e WhatsApp
Ao subir, o servidor cria sozinho a conta Super Admin (`italoplaylist@gmail.com`) — não há seed a
rodar. **Troque a senha logo no primeiro acesso** (Super Admins → redefinir senha).

Para ativar o envio real de WhatsApp, entre como Super Admin em **WhatsApp** (menu da plataforma) e
informe a URL e a chave de API do seu servidor Evolution API. Depois, cada empresa conecta o próprio
número lendo o QR code na tela **WhatsApp** do painel dela. Sem isso, as mensagens são só simuladas.

## 7. Domínio
Aponte o domínio no Coolify e atualize `APP_URL` para a URL final.

## 8. Site de vendas e checkout
A página inicial do domínio (`/`) é o site de vendas; `/sistema` redireciona para ela. Clientes continuam em
`/agendar` e a equipe em `/login`.

- **Mercado Pago:** SuperAdmin > Vendas. Cole o Access Token de produção, cadastre no Mercado Pago o endereço de
  webhook que a tela mostra (eventos "Pagamentos" e "Planos e assinaturas") e cole a assinatura secreta. Sem o
  token, os botões abrem o WhatsApp de vendas.
- **Como cobra:** anual é pagamento único de R$ 358,80 (Pix ou cartão, até 12x); mensal é assinatura de R$ 39,90 com
  renovação no cartão, e o e-mail precisa ser o da conta do Mercado Pago de quem paga.
- **Depois da compra:** a conta é criada sozinha e a pessoa escolhe a senha na página do pedido. Se ela perder a
  página, "Enviar acesso" em Vendas gera um link novo. Cancelamento e fim do prazo aparecem em Vendas, mas não
  bloqueiam a empresa: isso é feito à mão em Empresas.
- **Preços e textos dos planos:** `src/lib/plans.ts`.
- **Provas sociais:** as conversas em `public/site/provas/` são ilustrativas e aparecem com esse aviso. Troque a
  imagem e mude `real` para `true` em `src/components/landing/social-proof.tsx`.
