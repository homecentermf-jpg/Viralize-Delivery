# VIRALIZE DELIVERY V4 — Cloudflare D1 + R2 | Produtos personalizáveis ⚡

Versão independente do Supabase. O sistema frontend continua em `public/`; o Worker implementa a API, autenticação e armazenamento. Um único projeto atende várias empresas.

## Atualização V4 (para o projeto V3 já instalado)

**Este ZIP contém somente os arquivos de atualização.** No GitHub, carregue seu conteúdo na raiz do mesmo repositório e substitua os arquivos correspondentes. Não apague os outros arquivos e **mantenha seu wrangler.jsonc**, o D1, o R2 e os Secrets de produção. Aguarde o deploy e recarregue o painel. Não há migração SQL: o novo formato é armazenado no campo JSON de opções que já existia. Produtos e pedidos anteriores continuam legíveis. O login por e-mail e senha da V3 é mantido.

### Cadastrar uma pizza

1. No painel do empresário, abra Produtos > Novo produto.
2. Informe o nome (ex. Pizza), o tamanho (P, M, G etc.) e o preço base. Cadastre um produto para cada tamanho. Se o preço final depender somente dos sabores, o preço base é zero.
3. Em Personalização do produto, clique em + Sabores de pizza. Informe o mínimo e máximo de sabores para esse tamanho. Mínimo 1 / máximo 2 permite um ou dois; mínimo 2 / máximo 2 exige dois. Cadastre cada sabor, um por linha, no formato `Calabresa | 40,00`.
4. Selecione a cobrança do grupo: maior valor (ex. R$ 40 e R$ 48 = R$ 48), média (R$ 44 no exemplo) ou soma. A cobrança do grupo é adicionada ao preço base.
5. Crie outros grupos, como Bordas (mínimo 0, máximo 1), e cadastre suas opções. Salve.

### Cadastrar um prato montável

No produto Monte seu macarrão ou Monte seu açaí, defina o preço base. Crie quantos grupos forem necessários, por exemplo Massa (1–1), Molhos (1–2), Ingredientes (0–5), Proteína (1–2). Escolha como cobrar cada grupo. Opções gratuitas podem ser inseridas apenas com seu nome. O cliente poderá marcar opções diferentes até o máximo; se o mínimo não for atingido o pedido não é aceito. Ingredientes não podem ser repetidos dentro do mesmo grupo.

Os nomes, sabores, limites, preços e quantidades são configurados por produto. Limites técnicos: até 12 grupos, 60 opções diferentes por grupo, 200 opções de grupos ao todo e 40 adicionais avulsos por produto. Um produto pode ter zero grupos para funcionar da maneira tradicional.

O cliente visualiza o total calculado conforme as escolhas. O servidor valida as opções e recalcula os valores, em vez de confiar no preço enviado pelo navegador. Os pedidos salvam o tamanho, as opções e os valores da compra, inclusive quando o empresário editar posteriormente os produtos. O painel, o WhatsApp (envio manual pelo cliente) e o acompanhamento mostram os sabores e ingredientes.

**Validação V4:** testes locais automatizados de configuração, cálculo de valor maior/média/soma, pedido de pizza, escolha de cinco ingredientes, limites e tentativas inválidas, compatibilidade V3, autenticação e isolamento de empresas passaram. O deploy no seu Cloudflare e o teste visual em um navegador real ainda precisam ser feitos.

## Instruções anteriores (somente para quem ainda utiliza V2)

## Atualização da sua instalação V2 (já publicada)

**Não crie outro Worker, D1 ou bucket R2. Não execute nenhuma migração e não exclua usuários.** Este pacote de atualização não inclui `wrangler.jsonc` de propósito: mantenha o arquivo do GitHub com seu Database ID e bindings reais.

1. Extraia o pacote de atualização. Envie os arquivos/pastas para a raiz do mesmo repositório, substituindo os arquivos existentes (mantenha os demais).
2. Aguarde o deploy do Worker no Cloudflare. Abra a página em uma aba anônima ou recarregue com Cmd+Shift+R.
3. Abra `/setup`. Informe o mesmo e-mail do administrador, o BOOTSTRAP_KEY que já configurou e escolha/confirme uma senha de 12 a 128 caracteres. A migração de uma conta V2 somente é permitida com o código correto e o mesmo e-mail. O ID do administrador e todas as lojas, pedidos e vínculos serão preservados.
4. Clique em Salvar senha e entrar. Saia e entre novamente em `/painel` usando o e-mail e a nova senha escolhida.
5. Abra Empresas > Vincular e-mail. Para cada empresário que antes usava chave, informe o e-mail existente e defina/confirme uma senha. O empresário passa a entrar com e-mail e senha. Senhas definidas pelo administrador devem ser entregues em canal seguro; o empresário pode alterá-las no painel.
6. Se o BOOTSTRAP_KEY ainda estiver configurado, pode removê-lo depois de confirmar o acesso. Ele não é mais necessário para entrar, e /setup não redefine automaticamente um administrador que já migrou.

**Não compartilhe nem altere AUTH_SECRET.** A chave antiga de acesso não é mais aceita. Não use AUTH_SECRET ou BOOTSTRAP_KEY como senha de login.

A instalação do zero (abaixo) continua possível se algum dia for necessária, mas não é necessária para a atualização.

## 1. Instalação nova (GitHub)

Descompacte o ZIP. Para instalar do zero, use os arquivos completos da versão V2 já fornecida junto com os arquivos desta atualização V3, na raiz de um repositório vazio. Use sempre um wrangler.jsonc com os IDs dos recursos reais.
Exclua a antiga pasta `supabase` (não é utilizada). Mantenha `migrations`, `public`, `worker.mjs`, `wrangler.jsonc`, `package.json` e os demais arquivos.
O projeto precisa ser um **Cloudflare Worker com Static Assets**, não um Pages puramente estático. Um Pages criado antes pode ser mantido separado, mas publique como Worker. Não exponha nenhum segredo no GitHub.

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
- `AUTH_SECRET`: pelo menos 32 caracteres aleatórios. Protege os verificadores e os sais derivados das senhas. NÃO rotacione sem planejamento: mudar esse valor invalida senhas existentes.
- `BOOTSTRAP_KEY`: pelo menos 24 caracteres aleatórios. Código de instalação usado uma única vez.

Pode gerar cada valor no Mac com `openssl rand -hex 32` (execute duas vezes). Guarde ambos em local seguro. Também pode configurar usando `npx wrangler secret put AUTH_SECRET` e `npx wrangler secret put BOOTSTRAP_KEY`.

## 6. Primeiro acesso (instalação nova)

1. Abra o endereço publicado e acesse `/setup`.
2. Informe o e-mail de administração, o BOOTSTRAP_KEY e escolha uma senha forte com pelo menos 12 caracteres. Confirme-a.
3. Em `/painel`, abra Empresas e cadastre sua primeira loja.
4. Em Vincular e-mail, informe o e-mail e defina uma senha para cada novo empresário. Caso a conta já tenha uma senha e você queira apenas criar outro vínculo, deixe os campos de senha vazios.
5. O empresário entra com e-mail e senha em `/painel`, vê somente suas empresas e pode usar Alterar senha.
6. Remova BOOTSTRAP_KEY após verificar o login. Mantenha AUTH_SECRET.

### Se esquecer a senha

- Empresário: o administrador pode redefinir a senha em Empresas > Vincular e-mail. Essa operação encerra as sessões antigas do empresário em todas as empresas.
- Administrador: não existe recuperação automática por e-mail nesta versão. Caso o operador autorizado perca completamente a senha, faça backup do D1 e configure um BOOTSTRAP_KEY novo no Worker. No console D1, execute as consultas abaixo somente para o e-mail do administrador a recuperar (substitua o exemplo pelo e-mail real). Isso desativa a senha antiga e revoga as sessões, sem excluir o usuário ou seus dados. Em seguida, abra /setup, informe o mesmo e-mail, o novo BOOTSTRAP_KEY e escolha uma senha nova; depois teste o login e remova BOOTSTRAP_KEY.
```sql
UPDATE users SET password_hash='reset-required' WHERE role='admin' AND email='admin@exemplo.com';
DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='admin' AND email='admin@exemplo.com');
```
Nunca exclua o registro do administrador para trocar a senha.

## Como funciona

- Cardápio: `https://SEU_DOMINIO/loja/SLUG` (ou /SLUG).
- A finalização registra o pedido no D1 e permite abrir o WhatsApp com confirmação manual. Não é uma integração oficial de envio automático da Meta.
- O painel consulta mudanças a cada 30 segundos enquanto está visível; pedidos e status sincronizam sem atualização manual. O acompanhamento do cliente consulta a cada 15 segundos. Alertas sonoros precisam ser ativados na aba. Não há push, impressão, ou WebSocket nesta versão.
- Login por e-mail e senha. No navegador HTTPS a senha é derivada com PBKDF2-HMAC-SHA256, 600.000 iterações e um sal pseudoaleatório específico do e-mail derivado pelo Worker; o servidor recebe uma prova equivalente à senha e armazena somente um verificador HMAC protegido por AUTH_SECRET (formato p3$). A prova é confidencial, como uma senha; nunca a registre. Essa arquitetura evita o custo de centenas de milhares de iterações dentro do Worker, preservando o custo de adivinhação offline. A senha não é enviada em texto puro nem armazenada. O login possui limites por IP e e-mail. Sessões em cookie Secure/HttpOnly/SameSite Strict. A alteração de senha revoga outras sessões; redefinição administrativa revoga todas. O comprimento mínimo de 12 caracteres é validado pela interface, pois a API recebe uma prova e não o texto da senha. Não há cadastro público nem recuperação por e-mail. Recomenda-se auditoria independente antes de uso comercial.
- API com autorização de empresa no servidor, dados parametrizados e validação de preços e estados. O D1 não tem as políticas RLS do Postgres: a API é a barreira de autorização.
- Fotos são redimensionadas para até 1600px e comprimidas no navegador. O upload aceita PNG/JPEG/WebP/GIF, limita o arquivo final a 3 MB, e GIF é convertido em imagem estática. Imagens substituídas são removidas se não houver outra referência; órfãos antigos entram na limpeza diária.
- Limite de **100 MB de fotos por empresa**, configurado no Worker. Em Empresas > Armazenamento você consulta o consumo de mídia por loja. A soma do D1 e R2 também deve ser monitorada no painel Cloudflare.

## Testes e operação

- `npm test`: testes locais da lógica demo e API com banco SQLite em memória, simulando os bindings D1/R2. O teste confere criação e migração de administrador, login repetido, troca e redefinição de senha, sessão, vínculo, isolamento de empresas, manipulação de preço, registro, idempotência, status, revogação, limites e exclusão de mídia.
- `node dev-server.mjs`: demonstração local sem Cloudflare e sem envio de WhatsApp a pessoas reais (a configuração local é substituída pelo servidor).
- `npx wrangler dev`: requer o ID real no arquivo de configuração, secrets de teste e migração local; não reutilize secrets de produção para testes.

**Antes de atender clientes pagantes:** teste o Worker implantado com o D1 e R2 reais, em celular e desktop; configure proteção contra abuso (por exemplo Turnstile ou WAF), alertas de gastos, backup/exportação, política de privacidade/LGPD, retenção de pedidos e recuperação de conta. O limite de consultas gratuitas e de armazenamento pode acabar com escala; um único banco D1 gratuito possui limite de 500 MB. A cota de mídia não limita os dados de pedidos. Migre para o plano adequado e considere divisão em bancos quando o volume justificar. Não prometa infraestrutura gratuita ilimitada.

V3 ainda não inclui cobrança automática, pagamento online, cupom, estoque quantitativo, avaliações, push, QR Code automático, relatórios históricos paginados, horários semanais automáticos ou plano com bloqueio automático de recursos. Os planos e suspensão são manuais. O painel carrega até 300 pedidos por loja por vez.

**Status da validação:** frontend validado sintaticamente; prova PBKDF2 do navegador conferida contra Node; lógica de demonstração e API passaram em testes locais com SQLite e R2 simulado, incluindo migração de conta existente e novo login. Não foi realizado deployment nesta entrega nem teste contra Cloudflare real ou inspeção visual em navegador.

Referências oficiais:
- https://developers.cloudflare.com/d1/worker-api/d1-database/
- https://developers.cloudflare.com/d1/platform/limits/
- https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/
- https://developers.cloudflare.com/r2/

- https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- https://developers.cloudflare.com/workers/platform/limits/
