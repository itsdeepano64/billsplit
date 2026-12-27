-- Transfers: keep the exact time, the OnePay transaction id, status, and pocket.
-- Non-destructive: transfer_date (date) stays as is.
alter table public.transfers add column if not exists transferred_at timestamptz;
alter table public.transfers add column if not exists source_ref text;
alter table public.transfers add column if not exists status text;
alter table public.transfers add column if not exists pocket text;
create unique index if not exists transfers_source_ref_uidx on public.transfers (source_ref) where source_ref is not null;
