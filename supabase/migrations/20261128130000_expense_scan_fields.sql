-- Additive: fields used when importing a photographed / scanned paper receipt.
--   purchased_at    = exact purchase date and time from the receipt (expense_date stays the date used for filters)
--   store_location  = city / address / store number, alongside the existing store name
--   source          = allow 'scan' in addition to manual, bulk_upload, email
-- Line items already live in expenses.items jsonb. sku is already stored per line; upc is an optional
-- sibling field on the same object (no extra column). The scan image is the receipt file:
--   bucket receipts, path receipts/scans/<timestamp>-<rand>.<ext>
--   expense.receipt_path = that path, expense.receipt_url = its public URL
--   upload via lib/expenses.uploadReceipt(supabase, file, "scan")
--   or the existing receipt-import edge function with expense.source = "scan".
alter table public.expenses
  add column if not exists purchased_at timestamptz,
  add column if not exists store_location text;

alter table public.expenses drop constraint if exists expenses_source_check;
alter table public.expenses
  add constraint expenses_source_check check (source in ('manual','bulk_upload','email','scan'));
