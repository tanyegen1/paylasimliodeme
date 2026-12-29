-- Google / Apple ile giriş (OpenID Connect). Parola saklanmaz; yalnızca sağlayıcının kişiye verdiği değişmez kimlik (sub).
create table if not exists user_identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  provider text not null check (provider in ('google', 'apple')),
  subject text not null check (length(subject) between 1 and 255),
  email text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  unique (provider, subject),
  unique (user_id, provider)
);
create index if not exists user_identities_user_idx on user_identities (user_id);

-- Yarım kalan giriş denemeleri (10 dk). state yalnızca özet olarak; tarayıcıya bağlama çerezi de özetle eşleşir.
create table if not exists oauth_states (
  state_hash text primary key,
  binding_hash text not null,
  provider text not null check (provider in ('google', 'apple')),
  mode text not null check (mode in ('login', 'link')),
  user_id uuid references users(id) on delete cascade,
  nonce text not null,
  code_verifier text,
  next_path text not null default '/',
  created_at timestamptz not null default now()
);
create index if not exists oauth_states_created_idx on oauth_states (created_at);
