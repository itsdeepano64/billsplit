// Appearance packs: shared household themes. The chosen pack lives in app_settings
// (key "appearance_pack") so both Deepen and DeShea see the same look.

export const APPEARANCE_KEY = "appearance_pack";
export const APPEARANCE_COOKIE = "bs_pack";
export const DEFAULT_PACK = "midnight";

export interface AppearancePack {
  id: string;
  name: string;
  blurb: string;
  mode: "dark" | "light";
  /** Preview swatches: background, card, accent, text */
  swatch: { bg: string; card: string; accent: string; text: string };
}

export const PACKS: AppearancePack[] = [
  { id: "midnight", name: "Midnight", blurb: "The original dark look", mode: "dark",
    swatch: { bg: "#111114", card: "#18181b", accent: "#7c7ff2", text: "#f4f4f5" } },
  { id: "obsidian", name: "Obsidian", blurb: "True black, easy on OLED", mode: "dark",
    swatch: { bg: "#000000", card: "#121214", accent: "#e8e8ee", text: "#fafafa" } },
  { id: "ocean", name: "Ocean", blurb: "Deep navy with sky blue", mode: "dark",
    swatch: { bg: "#071426", card: "#0c1e36", accent: "#38bdf8", text: "#e6f1fb" } },
  { id: "forest", name: "Forest", blurb: "Evergreen with fresh green", mode: "dark",
    swatch: { bg: "#08160f", card: "#0f2218", accent: "#4ade80", text: "#e8f5ec" } },
  { id: "sunset", name: "Sunset", blurb: "Warm plum with coral", mode: "dark",
    swatch: { bg: "#1c0f16", card: "#2a1620", accent: "#fb7185", text: "#fdeef1" } },
  { id: "royal", name: "Royal", blurb: "Deep purple with gold", mode: "dark",
    swatch: { bg: "#150d24", card: "#201436", accent: "#f0b429", text: "#f3eefe" } },
  { id: "mocha", name: "Mocha", blurb: "Espresso brown with caramel", mode: "dark",
    swatch: { bg: "#18110c", card: "#241a13", accent: "#e0a15a", text: "#f6efe7" } },
  { id: "graphite", name: "Graphite", blurb: "Cool slate with teal", mode: "dark",
    swatch: { bg: "#11161b", card: "#1a2128", accent: "#2dd4bf", text: "#eef2f5" } },
  { id: "daylight", name: "Daylight", blurb: "Clean light with indigo", mode: "light",
    swatch: { bg: "#f5f6fa", card: "#ffffff", accent: "#4f46e5", text: "#18181b" } },
  { id: "linen", name: "Linen", blurb: "Warm paper with terracotta", mode: "light",
    swatch: { bg: "#f7f1e6", card: "#fffdf8", accent: "#b4472a", text: "#2a211a" } },
];

export const PACK_IDS = PACKS.map(p => p.id);

export function isPackId(v: unknown): v is string {
  return typeof v === "string" && PACK_IDS.includes(v);
}

export function packById(id: string | null | undefined): AppearancePack {
  return PACKS.find(p => p.id === id) ?? PACKS[0];
}

export interface AppearanceSetting {
  pack: string;
  by: "Deepen" | "DeShea" | null;
  at: string | null;
}

/** app_settings.value is JSON {pack, by, at}; tolerate a bare pack id. */
export function parseAppearance(value: string | null | undefined): AppearanceSetting {
  if (!value) return { pack: DEFAULT_PACK, by: null, at: null };
  try {
    const o = JSON.parse(value);
    if (o && typeof o === "object") {
      return {
        pack: isPackId(o.pack) ? o.pack : DEFAULT_PACK,
        by: o.by === "Deepen" || o.by === "DeShea" ? o.by : null,
        at: typeof o.at === "string" ? o.at : null,
      };
    }
  } catch {}
  return { pack: isPackId(value) ? value : DEFAULT_PACK, by: null, at: null };
}
