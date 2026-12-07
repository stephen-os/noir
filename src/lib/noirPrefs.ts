import { invoke } from "@tauri-apps/api/core";
import { logError } from "@/lib/logError";

export interface NoirPrefs {
  cardHighlight: boolean;
  notify: boolean;
  tray: boolean;
  notifyFinish: boolean;
}

const KEY = "noir:prefs";
const DEFAULTS: NoirPrefs = {
  cardHighlight: true,
  notify: true,
  tray: true,
  notifyFinish: false,
};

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
      notify_on_finish: p.notifyFinish,
    },
  }).catch(logError("set_noir_prefs"));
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
