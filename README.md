# LeadMap

Plataforma de prospecção local que transforma empresas encontradas no Google Maps em oportunidades comerciais qualificadas.

## Fluxo do produto

1. Crie uma conta por e-mail e senha.
2. Defina o nicho, a cidade e a região.
3. Escolha uma ou várias oportunidades: social media, site, automação, edição ou tráfego pago.
4. O sistema captura, audita e prioriza os contatos.
5. Salve em listas, acompanhe o pipeline, gere abordagens e exporte os contatos.

Cada conta possui dados isolados por Row Level Security no Supabase. Contas gratuitas podem fazer até 5 buscas por dia, com 20 resultados por busca; contas Pro podem fazer até 50 buscas por dia, com 100 resultados. Envios automáticos exigem perfil de operador e aprovação humana.

## Estrutura única

- `client`: interface React/Vite.
- `server`: API, qualificação, IA, persistência e automações.
- `api`: adaptador serverless para a Vercel.

As antigas aplicações paralelas foram descontinuadas. Todo o produto agora utiliza esta raiz, um único backend e um único modelo de dados.

## Desenvolvimento

1. Instale as dependências com `npm run install:all`.
2. Copie `.env.example` para `.env` e configure as variáveis.
3. Execute `npm run dev:server` e `npm run dev:client`.

## Produção

A aplicação usa Vercel para hospedagem e Supabase para autenticação e persistência. A migração versionada está em `supabase/migrations`.

As credenciais do Google Places, Gemini, Resend e Meta são exclusivamente variáveis protegidas do servidor. Elas nunca devem ser gravadas pelo usuário nem enviadas ao navegador. `ADMIN_API_KEY` agora serve apenas como código opcional para a primeira conta autorizada recuperar o workspace legado.

Antes de publicar:

1. Aplique as migrações no Supabase.
2. Cadastre as variáveis descritas em `.env.example` na Vercel.
3. Restrinja a chave do Google Places às APIs e ao projeto corretos no Google Cloud.
4. Rode `npm test` e `npm run build`.
