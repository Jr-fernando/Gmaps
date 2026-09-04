# LeadMap

Plataforma de prospecção local que transforma empresas encontradas no Google Maps em oportunidades comerciais qualificadas.

## Fluxo do produto

1. Crie uma conta por e-mail e senha.
2. Defina o nicho, a cidade e a região.
3. Escolha uma ou várias oportunidades: social media, site, automação, edição ou tráfego pago.
4. O sistema captura, audita e prioriza os contatos.
5. Salve em listas, acompanhe o pipeline, gere abordagens e exporte os contatos.

Cada conta possui dados isolados por usuário no Cloudflare D1. Contas gratuitas podem fazer até 5 buscas por dia, com 20 resultados por busca; contas Pro podem fazer até 50 buscas por dia, com 100 resultados. Envios automáticos exigem perfil de operador e aprovação humana.

## Estrutura única

- `client`: interface React/Vite.
- `server`: API, qualificação, IA, persistência e automações.
- `cloudflare`: Worker, tarefas agendadas e migrações do banco D1.
- `api`: adaptador legado da Vercel, preservado para compatibilidade.

As antigas aplicações paralelas foram descontinuadas. Todo o produto agora utiliza esta raiz, um único backend e um único modelo de dados.

## Desenvolvimento

1. Instale as dependências com `npm ci --workspaces --include-workspace-root`.
2. Copie `.env.example` para `.env` e configure as variáveis.
3. Execute `npm run dev:server` e `npm run dev:client`.

## Produção pública

A aplicação pública usa Cloudflare Workers para interface e API, Cloudflare D1 para cadastro e persistência e Workers AI como copiloto. As migrações versionadas estão em `cloudflare/migrations`.

As credenciais do Google Places, Resend e Meta são exclusivamente segredos do Worker. Elas nunca devem ser gravadas no código nem enviadas ao navegador. `BOOTSTRAP_OWNER_EMAIL` reserva a conta proprietária sem transformar o primeiro visitante em administrador.

Antes de publicar:

1. Aplique as migrações com `npm run cf:migrate:remote`.
2. Cadastre segredos com `wrangler secret put NOME_DO_SEGREDO`.
3. Restrinja a chave do Google Places às APIs e ao projeto corretos no Google Cloud.
4. Rode `npm test` e `npm run build`.
5. Publique com `npm run cf:deploy`.
