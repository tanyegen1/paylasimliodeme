-- İki adımlı doğrulama (TOTP, doğrulama uygulaması). Gizli anahtar APP_SECRET'tan türetilen anahtarla şifreli (AES-256-GCM) saklanır.
alter table users add column if not exists totp_secret_enc text;
alter table users add column if not exists totp_enabled_at timestamptz;
alter table users add column if not exists totp_last_step bigint;       -- aynı kodun ikinci kez kullanılmasını engeller
alter table users add column if not exists totp_pending_enc text;       -- kurulum sürerken (henüz onaylanmamış) anahtar
alter table users add column if not exists totp_pending_at timestamptz;

-- Kurtarma kodları: yalnızca özetleri; her biri tek kullanımlık.
create table if not exists user_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, code_hash)
);

-- Parola (ya da Google/Apple) doğru, ikinci adım bekleniyor. 10 dk, en çok 5 deneme.
create table if not exists login_challenges (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  next_path text not null default '/',
  attempts int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists login_challenges_created_idx on login_challenges (created_at);
