import { invoke } from "@tauri-apps/api/core";

export interface NoirPrefs {
  cardHighlight: boolean;
  notify: boolean;
  tray: boolean;
}

const KEY = "noir:prefs";
const DEFAULTS: NoirPrefs = { cardHighlight: true, notify: true, tray: true };

export function getPrefs(): NoirPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { ...DEFAULTS };
}

/** Push prefs to the Rust side (notify/tray policy lives there). */
export function pushPrefs(p: NoirPrefs) {
  invoke("set_noir_prefs", {
    prefs: {
      notify_on_attention: p.notify,
      tray_badge: p.tray,
      card_highlight: p.cardHighlight,
    },
  }).catch(() => {});
}

export function setPrefs(p: NoirPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
  pushPrefs(p);
  window.dispatchEvent(new CustomEvent("noir:prefs", { detail: p }));
}
