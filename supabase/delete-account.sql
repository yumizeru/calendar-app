-- =====================================================================
-- アカウント削除の前提確認（読み取りが中心。何度実行しても壊れない）
--
-- 実際の削除は Edge Function「delete-account」が行う。
-- この SQL は、関連テーブルが auth.users 削除時に一緒に消えるかを確認する。
-- Supabase ダッシュボード → SQL Editor に貼り付けて Run。
-- =====================================================================

-- ユーザー削除時に消える（または参照が外れる）設定になっているか
select
  c.conrelid::regclass as table_name,
  a.attname as column_name,
  case c.confdeltype
    when 'c' then 'cascade'
    when 'n' then 'set null'
    when 'a' then 'no action'
    when 'r' then 'restrict'
    when 'd' then 'set default'
    else c.confdeltype::text
  end as on_delete
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
where c.contype = 'f'
  and c.confrelid = 'auth.users'::regclass
order by 1, 2;

-- 期待する結果（このリポジトリの schema / shared / batch をすべて実行済みの場合）:
--   user_data.user_id            cascade
--   reminders.user_id            cascade
--   push_subscriptions.user_id   cascade
--   widget_tokens.user_id        cascade
--   user_backups.user_id         cascade
--   notify_queue.user_id         cascade
--   morning_sent.user_id         cascade
--   shared_calendars.owner       cascade   （自分が作った共有カレンダーごと消える）
--   shared_members.user_id       cascade
--   shared_events.updated_by     set null  （他人の共有予定は残し、書いた人だけ外す）
