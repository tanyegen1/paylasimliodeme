-- E-posta ile parola sıfırlama ve e-posta doğrulama; harcamaya belge ekleme kuralı.

alter table users add column if not exists email_verified_at timestamptz;

-- Tek kullanımlık, süreli e-posta bağlantıları. Yalnızca belirtecin SHA-256 özeti saklanır.
-- email: bağlantının gönderildiği adres; hesabın e-postası sonradan değişirse bağlantı geçersiz olur.
create table if not exists email_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  purpose text not null check (purpose in ('reset','verify')),
  token_hash text not null unique,
  email text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists email_tokens_user_idx on email_tokens(user_id, purpose, created_at desc);

-- Grup kuralı: her harcamaya belge (fiş, fatura) eklenmesi zorunlu mu? Varsayılan kapalı.
alter table groups add column if not exists require_attachment boolean not null default false;
