-- Tekrarlayan giderler: günlük ve yıllık sıklık; yalnızca seçilen üyeler arasında bölme.
-- participant_member_ids boşsa (null) eskisi gibi tüm aktif üyeler arasında bölünür.
alter table recurring_rules drop constraint if exists recurring_rules_frequency_check;
alter table recurring_rules add constraint recurring_rules_frequency_check
  check (frequency in ('daily', 'weekly', 'monthly', 'yearly'));
alter table recurring_rules add column if not exists participant_member_ids uuid[];
