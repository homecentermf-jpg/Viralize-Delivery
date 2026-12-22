# VIRALIZE DELIVERY V2 — Cloudflare D1 + R2 ⚡

Versão independente do Supabase. O sistema frontend continua em `public/`; o Worker implementa a API, autenticação e armazenamento. Um único projeto atende várias empresas.

## 1. Atualizar o repositório existente (GitHub)

Descompacte o ZIP. Substitua os arquivos da versão anterior no repositório, mantendo os arquivos da pasta `viralize-delivery-d1` na RAIZ do repositório (não dentro de uma subpasta).
Exclua a antiga pasta `supabase` (não é utilizada). Mantenha `migrations`, `public`, `worker.mjs`, `wrangler.jsonc`, `package.json` e os demais arquivos.
O projeto precisa ser um **Cloudflare Worker com Static Assets**, não um Pages puramente estático. Um Pages criado antes pode ser mantido separado, mas publique o V2 como Worker. Não exponha nenhum segredo no GitHub.

## 2. Criar o banco D1

No painel Cloudflare, abra Storage & Databases > D1. Crie um banco chamado `viralize-delivery`. Copie o **Database ID** exibido.
No arquivo `wrangler.jsonc`, substitua **COLE_AQUI_O_ID_REAL_DO_D1** pelo UUID real do banco. O nome da binding é **DB**.

O D1 ainda estará vazio. Execute a migração UMA VEZ:
- Abra o banco D1, Console, e execute o conteúdo de `migrations/0001_initial.sql`. Se o Console não aceitar o arquivo todo, use a CLI abaixo.
- Alternativa recomendada para migrações versionadas: na pasta do projeto, `npm install`, depois `npx wrangler login` e `npx wrangler d1 migrations apply DB --remote`. Se o Console já executou o schema, a migração é idempotente para as tabelas desta versão, mas não execute indiscriminadamente em banco antigo.

## 3. Criar o armazenamento R2

No painel, abra R2 Object Storage. Crie um bucket **viralize-delivery-media**. O nome da binding é **MEDIA**. Pode ser necessário ativar o R2 e informar dados de cobrança. Não habilite acesso público ao bucket: as fotos públicas serão servidas pela API do Worker, e os uploads exigem login.

## 4. Publicar o Worker pelo GitHub

Envie o código e a configuração com o ID real do D1. Se já existe integração do GitHub com Workers Builds, confirme:
- Root directory: raiz do repositório.
- Build command: em branco (não há etapa de compilação frontend).
- Deploy command: `npx wrangler deploy`.
- Nome no `wrangler.jsonc`: deve corresponder ao Worker vinculado.

Se preferir CLI, execute `npm install` e `npx wrangler deploy` depois de editar o ID do D1. 
Confirme no painel do Worker, em Bindings, que **DB** aponta ao D1 correto e **MEDIA** ao bucket correto.
O arquivo de migração não é executado automaticamente por deploy. Faça a etapa 2.
O Cron incluído roda diariamente para remover sessões expiradas e imagens órfãs antigas.

## 5. Criar os Secrets (não coloque no arquivo ou no GitHub)

Em Settings > Variables and Secrets do Worker, crie dois valores do tipo **Secret**, diferentes e aleatórios:
- `AUTH_SECRET`: pelo menos 32 caracteres aleatórios. Protege o hash das chaves de acesso. NÃO rotacione sem planejamento: mudar esse valor invalida chaves existentes.
- `BOOTSTRAP_KEY`: pelo menos 24 caracteres aleatórios. Código de instalação usado uma única vez.

Pode gerar cada valor no Mac com `openssl rand -hex 32` (execute duas vezes). Guarde ambos em local seguro. Também pode configurar usando `npx wrangler secret put AUTH_SECRET` e `npx wrangler secret put BOOTSTRAP_KEY`.

## 6. Primeiro acesso

1. Abra o endereço publicado e acesse `/setup`.
2. Coloque seu e-mail e o valor de BOOTSTRAP_KEY.
3. O sistema criará o único administrador inicial, iniciará uma sessão e exibirá uma chave aleatória de acesso. **Copie a chave de 48 caracteres e guarde em um gerenciador de senhas.** Não há recuperação automática por e-mail nesta versão.
4. Em `/painel`, abra **Empresas**, cadastre sua primeira loja, configure produtos, categorias, taxas, logo e banner.
5. Use **Vincular e-mail** para criar a conta do empresário. O sistema gera uma chave de acesso exclusiva se for uma nova conta. Entregue-a ao empresário por canal seguro. Se já existir, apenas vincula o acesso. A opção de gerar nova chave revoga as sessões anteriores da conta.
6. O empresário entra em `/painel` usando e-mail e chave de acesso. Ele verá apenas os estabelecimentos vinculados. Você pode revogar vínculos no painel de empresas.
7. Depois que o administrador estiver criado, remova BOOTSTRAP_KEY do Worker ou mantenha-o guardado e inacessível. O endpoint rejeita a criação de outro administrador. **Não remova AUTH_SECRET.**

### Recuperação administrativa de emergência
Caso perca totalmente a chave do único administrador, primeiro faça backup e assegure-se de ter acesso autorizado ao painel Cloudflare. O operador pode remover as sessões e o registro do administrador no D1 (somente a conta administradora, nunca lojas ou pedidos), configurar um novo BOOTSTRAP_KEY e repetir /setup. Consulte os registros e revise o SQL antes de executar:
```sql
DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='admin');
DELETE FROM users WHERE role='admin';
```
Use apenas se realmente necessário. Se esqueceu a chave de um empresário, use **Vincular e-mail > Gerar nova chave** no painel e entregue a nova chave com segurança.

## Como funciona

- Cardápio: `https://SEU_DOMINIO/loja/SLUG` (ou /SLUG).
- A finalização registra o pedido no D1 e permite abrir o WhatsApp com confirmação manual. Não é uma integração oficial de envio automático da Meta.
- O painel consulta mudanças a cada 30 segundos enquanto está visível; pedidos e status sincronizam sem atualização manual. O acompanhamento do cliente consulta a cada 15 segundos. Alertas sonoros precisam ser ativados na aba. Não há push, impressão, ou WebSocket nesta versão.
- Uma chave aleatória forte por usuário, com HMAC usando Secret do Worker. Sessões em cookie Secure/HttpOnly/SameSite Strict e armazenadas por hash; não há senhas escolhidas pelo usuário nem formulário de cadastro público. O modelo de chaves foi escolhido para evitar depender de um algoritmo de hashing de senhas pesado que possa falhar nos limites do Workers. **O acesso deve ser guardado como uma senha.**
- API com autorização de empresa no servidor, dados parametrizados e validação de preços e estados. O D1 não tem as políticas RLS do Postgres: a API é a barreira de autorização.
- Fotos são redimensionadas para até 1600px e comprimidas no navegador. O upload aceita PNG/JPEG/WebP/GIF, limita o arquivo final a 3 MB, e GIF é convertido em imagem estática. Imagens substituídas são removidas se não houver outra referência; órfãos antigos entram na limpeza diária.
- Limite de **100 MB de fotos por empresa**, configurado no Worker. Em Empresas > Armazenamento você consulta o consumo de mídia por loja. A soma do D1 e R2 também deve ser monitorada no painel Cloudflare.

## Testes e operação

- `npm test`: testes locais da lógica demo e API com banco SQLite em memória, simulando os bindings D1/R2. O teste confere criação de administrador, sessão, vínculo, isolamento de empresas, manipulação de preço, registro, idempotência, status, revogação, limites e exclusão de mídia.
- `node dev-server.mjs`: demonstração local sem Cloudflare e sem envio de WhatsApp a pessoas reais (a configuração local é substituída pelo servidor).
- `npx wrangler dev`: requer o ID real no arquivo de configuração, secrets de teste e migração local; não reutilize secrets de produção para testes.

**Antes de atender clientes pagantes:** teste o Worker implantado com o D1 e R2 reais, em celular e desktop; configure proteção contra abuso (por exemplo Turnstile ou WAF), alertas de gastos, backup/exportação, política de privacidade/LGPD, retenção de pedidos e recuperação de conta. O limite de consultas gratuitas e de armazenamento pode acabar com escala; um único banco D1 gratuito possui limite de 500 MB. A cota de mídia não limita os dados de pedidos. Migre para o plano adequado e considere divisão em bancos quando o volume justificar. Não prometa infraestrutura gratuita ilimitada.

V2 ainda não inclui cobrança automática, pagamento online, cupom, estoque quantitativo, avaliações, push, QR Code automático, relatórios históricos paginados, horários semanais automáticos ou plano com bloqueio automático de recursos. Os planos e suspensão são manuais. O painel carrega até 300 pedidos por loja por vez.

**Status da validação:** frontend validado sintaticamente; lógica de demonstração e API passaram em testes locais com SQLite e R2 simulado. Não foi realizado deployment nesta entrega nem teste contra Cloudflare real ou inspeção visual em navegador.

Referências oficiais:
- https://developers.cloudflare.com/d1/worker-api/d1-database/
- https://developers.cloudflare.com/d1/platform/limits/
- https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/
- https://developers.cloudflare.com/r2/
