-- Additive: owner-agnostic partner access (the other person's access to this tab).
--   hidden = they can't see the tab or its expenses
--   view   = they can see it, not add/edit
--   edit   = "View + add": they can see it and add expenses (and edit/delete their own)
-- For Deepen-owned or shared tabs this is DeShea's access (copied from deshea_access, so
-- Tools stays View only and Spark stays Hidden). For DeShea-owned tabs this is Deepen's
-- access; existing ones are set to 'edit' so he can still see and add, matching prior behavior.
-- deshea_access is kept in the schema and stays in sync on Deepen/shared tabs for older builds.
-- NOTE: enforced in the app UI only. Both people share ONE Supabase login, so RLS cannot tell
-- them apart. True enforcement needs each person to have their own login (then RLS can key on auth.uid()).
alter table public.expense_tabs
  add column if not exists partner_access text not null default 'hidden';

do $$ begin
  alter table public.expense_tabs
    add constraint expense_tabs_partner_access_check check (partner_access in ('hidden','view','edit'));
exception when duplicate_object then null; end $$;

-- Preserve existing DeShea levels (Tools = view, Spark = hidden, previously shared = edit).
update public.expense_tabs
  set partner_access = deshea_access
  where deshea_access in ('hidden', 'view', 'edit');

-- DeShea-owned tabs were fully visible and usable by Deepen.
update public.expense_tabs
  set partner_access = 'edit'
  where owner = 'DeShea';
