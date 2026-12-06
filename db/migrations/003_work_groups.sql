-- "İş / Şirket" grup türü: şirket giderlerini ortaklar arasında tutmak için.
alter table groups drop constraint if exists groups_type_check;
alter table groups add constraint groups_type_check check (type in ('home','trip','meal','event','work','other'));
