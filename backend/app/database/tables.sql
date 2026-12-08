-- PatchPilot tables. Run once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
-- Safe to run again: it only creates what is missing.

-- One chat = one user looking at one issue of one repo.
create table if not exists chats (
    id            uuid primary key default gen_random_uuid(),
    repo_url      text not null,
    issue_number  integer,
    created_at    timestamptz not null default now()
);

-- Every message in a chat (user or assistant).
create table if not exists messages (
    id          bigint generated always as identity primary key,
    chat_id     uuid not null references chats(id) on delete cascade,
    role        text not null check (role in ('user', 'assistant')),
    content     text not null,
    created_at  timestamptz not null default now()
);

-- One job = one "Solve it" run of the agent graph.
create table if not exists jobs (
    id          uuid primary key default gen_random_uuid(),
    chat_id     uuid not null references chats(id) on delete cascade,
    status      text not null default 'queued'
                check (status in ('queued', 'running', 'review', 'done', 'escalated', 'failed', 'cancelled')),
    state       jsonb not null default '{}'::jsonb,   -- latest copy of the graph state
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);

-- The event log = the trace panel. One row per agent step.
-- job_id is empty for Explain-mode steps (they run before any job exists).
create table if not exists events (
    id          bigint generated always as identity primary key,
    chat_id     uuid not null references chats(id) on delete cascade,
    job_id      uuid references jobs(id) on delete cascade,
    agent       text not null,              -- researcher, tester, coder, reviewer, chat, system
    tool        text,                       -- search_code, read_file, run_tests, ... (empty if none)
    input       jsonb not null default '{}'::jsonb,
    output      jsonb not null default '{}'::jsonb,
    created_at  timestamptz not null default now()
);

create index if not exists messages_chat_idx on messages (chat_id, created_at);
create index if not exists jobs_chat_idx     on jobs (chat_id);
create index if not exists events_chat_idx   on events (chat_id, id);
create index if not exists events_job_idx    on events (job_id, id);

-- Lock the tables from the public API. Only our backend (secret key) can read/write.
-- RLS on + no policies = the public "anon"/publishable key sees nothing.
alter table chats    enable row level security;
alter table messages enable row level security;
alter table jobs     enable row level security;
alter table events   enable row level security;