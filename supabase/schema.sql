-- ============================================================
--  Gestor de Projetos — schema do banco (Postgres / Supabase)
-- ============================================================

-- ---------- Perfis de Usuário ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text default 'user', -- 'admin', 'user'
  created_at timestamptz default now()
);

-- ---------- Empresas ----------
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz default now()
);

-- ---------- Projetos ----------
create table if not exists public.projects (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  parent_id  uuid references public.projects (id) on delete cascade,
  color      text not null default '#0d9488',
  budget     numeric,
  position   integer not null default 0,
  owner_id   uuid references auth.users(id) default auth.uid(), -- Quem criou
  created_at timestamptz not null default now()
);
alter table public.projects alter column owner_id set default auth.uid();
create index if not exists projects_parent_idx on public.projects (parent_id);

-- ---------- Relacionamento Projeto <-> Empresa ----------
create table if not exists public.project_companies (
  project_id uuid references public.projects(id) on delete cascade,
  company_id uuid references public.companies(id) on delete cascade,
  primary key (project_id, company_id)
);

-- ---------- Times ----------
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz default now()
);

-- ---------- Colaboradores ----------
create table if not exists public.collaborators (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id), -- Null se for agente virtual
  name text not null,
  is_agent boolean default false,
  created_at timestamptz default now()
);

-- ---------- Relacionamento Time <-> Colaborador ----------
create table if not exists public.team_collaborators (
  team_id uuid references public.teams(id) on delete cascade,
  collaborator_id uuid references public.collaborators(id) on delete cascade,
  primary key (team_id, collaborator_id)
);

-- ---------- Tarefas ----------
create table if not exists public.tasks (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  title       text not null,
  description text default '',
  status      text not null default 'todo',   -- todo | in_progress | review | done
  priority    text not null default 'medium',  -- low | medium | high
  created_at  timestamptz not null default now()
);
create index if not exists tasks_project_idx on public.tasks (project_id);

-- ---------- Relacionamentos de Tarefas ----------
create table if not exists public.task_teams (
  task_id uuid references public.tasks(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  primary key (task_id, team_id)
);

create table if not exists public.task_collaborators (
  task_id uuid references public.tasks(id) on delete cascade,
  collaborator_id uuid references public.collaborators(id) on delete cascade,
  tag text default '', -- ex: "team" quando atribuido por time
  primary key (task_id, collaborator_id)
);

create table if not exists public.costs (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  description text default '',
  amount      numeric not null default 0,
  category    text not null default 'other',
  date        date,
  created_at  timestamptz not null default now()
);
create index if not exists costs_project_idx on public.costs (project_id);

-- ---------- Realtime ----------
DO $$
BEGIN
  -- Apenas tenta adicionar se a tabela não estiver na publicação para evitar o erro 42710
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'projects') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.projects';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'tasks') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'costs') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.costs';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'companies') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.companies';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'teams') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.teams';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'collaborators') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.collaborators';
  END IF;
END $$;

-- ---------- Segurança (RLS) ----------
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.costs enable row level security;

alter table public.companies disable row level security;
alter table public.project_companies disable row level security;
alter table public.teams disable row level security;
alter table public.collaborators disable row level security;
alter table public.team_collaborators disable row level security;
alter table public.task_teams disable row level security;
alter table public.task_collaborators disable row level security;

drop policy if exists "acesso compartilhado" on public.projects;
drop policy if exists "acesso compartilhado" on public.tasks;
drop policy if exists "acesso compartilhado" on public.costs;

drop policy if exists "profiles_self" on public.profiles;
drop policy if exists "profiles_update" on public.profiles;
drop policy if exists "projects_select" on public.projects;
drop policy if exists "projects_insert" on public.projects;
drop policy if exists "projects_update" on public.projects;
drop policy if exists "projects_delete" on public.projects;
drop policy if exists "tasks_policy" on public.tasks;
drop policy if exists "costs_policy" on public.costs;

-- Funcao helper para checar se usuario eh admin
create or replace function public.is_admin() returns boolean as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$ language sql security definer;

-- Funcao helper para compartilhar projetos entre marco@facebrasil.com e sergio@facebrasil.com
create or replace function public.is_shared_facebrasil(p_owner_id uuid) returns boolean as $$
declare
  v_current_email text;
  v_owner_email text;
begin
  select email into v_current_email from public.profiles where id = auth.uid();
  select email into v_owner_email from public.profiles where id = p_owner_id;
  return (
    v_current_email in ('marco@facebrasil.com', 'sergio@facebrasil.com')
    and v_owner_email in ('marco@facebrasil.com', 'sergio@facebrasil.com')
  );
end;
$$ language plpgsql security definer;

-- Profiles: usuario pode ver o proprio e admins veem todos
create policy "profiles_self" on public.profiles for select using (auth.uid() = id or public.is_admin());
create policy "profiles_update" on public.profiles for update using (auth.uid() = id or public.is_admin());

-- Projects: admin ve tudo, dono ve os proprios, e compartilhamento facebrasil
create policy "projects_select" on public.projects for select using (owner_id = auth.uid() or public.is_admin() or public.is_shared_facebrasil(owner_id));
create policy "projects_insert" on public.projects for insert with check (auth.uid() is not null);
create policy "projects_update" on public.projects for update using (owner_id = auth.uid() or public.is_admin() or public.is_shared_facebrasil(owner_id));
create policy "projects_delete" on public.projects for delete using (owner_id = auth.uid() or public.is_admin() or public.is_shared_facebrasil(owner_id));

-- Tasks e Costs devem seguir a visibilidade do projeto
create policy "tasks_policy" on public.tasks for all using (
  exists (
    select 1 from public.projects p where p.id = project_id and (p.owner_id = auth.uid() or public.is_admin() or public.is_shared_facebrasil(p.owner_id))
  )
);
create policy "costs_policy" on public.costs for all using (
  exists (
    select 1 from public.projects p where p.id = project_id and (p.owner_id = auth.uid() or public.is_admin() or public.is_shared_facebrasil(p.owner_id))
  )
);

-- Trigger para criar profile ao registrar no auth.users
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, role)
  values (new.id, new.email, 'user');
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users cascade;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
