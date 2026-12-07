-- Telefona anlık bildirim (Web Push) ve dekont yükleme.

-- Cihaz başına bir abonelik. Oturuma bağlıdır: çıkış yapılınca ya da oturum kapatılınca
-- o cihaza bildirim gitmesi de durur (paylaşılan telefonda başkasının bildirimleri görünmez).
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  session_id uuid not null references sessions(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  locale text not null default 'tr',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists push_subscriptions_user_idx on push_subscriptions(user_id);

-- Bildirim kutusu aynı zamanda gönderim kuyruğu: push_status yalnızca kullanıcının aboneliği varsa dolar.
alter table notifications add column if not exists push_status text check (push_status in ('pending', 'sending', 'sent', 'failed'));
alter table notifications add column if not exists push_attempts int not null default 0;
create index if not exists notifications_push_pending_idx on notifications(created_at) where push_status = 'pending';

-- Bir dekont yalnızca bir ödeme bildirimine eklenebilir.
create unique index if not exists manual_reports_attachment_uq on manual_payment_reports(attachment_id) where attachment_id is not null;
