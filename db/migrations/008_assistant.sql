-- Destek asistanı: kullanıcı isterse yüzen asistan düğmesini gizler (varsayılan: görünür, sunucuda açıksa).
alter table users add column if not exists assistant_hidden boolean not null default false;
