"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Palette } from "lucide-react";
import { format, parseISO } from "date-fns";
import { createClient } from "@/lib/supabase/client";
import {
  APPEARANCE_KEY, DEFAULT_PACK, PACKS, packById, parseAppearance, type AppearanceSetting,
} from "@/lib/appearance";
import { applyPack, APPEARANCE_EVENT } from "@/components/AppearanceSync";

/** Settings → Appearance: pick one of the 10 shared appearance packs. Both people can change it. */
export default function AppearancePacks() {
  const supabase = createClient();
  const [setting, setSetting] = useState<AppearanceSetting>({ pack: DEFAULT_PACK, by: null, at: null });
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);

  async function load() {
    if (savingRef.current) return; // don't overwrite an in-flight choice with the previous value
    const { data } = await supabase.from("app_settings").select("value").eq("key", APPEARANCE_KEY).maybeSingle();
    if (savingRef.current) return;
    setSetting(parseAppearance(data?.value));
  }

  useEffect(() => {
    // Start from whatever is on screen, then confirm with the database.
    const current = document.documentElement.dataset.pack;
    if (current) setSetting(s => ({ ...s, pack: current }));
    load();
    const onChange = () => load();
    window.addEventListener(APPEARANCE_EVENT, onChange);
    const channel = supabase
      .channel("appearance-pack-settings")
      .on("postgres_changes", { event: "*", schema: "public", table: "app_settings", filter: `key=eq.${APPEARANCE_KEY}` }, () => load())
      .subscribe();
    return () => {
      window.removeEventListener(APPEARANCE_EVENT, onChange);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function choose(id: string) {
    if (id === setting.pack || saving) return;
    const prev = setting;
    const who = localStorage.getItem("current_user");
    const by = who === "Deepen" || who === "DeShea" ? who : null;
    const next: AppearanceSetting = { pack: id, by, at: new Date().toISOString() };
    setSetting(next);
    applyPack(id);
    setSaving(id);
    savingRef.current = true;
    setError(null);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not signed in");
      const { error } = await supabase.from("app_settings").upsert({
        user_id: user.id,
        key: APPEARANCE_KEY,
        value: JSON.stringify(next),
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id,key" });
      if (error) throw error;
    } catch (e) {
      setSetting(prev);
      applyPack(prev.pack);
      setError((e as Error)?.message ?? "Couldn't save the appearance");
    } finally {
      savingRef.current = false;
      setSaving(null);
    }
  }

  const current = packById(setting.pack);
  let changedLine = "";
  if (setting.by) {
    let when = "";
    try { if (setting.at) when = " · " + format(parseISO(setting.at), "MMM d, h:mm a"); } catch {}
    changedLine = `Changed by ${setting.by}${when}`;
  }

  return (
    <div className="p-4 space-y-3 border-b border-border">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold flex items-center gap-2"><Palette className="w-4 h-4 text-primary" /> Appearance packs</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Shared by both of you. Changing it here changes it on the other person&apos;s side too.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Appearance packs">
        {PACKS.map((p) => {
          const selected = p.id === setting.pack;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${p.name}${selected ? ", selected" : ""}`}
              onClick={() => choose(p.id)}
              disabled={!!saving}
              className={`relative text-left rounded-2xl border-2 p-2 transition-all active:scale-[0.98] disabled:opacity-80 ${
                selected ? "border-primary bg-primary/10" : "border-border bg-muted/40"
              }`}
            >
              {/* Mini preview */}
              <div className="rounded-xl overflow-hidden h-[74px] p-2 flex flex-col gap-1.5 border"
                style={{ background: p.swatch.bg, borderColor: "rgba(128,128,128,0.25)" }}>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold" style={{ color: p.swatch.text }}>Bills</span>
                  <span className="w-3 h-3 rounded-full" style={{ background: p.swatch.accent }} />
                </div>
                <div className="rounded-lg px-1.5 py-1 flex items-center justify-between" style={{ background: p.swatch.card }}>
                  <span className="h-1.5 w-10 rounded-full" style={{ background: p.swatch.text, opacity: 0.75 }} />
                  <span className="h-1.5 w-4 rounded-full" style={{ background: p.swatch.accent }} />
                </div>
                <div className="rounded-lg px-1.5 py-1 flex items-center gap-1" style={{ background: p.swatch.card }}>
                  <span className="h-1.5 w-6 rounded-full" style={{ background: p.swatch.text, opacity: 0.5 }} />
                  <span className="ml-auto h-2.5 w-6 rounded-md" style={{ background: p.swatch.accent }} />
                </div>
              </div>
              <div className="flex items-center justify-between gap-1 mt-1.5 px-0.5">
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">{p.name}{p.id === DEFAULT_PACK ? <span className="text-muted-foreground font-normal"> · default</span> : null}</p>
                  <p className="text-[10px] text-muted-foreground truncate">{p.blurb}</p>
                </div>
                {selected && (
                  <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center flex-shrink-0">
                    <Check className="w-3 h-3" strokeWidth={3} />
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-muted-foreground">
        Current: <span className="font-semibold text-foreground">{current.name}</span>
        {changedLine ? ` · ${changedLine}` : ""}
        {saving ? " · saving…" : ""}
      </p>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
