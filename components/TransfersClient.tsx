"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatCurrency, cn } from "@/lib/utils";
import type { Transfer, TransferDirection, TransferMethod } from "@/lib/types";
import {
  Plus, X, ArrowRight, ArrowUpRight, ArrowDownLeft, Trash2, Search,
  Pencil, Check, Scale, Filter,
} from "lucide-react";

interface Props { transfers: Transfer[]; }

const METHODS = ["OnePay", "Bank Transfer", "Apple Pay", "Cash"] as const;
const TZ = "America/Chicago";

// ─── Chicago time helpers ─────────────────────────────────────
const dtfDate = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" });
const dtfTime = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const dtfMonthKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" });
const dtfFull = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const dtfParts = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

function chicagoParts(d: Date) {
  const p: Record<string, string> = {};
  for (const part of dtfParts.formatToParts(d)) p[part.type] = part.value;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute };
}

/** Chicago calendar date (YYYY-MM-DD) for an instant. */
function chicagoDate(d: Date): string {
  const p = chicagoParts(d);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/** Value for <input type="datetime-local"> in Chicago wall time. */
function toChicagoInput(d: Date): string {
  const p = chicagoParts(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}

/** Interpret a datetime-local value as Chicago wall time and return the UTC instant. */
function fromChicagoInput(v: string): Date {
  const [date, time] = v.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = (time ?? "12:00").split(":").map(Number);
  const wanted = Date.UTC(y, m - 1, d, h, mi);
  let guess = wanted;
  for (let i = 0; i < 3; i++) {
    const p = chicagoParts(new Date(guess));
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi);
    const diff = wanted - shown;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

/** Parse a plain YYYY-MM-DD as a local noon date so the day never shifts. */
function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, 12);
}

function monthKeyOf(t: Transfer): string {
  if (t.transferred_at) return dtfMonthKey.format(new Date(t.transferred_at));
  return t.transfer_date.slice(0, 7);
}

function monthNameOf(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1, 12).toLocaleDateString("en-US", { month: "long" });
}

function monthLabelOf(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1, 12).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function whenLabel(t: Transfer): string {
  if (t.transferred_at) {
    const d = new Date(t.transferred_at);
    return `${dtfDate.format(d)} · ${dtfTime.format(d)}`;
  }
  return parseDay(t.transfer_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function sortValue(t: Transfer): number {
  if (t.transferred_at) return new Date(t.transferred_at).getTime();
  return parseDay(t.transfer_date).getTime();
}

const isFromDeepen = (t: Transfer) => t.direction === "Deepen→DeShea";

export default function TransfersClient({ transfers: initial }: Props) {
  const router = useRouter();
  const supabase = createClient();

  const [rows, setRows] = useState<Transfer[]>(initial);
  useEffect(() => { setRows(initial); }, [initial]);

  // Filters
  const [dirFilter, setDirFilter] = useState<"all" | TransferDirection>("all");
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [query, setQuery] = useState("");

  // Log form
  const [showForm, setShowForm] = useState(false);
  const [amount, setAmount] = useState("");
  const [when, setWhen] = useState(() => toChicagoInput(new Date()));
  const [direction, setDirection] = useState<TransferDirection>("DeShea→Deepen");
  const [method, setMethod] = useState<TransferMethod>("OnePay");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Inline note editing + delete confirm
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const years = useMemo(() => {
    const set = new Set(rows.map((t) => monthKeyOf(t).slice(0, 4)));
    return Array.from(set).sort().reverse();
  }, [rows]);

  // Month options follow the selected year.
  const months = useMemo(() => {
    const set = new Set(rows.map(monthKeyOf));
    return Array.from(set)
      .filter((m) => yearFilter === "all" || m.startsWith(yearFilter + "-"))
      .sort()
      .reverse();
  }, [rows, yearFilter]);

  function changeYear(y: string) {
    setYearFilter(y);
    if (y !== "all" && monthFilter !== "all" && !monthFilter.startsWith(y + "-")) {
      setMonthFilter("all");
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((t) => dirFilter === "all" || t.direction === dirFilter)
      .filter((t) => yearFilter === "all" || monthKeyOf(t).startsWith(yearFilter + "-"))
      .filter((t) => monthFilter === "all" || monthKeyOf(t) === monthFilter)
      .filter((t) => {
        if (!q) return true;
        const hay = [
          t.notes ?? "",
          String(t.amount),
          formatCurrency(t.amount),
          whenLabel(t),
          t.transferred_at ? dtfFull.format(new Date(t.transferred_at)) : "",
          t.transfer_date,
          t.method,
          t.direction.replace("→", " to "),
          t.status ?? "",
          t.pocket ?? "",
        ].join(" ").toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => sortValue(b) - sortValue(a));
  }, [rows, dirFilter, yearFilter, monthFilter, query]);

  const isFiltered = dirFilter !== "all" || yearFilter !== "all" || monthFilter !== "all" || query.trim() !== "";

  const stats = useMemo(() => {
    let sent = 0, sentN = 0, recv = 0, recvN = 0;
    for (const t of filtered) {
      const amt = Number(t.amount);
      if (isFromDeepen(t)) { sent += amt; sentN++; } else { recv += amt; recvN++; }
    }
    return { sent, sentN, recv, recvN, net: sent - recv, total: sent + recv };
  }, [filtered]);

  const groups = useMemo(() => {
    const map = new Map<string, Transfer[]>();
    for (const t of filtered) {
      const k = monthKeyOf(t);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(t);
    }
    return Array.from(map.entries())
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([key, items]) => {
        let sent = 0, recv = 0;
        for (const t of items) { if (isFromDeepen(t)) sent += Number(t.amount); else recv += Number(t.amount); }
        return { key, label: monthLabelOf(key), items, sent, recv, net: sent - recv };
      });
  }, [filtered]);

  function clearFilters() {
    setDirFilter("all");
    setYearFilter("all");
    setMonthFilter("all");
    setQuery("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const instant = fromChicagoInput(when);
      const { data, error } = await supabase.from("transfers").insert({
        user_id: user.id,
        amount: parseFloat(amount),
        transfer_date: chicagoDate(instant),
        transferred_at: instant.toISOString(),
        direction, method,
        notes: notes.trim() || null,
      }).select().single();
      if (error) { setFormError(error.message); return; }
      if (data) setRows((prev) => [data as Transfer, ...prev]);
      setShowForm(false);
      setAmount(""); setWhen(toChicagoInput(new Date()));
      setDirection("DeShea→Deepen"); setMethod("OnePay"); setNotes("");
      router.refresh();
    } finally { setSaving(false); }
  }

  function startEdit(t: Transfer) {
    setEditingId(t.id);
    setEditValue(t.notes ?? "");
    setConfirmDeleteId(null);
  }

  async function saveNote(id: string) {
    setSavingNote(true);
    try {
      const value = editValue.trim() || null;
      const { error } = await supabase.from("transfers").update({ notes: value }).eq("id", id);
      if (!error) {
        setRows((prev) => prev.map((t) => (t.id === id ? { ...t, notes: value } : t)));
        setEditingId(null);
        router.refresh();
      }
    } finally { setSavingNote(false); }
  }

  async function handleDelete(id: string) {
    const { error } = await supabase.from("transfers").delete().eq("id", id);
    if (!error) {
      setRows((prev) => prev.filter((t) => t.id !== id));
      setConfirmDeleteId(null);
      router.refresh();
    }
  }

  const sentPct = stats.total > 0 ? (stats.sent / stats.total) * 100 : 50;
  const netLabel = stats.net > 0 ? "Deepen sent more" : stats.net < 0 ? "DeShea sent more" : "Even";

  return (
    <div className="space-y-4">
      {/* ─── Hero summary ─── */}
      <section className="bg-card rounded-2xl border border-border p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Transfers between you two</p>
            <p className="text-sm text-muted-foreground mt-0.5">
              {filtered.length} transfer{filtered.length !== 1 ? "s" : ""} · {formatCurrency(stats.total)} moved
            </p>
          </div>
          {isFiltered && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-full bg-primary/15 text-primary border border-primary/30">
              <Filter className="w-3 h-3" /> Filtered
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
              <ArrowUpRight className="w-3.5 h-3.5" /> Deepen → DeShea
            </div>
            <p className="text-xl font-bold mt-1 tabular-nums">{formatCurrency(stats.sent)}</p>
            <p className="text-[11px] text-muted-foreground">{stats.sentN} transfer{stats.sentN !== 1 ? "s" : ""}</p>
          </div>
          <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-400">
              <ArrowDownLeft className="w-3.5 h-3.5" /> DeShea → Deepen
            </div>
            <p className="text-xl font-bold mt-1 tabular-nums">{formatCurrency(stats.recv)}</p>
            <p className="text-[11px] text-muted-foreground">{stats.recvN} transfer{stats.recvN !== 1 ? "s" : ""}</p>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-muted/60 p-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/15 text-primary flex items-center justify-center flex-shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">Net balance</p>
            <p className="text-xs text-muted-foreground">{netLabel}</p>
          </div>
          <p className="text-lg font-bold tabular-nums">{formatCurrency(Math.abs(stats.net))}</p>
        </div>

        {/* Proportional split bar */}
        <div className="space-y-1.5">
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="bg-emerald-500 transition-all" style={{ width: `${sentPct}%` }} />
            <div className="bg-indigo-500 transition-all" style={{ width: `${100 - sentPct}%` }} />
          </div>
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>Deepen → DeShea {stats.total > 0 ? Math.round(sentPct) : 0}%</span>
            <span>{stats.total > 0 ? Math.round(100 - sentPct) : 0}% DeShea → Deepen</span>
          </div>
        </div>
      </section>

      {/* ─── Log button ─── */}
      <button
        onClick={() => { setWhen(toChicagoInput(new Date())); setShowForm(true); }}
        className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-primary text-primary-foreground font-semibold text-sm transition-all active:scale-[0.98]"
      >
        <Plus className="w-5 h-5" /> Log Transfer
      </button>

      {/* ─── Filters ─── */}
      <section className="space-y-2">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {([
            ["all", "All"],
            ["Deepen→DeShea", "Deepen → DeShea"],
            ["DeShea→Deepen", "DeShea → Deepen"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setDirFilter(key)}
              className={cn(
                "flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors",
                dirFilter === key
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card text-muted-foreground border-border"
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes, amount, date"
            className="w-full bg-card border border-border rounded-xl pl-9 pr-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="Filter by year"
            value={yearFilter}
            onChange={(e) => changeYear(e.target.value)}
            className="w-full min-w-0 bg-card border border-border rounded-xl px-3 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
          >
            <option value="all">All years</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <select
            aria-label="Filter by month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="w-full min-w-0 bg-card border border-border rounded-xl px-3 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
          >
            <option value="all">{yearFilter === "all" ? "All months" : `All of ${yearFilter}`}</option>
            {months.map((m) => <option key={m} value={m}>{yearFilter === "all" ? monthLabelOf(m) : monthNameOf(m)}</option>)}
          </select>
        </div>
        {isFiltered && (
          <button onClick={clearFilters} className="text-xs font-semibold text-primary">Clear filters</button>
        )}
      </section>

      {/* ─── Feed ─── */}
      {filtered.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border p-10 text-center space-y-2">
          <p className="text-3xl">💸</p>
          <p className="font-semibold">{rows.length === 0 ? "No transfers yet" : "No transfers match"}</p>
          <p className="text-sm text-muted-foreground">
            {rows.length === 0 ? "Log money moving between you two" : "Try clearing the filters"}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.key} className="space-y-2">
              <div className="flex items-end justify-between px-1">
                <h3 className="text-sm font-bold">{g.label}</h3>
                <p className="text-[10px] text-muted-foreground tabular-nums">
                  <span className="text-emerald-400">{formatCurrency(g.sent)}</span>
                  {" · "}
                  <span className="text-indigo-400">{formatCurrency(g.recv)}</span>
                  {" · net "}
                  {g.net < 0 ? "-" : ""}{formatCurrency(Math.abs(g.net))}
                </p>
              </div>
              <div className="bg-card rounded-2xl border border-border divide-y divide-border overflow-hidden">
                {g.items.map((t) => {
                  const fromDeepen = isFromDeepen(t);
                  const from = fromDeepen ? "Deepen" : "DeShea";
                  const to = fromDeepen ? "DeShea" : "Deepen";
                  const editing = editingId === t.id;
                  const confirming = confirmDeleteId === t.id;
                  return (
                    <div key={t.id} className="px-3.5 py-3">
                      <div className="flex items-start gap-3">
                        <div className={cn(
                          "flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center text-[11px] font-bold",
                          fromDeepen ? "bg-emerald-500/15 text-emerald-400" : "bg-indigo-500/15 text-indigo-400"
                        )}>
                          {fromDeepen ? "D" : "DS"}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className={cn("text-xs font-bold", fromDeepen ? "text-emerald-400" : "text-indigo-400")}>{from}</span>
                            <ArrowRight className="w-3 h-3 text-muted-foreground" />
                            <span className={cn("text-xs font-bold", fromDeepen ? "text-indigo-400" : "text-emerald-400")}>{to}</span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">{whenLabel(t)}</p>
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">{t.method}</span>
                            {t.pocket && (
                              <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">{t.pocket}</span>
                            )}
                            {t.status && (
                              <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded-full">{t.status}</span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1 flex-shrink-0">
                          <p className="font-bold text-sm tabular-nums">
                            {formatCurrency(Number(t.amount))}
                          </p>
                          <div className="flex items-center gap-0.5">
                            <button
                              onClick={() => startEdit(t)}
                              aria-label="Edit note"
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => { setConfirmDeleteId(confirming ? null : t.id); setEditingId(null); }}
                              aria-label="Delete transfer"
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {editing ? (
                        <div className="flex items-center gap-1.5 mt-2 pl-[52px]">
                          <input
                            autoFocus
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Enter") saveNote(t.id); if (e.key === "Escape") setEditingId(null); }}
                            placeholder="Add a note"
                            className="flex-1 min-w-0 bg-muted border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                          />
                          <button
                            onClick={() => saveNote(t.id)}
                            disabled={savingNote}
                            aria-label="Save note"
                            className="w-7 h-7 flex items-center justify-center rounded-lg bg-primary text-primary-foreground disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel"
                            className="w-7 h-7 flex items-center justify-center rounded-lg bg-muted text-muted-foreground"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : t.notes ? (
                        <button onClick={() => startEdit(t)} className="block text-left text-xs text-foreground/80 mt-1.5 pl-[52px] italic">
                          “{t.notes}”
                        </button>
                      ) : null}

                      {confirming && (
                        <div className="mt-2 ml-[52px] flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2">
                          <span className="text-xs">Delete this transfer?</span>
                          <div className="flex gap-1.5">
                            <button onClick={() => setConfirmDeleteId(null)} className="text-xs px-2 py-1 rounded-md bg-muted">Cancel</button>
                            <button onClick={() => handleDelete(t.id)} className="text-xs px-2 py-1 rounded-md bg-destructive text-destructive-foreground font-semibold">Delete</button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Log Transfer Modal */}
      {showForm && <BodyScrollLock />}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowForm(false)} />
          <div
            className="relative w-full max-w-lg bg-card rounded-t-3xl border-t border-x border-border flex flex-col animate-fade-in"
            style={{ maxHeight: "min(92dvh, 92vh)" }}
            onTouchMove={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 pt-5 pb-3 flex-shrink-0">
              <div className="w-10 h-1 bg-foreground/20 rounded-full absolute top-3 left-1/2 -translate-x-1/2" />
              <h2 className="text-lg font-bold">Log Transfer</h2>
              <button onClick={() => setShowForm(false)} className="w-8 h-8 flex items-center justify-center rounded-full bg-muted">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 px-5" style={{ paddingBottom: "max(2rem, env(safe-area-inset-bottom))", overscrollBehavior: "contain" }}>
              <form onSubmit={handleSubmit} className="space-y-4 pb-2">
                <div className="space-y-1.5">
                  <label className={labelCls}>Amount</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground font-semibold">$</span>
                    <input type="number" step="0.01" min="0.01" required value={amount}
                      onChange={(e) => setAmount(e.target.value)} placeholder="0.00"
                      className="w-full bg-muted border border-border rounded-xl pl-8 pr-4 py-4 text-foreground text-lg font-semibold focus:outline-none focus:ring-2 focus:ring-primary/50" />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className={labelCls}>Direction</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["DeShea→Deepen", "Deepen→DeShea"] as const).map((d) => {
                      const [from, to] = d.split("→");
                      const active = direction === d;
                      const isFromDeShea = from === "DeShea";
                      return (
                        <button key={d} type="button" onClick={() => setDirection(d)}
                          className={cn(
                            "flex flex-col items-center gap-1.5 py-3 rounded-xl border text-xs font-semibold transition-all",
                            active
                              ? isFromDeShea ? "bg-indigo-500/20 border-indigo-500/50 text-indigo-300" : "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                              : "bg-muted border-border text-muted-foreground"
                          )}>
                          <div className="flex items-center gap-1">
                            <span>{from}</span>
                            <ArrowRight className="w-3 h-3" />
                            <span>{to}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className={labelCls}>Date and time (Chicago)</label>
                  <input type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} className={inputCls} />
                </div>

                <div className="space-y-1.5">
                  <label className={labelCls}>Method</label>
                  <select value={method} onChange={(e) => setMethod(e.target.value as TransferMethod)} className={inputCls}>
                    {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className={labelCls}>Notes / Reason</label>
                  <input value={notes} onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Splitting rent this month" className={inputCls} />
                </div>

                {formError && <p className="text-xs text-destructive">{formError}</p>}

                <button type="submit" disabled={saving}
                  className="w-full bg-primary text-primary-foreground rounded-xl py-4 font-semibold disabled:opacity-50 transition-all active:scale-[0.98]">
                  {saving ? "Saving…" : "Log Transfer"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BodyScrollLock() {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  return null;
}

const labelCls = "text-xs font-medium text-muted-foreground uppercase tracking-wide";
const inputCls = "w-full bg-muted border border-border rounded-xl px-4 py-3 text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50";
