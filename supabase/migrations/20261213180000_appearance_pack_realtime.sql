-- Additive: live updates for the shared appearance pack.
-- The pack itself is stored as an app_settings row (key 'appearance_pack', value JSON {pack, by, at}),
-- the same table/shape the home background settings already use. No schema change is needed for that.
-- Adding app_settings to the supabase_realtime publication lets an open app pick up a change made
-- on the other person's side right away. (The app also re-checks on focus and every 20s as a fallback.)
do $$ begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_settings'
  ) then
    alter publication supabase_realtime add table public.app_settings;
  end if;
end $$;

-- Send the full row on UPDATE so filtered realtime listeners still receive the key.
alter table public.app_settings replica identity full;
