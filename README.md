# Painel de Projetos

Controle de projetos com subprojetos, tarefas (Kanban + lista) e controle de custos
(orçamento × realizado, consolidado por subprojeto). Multiusuário compartilhado, com
banco **Postgres via Supabase** e atualização em tempo real entre os usuários.

## Stack

- **Frontend:** React + Vite + Tailwind (build estático servido por Nginx)
- **Banco/API:** Supabase (Postgres + PostgREST + Realtime)
- **Deploy:** Docker / docker-compose

---

## 1. Preparar o banco no Supabase

1. Abra seu projeto no Supabase (você já tem um conectado) → **SQL Editor**.
2. Cole e rode o conteúdo de [`supabase/schema.sql`](supabase/schema.sql).
   Ele cria as tabelas `projects`, `tasks`, `costs`, liga o Realtime, define as
   policies de acesso compartilhado e insere dados de exemplo (opcional).
3. Em **Project Settings → API**, copie a **Project URL** e a **anon public key**.

> **Segurança:** o modo compartilhado libera leitura/escrita para qualquer um que
> tenha a URL + anon key. É pensado para uso interno atrás da sua VPS/rede. Para contas
> por usuário, troque as policies do `schema.sql` por regras com `auth.uid()`.

---

## 2. Configurar as variáveis

```bash
cp .env.example .env
```

Edite o `.env`:

```
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=sua-anon-public-key
```

Essas variáveis são embutidas no **build** do frontend (prefixo `VITE_`).

---

## 3. Subir com Docker

```bash
docker compose up -d --build
```

Acesse: **http://SEU_IP:8080**

Para mudar a porta, edite `ports` no `docker-compose.yml` (ex.: `"80:80"`).

### Colocar atrás de HTTPS (recomendado)

Sirva o container por trás de um reverse proxy (Nginx/Caddy/Traefik) com TLS.
Exemplo rápido com Caddy no host:

```
projetos.seudominio.com {
    reverse_proxy localhost:8080
}
```

> `crypto.randomUUID` exige contexto seguro. O app tem fallback para HTTP, mas rodar
> em HTTPS é o ideal.

---

## Desenvolvimento local (sem Docker)

```bash
npm install
cp .env.example .env   # preencha as variáveis
npm run dev            # http://localhost:5173
```

---

## Estrutura

```
├── docker-compose.yml       # orquestração
├── Dockerfile               # build (node) + runtime (nginx)
├── nginx.conf               # fallback SPA
├── .env.example             # variáveis do Supabase
├── supabase/schema.sql      # tabelas + RLS + realtime + seed
└── src/
    ├── App.jsx              # aplicação (UI + lógica)
    ├── main.jsx             # entrypoint React
    ├── index.css            # Tailwind
    └── lib/
        ├── supabase.js      # cliente Supabase
        └── db.js            # CRUD + realtime (mapeia snake_case <-> camelCase)
```

## Como os dados sincronizam

- Toda ação (criar/editar/mover/excluir) atualiza a tela na hora (otimista) e grava no Postgres.
- Uma inscrição de **Realtime** ouve mudanças nas três tabelas; quando outro usuário
  altera algo, o painel recarrega automaticamente.
- Excluir um projeto remove em cascata (no Postgres) seus subprojetos, tarefas e custos.
