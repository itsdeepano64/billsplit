"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  APPEARANCE_COOKIE, APPEARANCE_KEY, DEFAULT_PACK, isPackId, packById, parseAppearance,
} from "@/lib/appearance";

export const APPEARANCE_EVENT = "bs-appearance";

/** Apply a pack to <html> and remember it in a cookie (used by the server on the next load). */
export function applyPack(pack: string) {
  const id = isPackId(pack) ? pack : DEFAULT_PACK;
  const el = document.documentElement;
  if (el.dataset.pack !== id) el.dataset.pack = id;
  el.dataset.mode = packById(id).mode;
  try {
    document.cookie = `${APPEARANCE_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
    localStorage.setItem(APPEARANCE_COOKIE, id);
  } catch {}
  window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT, { detail: id }));
}

/**
 * Keeps the shared appearance pack in sync on this device:
 *  - checks the database on mount, when the tab becomes visible, and every 20s
 *  - listens to Supabase realtime changes on app_settings when available
 */
export default function AppearanceSync() {
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    async function check() {
      try {
        const { data, error } = await supabase
          .from("app_settings")
          .select("value")
          .eq("key", APPEARANCE_KEY)
          .maybeSingle();
        if (cancelled || error) return;
        applyPack(parseAppearance(data?.value).pack);
      } catch {}
    }

    check();
    const interval = setInterval(check, 20000);
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    const channel = supabase
      .channel("appearance-pack")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "app_settings", filter: `key=eq.${APPEARANCE_KEY}` },
        (payload) => {
          const row = payload.new as { value?: string | null } | null;
          if (payload.eventType === "DELETE") applyPack(DEFAULT_PACK);
          else if (row) applyPack(parseAppearance(row.value).pack);
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      supabase.removeChannel(channel);
    };
  }, []);

  return null;
}
