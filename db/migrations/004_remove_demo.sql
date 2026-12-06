-- Demo özelliği tamamen kaldırıldı. Kalan demo verisi bir kez silinir ve demo işaret sütunları kaldırılır.
-- Yalnızca is_demo işaretli gruplar ve hesaplar etkilenir; gerçek kullanıcılar ve grupları olduğu gibi kalır.

-- Bağımlılık sırasıyla: önce üyelere bağlı kayıtlar, sonra grubun kendisi.
delete from payments where group_id in (select id from groups where is_demo);
delete from manual_payment_reports where group_id in (select id from groups where is_demo);
delete from payment_requests where group_id in (select id from groups where is_demo);
delete from expenses where group_id in (select id from groups where is_demo);
delete from receipts where group_id in (select id from groups where is_demo);
delete from recurring_rules where group_id in (select id from groups where is_demo);
delete from groups where is_demo;
delete from users where is_demo;

alter table groups drop column is_demo;
alter table users drop column is_demo;
