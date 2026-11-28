"use client";

import {
  format, startOfMonth, endOfMonth, subMonths, startOfYear, endOfYear, subYears,
} from "date-fns";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Expense, ExpenseItem, ExpenseTab, Payer, TabAccess } from "@/lib/types";

// ─── Date filter ──────────────────────────────────────────────────────────────

export type RangePreset =
  | "all" | "this_month" | "last_month" | "last_3_months" | "ytd" | "last_year" | "custom";

export const RANGE_PRESETS: { value: RangePreset; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "last_3_months", label: "Last 3 months" },
  { value: "ytd", label: "Year to date" },
  { value: "last_year", label: "Last year" },
  { value: "custom", label: "Custom range" },
];

export interface DateRange {
  preset: RangePreset;
  start: string | null; // yyyy-MM-dd inclusive
  end: string | null;   // yyyy-MM-dd inclusive
}

export const ALL_TIME: DateRange = { preset: "all", start: null, end: null };

const ymd = (d: Date) => format(d, "yyyy-MM-dd");

export function rangeForPreset(preset: RangePreset, custom?: { start?: string; end?: string }): DateRange {
  const now = new Date();
  switch (preset) {
    case "this_month": return { preset, start: ymd(startOfMonth(now)), end: ymd(endOfMonth(now)) };
    case "last_month": {
      const lm = subMonths(now, 1);
      return { preset, start: ymd(startOfMonth(lm)), end: ymd(endOfMonth(lm)) };
    }
    case "last_3_months": return { preset, start: ymd(startOfMonth(subMonths(now, 2))), end: ymd(endOfMonth(now)) };
    case "ytd": return { preset, start: ymd(startOfYear(now)), end: ymd(now) };
    case "last_year": {
      const ly = subYears(now, 1);
      return { preset, start: ymd(startOfYear(ly)), end: ymd(endOfYear(ly)) };
    }
    case "custom": return { preset, start: custom?.start || null, end: custom?.end || null };
    default: return ALL_TIME;
  }
}

export function rangeLabel(r: DateRange): string {
  if (r.preset === "custom") {
    if (r.start && r.end) return `${fmt(r.start)} – ${fmt(r.end)}`;
    if (r.start) return `Since ${fmt(r.start)}`;
    if (r.end) return `Through ${fmt(r.end)}`;
    return "All time";
  }
  return RANGE_PRESETS.find(p => p.value === r.preset)?.label ?? "All time";
}

function fmt(s: string) {
  return format(new Date(s + "T12:00:00"), "MMM d, yyyy");
}

export function inRange(e: Expense, r: DateRange) {
  if (r.start && e.expense_date < r.start) return false;
  if (r.end && e.expense_date > r.end) return false;
  return true;
}

// ─── Current user & visibility (app-level; both people share one login) ──────

export function getCurrentUser(): Payer {
  if (typeof window === "undefined") return "Deepen";
  const v = localStorage.getItem("current_user");
  return v === "DeShea" ? "DeShea" : "Deepen";
}

export function accessOptions(partner: Payer): { value: TabAccess; label: string; short: string; help: string }[] {
  const they = partner === "DeShea" ? "She" : "He";
  const their = partner === "DeShea" ? "her" : "his";
  return [
    { value: "hidden", label: "Hidden", short: "Hidden", help: `${partner} can't see this tab or its expenses.` },
    { value: "view", label: "View only", short: "View only", help: `${partner} can see the tab and its expenses, but can't add or change anything.` },
    { value: "edit", label: "View + add", short: "View + add", help: `${partner} can see the tab and add expenses to it. ${they} can only edit or delete ${their} own.` },
  ];
}

/** Default options (DeShea as partner). Prefer accessOptions(partner) when the partner is known. */
export const ACCESS_OPTIONS = accessOptions("DeShea");

/** Who owns / controls this tab. "shared" tabs are Deepen's to control. */
export function tabOwner(tab: ExpenseTab): Payer {
  return tab.owner === "DeShea" ? "DeShea" : "Deepen";
}

/** The other person, whose access the owner can set. */
export function accessPartner(tab: ExpenseTab): Payer {
  return tabOwner(tab) === "DeShea" ? "Deepen" : "DeShea";
}

export function canControlAccess(tab: ExpenseTab | undefined | null, user: Payer) {
  return !!tab && tabOwner(tab) === user;
}

/** The partner's access level for a tab. Falls back to deshea_access / owner if the new column isn't there yet. */
export function partnerAccess(tab: ExpenseTab | undefined | null): TabAccess {
  if (!tab) return "hidden";
  if (tab.partner_access) return tab.partner_access;
  if (tab.owner === "DeShea") return "edit"; // Deepen could already see and add to her tabs
  if (tab.deshea_access) return tab.deshea_access;
  return tab.owner === "shared" ? "edit" : "hidden";
}

/** @deprecated Use partnerAccess. Same value: the partner's access to the tab. */
export function tabAccess(tab: ExpenseTab | undefined | null): TabAccess {
  return partnerAccess(tab);
}

export function accessLabel(a: TabAccess) {
  return ACCESS_OPTIONS.find(o => o.value === a)?.short ?? "Hidden";
}

/** Current user's effective access on a tab. The owner always has "edit". */
export function myAccess(tab: ExpenseTab | undefined | null, user: Payer): TabAccess {
  if (!tab) return "edit";
  if (tabOwner(tab) === user) return "edit";
  return partnerAccess(tab);
}

/** Tab is visible to the partner (view or view + add). */
export function isTabShared(tab: ExpenseTab | undefined | null) {
  return partnerAccess(tab) !== "hidden";
}

/** Tabs a user can see. The owner always sees their tab; the partner sees it unless it's Hidden. */
export function visibleTabs(tabs: ExpenseTab[], user: Payer) {
  return tabs.filter(t => tabOwner(t) === user || partnerAccess(t) !== "hidden");
}

/** Can this user add expenses to this tab? Owner always; partner only with "View + add". */
export function canAddToTab(tab: ExpenseTab | undefined | null, user: Payer) {
  if (!tab) return true;
  return myAccess(tab, user) === "edit";
}

/** Tabs a user may add expenses to. */
export function addableTabs(tabs: ExpenseTab[], user: Payer) {
  return tabs.filter(t => canAddToTab(t, user));
}

/** Owner can change any expense on their tab. Partner with "View + add" can only change expenses they paid. */
export function canModifyExpense(e: Expense, tabsById: Map<string, ExpenseTab>, user: Payer) {
  if (!e.tab_id) return e.paid_by === user || user === "Deepen";
  const tab = tabsById.get(e.tab_id);
  if (!tab) return e.paid_by === user || user === "Deepen";
  if (tabOwner(tab) === user) return true;
  if (partnerAccess(tab) !== "edit") return false;
  return e.paid_by === user;
}

/** You can see expenses you paid, ones in a tab you own or that's shared with you, and (for DeShea) ones marked shared. */
export function canSee(e: Expense, tabsById: Map<string, ExpenseTab>, user: Payer) {
  if (e.paid_by === user) return true;
  if (user === "DeShea" && e.shared) return true;
  if (!e.tab_id) return user === "Deepen";
  const tab = tabsById.get(e.tab_id);
  if (!tab) return user === "Deepen";
  if (tabOwner(tab) === user) return true;
  return partnerAccess(tab) !== "hidden";
}

/** Set the partner's access for a tab. Keeps deshea_access and the legacy owner flag in sync on Deepen/shared tabs. */
export async function setTabAccess(supabase: SupabaseClient, tab: ExpenseTab, access: TabAccess) {
  const owner = tab.owner === "DeShea" ? "DeShea" : access === "hidden" ? "Deepen" : "shared";
  const row: Record<string, unknown> = { partner_access: access, owner };
  if (tab.owner !== "DeShea") row.deshea_access = access;
  let { error } = await supabase.from("expense_tabs").update(row).eq("id", tab.id);
  if (isMissingColumn(error)) {
    const fallback: Record<string, unknown> = { owner };
    if (tab.owner !== "DeShea") fallback.deshea_access = access;
    ({ error } = await supabase.from("expense_tabs").update(fallback).eq("id", tab.id));
    if (isMissingColumn(error)) {
      ({ error } = await supabase.from("expense_tabs").update({ owner }).eq("id", tab.id));
    }
  }
  return { error };
}

// ─── Writes that survive a missing migration ─────────────────────────────────

const NEW_COLUMNS = [
  "shared", "vendor", "source", "source_ref", "receipt_path",
  "items", "thumbnail_url", "order_number", "store", "store_location", "subtotal", "tax", "purchased_at",
] as const;

function isMissingColumn(err: { code?: string; message?: string } | null) {
  if (!err) return false;
  return err.code === "PGRST204" || err.code === "42703" || /column .* (does not exist|could not find)/i.test(err.message ?? "")
    || /Could not find the '.*' column/i.test(err.message ?? "");
}

function stripNew<T extends Record<string, unknown>>(row: T): T {
  const copy = { ...row };
  for (const c of NEW_COLUMNS) delete (copy as Record<string, unknown>)[c];
  return copy;
}


export async function insertExpenses(supabase: SupabaseClient, rows: Record<string, unknown>[]) {
  let { error } = await supabase.from("expenses").insert(rows);
  if (isMissingColumn(error)) {
    ({ error } = await supabase.from("expenses").insert(rows.map(stripNew)));
  }
  return { error };
}

export async function updateExpense(supabase: SupabaseClient, id: string, patch: Record<string, unknown>) {
  let { error } = await supabase.from("expenses").update(patch).eq("id", id);
  if (isMissingColumn(error)) {
    const stripped = stripNew(patch);
    if (Object.keys(stripped).length === 0) {
      return { error: { message: "Sharing needs the database update (migration) applied first." } };
    }
    ({ error } = await supabase.from("expenses").update(stripped).eq("id", id));
  }
  return { error };
}

// ─── Receipts ────────────────────────────────────────────────────────────────

export function isPdf(url: string | null | undefined) {
  return !!url && /\.pdf($|\?)/i.test(url);
}

export async function uploadReceipt(supabase: SupabaseClient, file: File, kind: "receipt" | "scan" = "receipt") {
  const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase();
  const folder = kind === "scan" ? "receipts/scans" : "receipts";
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  const { error } = await supabase.storage.from("receipts").upload(path, file, {
    contentType: file.type || (ext === "pdf" ? "application/pdf" : "image/jpeg"),
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from("receipts").getPublicUrl(path);
  return { url: data.publicUrl, path };
}

// ─── Line items & thumbnails ─────────────────────────────────────────────────

export function itemsOf(e: Expense): ExpenseItem[] {
  return Array.isArray(e.items) ? e.items : [];
}

const BRANDS: [RegExp, string][] = [
  [/\bmilwaukee\b/i, "Milwaukee"], [/\bryobi\b/i, "Ryobi"], [/\bridgid\b/i, "RIDGID"],
  [/\bklein\b/i, "Klein"], [/\bde\s*walt\b/i, "DeWalt"], [/\bhusky\b/i, "Husky"],
  [/\bdiablo\b/i, "Diablo"], [/\bcoast\b/i, "Coast"], [/\bhdx\b/i, "HDX"],
  [/\bmakita\b/i, "Makita"], [/\bbosch\b/i, "Bosch"], [/\bstanley\b/i, "Stanley"],
  [/\bcraftsman\b/i, "Craftsman"], [/\bwerner\b/i, "Werner"], [/\bchannel(?:lock)?\b/i, "Channellock"],
  [/\bwera\b/i, "Wera"], [/\bfluke\b/i, "Fluke"], [/\bgreenlee\b/i, "Greenlee"],
  [/\bideal\b/i, "Ideal"], [/\bempire\b/i, "Empire"], [/\bstarrett\b/i, "Starrett"],
  [/\bsnow\s*joe\b/i, "Snow Joe"],
];

/** Brand taken from a line-item name; "Other" if none is recognized. */
export function itemBrand(name: string): string {
  for (const [re, label] of BRANDS) if (re.test(name)) return label;
  return "Other";
}

/** Rough type for a tool / supply line item, used on single-category stats. */
export function itemType(name: string): string {
  const n = name.toLowerCase();
  if (/\b(gloves?|safety\s+glasses|ear\s*plugs?|knee\s*pads?|respirator)\b/.test(n)) return "Safety & PPE";
  if (/\b(tool\s+bag|tool\s+belt|pouch|tote bag|bag combo)\b/.test(n)) return "Bags & storage";
  if (/\b(batter(?:y|ies)|charger|power\s+source)\b/.test(n)) return "Batteries & chargers";
  if (/\b(blade set|blades?\b|bit set|drilling set|screwdriving bits|utility blade|saw blade)/.test(n)) return "Consumables";
  if (/\b(tester|voltage|detector|test lead|multimeter|gfci|receptacle test)\b/.test(n)) return "Testers & meters";
  if (/\b(flashlight|headlamp|lantern|work light)\b/.test(n)) return "Lighting";
  if (/\b(sawzall|reciprocating saw|circular saw|impact driver|angle grinder|m18 fuel|oscillating multi-tool(?! blade)|drill kit|power tool)\b/.test(n)) return "Power tools";
  if (/\b(extension cord|attachment|bit holder)\b/.test(n)) return "Accessories";
  if (/\b(cutter|wrench|screwdriver|stripper|pliers?|socket|hook|pick|nut driver|multi-tool|cutting tool|hammer|knife|tubing)\b/.test(n)) return "Hand tools";
  return "Other";
}

export function includedItems(e: Expense): ExpenseItem[] {
  return itemsOf(e).filter(i => !i.excluded);
}

/** Spend grouped by brand or type from receipt line items (excluded lines skipped). */
export function lineItemBreakdown(rows: Expense[], kind: "brand" | "type") {
  const m = new Map<string, { name: string; value: number; count: number }>();
  for (const e of rows) {
    for (const it of includedItems(e)) {
      const name = kind === "brand" ? itemBrand(it.name) : itemType(it.name);
      const cur = m.get(name) ?? { name, value: 0, count: 0 };
      cur.value += Number(it.line_total) || 0;
      cur.count += 1;
      m.set(name, cur);
    }
  }
  return Array.from(m.values()).map(r => ({ ...r, value: +r.value.toFixed(2) })).sort((a, b) => b.value - a.value);
}

export function topLineItem(rows: Expense[]): { name: string; amount: number } | null {
  let best: { name: string; amount: number } | null = null;
  for (const e of rows) {
    for (const it of includedItems(e)) {
      const amt = Number(it.line_total) || 0;
      if (!best || amt > best.amount) best = { name: it.name, amount: amt };
    }
  }
  if (best) return best;
  const biggest = rows.reduce<Expense | null>((m, e) => (!m || e.amount > m.amount ? e : m), null);
  return biggest ? { name: biggest.description, amount: biggest.amount } : null;
}


export function isImageUrl(url: string | null | undefined) {
  return !!url && !isPdf(url);
}

/** Row thumbnail: stored thumbnail → first item photo → receipt image (not PDF) → null (icon). */
export function thumbOf(e: Expense): string | null {
  if (e.thumbnail_url) return e.thumbnail_url;
  const first = itemsOf(e).find(i => i.image_url && !i.excluded);
  if (first?.image_url) return first.image_url;
  if (isImageUrl(e.receipt_url)) return e.receipt_url!;
  return null;
}

/** Thumbnail to store when saving items: first included item with a photo, else null (UI falls back to receipt). */
export function thumbnailForItems(items: ExpenseItem[]): string | null {
  return items.find(i => i.image_url && !i.excluded)?.image_url ?? null;
}

/** Best-effort product photo lookup via /api/product-image (product link, image link, or name/SKU). */
export async function lookupProductImage(input: { url?: string; q?: string }): Promise<string | null> {
  const params = new URLSearchParams();
  if (input.url) params.set("url", input.url);
  if (input.q) params.set("q", input.q);
  try {
    const res = await fetch(`/api/product-image?${params}`, { cache: "no-store" });
    if (!res.ok) return null;
    const j = await res.json();
    return typeof j.image === "string" ? j.image : null;
  } catch { return null; }
}

// ─── Stats helpers ───────────────────────────────────────────────────────────

export function sum(list: Expense[]) {
  return list.reduce((s, e) => s + Number(e.amount), 0);
}

export function vendorOf(e: Expense) {
  return (e.vendor && e.vendor.trim()) || e.description.split(/[-–—:(]/)[0].trim() || "Unknown";
}

export function toCsv(rows: Expense[], tabsById: Map<string, ExpenseTab>) {
  const head = ["date", "tab", "paid_by", "vendor", "description", "category", "amount", "shared", "notes", "receipt_url"];
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = rows.map(e => [
    e.expense_date, e.tab_id ? tabsById.get(e.tab_id)?.name ?? "" : "", e.paid_by, vendorOf(e),
    e.description, e.category, Number(e.amount).toFixed(2), e.shared ? "yes" : "no", e.notes ?? "", e.receipt_url ?? "",
  ].map(esc).join(","));
  return [head.join(","), ...lines].join("\n");
}
