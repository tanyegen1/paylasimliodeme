-- Yönetici paneli (iç CRM).
-- Kullanıcının son görülme zamanı (oturum silinse de kalır). Saatte en çok bir kez güncellenir.
alter table users add column if not exists last_seen_at timestamptz;
update users u set last_seen_at = s.m
  from (select user_id, max(last_seen_at) m from sessions group by user_id) s
  where s.user_id = u.id and u.last_seen_at is null;
create index if not exists users_last_seen_idx on users(last_seen_at);
create index if not exists users_created_idx on users(created_at);

-- Yönetici oturumu: normal oturumdan ayrı, kısa ömürlü. Çerezdeki belirtecin yalnızca SHA-256 özeti saklanır.
create table if not exists admin_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists admin_sessions_user_idx on admin_sessions(user_id);

-- Yönetici işlemleri günlüğü (giriş denemeleri, görüntülenen kullanıcı, not). IP yalnızca geri döndürülemez özet olarak.
create table if not exists admin_audit (
  id bigserial primary key,
  user_id uuid references users(id) on delete set null,
  action text not null check (action in ('login_ok','login_fail','login_locked','logout','view_user','note_add','note_delete')),
  target_user_id uuid references users(id) on delete set null,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_user_idx on admin_audit(user_id, action, created_at desc);
create index if not exists admin_audit_created_idx on admin_audit(created_at desc);

-- Kullanıcıya iç not (yalnızca yöneticiler görür; kullanıcıya gösterilmez).
create table if not exists admin_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  author_user_id uuid references users(id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists admin_notes_user_idx on admin_notes(user_id, created_at desc);
