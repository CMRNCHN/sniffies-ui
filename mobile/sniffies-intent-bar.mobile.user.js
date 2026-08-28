// ==UserScript==
// @name         Sniffies Intent Bar (Mobile)
// @namespace    https://github.com/CMRNCHN/sniffies-ui
// @version      2.0.26
// @description  Mobile nav + quick messages + AI + optional built-in DOM probe.
// @author       cameroncohen
// @homepageURL  https://github.com/CMRNCHN/sniffies-ui
// @supportURL   https://github.com/CMRNCHN/sniffies-ui
// @match        https://sniffies.com/*
// @match        https://www.sniffies.com/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=sniffies.com
// @updateURL    https://raw.githubusercontent.com/CMRNCHN/sniffies-ui/main/mobile/sniffies-intent-bar.mobile.user.js
// @downloadURL  https://raw.githubusercontent.com/CMRNCHN/sniffies-ui/main/mobile/sniffies-intent-bar.mobile.user.js
// @run-at       document-end
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      api.openai.com
// @connect      openrouter.ai
// @connect      api.groq.com
// @connect      generativelanguage.googleapis.com
// @connect      127.0.0.1
// @connect      localhost
// ==/UserScript==


(function () {
  'use strict';

  if (window.__sniffiesIntentBarIPhone || window.__sniffiesIntentBar) return;
  window.__sniffiesIntentBarIPhone = true;

  /*
   * Modular layout (v2.0.4) — single userscript, sectioned IIFE:
   *   1. Header  2. Constants & Utils  3. State  4. DOMScanner
   *   5. UI.*  6. Actions  7. AI  8. Probe  9. Observer  10. init()
   *
   * Encapsulation status:
   *   - Fully namespaced facade: State, DOMScanner, Actions, AI, Probe,
   *     UI.{BottomNav,TopChrome,Sidebar,Composer,SettingsSheet,DetailsSheet,Toast},
   *     Observer — callers may use either the facade or the underlying functions.
   *   - Underlying implementations remain function declarations (hoisted) for
   *     behavioral stability; hot paths are exposed via namespaces above.
   *   - Physical section order matches the module list; no empty stubs.
   */

  const VERSION = "2.0.26";
  const STORAGE_KEY = "sniffies-intent-bar-iphone-v1";
  const AI_API_KEY_GM = "sniffies-intent-bar-ai-api-key";
  const AI_SUGGEST_SESSION_KEY = "sniffies-intent-bar-ai-suggest-v1";
  const AI_SUGGEST_TTL_MS = 30000;
  // Migrate quick messages from desktop keys when iPhone storage is empty
  const DESKTOP_MIGRATE_KEYS = [
    "sniffies-intent-bar-v50",
    "sniffies-intent-bar-v60",
    "sniffies-intent-bar-v40"
  ];

  const BAR_ID = "sniffies-iphone-bar";
  const COMPOSER_ID = "sniffies-iphone-composer";
  const SETTINGS_ID = "sniffies-iphone-settings";
  const SIDEBAR_ID = "sniffies-iphone-sidebar";
  const DETAILS_ID = "sniffies-iphone-profile-details";
  const TOP_CHROME_ID = "sniffies-iphone-top-chrome";
  const STATUS_CHROME_ID = "sniffies-iphone-status-chrome";
  const CHAT_FOOTER_ID = "sniffies-iphone-chat-footer";
  const MAP_RAIL_ID = "sniffies-iphone-map-rail";
  const TOAST_ID = "sniffies-iphone-toast";
  const HIDE_STYLE_ID = "sniffies-iphone-hide-native";
  const CHIP_ID = "sniffies-dom-probe-chip";
  const SHEET_ID = "sniffies-dom-probe-sheet";
  const HIGHLIGHT_ID = "sniffies-dom-probe-hl";
  const EXPORT_ID = "sniffies-dom-probe-export";
  const PHOTOS_STYLE_ID = "sniffies-iphone-photos-style";
  const SEND_PICS_COUNT = 6;
  const SEND_ALBUM_COUNT = 48;
  let sendingPics = false;
  let nativePhotosOpen = false;

  const QM_DISPLAYS = ["icon", "text", "dot", "shape", "number"];
  const QM_SHAPES = ["circle", "square", "diamond", "triangle"];
  const QM_DOT_COLORS = ["#2f6fed", "#3dd68c", "#f0a43a", "#f07178", "#c084fc", "#ffffff"];
  const QM_ICON_SETS = [
    { id: "hair", label: "Facial hair", icons: ["stache", "clone", "beard", "goatee", "soul"] },
    { id: "undies", label: "Underwear", icons: ["jock", "briefs", "boxers", "thong", "socks"] },
    { id: "kiki", label: "Kiki", icons: ["cocktail", "beer", "champagne", "balloon", "disco", "music"] },
    { id: "drag", label: "Drag", icons: ["wig", "lash", "heel", "fan", "lipstick"] },
    { id: "gym", label: "Gym", icons: ["gym", "kettle", "bench", "tank", "towel"] },
    { id: "sex", label: "Sex", icons: ["pupmask", "cuffs", "douche", "harness", "collar", "lube", "condom", "poppers"] }
  ];
  const QM_ICONS = QM_ICON_SETS.reduce((all, set) => all.concat(set.icons), []);

  const DEFAULTS = {
    quickMessages: [
      {
        id: "1",
        label: "Hey",
        text: "Hey, what's up man? what're you up to?",
        display: "text",
        color: "#2f6fed",
        icon: "stache",
        shape: "circle",
        number: "1"
      },
      {
        id: "2",
        label: "Hotel",
        text: "Not much here just hanging in my hotel room, Looking around for some fun. How about you?",
        display: "text",
        color: "#3dd68c",
        icon: "jock",
        shape: "circle",
        number: "2"
      },
      {
        id: "3",
        label: "Into",
        text: "What brings you on? What're you into? Any pics?",
        display: "text",
        color: "#f0a43a",
        icon: "cocktail",
        shape: "circle",
        number: "3"
      },
      {
        id: "4",
        label: "Prefs",
        text: "I'm into group play or one-on-one. Top here, love eating ass, making out, body contact, open to some stuff but nothing too extreme or anything that involves a fist. pnp as well.",
        display: "text",
        color: "#f07178",
        icon: "wig",
        shape: "circle",
        number: "4"
      },
      {
        id: "5",
        label: "Where",
        text: "Where in the city are you at?",
        display: "text",
        color: "#c084fc",
        icon: "pupmask",
        shape: "circle",
        number: "5"
      }
    ],
    aiEnabled: true,
    aiEndpoint: "", // legacy custom suggestions endpoint
    aiProvider: "gemini", // gemini | groq | openrouter_free | openai | openrouter | custom
    aiBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    aiApiKey: "",
    aiModel: "gemini-2.0-flash",
    aiPersona:
      "You draft short, natural replies for a gay cruising/map chat app (Sniffies). Match the other person's tone. Keep each reply under 140 characters, casual and direct. Never invent fake meetup details. Return ONLY a JSON array of 3 distinct reply strings.",
    aiContextMsgs: 16,
    aiTemperature: 0.9,
    aiUseProfile: true,
    navIcons: true,
    webhookUrl: "",
    accentColor: "#2f6fed",
    barOpacity: 100,
    autoSend: false,
    probeEnabled: false,
    quickMessageStyle: "icon",
    uiTheme: "dark",
    defaultsRev: 16
  };

  const ACCENT_PRESETS = [
    "#2f6fed",
    "#5b9dff",
    "#3dd68c",
    "#2dd4bf",
    "#f0a43a",
    "#f07178",
    "#c084fc",
    "#e879f9"
  ];

  const AI_PROVIDERS = {
    gemini: {
      label: "Gemini (Google free)",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.0-flash",
      free: true,
      hint: "Free key: aistudio.google.com/apikey"
    },
    groq: {
      label: "Groq (free)",
      baseUrl: "https://api.groq.com/openai/v1",
      model: "llama-3.3-70b-versatile",
      free: true,
      hint: "Free key: console.groq.com"
    },
    openrouter_free: {
      label: "OpenRouter Free",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "google/gemma-2-9b-it:free",
      free: true,
      hint: "Free models — openrouter.ai/keys"
    },
    openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
    openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" },
    custom: { label: "Custom (OpenAI-compatible)", baseUrl: "", model: "gpt-4o-mini" }
  };

  const LEGACY_QUICK_TEXTS = ["Sup?", "Wyd?", "Into what?", "Top here.", "Where at?"];

  const THEME = {
    bg: "rgba(0, 0, 0, 0.94)",
    bgSolid: "#000000",
    border: "rgba(255,255,255,0.10)",
    borderHover: "rgba(255,255,255,0.16)",
    text: "#f2f4f8",
    textDim: "#9aa3b2",
    textMute: "#6b7380",
    accent: "#2f6fed",
    accentBg: "#2458c4",
    gold: "#f0a43a",
    green: "#3dd68c",
    danger: "#f07178",
    chipBg: "rgba(255,255,255,0.05)",
    chipBgHover: "rgba(255,255,255,0.10)",
    aiBg: "rgba(47, 111, 237, 0.14)",
    aiBorder: "rgba(47, 111, 237, 0.32)",
    // Match native Sniffies lower nav: flat black, no glass float
    barBg: "#000000",
    barText: "rgba(255, 255, 255, 0.92)",
    barActive: "#2f6fed",
    barMute: "rgba(255, 255, 255, 0.48)"
  };

  // Cohesive 24×24 stroke icons (currentColor) — same set as the earlier “perfect” bar
  const SVG_PATHS = {
    back:
      '<path d="M15.1 4.6 7.6 12l7.5 7.4" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"/>',
    chat:
      '<path d="M7 17.25 4.75 19.5V7.75A2.5 2.5 0 0 1 7.25 5.25h9.5A2.5 2.5 0 0 1 19.25 7.75v6.5a2.5 2.5 0 0 1-2.5 2.5H7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    map:
      '<path d="M12 20.5s5.75-4.85 5.75-9.55a5.75 5.75 0 1 0-11.5 0C6.25 15.65 12 20.5 12 20.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="10.7" r="2.1" fill="none" stroke="currentColor" stroke-width="2"/>',
    sliders:
      '<path d="M4.5 7.5h15M4.5 12h15M4.5 16.5h15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="9" cy="7.5" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="11" cy="16.5" r="2" fill="currentColor"/>',
    pin:
      '<path d="M12 21V11.5M9.2 5.8a3.4 3.4 0 0 1 5.6 0l.9 1.35H8.3L9.2 5.8zM8.3 7.15h7.4v1.6a2.2 2.2 0 0 1-2.2 2.2h-3a2.2 2.2 0 0 1-2.2-2.2v-1.6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    block:
      '<circle cx="12" cy="12" r="8.1" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M7.1 7.1 16.9 16.9" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>',
    photos:
      '<rect x="7.2" y="5.2" width="11.2" height="9.4" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="4.6" y="8.4" width="11.2" height="9.4" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    album:
      '<rect x="4.4" y="4.4" width="6.6" height="6.6" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.55"/><rect x="13" y="4.4" width="6.6" height="6.6" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.55"/><rect x="4.4" y="13" width="6.6" height="6.6" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.55"/><rect x="13" y="13" width="6.6" height="6.6" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.55"/>',
    send:
      '<path d="M4.4 11.15 19.6 4.55l-4.05 15.1-3.55-5.55-5.5-1.35 5.35-1.75 1.85-4.85z" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>',
    info:
      '<circle cx="12" cy="12" r="8.1" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 10.85V16.4M12 7.7h.01" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>',
    spark:
      '<path d="M12 3.2 13.35 9.1 19.2 10.5 13.35 11.9 12 17.8 10.65 11.9 4.8 10.5 10.65 9.1z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/><path d="M18.2 4.4 18.7 6.2 20.5 6.7 18.7 7.2 18.2 9 17.7 7.2 15.9 6.7 17.7 6.2z" fill="currentColor"/>',
    refresh:
      '<path d="M4.6 12a7.4 7.4 0 0 1 12.45-5.35M19.4 12a7.4 7.4 0 0 1-12.45 5.35" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M16.9 4.6v3.5h-3.5M7.1 19.4v-3.5h3.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    people:
      '<circle cx="9" cy="8.2" r="2.8" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="16.2" cy="9" r="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.8 18.2c0-2.6 2.3-4.6 5.2-4.6s5.2 2 5.2 4.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M13.6 18.2c.4-1.7 1.8-3 3.7-3.2 1.6.2 3 1.3 3.5 3.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    // Change city / travel — pin with left↔right arrows (not a send plane)
    relocate:
      '<path d="M12 20.2s4.6-3.9 4.6-7.7a4.6 4.6 0 1 0-9.2 0c0 3.8 4.6 7.7 4.6 7.7z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="12.3" r="1.55" fill="none" stroke="currentColor" stroke-width="1.55"/><path d="M3.2 8.2H7.4M4.8 6.4 3.2 8.2l1.6 1.8M20.8 8.2H16.6M19.2 6.4 20.8 8.2l-1.6 1.8" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/>',
    eye:
      '<path d="M2.8 12s3.4-5.4 9.2-5.4S21.2 12 21.2 12s-3.4 5.4-9.2 5.4S2.8 12 2.8 12z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.35" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    // Recenter on me — ring + filled me-dot + compass ticks
    recenter:
      '<circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    // Profile details glyphs
    person:
      '<circle cx="12" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M5.2 19.2c1.1-3.2 3.4-4.8 6.8-4.8s5.7 1.6 6.8 4.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    ruler:
      '<path d="M7.2 20.2 16.8 4.4M9.1 17.4h2.1M11.2 14.1h2.1M13.3 10.8h2.1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    heart:
      '<path d="M12 19.2s-6.4-4.1-6.4-8.2A3.7 3.7 0 0 1 12 8.3a3.7 3.7 0 0 1 6.4 2.7c0 4.1-6.4 8.2-6.4 8.2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    clock:
      '<circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 8.2v4.2l2.8 1.7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    body:
      '<path d="M12 4.4v15.2M8.4 8.2h7.2M9.2 12h5.6M9.8 15.8h4.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    leather:
      '<path d="M8 8 12 4l4 4v12H8zM8 12h8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    motorcycle:
      '<circle cx="7.2" cy="16.2" r="3" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="17" cy="16.2" r="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M7.2 16.2 10.6 10h5.4L17 16.2M10.6 10 8.4 13.5M13.4 10V7.4h3.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    barstool:
      '<path d="M7 5h10v2.2H7zM12 7.2v12.2M7.4 13.6h9.2M8 19.4h8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    jock:
      '<path d="M6 6.2h12v2.2H6zM9.2 8.4v4.2c0 2.2 1.2 3.6 2.8 3.6s2.8-1.4 2.8-3.6V8.4M9.2 12.8 7 19.5M14.8 12.8 17 19.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    briefs:
      '<path d="M6.2 7.2h11.6v3c0 .6-1.5 8.2-5.8 8.2S6.2 10.8 6.2 10.2zM6.2 9.6h11.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    thong:
      '<path d="M5 7.2h14M8.2 7.2 12 18.6 15.8 7.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    boxers:
      '<path d="M6 6.8h12v5.2L16.2 19H7.8L6 12V6.8zM12 12v7M6 9.2h12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    tank:
      '<path d="M8.2 5.6 5.2 10.4V20h13.6v-9.6L15.8 5.6M8.2 5.6h2.4M13.4 5.6h2.4M10.6 5.6v3.2h2.8V5.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    socks:
      '<path d="M8.6 3.8h6v9.2c0 0 4.2.8 4.2 4.8 0 2.4-2 4.2-4.4 4.2H8.6zM8.6 8h6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    harness:
      '<circle cx="12" cy="11.4" r="2.1" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 4.8v4.5M8.2 6.6 10.4 10M15.8 6.6 13.6 10M12 13.5v3.2M6.4 18.2h11.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    pupmask:
      '<path d="M8.2 9.2 6.2 4.4 11 8M15.8 9.2 17.8 4.4 13 8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.4 11.2c0-2.4 2.5-4.2 5.6-4.2s5.6 1.8 5.6 4.2v4c0 2.4-2.5 4-5.6 4s-5.6-1.6-5.6-4z" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="9.6" cy="12.4" r="1.3" fill="none" stroke="currentColor" stroke-width="1.55"/><circle cx="14.4" cy="12.4" r="1.3" fill="none" stroke="currentColor" stroke-width="1.55"/><path d="M10 16.5c.6 1.2 3.4 1.2 4 0" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"/>',
    stache:
      '<path d="M12 13.6C8.4 8.8 4 9.2 3.2 13c2.4 2.8 5.6 1.4 8.8-1.6 3.2 3 6.4 4.4 8.8 1.6-.8-3.8-5.2-4.2-8.8.6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    clone:
      '<path d="M7 9.2v5.4c0 2.4 2.2 3.6 5 2.2 2.8 1.4 5 0.2 5-2.2V9.2" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>',
    beard:
      '<path d="M7.2 8.6c0 2.2.4 4.8 1.6 6.8C10 17.8 11 19.4 12 19.4s2-1.6 3.2-4c1.2-2 1.6-4.6 1.6-6.8M7.4 10.2h9.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    goatee:
      '<path d="M8 10.2c1.4-1.8 6.6-1.8 8 0M10.4 14.2c.5 3.2 2.7 3.2 3.2 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    soul:
      '<path d="M11.2 15c.4 2.6 1.2 3.4 1.8 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    champagne:
      '<path d="M9 3.4h6l-1.3 8.2H10.3zM12 11.6v7M9.2 20.2h5.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    balloon:
      '<path d="M12 3.4c3.1 0 5.2 2.5 5.2 5.7 0 3.3-2.3 6.2-5.2 6.2S6.8 12.4 6.8 9.1C6.8 5.9 8.9 3.4 12 3.4zM12 15.3c-1.1 2.2.8 3.2-.6 5.3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    wig:
      '<path d="M6.2 13.2c-.8-7.2 12.4-7.2 11.6 0 .2 2.8-2.2 5-5.8 4.4-3.6.6-6-1.6-5.8-4.4zM8.4 15.6c1.8 2.6 5.4 2.6 7.2 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    lash:
      '<path d="M4.4 14c3.2-4.4 12-4.4 15.2 0M7.2 11.4 6 8.2M10.2 10.4V7M13.8 10.4V7M16.8 11.4 18 8.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="14.4" r="1.45" fill="none" stroke="currentColor" stroke-width="1.55"/>',
    heel:
      '<path d="M4.2 14.6h8.2L16.6 7.8H19.4v11.4H16.2M4.2 14.6c.8 3.6 3.6 4.8 7.6 4.8h4.4M19.4 11.6v9.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    fan:
      '<path d="M12 20.2 5.2 8.4M12 20.2 8.8 6.2M12 20.2 12 5M12 20.2 15.2 6.2M12 20.2 18.8 8.4M5.2 8.4c2.4-3.2 11.2-3.2 13.6 0" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>',
    kettle:
      '<path d="M7.2 10.2h9.6v8.4H7.2zM9.2 10.2V8h5.6v2.2M16.8 12.2h2.6v4.2h-2.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    bench:
      '<path d="M4 11.2h16M6.2 11.2v8M17.8 11.2v8M4 15.4h16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    douche:
      '<ellipse cx="12" cy="8.2" rx="5.1" ry="4.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 12.6v3.4M10.4 16h3.2L12 20.6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    condom:
      '<path d="M12 3.8c3.8 0 5.8 2.8 5.8 8.2 0 5.2-2 8.2-5.8 8.2s-5.8-3-5.8-8.2c0-5.4 2-8.2 5.8-8.2zM12 3.8v2.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    lube:
      '<path d="M10 3.6h4v3.2h-4zM8.2 6.8h7.6v12.2a2 2 0 0 1-2 2h-3.6a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    cuffs:
      '<circle cx="8" cy="12" r="3.6" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="16" cy="12" r="3.6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M11.4 12h1.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    whip:
      '<path d="M4.8 4.6h3.6v11.2H4.8zM8.4 6.8C14 6 19 8 20.2 16.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    collar:
      '<rect x="5" y="8.4" width="14" height="5.2" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="17.4" r="2.1" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 13.6v1.7" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    lips:
      '<path d="M4.2 12c3.2-4.2 12.4-4.2 15.6 0-3.2 4.2-12.4 4.2-15.6 0zM4.8 12h14.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    poppers:
      '<path d="M10 3.6h4v2.6h-4zM9 6.2h6v14.2H9zM9 10.6h6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    house:
      '<path d="M4 11 12 4l8 7v9H4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M10 20v-6h4v6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    moon:
      '<path d="M16 4.2A8 8 0 1 0 20 14 6.4 6.4 0 0 1 16 4.2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    sun:
      '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    coffee:
      '<path d="M5 8h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M16 9h2.2A2.8 2.8 0 0 1 21 11.8 2.8 2.8 0 0 1 18.2 14H16M7 20h8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    beer:
      '<path d="M7 6h8v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M15 9h2.5A2.5 2.5 0 0 1 20 11.5V13a2.5 2.5 0 0 1-2.5 2.5H15M8 6c0-1.5 1.2-3 3-3s3 1.5 3 3" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    gym:
      '<path d="M4 10v4M7 8v8M10 11v2M14 11v2M17 8v8M20 10v4M7 12h10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    car:
      '<path d="M4 14v3h2.2M18 17h2v-3M5 14l2-5h10l2 5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="7.5" cy="17" r="1.6" fill="none" stroke="currentColor" stroke-width="1.55"/><circle cx="16.5" cy="17" r="1.6" fill="none" stroke="currentColor" stroke-width="1.55"/>',
    key:
      '<circle cx="8" cy="14" r="3.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M11 14h9l-2 2.4 2 2.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    lock:
      '<rect x="6" y="11" width="12" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 11V8.2a3.5 3.5 0 0 1 7 0V11" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    crown:
      '<path d="M4 17h16l-1.2-9-4.3 3.4L12 6l-2.5 5.4L5.2 8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    star:
      '<path d="M12 4 14.2 9.4 20 10l-4.3 3.8L16.8 20 12 16.8 7.2 20l1.1-6.2L4 10l5.8-.6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
    bolt:
      '<path d="M13 3 6 13h6l-1 8 7-10h-6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    paw:
      '<circle cx="7" cy="9" r="1.6" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="7.2" r="1.6" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="17" cy="9" r="1.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M7.2 17c1.4-2.6 8.2-2.6 9.6 0-2 2.4-7.6 2.4-9.6 0z" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    cocktail:
      '<path d="M5 6h14L12 13 5 6zM12 13v7M9 20h6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    camera:
      '<rect x="3.5" y="7" width="17" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="13" r="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M9 7 10.2 4.8h3.6L15 7" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    drop:
      '<path d="M12 4s6 6.4 6 10.2A6 6 0 1 1 6 14.2C6 10.4 12 4 12 4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    bed:
      '<path d="M4 20V9h16v11M4 9V5.4h3.2V9M16.8 9V5.4H20V9M4 13.6h16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    plane:
      '<path d="M4 12l16-7-3 14-4.2-4.8L8 16.5 4 12z" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>',
    rainbow:
      '<path d="M4 16a8 8 0 0 1 16 0M7 16a5 5 0 0 1 10 0M10 16a2 2 0 0 1 4 0" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    mustache:
      '<path d="M12 13.6C8.4 8.8 4 9.2 3.2 13c2.4 2.8 5.6 1.4 8.8-1.6 3.2 3 6.4 4.4 8.8 1.6-.8-3.8-5.2-4.2-8.8.6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    shower:
      '<path d="M6 4h8a4 4 0 0 1 4 4v2H6V4zM8 14v4M12 14v5M16 14v4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    music:
      '<path d="M9 18V7l10-2v11" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="7" cy="18" r="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="17" cy="16" r="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    boot:
      '<path d="M7 4h6v8h5l2 5H7V4zM7 20h12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    disco:
      '<circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 5.5 14 12l-2 6.5M8 8.5l8 7M16 8.5l-8 7" fill="none" stroke="currentColor" stroke-width="1.5"/>',
    wink:
      '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M9 10h.01M14.2 10c.6.6 1.6.6 2.2 0M8.5 14.2c1.2 1.4 5.8 1.4 7 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    chili:
      '<path d="M14 5c0 2 1.4 3 3 3M10 20c-4-2-5-8-2-12 4-1 8 2 8 7 0 3-2.5 6-6 5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    tent:
      '<path d="M3 19 12 5l9 14H3zM12 5v14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    globe:
      '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M4 12h16M12 4c2.4 2.6 3.6 5.4 3.6 8S14.4 17.4 12 20c-2.4-2.6-3.6-5.4-3.6-8S9.6 6.6 12 4z" fill="none" stroke="currentColor" stroke-width="1.55"/>',
    door:
      '<rect x="7" y="4" width="10" height="16" rx="1" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M14 12h.01" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
    lipstick:
      '<path d="M9 11h6v9H9zM10 11V7l2-3 2 3v4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    city:
      '<path d="M4 20V10h5V6h6v6h5v8zM8 13v2M12 10v2M12 15v2M16 15v2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    train:
      '<rect x="6" y="4" width="12" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M6 12h12M9 20l2-3M15 20l-2-3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="9" cy="15.5" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="15.5" r="1" fill="currentColor" stroke="none"/>',
    towel:
      '<path d="M6 5h12v14H6zM9 5v14M15 5v14" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    wave:
      '<path d="M4 14c2-4 4-4 6 0s4 4 6 0 4-4 6 0" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    hotel:
      '<path d="M4 19V9l8-4 8 4v10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 19v-6h6v6" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    fire:
      '<path d="M12 3s4 4 4 8a4 4 0 1 1-8 0c0-2 1.5-4 4-8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    loc:
      '<path d="M12 20.5s5.75-4.85 5.75-9.55a5.75 5.75 0 1 0-11.5 0C6.25 15.65 12 20.5 12 20.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="10.7" r="2.1" fill="none" stroke="currentColor" stroke-width="1.7"/>'
  };

  const NAV_META = {
    back: { icon: "back", label: "Back" },
    pinned: { icon: "pin", label: "Pinned" },
    chats: { icon: "chat", label: "Messages" },
    map: { icon: "map", label: "Map" },
    settings: { icon: "sliders", label: "Settings" },
    message: { icon: "send", label: "Open chat" },
    pics: { icon: "photos", label: "Send photos" },
    album: { icon: "album", label: "Send album" },
    details: { icon: "info", label: "Profile details" },
    pin: { icon: "pin", label: "Pin" },
    block: { icon: "block", label: "Block" },
    saved: { icon: "pin", label: "Saved" },
    chat: { icon: "send", label: "Chat" }
  };

  const SEL = {
    map: '[data-testid="mainMap"], [data-testid="mapFrameRoot"], app-map-container, app-map, mgl-map, .mapboxgl-map',
    mapFrame: '[data-testid="mapFrameRoot"], mgl-map',
    chatListHost:
      "app-tray-slider-bottom, app-chat-list-vertical, app-chat-list-horizontal, app-chat-list-tabs, app-chat-list-recents, app-chat-list, .list-container, .chat-grouping",
    chatList: "app-chat-list",
    chatListTab: '[data-testid^="chatListTab-"]',
    chatListTabPinned: '[data-testid="chatListTab-PINNED"]',
    chatListTabPlaces: '[data-testid="chatListTab-PLACES"]',
    chatListTabRecents: '[data-testid="chatListTab-RECENTS"]',
    chatListTabGroups: '[data-testid="chatListTab-GROUPS"]',
    filterScreened: '[data-testid="filterScreenedBtn"]',
    filterUnread: '[data-testid="filterUnreadBtn"]',
    filterNew: '[data-testid="filterNewBtn"]',
    filterDeleted: '[data-testid="filterDeletedBtn"]',
    chatListRow: '[data-testid="sniffiesChatRow"]',
    chatInputPanel:
      '[data-testid="chatInputPanel"], #chat-input-panel, app-chat-input-private-chat, app-chat-input',
    chatTextArea: '[data-testid="chatTextArea"], textarea[name="chatTextArea"]',
    sendButton:
      '[data-testid="sendButton"], [data-testid="sendButtonIcon"], #chat-input-send-text-or-saved-photo',
    profile: "app-profile, #sniffies-infowindow, .his-profile",
    openProfileChat: '[data-testid="openProfileChat"], [data-testid="chatDefaultMsgIcon"]',
    chatListNav: '[data-testid="chatButtonIcon"]',
    // Probe dumps: no addMediaButton — real controls are aria Photos / Media
    addMedia:
      'button[aria-label="Photos"], button[aria-label="Media"], [data-testid="addMediaButton"]',
    photoGallery:
      '[data-testid="photoGalleryContainer"], [data-testid="selectedImageId"], [data-testid="unselectedPhoto"]',
    mapLayers: '[data-testid="mapLayersButton"]',
    mapTravel:
      '[data-testid="travelModeButton"], [data-testid="mapTravelButton"], .fa-paper-plane, .fa-plane',
    mapEye:
      '[data-testid="ghostModeButton"], [data-testid="mapVisibilityButton"], .fa-eye, .fa-eye-slash',
    mapLocate:
      '[data-testid="myLocationButton"], [data-testid="mapLocateButton"], [data-testid="recenterButton"], .fa-crosshairs, .fa-location-arrow',
    login: "app-login, #log-in",
    loginEmail: '[data-testid="emailTextBox"], #email',
    loginPassword: '[data-testid="passwordTextBox"], #password, input[type="password"]',
    loginButton: '[data-testid="loginButton"]'
  };

  let aiSuggestionsCache = [];
  let aiLoading = false;
  let aiFillArmed = false; // after first AI fill, icon becomes refresh
  let aiFillIndex = 0;

  // ============================================================
  // 2. Global Constants & Utils
  // ============================================================

  // --- Log / timing helpers ---
  const Log = {
    info(...args) {
      console.log("[Sniffies]", ...args);
    },
    warn(...args) {
      console.warn("[Sniffies]", ...args);
    },
    error(...args) {
      console.error("[Sniffies]", ...args);
    }
  };

  function debounce(fn, ms) {
    let t = null;
    return function debounced(...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), ms);
    };
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /** Light haptic pulse — no-op when Vibration API is unavailable. */
  function haptic(ms) {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(ms || 12);
      }
    } catch (e) {}
  }

  function throttle(fn, ms) {
    let last = 0;
    let pending = null;
    return function throttled(...args) {
      const now = Date.now();
      const remain = ms - (now - last);
      if (remain <= 0) {
        last = now;
        if (pending) {
          clearTimeout(pending);
          pending = null;
        }
        return fn.apply(this, args);
      }
      if (!pending) {
        pending = setTimeout(() => {
          last = Date.now();
          pending = null;
          fn.apply(this, args);
        }, remain);
      }
    };
  }

  function safe(label, fn) {
    try {
      return fn();
    } catch (e) {
      console.warn("[Sniffies] " + label + ":", e);
      return null;
    }
  }

  /** Tampermonkey sandboxed storage — AI keys stay out of page-readable localStorage when possible. */
  function gmGetValue(key, fallback) {
    try {
      if (typeof GM_getValue === "function") return GM_getValue(key, fallback);
    } catch (e) {}
    return fallback;
  }

  function gmSetValue(key, value) {
    try {
      if (typeof GM_setValue === "function") {
        GM_setValue(key, value);
        return true;
      }
    } catch (e) {}
    return false;
  }

  function readAiApiKeySecure() {
    const fromGm = gmGetValue(AI_API_KEY_GM, null);
    if (typeof fromGm === "string") return fromGm;
    return null;
  }

  function writeAiApiKeySecure(key) {
    const val = typeof key === "string" ? key : "";
    return gmSetValue(AI_API_KEY_GM, val);
  }

  let rectCache = new WeakMap();
  let isActivelySending = false;

  function clearRectCache() {
    rectCache = new WeakMap();
  }

  function getCachedRect(el) {
    if (!el) return null;
    if (rectCache.has(el)) return rectCache.get(el);
    const r = el.getBoundingClientRect();
    rectCache.set(el, r);
    return r;
  }

  function safeQuery(selector, root) {
    return qs(selector, root);
  }

  function waitUntil(check, done, tries) {
    tries = tries == null ? 40 : tries;
    if (check()) {
      requestAnimationFrame(() => done(true));
      return;
    }
    if (tries <= 0) {
      done(false);
      return;
    }
    setTimeout(() => waitUntil(check, done, tries - 1), 50);
  }

  // --- Optional intent webhook / local sink ---
  const LOCAL_SINK_URL = "http://127.0.0.1:8765/intent";
  const WEBHOOK_AUTO_PUSH_EVERY = 8;
  let webhookEventsQueue = [];
  let eventsSinceWebhookPush = 0;
  let webhookPushInFlight = false;

  function getGmXhr() {
    if (typeof GM_xmlhttpRequest === "function") return GM_xmlhttpRequest;
    if (typeof GM !== "undefined" && GM && typeof GM.xmlHttpRequest === "function") return GM.xmlHttpRequest;
    return null;
  }

  function httpPostJson(url, payload) {
    const body = JSON.stringify(payload);
    const gm = getGmXhr();
    if (gm) {
      return new Promise(resolve => {
        gm({
          method: "POST",
          url,
          headers: { "Content-Type": "application/json" },
          data: body,
          timeout: 20000,
          onload: res => resolve({ ok: res.status >= 200 && res.status < 300, status: res.status }),
          onerror: () => resolve({ ok: false, status: 0 }),
          ontimeout: () => resolve({ ok: false, status: 0 })
        });
      });
    }
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body
    })
      .then(res => ({ ok: !!res && res.ok, status: res ? res.status : 0 }))
      .catch(() => ({ ok: false, status: 0 }));
  }

  function emitWebhookEvent(kind, meta) {
    try {
      const safeMeta = Object.assign({}, meta || {});
      ["text", "message", "content", "body"].forEach(k => {
        if (safeMeta && Object.prototype.hasOwnProperty.call(safeMeta, k)) delete safeMeta[k];
      });

      webhookEventsQueue.push({ ts: Date.now(), kind: kind, meta: safeMeta });
      eventsSinceWebhookPush += 1;
      if (!webhookPushInFlight && eventsSinceWebhookPush >= WEBHOOK_AUTO_PUSH_EVERY) {
        if (loadState().probeEnabled) pushWebhook(false);
        else eventsSinceWebhookPush = 0;
      }
    } catch (e) {}
  }

  function downloadJsonFile(filename, data) {
    try {
      const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
      const blob = new Blob([text], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        try {
          a.remove();
          URL.revokeObjectURL(url);
        } catch (e) {}
      }, 1200);
      return true;
    } catch (e) {
      return false;
    }
  }

  function downloadIntentBatch(payload) {
    const name = `sniffies-intent-events-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    return downloadJsonFile(name, payload);
  }

  function clearWebhookQueue() {
    webhookEventsQueue = [];
    eventsSinceWebhookPush = 0;
  }

  async function pushWebhook(manual) {
    if (webhookPushInFlight) return false;
    if (!webhookEventsQueue.length && !manual) return true;

    webhookPushInFlight = true;
    try {
      const batch = webhookEventsQueue.slice();
      const payload = {
        tool: "sniffies-intent-bar",
        version: VERSION,
        manual: !!manual,
        view: resolveViewState(),
        queued: batch.length,
        events: batch,
        sinks: { local: LOCAL_SINK_URL }
      };

      const localRes = await httpPostJson(LOCAL_SINK_URL, payload);
      const localOk = localRes && localRes.ok;
      const downloaded = (!localOk || manual) ? downloadIntentBatch(payload) : false;

      if (localOk || downloaded) {
        clearWebhookQueue();
        if (manual) {
          showToast(
            localOk ? "Saved to probes folder ✓" : "Downloaded JSON (start local receiver)",
            "success"
          );
        }
        return true;
      }

      if (manual) showToast("Push failed — start probes/start-receiver.sh", "error");
      eventsSinceWebhookPush = 0;
      return false;
    } catch (e) {
      if (manual) showToast("Push failed", "error");
      eventsSinceWebhookPush = 0;
      return false;
    } finally {
      webhookPushInFlight = false;
    }
  }


  // ============================================================
  // 3. State (storage key: sniffies-intent-bar-iphone-v1)
  // ============================================================

  function isLegacyQuickMessages(messages) {
    if (!messages || messages.length !== LEGACY_QUICK_TEXTS.length) return false;
    return messages.every((m, i) => (m && m.text) === LEGACY_QUICK_TEXTS[i]);
  }

  function normalizeQuickMessage(m, i) {
    const shape = m && QM_SHAPES.indexOf(m.shape) >= 0 ? m.shape : "circle";
    const color =
      m && typeof m.color === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(m.color)
        ? m.color
        : QM_DOT_COLORS[i % QM_DOT_COLORS.length];
    const number =
      m && (typeof m.number === "number" || typeof m.number === "string") && String(m.number).trim()
        ? String(m.number).trim().slice(0, 3)
        : String(i + 1);
    const icon =
      m && typeof m.icon === "string" && QM_ICONS.indexOf(m.icon) >= 0
        ? m.icon
        : QM_ICONS[i % QM_ICONS.length];
    return {
      id: m && m.id != null ? String(m.id) : String(i + 1),
      label: m && typeof m.label === "string" ? m.label : "",
      text: m && typeof m.text === "string" ? m.text : "",
      color,
      shape,
      number,
      icon
    };
  }

  function getQuickMessageStyle() {
    const s = loadState().quickMessageStyle;
    return QM_DISPLAYS.indexOf(s) >= 0 ? s : "icon";
  }

  let cachedState = null;

  function normalizeState(parsed, opts) {
    opts = opts || {};
    const migrating = !!opts.migrating;
    if (!parsed || typeof parsed !== "object") parsed = {};
    const prevRev = typeof parsed.defaultsRev === "number" ? parsed.defaultsRev : 0;

    // Quick messages: only replace on migrate / missing — never wipe a saved empty or custom list on autosave
    if (!Array.isArray(parsed.quickMessages)) {
      parsed.quickMessages = DEFAULTS.quickMessages.map(m => Object.assign({}, m));
    } else if (migrating && (isLegacyQuickMessages(parsed.quickMessages) || !parsed.quickMessages.length)) {
      parsed.quickMessages = DEFAULTS.quickMessages.map(m => Object.assign({}, m));
    } else {
      parsed.quickMessages = parsed.quickMessages.map((m, i) => normalizeQuickMessage(m, i));
    }

    // Blanket chip face style (text | dot | shape | number) — migrate from first message if present
    if (typeof parsed.quickMessageStyle !== "string" || QM_DISPLAYS.indexOf(parsed.quickMessageStyle) < 0) {
      const fromMsg =
        parsed.quickMessages &&
        parsed.quickMessages[0] &&
        typeof parsed.quickMessages[0].display === "string" &&
        QM_DISPLAYS.indexOf(parsed.quickMessages[0].display) >= 0
          ? parsed.quickMessages[0].display
          : DEFAULTS.quickMessageStyle;
      parsed.quickMessageStyle = fromMsg;
    }

    if (typeof parsed.aiEnabled !== "boolean") parsed.aiEnabled = DEFAULTS.aiEnabled;
    if (typeof parsed.aiEndpoint !== "string") parsed.aiEndpoint = DEFAULTS.aiEndpoint;
    if (typeof parsed.aiProvider !== "string" || !AI_PROVIDERS[parsed.aiProvider]) {
      parsed.aiProvider = DEFAULTS.aiProvider;
    }
    if (typeof parsed.aiBaseUrl !== "string") parsed.aiBaseUrl = DEFAULTS.aiBaseUrl;
    if (typeof parsed.aiApiKey !== "string") parsed.aiApiKey = DEFAULTS.aiApiKey;
    // Keep empty model/persona as typed; fill defaults only when missing
    if (typeof parsed.aiModel !== "string") parsed.aiModel = DEFAULTS.aiModel;
    if (migrating && !parsed.aiModel.trim()) parsed.aiModel = DEFAULTS.aiModel;
    if (typeof parsed.aiPersona !== "string") parsed.aiPersona = DEFAULTS.aiPersona;
    if (typeof parsed.aiContextMsgs !== "number" || !isFinite(parsed.aiContextMsgs)) {
      parsed.aiContextMsgs = DEFAULTS.aiContextMsgs;
    }
    if (typeof parsed.aiTemperature !== "number" || !isFinite(parsed.aiTemperature)) {
      parsed.aiTemperature = DEFAULTS.aiTemperature;
    }
    if (typeof parsed.aiUseProfile !== "boolean") parsed.aiUseProfile = DEFAULTS.aiUseProfile;
    if (typeof parsed.navIcons !== "boolean") parsed.navIcons = DEFAULTS.navIcons;
    // Local sink only — clear any legacy webhook.site / custom webhook URLs
    if (migrating && (prevRev < 7 || typeof parsed.webhookUrl !== "string" || parsed.webhookUrl)) {
      parsed.webhookUrl = "";
    } else if (typeof parsed.webhookUrl !== "string") {
      parsed.webhookUrl = "";
    } else if (parsed.webhookUrl) {
      parsed.webhookUrl = "";
    }
    parsed.accentColor = normalizeAccentColor(parsed.accentColor);
    if (migrating && prevRev < 16 && /^#ff3d8d$/i.test(parsed.accentColor)) {
      parsed.accentColor = DEFAULTS.accentColor;
    }
    if (migrating && prevRev < 15 && parsed.quickMessageStyle === "text") {
      parsed.quickMessageStyle = "icon";
    }
    if (parsed.uiTheme !== "light" && parsed.uiTheme !== "dark") parsed.uiTheme = DEFAULTS.uiTheme;
    parsed.barOpacity = clampBarOpacity(parsed.barOpacity);
    if (typeof parsed.autoSend !== "boolean") parsed.autoSend = DEFAULTS.autoSend;
    if (typeof parsed.probeEnabled !== "boolean") parsed.probeEnabled = DEFAULTS.probeEnabled;
    parsed.defaultsRev = DEFAULTS.defaultsRev;
    return parsed;
  }

  function barInk() {
    return THEME.barText || THEME.text;
  }

  function normalizeAccentColor(value) {
    if (typeof value !== "string" || !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)) {
      return DEFAULTS.accentColor;
    }
    if (/^#[0-9a-fA-F]{3}$/.test(value)) {
      const h = value.slice(1);
      return "#" + h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    }
    return value;
  }

  function applyUiTheme(mode) {
    const light = mode === "light";
    THEME.bg = light ? "rgba(244, 245, 248, 0.96)" : "rgba(0, 0, 0, 0.94)";
    THEME.bgSolid = light ? "#f4f5f8" : "#000000";
    THEME.border = light ? "rgba(16,18,24,0.10)" : "rgba(255,255,255,0.10)";
    THEME.borderHover = light ? "rgba(16,18,24,0.16)" : "rgba(255,255,255,0.16)";
    THEME.text = light ? "#16181d" : "#f2f4f8";
    THEME.textDim = light ? "#5c6470" : "#9aa3b2";
    THEME.textMute = light ? "#6b7380" : "#6b7380";
    THEME.chipBg = light ? "rgba(16,18,24,0.05)" : "rgba(255,255,255,0.05)";
    THEME.chipBgHover = light ? "rgba(16,18,24,0.09)" : "rgba(255,255,255,0.10)";
    THEME.barBg = light ? "#ffffff" : "#000000";
    THEME.barText = light ? "rgba(16, 18, 24, 0.88)" : "rgba(255, 255, 255, 0.92)";
    THEME.barMute = light ? "rgba(16, 18, 24, 0.42)" : "rgba(255, 255, 255, 0.48)";
    document.documentElement.setAttribute("data-sniffies-theme", light ? "light" : "dark");
  }

  function applyAccentColor(hex) {
    if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return;
    THEME.accent = hex;
    THEME.barActive = hex;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    THEME.accentBg = `rgb(${Math.max(0, r - 44)},${Math.max(0, g - 30)},${Math.max(0, b - 18)})`;
    THEME.aiBg = `rgba(${r},${g},${b},0.14)`;
    THEME.aiBorder = `rgba(${r},${g},${b},0.28)`;
  }

  function accentRgba(alpha) {
    const hex = THEME.accent || DEFAULTS.accentColor;
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return `rgba(47,111,237,${alpha})`;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  /** Bar opacity is stored as 50–100. Values in (0,1] are treated as fractions. */
  function clampBarOpacity(pct) {
    if (typeof pct !== "number" || !isFinite(pct)) return DEFAULTS.barOpacity;
    let n = pct;
    if (n > 0 && n <= 1) n = n * 100;
    return Math.round(Math.max(50, Math.min(100, n)));
  }

  function applyBarOpacity(pct) {
    const clamped = clampBarOpacity(pct);
    const a = clamped / 100;
    THEME.bg = `rgba(0, 0, 0, ${a.toFixed(2)})`;
    // Stay near solid black so the bar reads like native lower nav, not a floating sheet
    THEME.barBg = a >= 0.97 ? "#000000" : `rgba(0, 0, 0, ${a.toFixed(2)})`;
  }

  function migrateQuickMessagesFromDesktop() {
    for (const key of DESKTOP_MIGRATE_KEYS) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const desk = JSON.parse(raw);
        if (desk && desk.quickMessages && desk.quickMessages.length) {
          return desk.quickMessages;
        }
      } catch (e) {}
    }
    return null;
  }

  function loadState() {
    if (cachedState) {
      applyAccentColor(cachedState.accentColor);
      applyBarOpacity(cachedState.barOpacity);
      applyUiTheme(cachedState.uiTheme);
      return cachedState;
    }
    let st;
    let shouldPersist = false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const migrated = migrateQuickMessagesFromDesktop();
        const base = normalizeState({}, { migrating: true });
        if (migrated) base.quickMessages = migrated;
        st = base;
        shouldPersist = true;
      } else {
        const parsed = JSON.parse(raw);
        const prevRev = typeof parsed.defaultsRev === "number" ? parsed.defaultsRev : 0;
        const hadWebhook = !!(parsed.webhookUrl && String(parsed.webhookUrl).trim());
        st = normalizeState(parsed, { migrating: true });
        if (prevRev < DEFAULTS.defaultsRev || hadWebhook) shouldPersist = true;
      }
    } catch (e) {
      st = normalizeState({}, { migrating: true });
      shouldPersist = true;
    }

    // Prefer Tampermonkey sandboxed key; migrate plaintext LS key out when possible
    const secureKey = readAiApiKeySecure();
    if (typeof secureKey === "string") {
      st.aiApiKey = secureKey;
    } else if (st.aiApiKey) {
      if (writeAiApiKeySecure(st.aiApiKey)) shouldPersist = true;
    }

    cachedState = st;
    if (shouldPersist) persistStateToStorage();
    applyAccentColor(st.accentColor);
    applyBarOpacity(st.barOpacity);
    applyUiTheme(st.uiTheme);
    return st;
  }

  function persistStateToStorage() {
    if (!cachedState) return false;
    try {
      const key = typeof cachedState.aiApiKey === "string" ? cachedState.aiApiKey : "";
      const usedGm = writeAiApiKeySecure(key);
      const toStore = usedGm
        ? Object.assign({}, cachedState, { aiApiKey: "" })
        : cachedState;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
      return true;
    } catch (e) {
      console.warn("[Sniffies] settings save failed:", e);
      return false;
    }
  }

  function saveState(state) {
    const next = normalizeState(state || cachedState || {}, { migrating: false });
    cachedState = next;
    persistStateToStorage();
    applyAccentColor(next.accentColor);
    applyBarOpacity(next.barOpacity);
    applyUiTheme(next.uiTheme);
    return next;
  }

  function invalidateStateCache() {
    cachedState = null;
  }

  function patchState(patch) {
    const s = loadState();
    Object.assign(s, patch);
    return saveState(s);
  }

  function loadQuickMessages() {
    return loadState().quickMessages;
  }

  function saveQuickMessages(messages) {
    return patchState({
      quickMessages: (messages || []).map((m, i) => normalizeQuickMessage(m, i))
    });
  }

  const State = {
    load: loadState,
    save: saveState,
    patch: patchState,
    normalize: normalizeState,
    persist: persistStateToStorage,
    invalidate: invalidateStateCache,
    loadQuickMessages,
    saveQuickMessages,
    migrateFromDesktop: migrateQuickMessagesFromDesktop,
    applyAccent: applyAccentColor,
    applyOpacity: applyBarOpacity,
    get cached() {
      return cachedState;
    }
  };


  // ============================================================
  // 4. DOMScanner / SEL wrappers
  // ============================================================

  function isVisible(el) {
    if (!el) return false;
    const r = getCachedRect(el);
    if (!r || r.width < 2 || r.height < 2) return false;
    try {
      const cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) {
        return false;
      }
    } catch (e) {}
    return true;
  }

  function qs(selector, root) {
    try {
      return (root || document).querySelector(selector);
    } catch (e) {
      return null;
    }
  }

  function qsa(selector, root) {
    try {
      return Array.prototype.slice.call((root || document).querySelectorAll(selector));
    } catch (e) {
      return [];
    }
  }

  function ourUiIds() {
    return [
      BAR_ID,
      COMPOSER_ID,
      SETTINGS_ID,
      SIDEBAR_ID,
      DETAILS_ID,
      TOP_CHROME_ID,
      STATUS_CHROME_ID,
      CHAT_FOOTER_ID,
      MAP_RAIL_ID,
      TOAST_ID,
      CHIP_ID,
      SHEET_ID,
      EXPORT_ID
    ];
  }

  function ourUiSelector() {
    return ourUiIds()
      .map(id => `#${id}`)
      .join(", ");
  }

  function isOurUi(el) {
    if (!el || !el.closest) return false;
    return !!el.closest(ourUiSelector());
  }

  function firstVisible(selectors, root) {
    const list = Array.isArray(selectors) ? selectors : String(selectors).split(",");
    for (const selector of list) {
      const nodes = qsa(selector.trim(), root);
      for (const node of nodes) {
        if (isVisible(node) && !isOurUi(node)) return node;
      }
    }
    return null;
  }

  function findChatListHost() {
    // Prefer the bottom tray host used on mobile (Jul 28 probes)
    const tray = qs("app-tray-slider-bottom");
    if (tray && (isVisible(tray) || /\/chat/.test(location.pathname || ""))) return tray;

    // Do NOT trust 0×0 app-chat-list — use visible children / rows / tabs
    const host = firstVisible(SEL.chatListHost);
    if (host) return host;
    const row = firstVisible(SEL.chatListRow);
    if (row) {
      return (
        row.closest(
          "app-tray-slider-bottom, app-chat-list-vertical, app-chat-list-horizontal, app-chat-list-tabs, app-chat-list-recents, .list-container"
        ) || row
      );
    }
    const tab = firstVisible(SEL.chatListTab);
    if (tab) {
      return (
        tab.closest("app-tray-slider-bottom, app-chat-list-tabs, app-chat-list") || tab
      );
    }
    return null;
  }

  function findChatComposerPanel() {
    const visible = firstVisible(SEL.chatInputPanel);
    if (visible) return visible;
    if (isTakeoverOn()) return qsNative(SEL.chatInputPanel);
    return null;
  }

  function profileSheetLooksOpen(host) {
    if (!host || isOurUi(host) || !isVisible(host)) return false;
    const r = host.getBoundingClientRect();
    if (r.height < 160 || r.width < 160) return false;
    const photo = [...host.querySelectorAll("img, canvas, video")].some(el => {
      const ir = el.getBoundingClientRect();
      return ir.height > 140 && ir.width > 80;
    });
    if (photo) return true;
    const cue = firstVisible(
      '[data-testid="cruiserProfileLabel"], [data-testid="openProfileChat"], [data-testid="cruiserCardHeader"]',
      host
    );
    return !!cue;
  }

  function findProfileHost() {
    const nodes = qsa(SEL.profile);
    for (const node of nodes) {
      if (profileSheetLooksOpen(node)) return node;
    }
    return null;
  }

  /** Query first matching node that is not our injected UI (ignores visibility). */
  function qsNative(selector, root) {
    const nodes = qsa(selector, root);
    for (const node of nodes) {
      if (!isOurUi(node)) return node;
    }
    return null;
  }

  function getNativeChatTextArea() {
    const panel = qsNative(SEL.chatInputPanel) || findChatComposerPanel();
    if (panel) {
      const inPanel = qs(SEL.chatTextArea, panel) || qs("textarea", panel);
      if (inPanel && !isOurUi(inPanel)) return inPanel;
    }
    const area = qsNative(SEL.chatTextArea);
    if (area) return area;
    const areas = qsa("textarea");
    for (const areaEl of areas) {
      if (isOurUi(areaEl)) continue;
      const name =
        (areaEl.getAttribute("name") || "") + (areaEl.getAttribute("data-testid") || "");
      if (/chat|message/i.test(name) || areaEl.closest("app-chat-input, #chat-input-panel")) {
        return areaEl;
      }
    }
    return null;
  }

  function getNativeSendButton() {
    const panel = qsNative(SEL.chatInputPanel) || findChatComposerPanel();
    const roots = panel ? [panel, document] : [document];
    for (const root of roots) {
      const icon = qs('[data-testid="sendButtonIcon"]', root);
      if (icon && !isOurUi(icon)) {
        const btn = icon.closest("button") || icon;
        if (!isOurUi(btn)) return btn;
      }
      const btn = qs('[data-testid="sendButton"]', root) || qs("#chat-input-send-text-or-saved-photo", root);
      if (btn && !isOurUi(btn)) return btn;
      const byAria = qsa("button", root).find(b => {
        if (isOurUi(b)) return false;
        const a = (b.getAttribute("aria-label") || "").toLowerCase();
        return a === "submit" || (a === "send" && !!b.closest("[data-testid='chatInputPanel'], #chat-input-panel, app-chat-input"));
      });
      if (byAria) return byAria;
    }
    return null;
  }

  function getNativeMediaButton() {
    const panel = qsNative(SEL.chatInputPanel);
    const roots = panel ? [panel, document] : [document];
    for (const root of roots) {
      const photos = qs('button[aria-label="Photos"]', root);
      if (photos && !isOurUi(photos)) return photos;
      const media = qs('button[aria-label="Media"]', root);
      if (media && !isOurUi(media)) return media;
      const legacy = qs('[data-testid="addMediaButton"]', root);
      if (legacy && !isOurUi(legacy)) return legacy;
    }
    return null;
  }

  function getChatListNav() {
    const icon = qs(SEL.chatListNav);
    if (!icon) return null;
    return icon.closest("button") || icon;
  }

  function setNativeInputValue(el, value) {
    if (!el) return;
    el.focus();
    if (el.isContentEditable) {
      el.textContent = value;
    } else {
      const proto =
        el.tagName === "TEXTAREA"
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, "value");
      if (desc && desc.set) desc.set.call(el, value);
      else el.value = value;
    }
    try {
      el.dispatchEvent(
        new InputEvent("input", { bubbles: true, cancelable: true, data: value, inputType: "insertText" })
      );
    } catch (e) {
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
    el.focus();
  }

  function clickNative(el) {
    if (!el) return false;
    try {
      el.focus();
    } catch (e) {}
    try {
      el.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "touch" })
      );
      el.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerType: "touch" })
      );
    } catch (e) {}
    el.click();
    return true;
  }

  function titleHint() {
    return ((document.title || "") + " " + (location.pathname || "")).toLowerCase();
  }

  function isChatListOpen() {
    if (findChatListHost()) return true;
    if (firstVisible(SEL.chatListRow) || firstVisible(SEL.chatListTab)) return true;
    const t = titleHint();
    return t.includes("chat list") || /\/chat\/?$/.test(location.pathname || "");
  }

  function isChatThreadOpen() {
    if (/\/profile\/[^/]+\/chat\/?$/.test(location.pathname || "")) return true;
    if (findChatComposerPanel()) return true;
    const area = getNativeChatTextArea();
    if (area && (isTakeoverOn() || isVisible(area))) return true;
    return titleHint().includes("private chat");
  }

  function isLoginView() {
    const email = qs(SEL.loginEmail);
    const btn = qs(SEL.loginButton);
    if (isVisible(email) || isVisible(btn)) return true;
    const host = qs("app-login") || qs("#log-in");
    if (!host || !isVisible(host)) return false;
    return /Forgot your password|Use Anonymously/i.test(host.textContent || "");
  }

  function resolveViewState() {
    if (isLoginView()) return "LOGIN";
    if (isChatThreadOpen()) return "CHAT";
    if (findProfileHost()) return "PROFILE";
    if (isChatListOpen()) return "CHATS_LIST";
    return "MAP";
  }

  const DOMScanner = {
    SEL,
    qs,
    qsa,
    safeQuery,
    isVisible,
    isOurUi,
    ourUiIds,
    ourUiSelector,
    firstVisible,
    qsNative,
    findChatListHost,
    findChatComposerPanel,
    findProfileHost,
    getNativeChatTextArea,
    getNativeSendButton,
    getNativeMediaButton,
    getChatListNav,
    setNativeInputValue,
    clickNative,
    titleHint,
    isChatListOpen,
    isChatThreadOpen,
    isLoginView,
    resolveViewState
  };


  // ============================================================
  // 5. UI — primitives, hide-native, components
  // ============================================================

  // --- UI primitives / Toast (silent) ---

  function lighten(hex) {
    try {
      if (!hex || hex.startsWith("rgb")) return hex;
      const n = parseInt(hex.slice(1), 16);
      const r = Math.min(255, (n >> 16) + 18);
      const g = Math.min(255, ((n >> 8) & 0xff) + 18);
      const b = Math.min(255, (n & 0xff) + 18);
      return `rgb(${r},${g},${b})`;
    } catch (e) {
      return hex;
    }
  }

  function makeBtn(label, action, opts = {}) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    const bg = opts.bg || THEME.chipBg;
    const color = opts.color || THEME.text;
    const bgHover = opts.bg ? lighten(opts.bg) : THEME.chipBgHover;

    Object.assign(b.style, {
      color: color,
      background: bg,
      border: opts.primary ? "1px solid transparent" : `1px solid ${THEME.border}`,
      padding: opts.compact ? "8px 12px" : "10px 14px",
      minHeight: "40px",
      borderRadius: "999px",
      cursor: "pointer",
      fontSize: "13px",
      fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif",
      fontWeight: opts.bold ? "600" : "500",
      letterSpacing: "0.01em",
      whiteSpace: "nowrap",
      flexShrink: "0",
      transition: "background 0.14s ease, border-color 0.14s ease, transform 0.1s ease",
      webkitTapHighlightColor: "transparent",
      userSelect: "none",
      touchAction: "manipulation"
    });

    b.addEventListener(
      "touchstart",
      () => {
        b.style.background = bgHover;
        b.style.transform = "scale(0.97)";
      },
      { passive: true }
    );
    b.addEventListener("touchend", () => {
      b.style.background = bg;
      b.style.transform = "scale(1)";
    });
    b.onmouseenter = () => {
      b.style.background = bgHover;
      if (!opts.primary) b.style.borderColor = THEME.borderHover;
    };
    b.onmouseleave = () => {
      b.style.background = bg;
      b.style.borderColor = opts.primary ? "transparent" : THEME.border;
    };
    if (action) {
      b.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        action(e);
      });
    }
    return b;
  }

  function makeIconBtn(glyph, action, color) {
    const b = makeBtn(glyph, action, { color: color || THEME.textDim, compact: true });
    Object.assign(b.style, {
      width: "40px",
      height: "40px",
      minHeight: "40px",
      padding: "0",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: "16px",
      borderRadius: "50%"
    });
    return b;
  }

  function makeQmFaceEl(msg, styleOverride) {
    const display = styleOverride || getQuickMessageStyle();
    const color = (msg && msg.color) || THEME.accent;
    const wrap = document.createElement("span");
    Object.assign(wrap.style, {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      lineHeight: "1",
      pointerEvents: "none"
    });
    if (display === "dot") {
      const dot = document.createElement("span");
      Object.assign(dot.style, {
        width: "12px",
        height: "12px",
        borderRadius: "50%",
        background: color,
        boxShadow: "0 0 0 1px rgba(255,255,255,0.12)"
      });
      wrap.appendChild(dot);
      return wrap;
    }
    if (display === "shape") {
      const shape = (msg && msg.shape) || "circle";
      const face = document.createElement("span");
      Object.assign(face.style, {
        width: "14px",
        height: "14px",
        background: color,
        display: "block",
        flexShrink: "0"
      });
      if (shape === "square") face.style.borderRadius = "2px";
      else if (shape === "diamond") {
        face.style.borderRadius = "2px";
        face.style.transform = "rotate(45deg) scale(0.78)";
      } else if (shape === "triangle") {
        face.style.width = "0";
        face.style.height = "0";
        face.style.background = "transparent";
        face.style.borderLeft = "7px solid transparent";
        face.style.borderRight = "7px solid transparent";
        face.style.borderBottom = `12px solid ${color}`;
      } else {
        face.style.borderRadius = "50%";
      }
      wrap.appendChild(face);
      return wrap;
    }
    if (display === "icon") {
      const key = (msg && msg.icon) || QM_ICONS[0] || "stache";
      wrap.appendChild(makeSvgIcon(SVG_PATHS[key] ? key : "spark", 18));
      wrap.style.color = barInk();
      return wrap;
    }
    if (display === "number") {
      wrap.textContent = (msg && msg.number) || "1";
      Object.assign(wrap.style, {
        fontSize: "13px",
        fontWeight: "600",
        color: color,
        minWidth: "1.1em"
      });
      return wrap;
    }
    wrap.textContent = (msg && msg.label) || "…";
    Object.assign(wrap.style, {
      fontSize: "12px",
      fontWeight: "500",
      color: THEME.text,
      maxWidth: "100%",
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap"
    });
    return wrap;
  }

  function paintQmComposerChip(btn, msg) {
    while (btn.firstChild) btn.removeChild(btn.firstChild);
    btn.appendChild(makeQmFaceEl(msg));
    btn.title = (msg && (msg.text || msg.label)) || "Quick message";
    btn.setAttribute("aria-label", (msg && (msg.label || msg.text)) || "Quick message");
  }

  function makeSvgIcon(iconKey, size) {
    size = size || 21;
    const span = document.createElement("span");
    span.setAttribute("aria-hidden", "true");
    Object.assign(span.style, {
      display: "inline-flex",
      width: size + "px",
      height: size + "px",
      lineHeight: "0",
      pointerEvents: "none"
    });
    span.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      size +
      '" height="' +
      size +
      '" viewBox="0 0 24 24" fill="none">' +
      (SVG_PATHS[iconKey] || "") +
      "</svg>";
    return span;
  }

  function makeNavBtn(cmd, opts = {}) {
    const useIcons = !!opts.useIcons;
    const color = opts.color || THEME.barText;
    const meta = NAV_META[cmd] || { icon: "back", label: cmd };
    const label = opts.label || meta.label || cmd;
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("data-cmd", cmd);
    b.setAttribute("aria-label", label);
    b.title = label;

    if (useIcons) {
      b.appendChild(makeSvgIcon(meta.icon, 24));
      Object.assign(b.style, {
        width: "52px",
        height: "48px",
        minWidth: "48px",
        minHeight: "48px",
        padding: "0",
        margin: "0",
        border: "none",
        background: "transparent",
        color,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "0",
        flex: "1 1 0",
        webkitTapHighlightColor: "transparent",
        userSelect: "none",
        touchAction: "manipulation",
        opacity: "0.5",
        transition: "opacity 120ms ease, color 120ms ease"
      });
    } else {
      b.textContent = label;
      Object.assign(b.style, {
        color,
        background: THEME.chipBg,
        border: `1px solid ${THEME.border}`,
        padding: "6px 10px",
        minHeight: "34px",
        borderRadius: "999px",
        cursor: "pointer",
        fontSize: "13px",
        fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif",
        fontWeight: "500",
        letterSpacing: "0.01em",
        whiteSpace: "nowrap",
        flexShrink: "0",
        webkitTapHighlightColor: "transparent",
        userSelect: "none",
        touchAction: "manipulation"
      });
    }

    return b;
  }

  function makeRow() {
    const row = document.createElement("div");
    Object.assign(row.style, {
      display: "flex",
      alignItems: "center",
      gap: "6px",
      padding: "6px 10px",
      overflowX: "auto",
      webkitOverflowScrolling: "touch",
      scrollbarWidth: "none"
    });
    return row;
  }

  function makeChipRow() {
    const row = document.createElement("div");
    Object.assign(row.style, {
      display: "flex",
      alignItems: "center",
      gap: "7px",
      overflowX: "auto",
      webkitOverflowScrolling: "touch",
      scrollbarWidth: "none"
    });
    return row;
  }

  function spacer() {
    const s = document.createElement("div");
    s.style.flex = "1";
    s.style.minWidth = "4px";
    return s;
  }

  function makeSectionLabel(text, hint) {
    const wrap = document.createElement("div");
    Object.assign(wrap.style, { marginTop: "16px", marginBottom: "8px" });
    const el = document.createElement("div");
    el.textContent = text;
    Object.assign(el.style, {
      color: THEME.text,
      fontWeight: "500",
      fontSize: "11px",
      letterSpacing: "0.04em",
      textTransform: "uppercase",
      marginBottom: hint ? "4px" : "0"
    });
    wrap.appendChild(el);
    if (hint) {
      const h = document.createElement("div");
      h.textContent = hint;
      Object.assign(h.style, {
        color: THEME.textMute,
        fontSize: "12px",
        lineHeight: "1.4",
        fontWeight: "400",
        textTransform: "none",
        letterSpacing: "0"
      });
      wrap.appendChild(h);
    }
    return wrap;
  }

  function styleInput(input) {
    Object.assign(input.style, {
      padding: "10px 12px",
      background: "rgba(255,255,255,0.04)",
      border: `1px solid ${THEME.border}`,
      borderRadius: "10px",
      color: THEME.text,
      fontSize: "16px",
      fontFamily: "-apple-system, system-ui, sans-serif",
      outline: "none",
      boxSizing: "border-box"
    });
    input.onfocus = () => {
      input.style.borderColor = THEME.accent;
    };
    input.onblur = () => {
      input.style.borderColor = THEME.border;
    };
  }

  function showToast(msg, kind) {
    try {
      document.getElementById(TOAST_ID)?.remove();
    } catch (e) {}
    if (!msg) return;
    if (kind === "error") console.warn("[Sniffies]", msg);
    if (kind !== "error" && kind !== "success") return;
    const el = document.createElement("div");
    el.id = TOAST_ID;
    el.setAttribute("role", kind === "error" ? "alert" : "status");
    el.textContent = String(msg);
    Object.assign(el.style, {
      position: "fixed",
      left: "50%",
      bottom: "calc(72px + env(safe-area-inset-bottom, 0px))",
      transform: "translateX(-50%)",
      zIndex: "1000100",
      padding: "8px 12px",
      borderRadius: "10px",
      background: kind === "error" ? "rgba(180, 48, 56, 0.94)" : "rgba(16, 18, 24, 0.92)",
      color: "#fff",
      font: "600 13px/1.2 -apple-system, system-ui, sans-serif",
      pointerEvents: "none",
      maxWidth: "80vw",
      textAlign: "center"
    });
    (document.body || document.documentElement).appendChild(el);
    setTimeout(() => {
      try {
        el.remove();
      } catch (e) {}
    }, kind === "error" ? 2800 : 1400);
  }

  function flashSettingsSaved(el) {
    if (!el) return;
    const prev = el.textContent;
    const prevColor = el.style.color;
    const prevBg = el.style.background;
    const prevBorder = el.style.border;
    el.textContent = "Saved";
    el.style.color = THEME.green;
    el.style.background = "rgba(61, 214, 140, 0.18)";
    el.style.border = "1px solid rgba(61, 214, 140, 0.35)";
    el.style.opacity = "1";
    clearTimeout(el._savedFlashTimer);
    el._savedFlashTimer = setTimeout(() => {
      el.textContent = prev || "Saved";
      el.style.color = prevColor || THEME.text;
      el.style.background = prevBg || "rgba(255,255,255,0.06)";
      el.style.border = prevBorder || `1px solid ${THEME.border}`;
    }, 1200);
  }

  function whenReady(check, fn, tries = 14) {
    if (check()) {
      fn(true);
      return;
    }
    if (tries <= 0) {
      fn(false);
      return;
    }
    setTimeout(() => {
      whenReady(check, fn, tries - 1);
    }, 120);
  }

  // --- hide-native styles + composer takeover bridge ---

  function ensureHideNativeStyle() {
    let style = document.getElementById(HIDE_STYLE_ID);
    if (!style) {
      style = document.createElement("style");
      style.id = HIDE_STYLE_ID;
      document.head.appendChild(style);
    }
    style.textContent = `
      html.sniffies-iphone-has-bar {
        --sniffies-iphone-bar-h: 64px;
        --sniffies-iphone-top-h: 56px;
        --sniffies-iphone-status-h: 40px;
        --sniffies-iphone-footer-h: 0px;
      }
      html.sniffies-iphone-chat-only #${BAR_ID} {
        display: none !important;
      }
      /* Keep Intent bar visible on chat list (native lower nav stays soft-hidden) */
      html[data-sniffies-view="CHATS_LIST"] #${BAR_ID} {
        display: flex !important;
        visibility: visible !important;
        opacity: 1 !important;
        z-index: 1000020 !important;
      }
      html.sniffies-iphone-settings-open #${BAR_ID} {
        display: flex !important;
        z-index: 1000040 !important;
      }
      html.sniffies-iphone-settings-open #${SETTINGS_ID} {
        bottom: var(--sniffies-iphone-bar-h, 72px) !important;
        top: 0 !important;
        left: 0 !important;
        right: 0 !important;
      }
      body.sniffies-iphone-composer-takeover [data-testid='chatInputPanel'],
      body.sniffies-iphone-composer-takeover #chat-input-panel,
      body.sniffies-iphone-composer-takeover app-chat-input {
        opacity: 0 !important;
        pointer-events: none !important;
        position: fixed !important;
        left: -9999px !important;
        height: 1px !important;
        width: 1px !important;
        overflow: hidden !important;
      }
      #${BAR_ID}, #${BAR_ID} button,
      #${SIDEBAR_ID}, #${SIDEBAR_ID} button,
      #${COMPOSER_ID}, #${COMPOSER_ID} button, #${COMPOSER_ID} textarea,
      #${TOP_CHROME_ID}, #${TOP_CHROME_ID} button,
      #${STATUS_CHROME_ID}, #${STATUS_CHROME_ID} button,
      #${CHAT_FOOTER_ID}, #${CHAT_FOOTER_ID} button {
        pointer-events: auto !important;
      }
      #${MAP_RAIL_ID} {
        pointer-events: none !important;
      }
      #${MAP_RAIL_ID} button {
        pointer-events: auto !important;
      }

      html[data-sniffies-view="LOGIN"] #${BAR_ID},
      html[data-sniffies-view="LOGIN"] #${MAP_RAIL_ID},
      html[data-sniffies-view="LOGIN"] #${SIDEBAR_ID},
      html[data-sniffies-view="LOGIN"] #${TOP_CHROME_ID},
      html[data-sniffies-view="LOGIN"] #${STATUS_CHROME_ID},
      html[data-sniffies-view="LOGIN"] #${COMPOSER_ID} {
        display: none !important;
        pointer-events: none !important;
      }
      html[data-sniffies-view="LOGIN"] #lower-nav-zone,
      html[data-sniffies-view="LOGIN"] app-nav-lower-container {
        pointer-events: none !important;
      }
      html[data-sniffies-view="LOGIN"] app-login,
      html[data-sniffies-view="LOGIN"] #log-in,
      html[data-sniffies-view="LOGIN"] #action-container {
        pointer-events: auto !important;
        position: relative !important;
        z-index: 20 !important;
      }
      html[data-sniffies-view="LOGIN"]::before {
        content: "";
        position: fixed;
        inset: 0;
        z-index: 1;
        pointer-events: none;
        background:
          radial-gradient(120% 70% at 50% 108%, rgba(47, 111, 237, 0.38), transparent 52%),
          radial-gradient(70% 45% at 88% -8%, rgba(192, 132, 252, 0.28), transparent 55%),
          radial-gradient(50% 40% at 8% 0%, rgba(240, 113, 120, 0.18), transparent 50%),
          linear-gradient(180deg, rgba(0, 0, 0, 0.12), rgba(4, 2, 10, 0.55));
      }
      html[data-sniffies-view="LOGIN"] [data-testid="loginButton"] {
        box-shadow: 0 10px 32px rgba(47, 111, 237, 0.48) !important;
        letter-spacing: 0.04em !important;
      }
      html[data-sniffies-view="LOGIN"] [data-testid="emailTextBox"],
      html[data-sniffies-view="LOGIN"] [data-testid="passwordTextBox"] {
        background: rgba(8, 6, 14, 0.72) !important;
        box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12) !important;
      }

      /* Soft-hide native lower nav under our bar (keep clickable via script) */
      html.sniffies-iphone-has-bar #lower-nav-zone,
      html.sniffies-iphone-has-bar app-nav-lower-container {
        opacity: 0 !important;
      }

      /* Native Plus upsell strip under the header (live 2026-08-22) */
      html.sniffies-iphone-has-bar [data-testid="houseAddsTopBannerContainerLink"],
      html.sniffies-iphone-has-bar [data-testid="houseAddsTopBannerContainerLink"] * {
        display: none !important;
        height: 0 !important;
        max-height: 0 !important;
        overflow: hidden !important;
        pointer-events: none !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
      }

      /* Chat list / thread tray — concrete hosts only (no broad class*=) */
      html[data-sniffies-view="CHATS_LIST"] app-tray-slider-bottom,
      html[data-sniffies-view="CHATS_LIST"] app-chat-list,
      html[data-sniffies-view="CHATS_LIST"] app-chat-list-vertical,
      html[data-sniffies-view="CHATS_LIST"] app-chat-list-horizontal,
      html[data-sniffies-view="CHATS_LIST"] app-chat-list-recents,
      html[data-sniffies-view="CHATS_LIST"] app-chat-list-tabs,
      html[data-sniffies-view="CHAT"] app-tray-slider-bottom,
      html[data-sniffies-view="CHAT"] app-private-chat,
      html[data-sniffies-view="CHAT"] app-chat-thread,
      html[data-sniffies-view="CHAT"] [data-testid="chatThread"] {
        position: fixed !important;
        top: calc(var(--sniffies-iphone-top-h, 56px) + env(safe-area-inset-top, 0px)) !important;
        left: 0 !important;
        right: 0 !important;
        bottom: calc(var(--sniffies-iphone-bar-h, 72px) + var(--sniffies-iphone-footer-h, 0px)) !important;
        width: 100% !important;
        max-width: 100vw !important;
        height: auto !important;
        max-height: none !important;
        z-index: 1000012 !important;
        background: #0a0e14 !important;
        box-sizing: border-box !important;
        overflow: auto !important;
        pointer-events: auto !important;
        opacity: 1 !important;
        visibility: visible !important;
      }

      html[data-sniffies-view="CHATS_LIST"] app-tray-slider-bottom *,
      html[data-sniffies-view="CHATS_LIST"] app-chat-list-vertical *,
      html[data-sniffies-view="CHATS_LIST"] app-chat-list-recents *,
      html[data-sniffies-view="CHAT"] app-private-chat *,
      html[data-sniffies-view="CHAT"] app-tray-slider-bottom * {
        pointer-events: auto !important;
      }

      /* Dim map under chat overlays — do not block tray above it */
      html[data-sniffies-view="CHATS_LIST"] [data-testid="mainMap"],
      html[data-sniffies-view="CHATS_LIST"] [data-testid="mapFrameRoot"],
      html[data-sniffies-view="CHAT"] [data-testid="mainMap"],
      html[data-sniffies-view="CHAT"] [data-testid="mapFrameRoot"] {
        filter: brightness(0.35) !important;
        pointer-events: none !important;
      }

      /* Soft-fade native headers we replace — NEVER height:0 on whole profile hosts */
      html.sniffies-iphone-chrome-on [data-sniffies-native-chrome="1"] {
        opacity: 0 !important;
        pointer-events: none !important;
      }

      /* Keep profile sheet usable when selected from the map */
      html[data-sniffies-view="PROFILE"] #sniffies-infowindow,
      html[data-sniffies-view="PROFILE"] #sniffies-infowindow.his-profile,
      html[data-sniffies-view="PROFILE"] app-profile,
      html[data-sniffies-view="PROFILE"] .his-profile {
        opacity: 1 !important;
        visibility: visible !important;
        pointer-events: auto !important;
        max-height: none !important;
        height: auto !important;
        min-height: 0 !important;
        overflow: visible !important;
        z-index: 1000008 !important;
      }
      html[data-sniffies-view="PROFILE"] #sniffies-infowindow *,
      html[data-sniffies-view="PROFILE"] app-profile * {
        pointer-events: auto !important;
      }
      /* Undo accidental chrome marks inside the profile sheet (not absorbed meta) */
      html[data-sniffies-view="PROFILE"] #sniffies-infowindow [data-sniffies-native-chrome="1"],
      html[data-sniffies-view="PROFILE"] app-profile [data-sniffies-native-chrome="1"],
      html[data-sniffies-view="PROFILE"] .his-profile [data-sniffies-native-chrome="1"] {
        opacity: 1 !important;
        pointer-events: auto !important;
        height: auto !important;
        max-height: none !important;
        overflow: visible !important;
      }
      /* Collapse absorbed native meta/stats/action bands — beat #infowindow * specificity */
      html.sniffies-iphone-chrome-on [data-sniffies-absorbed-meta="1"],
      html.sniffies-iphone-chrome-on [data-sniffies-absorbed-meta="1"] *,
      html[data-sniffies-view="PROFILE"] #sniffies-infowindow [data-sniffies-absorbed-meta="1"],
      html[data-sniffies-view="PROFILE"] #sniffies-infowindow [data-sniffies-absorbed-meta="1"] *,
      html[data-sniffies-view="PROFILE"] app-profile [data-sniffies-absorbed-meta="1"],
      html[data-sniffies-view="PROFILE"] app-profile [data-sniffies-absorbed-meta="1"] *,
      html[data-sniffies-view="PROFILE"] .his-profile [data-sniffies-absorbed-meta="1"],
      html[data-sniffies-view="PROFILE"] .his-profile [data-sniffies-absorbed-meta="1"] *,
      html[data-sniffies-view="PROFILE"] [data-sniffies-absorbed-meta="1"],
      html[data-sniffies-view="CHAT"] [data-sniffies-absorbed-meta="1"],
      html[data-sniffies-view="CHAT"] [data-sniffies-absorbed-meta="1"] *,
      html[data-sniffies-view="CHATS_LIST"] [data-sniffies-absorbed-meta="1"],
      html[data-sniffies-view="CHATS_LIST"] [data-sniffies-absorbed-meta="1"] *,
      html.sniffies-iphone-has-bar [data-sniffies-absorbed-plus="1"],
      html.sniffies-iphone-has-bar [data-sniffies-absorbed-plus="1"] * {
        opacity: 0 !important;
        visibility: hidden !important;
        pointer-events: none !important;
        max-height: 0 !important;
        height: 0 !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        overflow: hidden !important;
      }

      html.sniffies-iphone-has-bar #sniffies-iphone-profile-details,
      html.sniffies-iphone-has-bar #sniffies-infowindow,
      html.sniffies-iphone-has-bar .his-profile,
      html.sniffies-iphone-has-bar #app-screen,
      html.sniffies-iphone-has-bar app-profile,
      html.sniffies-iphone-has-bar [data-testid='profileDetails'],
      html.sniffies-iphone-has-bar .profile-details,
      html.sniffies-iphone-has-bar .profile-panel {
        padding-bottom: calc(var(--sniffies-iphone-bar-h, 72px) + 18px) !important;
        box-sizing: border-box !important;
      }
      html.sniffies-iphone-has-bar #panel-footer,
      html.sniffies-iphone-has-bar .panel-footer {
        margin-bottom: calc(var(--sniffies-iphone-bar-h, 72px) + 8px) !important;
      }
    `;
    document.documentElement.classList.add("sniffies-iphone-has-bar");
  }

  function setComposerTakeover(on) {
    ensureHideNativeStyle();
    // Never park native input while the photo gallery is open or a send is in flight
    if (nativePhotosOpen || isActivelySending) on = false;
    document.body.classList.toggle("sniffies-iphone-composer-takeover", on);
  }

  function isTakeoverOn() {
    return document.body.classList.contains("sniffies-iphone-composer-takeover");
  }

  /** Briefly reveal native chat controls (takeover hides them off-screen). */
  function withNativeComposerExposed(fn) {
    const wasOn = isTakeoverOn();
    if (wasOn) setComposerTakeover(false);
    try {
      return { value: fn(), wasOn };
    } catch (err) {
      if (wasOn && !isActivelySending) setComposerTakeover(true);
      throw err;
    }
  }

  function restoreTakeoverSoon(wasOn, delayMs) {
    if (!wasOn) return;
    setTimeout(() => {
      if (isActivelySending) return;
      if (qs(SEL.photoGallery)) return;
      if (isChatThreadOpen()) setComposerTakeover(true);
    }, delayMs || 120);
  }

  function sendViaNative(text) {
    isActivelySending = true;
    const { value, wasOn } = withNativeComposerExposed(() => {
      const input = getNativeChatTextArea();
      const sendBtn = getNativeSendButton();
      if (!input || !sendBtn) return { ok: false };
      setNativeInputValue(input, text);
      // Let Angular bind the value before clicking Send
      setTimeout(() => {
        try {
          clickNative(sendBtn);
        } finally {
          isActivelySending = false;
          restoreTakeoverSoon(wasOn, 150);
        }
      }, 40);
      return { ok: true };
    });

    if (!value || !value.ok) {
      isActivelySending = false;
      if (wasOn) setComposerTakeover(true);
      showToast("Native chat controls not found", "error");
      return false;
    }
    return true;
  }

  function insertAndSendMessage(text) {
    return sendViaNative(text);
  }

  // --- UI.Composer ---

  function getComposerTextarea() {
    const box = document.getElementById(COMPOSER_ID);
    return box ? box.querySelector("textarea") : null;
  }

  function setComposerText(text) {
    const ta = getComposerTextarea();
    if (!ta) return;
    ta.value = text;
    ta.focus();
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function cmdComposerSend() {
    const ta = getComposerTextarea();
    if (!ta) return;
    const val = (ta.value || "").trim();
    if (!val) return;
    haptic();
    if (sendViaNative(val)) {
      ta.value = "";
      showToast("Sent", "success");
      emitWebhookEvent("composer_send", { len: val.length });
      refreshAiSuggestions();
    }
  }

  function cmdPics() {
    haptic();
    sendSavedPhotosToChat(SEND_PICS_COUNT, { preferMediaTab: false });
    emitWebhookEvent("composer_pics", { mode: "photos", count: SEND_PICS_COUNT });
  }

  function cmdAlbum() {
    haptic();
    sendSavedPhotosToChat(SEND_ALBUM_COUNT, { preferMediaTab: true });
    emitWebhookEvent("composer_pics", { mode: "album", count: SEND_ALBUM_COUNT });
  }

  function cmdPhotoMenu() {
    haptic();
    const existing = document.getElementById("sniffies-iphone-photo-menu");
    if (existing) {
      existing.remove();
      return;
    }
    const overlay = document.createElement("div");
    overlay.id = "sniffies-iphone-photo-menu";
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "1000030",
      background: "rgba(2,6,12,0.55)",
      display: "flex",
      alignItems: "flex-end",
      justifyContent: "center"
    });
    overlay.onclick = e => {
      if (e.target === overlay) overlay.remove();
    };
    const sheet = document.createElement("div");
    Object.assign(sheet.style, {
      width: "100%",
      maxWidth: "560px",
      padding: "10px 14px calc(18px + env(safe-area-inset-bottom, 0px))",
      borderRadius: "22px 22px 0 0",
      background: THEME.bgSolid,
      color: THEME.text
    });
    const mk = (label, icon, primary, fn) => {
      const b = document.createElement("button");
      b.type = "button";
      b.appendChild(makeSvgIcon(icon, 18));
      const span = document.createElement("span");
      span.textContent = label;
      b.appendChild(span);
      Object.assign(b.style, {
        width: "100%",
        minHeight: "48px",
        marginTop: "8px",
        border: "none",
        borderRadius: "12px",
        background: primary ? THEME.accent : THEME.chipBg,
        color: primary ? "#fff" : THEME.text,
        fontSize: "16px",
        fontWeight: "400",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "10px",
        cursor: "pointer"
      });
      b.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        overlay.remove();
        fn();
      };
      return b;
    };
    sheet.appendChild(mk("Select photos", "photos", true, cmdPics));
    sheet.appendChild(mk("Send album", "album", false, cmdAlbum));
    const cancel = mk("Cancel", "back", false, () => overlay.remove());
    cancel.style.background = "transparent";
    cancel.style.color = THEME.textMute;
    cancel.querySelector("span") && (cancel.firstChild.style.display = "none");
    sheet.appendChild(cancel);
    overlay.appendChild(sheet);
    document.body.appendChild(overlay);
  }

  function getAiSuggestionList() {
    if (aiSuggestionsCache.length) return aiSuggestionsCache;
    return localAiSuggestions(getRecentChatTexts());
  }

  function cmdAiFill() {
    if (!loadState().aiEnabled) {
      showToast("Turn on AI fill in Settings", "error");
      return;
    }

    const paintButton = () => {
      const btn = document.querySelector(`#${COMPOSER_ID} [data-ai-fill="1"]`);
      if (!btn) {
        renderComposer("CHAT");
        return;
      }
      btn.innerHTML = "";
      btn.appendChild(makeSvgIcon(aiLoading ? "spark" : "refresh", 20));
      btn.setAttribute("aria-label", "New suggestion");
      btn.title = "New suggestion";
      btn.style.color = THEME.accent;
      btn.style.opacity = aiLoading ? "0.55" : "1";
    };

    const apply = list => {
      if (!list || !list.length) {
        showToast("No suggestion yet", "error");
        return;
      }
      const pick = list[aiFillIndex % list.length];
      aiFillIndex += 1;
      setComposerText(pick.text || "");
      aiFillArmed = true;
      emitWebhookEvent("ai_fill", { armed: aiFillArmed, via: "api_or_local" });
      paintButton();
      if (aiFillIndex >= list.length) {
        aiFillIndex = 0;
        refreshAiSuggestions(() => {}, { forceFresh: true });
      }
    };

    // First tap: use cache or fetch. Refresh icon: always re-read chat + new API replies.
    const needFresh = aiFillArmed || !aiSuggestionsCache.length;
    if (!needFresh && aiSuggestionsCache.length && !aiLoading) {
      apply(aiSuggestionsCache);
      return;
    }

    if (aiLoading) {
      showToast("AI thinking…", "success");
      return;
    }

    showToast(needFresh && aiFillArmed ? "New replies…" : "Reading chat…", "success");
    paintButton();
    refreshAiSuggestions(
      list => {
        aiFillIndex = 0;
        apply(list && list.length ? list : localAiSuggestions(getRecentChatTexts()));
      },
      { forceFresh: !!aiFillArmed, showErrors: true }
    );
  }

  function makeComposerIconBtn(iconKey, action, opts = {}) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", opts.label || iconKey);
    b.title = opts.label || iconKey;
    if (opts.dataAi) b.setAttribute("data-ai-fill", "1");
    b.appendChild(makeSvgIcon(iconKey, opts.iconSize || 20));
    Object.assign(b.style, {
      width: "40px",
      height: "40px",
      minWidth: "40px",
      minHeight: "40px",
      padding: "0",
      margin: "0",
      border: "none",
      borderRadius: "10px",
      background: "transparent",
      color: opts.color || THEME.barText,
      cursor: "pointer",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: "0",
      webkitTapHighlightColor: "transparent",
      userSelect: "none",
      touchAction: "manipulation"
    });
    b.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      action();
    });
    return b;
  }

  function ensureComposerHost() {
    let el = document.getElementById(COMPOSER_ID);
    if (el) return el;
    el = document.createElement("div");
    el.id = COMPOSER_ID;
    Object.assign(el.style, {
      position: "fixed",
      left: "0",
      right: "0",
      bottom: "0",
      zIndex: "1000014",
      display: "none",
      flexDirection: "column",
      gap: "0",
      padding: "8px 10px calc(8px + env(safe-area-inset-bottom, 0px))",
      boxSizing: "border-box",
      background: "#000000",
      borderTop: "0.5px solid rgba(255,255,255,0.12)",
      boxShadow: "none",
      backdropFilter: "none",
      webkitBackdropFilter: "none"
    });
    document.body.appendChild(el);
    return el;
  }

  function hideComposer() {
    const el = document.getElementById(COMPOSER_ID);
    if (el) el.style.display = "none";
    setComposerTakeover(false);
    // Reset AI fill icon when leaving chat
    aiFillArmed = false;
    aiFillIndex = 0;
  }

  function renderComposer(state) {
    const inChat = state === "CHAT" || isChatThreadOpen();
    if (!inChat) {
      hideComposer();
      return;
    }

    if (!isActivelySending && !nativePhotosOpen) setComposerTakeover(true);
    const existingText = getComposerTextarea()?.value || "";

    const el = ensureComposerHost();
    el.innerHTML = "";
    Object.assign(el.style, {
      display: "flex",
      bottom: "0",
      flexDirection: "column",
      alignItems: "stretch",
      gap: "6px",
      padding: "10px 12px calc(10px + env(safe-area-inset-bottom, 0px))",
      background: "#000000",
      borderTop: "none",
      boxShadow: "none",
      backdropFilter: "none",
      webkitBackdropFilter: "none"
    });

    const aiOn = !!loadState().aiEnabled;
    const ICON = "40px";

    // Quick messages — centered, equal-fill chips; AI sits to the right of the row
    const quickRow = document.createElement("div");
    Object.assign(quickRow.style, {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: "4px",
      width: "100%",
      minHeight: ICON,
      maxHeight: ICON
    });

    const chipWrap = document.createElement("div");
    Object.assign(chipWrap.style, {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: "4px",
      flex: "1 1 auto",
      minWidth: "0",
      width: "100%"
    });

    loadQuickMessages().forEach(msg => {
      const b = document.createElement("button");
      b.type = "button";
      paintQmComposerChip(b, msg);
      Object.assign(b.style, {
        flex: "1 1 0",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        height: ICON,
        minHeight: ICON,
        maxHeight: ICON,
        padding: "0 4px",
        borderRadius: "10px",
        border: "none",
        background: "transparent",
        color: barInk(),
        fontSize: "12px",
        fontWeight: "500",
        fontFamily: "-apple-system, system-ui, sans-serif",
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
        cursor: "pointer",
        webkitTapHighlightColor: "transparent"
      });
      b.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        setComposerText(msg.text || "");
        if (loadState().autoSend) setTimeout(() => cmdComposerSend(), 80);
      });
      chipWrap.appendChild(b);
    });
    if (chipWrap.childNodes.length) quickRow.appendChild(chipWrap);
    if (quickRow.childNodes.length) el.appendChild(quickRow);

    const inputRow = document.createElement("div");
    Object.assign(inputRow.style, {
      display: "flex",
      alignItems: "center",
      gap: "2px",
      width: "100%",
      minHeight: ICON
    });

    const backBtn = makeComposerIconBtn("back", () => cmdBack(), {
      label: "Back",
      color: "#fff"
    });
    Object.assign(backBtn.style, {
      width: ICON,
      height: ICON,
      minWidth: ICON,
      borderRadius: "10px",
      border: "none",
      background: "transparent"
    });
    inputRow.appendChild(backBtn);

    const ta = document.createElement("textarea");
    ta.rows = 1;
    ta.placeholder = "Message…";
    ta.value = existingText;
    Object.assign(ta.style, {
      flex: "1 1 auto",
      minWidth: "0",
      width: "100%",
      height: ICON,
      minHeight: ICON,
      maxHeight: ICON,
      resize: "none",
      padding: "0 10px",
      border: "none",
      borderRadius: "10px",
      background: "rgba(255,255,255,0.06)",
      color: THEME.text,
      fontSize: "15px",
      fontWeight: "400",
      lineHeight: ICON,
      fontFamily: "-apple-system, system-ui, sans-serif",
      outline: "none",
      boxSizing: "border-box",
      overflow: "hidden",
      whiteSpace: "nowrap"
    });
    ta.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        cmdComposerSend();
      }
    });
    inputRow.appendChild(ta);

    if (aiOn) {
      const aiBtn = makeComposerIconBtn(aiFillArmed ? "refresh" : "spark", cmdAiFill, {
        label: aiFillArmed ? "New suggestion" : "AI suggest",
        color: THEME.accent,
        dataAi: true
      });
      Object.assign(aiBtn.style, {
        width: ICON,
        height: ICON,
        minWidth: ICON,
        minHeight: ICON,
        borderRadius: "10px",
        border: "none",
        background: "transparent",
        color: THEME.accent
      });
      inputRow.appendChild(aiBtn);
    }

    const photosBtn = makeComposerIconBtn("photos", () => cmdPhotoMenu(), {
      label: "Photos or album",
      color: THEME.textDim
    });
    Object.assign(photosBtn.style, {
      width: ICON,
      height: ICON,
      minWidth: ICON,
      borderRadius: "10px",
      border: "none",
      background: "transparent"
    });
    inputRow.appendChild(photosBtn);

    const sendBtn = makeComposerIconBtn("send", () => cmdComposerSend(), {
      label: "Send",
      color: "#fff"
    });
    Object.assign(sendBtn.style, {
      width: ICON,
      height: ICON,
      minWidth: ICON,
      borderRadius: "10px",
      border: "none",
      background: THEME.accent,
      color: "#fff"
    });
    inputRow.appendChild(sendBtn);

    el.appendChild(inputRow);

    requestAnimationFrame(() => {
      const h = Math.ceil(el.getBoundingClientRect().height || 72);
      document.documentElement.style.setProperty("--sniffies-iphone-bar-h", `${h}px`);
    });

    if (!aiSuggestionsCache.length && !aiLoading) {
      const restored = restoreAiSuggestionsFromSession();
      if (restored && restored.length) {
        aiSuggestionsCache = restored;
      } else {
        refreshAiSuggestions(() => {});
      }
    }
  }

  // --- UI.SettingsSheet ---

  function closeModals() {
    document.getElementById(SETTINGS_ID)?.remove();
    document.getElementById(DETAILS_ID)?.remove();
    document.documentElement.classList.remove("sniffies-iphone-settings-open");
    const bar = document.getElementById(BAR_ID);
    if (bar) bar.style.zIndex = "1000015";
  }

  function keepSettingsBarVisible() {
    document.documentElement.classList.add("sniffies-iphone-settings-open");
    const bar = document.getElementById(BAR_ID);
    if (!bar) return null;
    bar.style.display = "flex";
    bar.style.zIndex = "1000040";
    return bar;
  }

  function makeToggle(initial, onChange) {
    const wrap = document.createElement("div");
    Object.assign(wrap.style, {
      width: "46px",
      height: "28px",
      borderRadius: "14px",
      background: initial ? THEME.green : THEME.border,
      position: "relative",
      cursor: "pointer",
      transition: "background 0.18s",
      flexShrink: "0"
    });
    const knob = document.createElement("div");
    Object.assign(knob.style, {
      width: "22px",
      height: "22px",
      borderRadius: "50%",
      background: "#fff",
      position: "absolute",
      top: "3px",
      left: initial ? "21px" : "3px",
      transition: "left 0.18s",
      boxShadow: "0 1px 3px rgba(0,0,0,0.4)"
    });
    wrap.appendChild(knob);
    let on = initial;
    wrap.onclick = () => {
      on = !on;
      wrap.style.background = on ? THEME.green : THEME.border;
      knob.style.left = on ? "21px" : "3px";
      if (onChange) onChange(on);
    };
    return wrap;
  }

  function makeSettingsRow(opts) {
    const row = document.createElement("div");
    Object.assign(row.style, {
      display: "flex",
      alignItems: "center",
      gap: "10px",
      padding: "4px 0",
      marginBottom: "0",
      background: "transparent",
      border: "none",
      borderRadius: "0"
    });
    const lbl = document.createElement("div");
    lbl.textContent = opts.label;
    Object.assign(lbl.style, { flex: "1", fontSize: "15px", fontWeight: "400", color: THEME.text });
    row.appendChild(lbl);
    if (opts.control) row.appendChild(opts.control);
    return row;
  }

  function makeSmallSelect(options, value, onChange) {
    const sel = document.createElement("select");
    options.forEach(opt => {
      const o = document.createElement("option");
      o.value = opt.value;
      o.textContent = opt.label;
      sel.appendChild(o);
    });
    sel.value = value;
    Object.assign(sel.style, {
      appearance: "none",
      WebkitAppearance: "none",
      padding: "6px 10px",
      borderRadius: "8px",
      border: `1px solid ${THEME.border}`,
      background: "rgba(255,255,255,0.06)",
      color: THEME.text,
      fontSize: "13px",
      fontFamily: "-apple-system, system-ui, sans-serif",
      outline: "none",
      minWidth: "90px"
    });
    sel.onchange = () => onChange(sel.value);
    return sel;
  }

  function renderSettingsModal() {
    closeModals();
    const st = loadState();
    const bar = keepSettingsBarVisible();
    const barH = Math.ceil((bar ? bar.getBoundingClientRect().height : 0) || 72);
    if (bar) {
      document.documentElement.style.setProperty(
        "--sniffies-iphone-bar-h",
        `${Math.ceil(bar.getBoundingClientRect().height || barH)}px`
      );
    }

    const overlay = document.createElement("div");
    overlay.id = SETTINGS_ID;
    Object.assign(overlay.style, {
      position: "fixed",
      top: "0",
      left: "0",
      right: "0",
      bottom: `var(--sniffies-iphone-bar-h, ${barH}px)`,
      background: THEME.bgSolid,
      zIndex: "1000025",
      display: "flex",
      alignItems: "stretch",
      justifyContent: "center",
      padding: "0",
      boxSizing: "border-box"
    });
    overlay.onclick = e => {
      if (e.target === overlay) {
        if (typeof overlay._flushSettings === "function") overlay._flushSettings();
        closeModals();
        renderBar(resolveViewState());
      }
    };

    const sheet = document.createElement("div");
    Object.assign(sheet.style, {
      background: THEME.bgSolid,
      border: "none",
      borderBottom: "none",
      borderRadius: "0",
      padding: "0",
      width: "100%",
      maxWidth: "560px",
      maxHeight: "100%",
      overflowY: "auto",
      color: THEME.text,
      fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif",
      boxShadow: "none",
      boxSizing: "border-box",
      WebkitOverflowScrolling: "touch"
    });

    const header = document.createElement("div");
    Object.assign(header.style, {
      position: "sticky",
      top: "0",
      zIndex: "2",
      display: "flex",
      alignItems: "center",
      gap: "10px",
      padding: "14px 16px 12px",
      background: THEME.bgSolid,
      backdropFilter: "none",
      webkitBackdropFilter: "none",
      borderBottom: `1px solid ${THEME.border}`
    });
    const titles = document.createElement("div");
    titles.style.flex = "1";
    titles.style.minWidth = "0";
    const title = document.createElement("div");
    title.textContent = "Settings";
    Object.assign(title.style, { fontWeight: "500", fontSize: "22px", letterSpacing: "-0.04em" });
    const meta = document.createElement("div");
    meta.textContent = `v${VERSION}`;
    Object.assign(meta.style, { color: THEME.textMute, fontSize: "12px", marginTop: "2px" });
    titles.appendChild(title);
    titles.appendChild(meta);
    header.appendChild(titles);

    const savedPill = document.createElement("button");
    savedPill.type = "button";
    savedPill.textContent = "Saved";
    Object.assign(savedPill.style, {
      fontSize: "12px",
      fontWeight: "600",
      color: THEME.text,
      background: "rgba(255,255,255,0.06)",
      border: `1px solid ${THEME.border}`,
      borderRadius: "10px",
      padding: "8px 12px",
      cursor: "pointer",
      flexShrink: "0"
    });
    header.appendChild(savedPill);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close settings");
    closeBtn.textContent = "✕";
    Object.assign(closeBtn.style, {
      width: "36px",
      height: "36px",
      border: `1px solid ${THEME.border}`,
      borderRadius: "12px",
      background: "rgba(255,255,255,0.04)",
      color: THEME.textMute,
      fontSize: "15px",
      cursor: "pointer",
      flexShrink: "0"
    });
    closeBtn.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      if (typeof overlay._flushSettings === "function") overlay._flushSettings();
      closeModals();
      renderBar(resolveViewState());
    };
    header.appendChild(closeBtn);
    sheet.appendChild(header);

    const body = document.createElement("div");
    Object.assign(body.style, { padding: "8px 14px 28px", boxSizing: "border-box" });

    const markSaved = () => flashSettingsSaved(savedPill);

    const card = () => {
      const c = document.createElement("div");
      Object.assign(c.style, {
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        padding: "12px 0",
        borderRadius: "0",
        border: "none",
        borderBottom: `1px solid ${THEME.border}`,
        background: "transparent",
        marginBottom: "8px"
      });
      return c;
    };

    const fieldLabel = t => {
      const d = document.createElement("div");
      d.textContent = t;
      Object.assign(d.style, { fontSize: "11px", fontWeight: "600", color: THEME.textMute, letterSpacing: "0.02em", textTransform: "uppercase" });
      return d;
    };

    /* Quick messages — blanket face style + borderless rows, check-to-save */
    body.appendChild(
      makeSectionLabel("Quick messages", "Sets of chip faces. Tap an icon to assign it to a row.")
    );
    const messages = loadQuickMessages().map((m, i) => normalizeQuickMessage(m, i));
    let qmStyle = getQuickMessageStyle();
    const qmDirty = new Set();
    const qmCard = card();
    Object.assign(qmCard.style, { gap: "0", padding: "4px 0 10px" });

    const persistMsgQuiet = () => {
      saveQuickMessages(messages);
      patchState({ quickMessageStyle: qmStyle });
    };

    const styleQmField = input => {
      Object.assign(input.style, {
        background: "transparent",
        border: "none",
        borderBottom: "1px solid transparent",
        borderRadius: "0",
        color: THEME.text,
        fontSize: "13px",
        fontFamily: "-apple-system, system-ui, sans-serif",
        fontWeight: "400",
        outline: "none",
        boxSizing: "border-box",
        padding: "8px 4px"
      });
      input.onfocus = () => {
        input.style.borderBottomColor = "rgba(255,255,255,0.18)";
      };
      input.onblur = () => {
        input.style.borderBottomColor = "transparent";
      };
    };

    const styleSelect = makeSmallSelect(
      [
        { value: "icon", label: "Icons" },
        { value: "text", label: "Text labels" },
        { value: "dot", label: "Colored dots" },
        { value: "shape", label: "Shapes" },
        { value: "number", label: "Numbers" }
      ],
      qmStyle,
      val => {
        qmStyle = val;
        catalogHost.style.display = val === "icon" ? "flex" : "none";
        patchState({ quickMessageStyle: qmStyle });
        markSaved();
        renderQmRows();
        renderBar(resolveViewState());
        keepSettingsBarVisible();
      }
    );
    qmCard.appendChild(
      makeSettingsRow({ label: "Chip style", control: styleSelect })
    );

    const catalogHost = document.createElement("div");
    Object.assign(catalogHost.style, {
      display: qmStyle === "icon" ? "flex" : "none",
      flexDirection: "column",
      gap: "10px",
      padding: "8px 0 12px"
    });
    const catalogBtns = [];
    const paintCatalog = () => {
      const selected = messages[qmDirty.size ? Math.max(...qmDirty) : 0];
      const key = selected && selected.icon;
      catalogBtns.forEach(b => {
        const on = b.dataset.icon === key;
        b.style.color = on ? THEME.accent : THEME.textDim;
        b.style.background = on ? "rgba(47,111,237,0.14)" : "transparent";
      });
    };
    QM_ICON_SETS.forEach(set => {
      const wrap = document.createElement("div");
      const lab = document.createElement("div");
      lab.textContent = set.label;
      Object.assign(lab.style, {
        fontSize: "10px",
        fontWeight: "500",
        letterSpacing: "0.06em",
        textTransform: "uppercase",
        color: THEME.textMute,
        padding: "0 2px 4px"
      });
      const grid = document.createElement("div");
      Object.assign(grid.style, {
        display: "grid",
        gridTemplateColumns: "repeat(5, 1fr)",
        gap: "6px"
      });
      set.icons.forEach(key => {
        const b = document.createElement("button");
        b.type = "button";
        b.title = key;
        b.dataset.icon = key;
        b.appendChild(makeSvgIcon(key, 16));
        Object.assign(b.style, {
          width: "100%",
          height: "36px",
          border: "none",
          borderRadius: "10px",
          background: "transparent",
          color: THEME.textDim,
          cursor: "pointer",
          display: "grid",
          placeItems: "center"
        });
        b.onclick = e => {
          e.preventDefault();
          e.stopPropagation();
          const target = qmDirty.size ? Math.max(...qmDirty) : 0;
          if (!messages[target]) return;
          messages[target].icon = key;
          qmDirty.add(target);
          persistMsgQuiet();
          markSaved();
          paintCatalog();
          renderQmRows();
          renderBar(resolveViewState());
          keepSettingsBarVisible();
        };
        catalogBtns.push(b);
        grid.appendChild(b);
      });
      wrap.appendChild(lab);
      wrap.appendChild(grid);
      catalogHost.appendChild(wrap);
    });
    qmCard.appendChild(catalogHost);

    const rowsHost = document.createElement("div");
    Object.assign(rowsHost.style, { display: "flex", flexDirection: "column" });
    qmCard.appendChild(rowsHost);

    const renderQmRows = () => {
      while (rowsHost.firstChild) rowsHost.removeChild(rowsHost.firstChild);
      messages.forEach((msg, idx) => {
        const row = document.createElement("div");
        row.draggable = true;
        row.dataset.qmIdx = String(idx);
        Object.assign(row.style, {
          display: "grid",
          gridTemplateColumns: "16px minmax(56px, 88px) minmax(0, 1fr) 32px",
          alignItems: "center",
          columnGap: "6px",
          minHeight: "40px",
          borderBottom: `1px solid rgba(255,255,255,0.06)`,
          cursor: "grab",
          touchAction: "none"
        });

        const handle = document.createElement("span");
        handle.textContent = "\u283F";
        handle.title = "Drag to reorder";
        Object.assign(handle.style, {
          textAlign: "center",
          color: THEME.textMute,
          fontSize: "11px",
          lineHeight: "1",
          cursor: "grab",
          userSelect: "none"
        });

        const faceCell = document.createElement("div");
        Object.assign(faceCell.style, {
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "32px",
          gap: "4px"
        });

        const paintFaceControls = () => {
          while (faceCell.firstChild) faceCell.removeChild(faceCell.firstChild);
          if (qmStyle === "text") {
            const labelInput = document.createElement("input");
            labelInput.type = "text";
            labelInput.placeholder = "Label";
            labelInput.value = messages[idx].label || "";
            styleQmField(labelInput);
            Object.assign(labelInput.style, { width: "100%", textAlign: "center", fontWeight: "500" });
            labelInput.addEventListener("input", () => {
              messages[idx].label = labelInput.value;
              qmDirty.add(idx);
              syncAction();
            });
            labelInput.addEventListener("pointerdown", e => e.stopPropagation());
            faceCell.appendChild(labelInput);
          } else if (qmStyle === "icon") {
            const icoBtn = document.createElement("button");
            icoBtn.type = "button";
            icoBtn.appendChild(makeQmFaceEl(messages[idx], "icon"));
            Object.assign(icoBtn.style, {
              width: "32px",
              height: "32px",
              border: "none",
              background: "transparent",
              color: barInk(),
              cursor: "pointer",
              display: "grid",
              placeItems: "center",
              padding: "0"
            });
            icoBtn.addEventListener("click", e => {
              e.preventDefault();
              e.stopPropagation();
              const cur = QM_ICONS.indexOf(messages[idx].icon);
              messages[idx].icon = QM_ICONS[(cur + 1) % QM_ICONS.length];
              qmDirty.add(idx);
              syncAction();
              paintFaceControls();
            });
            icoBtn.addEventListener("pointerdown", e => e.stopPropagation());
            faceCell.appendChild(icoBtn);
          } else if (qmStyle === "dot" || qmStyle === "shape") {
            const colorInput = document.createElement("input");
            colorInput.type = "color";
            colorInput.value = messages[idx].color || "#2f6fed";
            Object.assign(colorInput.style, {
              width: "28px",
              height: "28px",
              border: "none",
              background: "transparent",
              padding: "0",
              cursor: "pointer"
            });
            colorInput.addEventListener("input", () => {
              messages[idx].color = colorInput.value;
              qmDirty.add(idx);
              syncAction();
            });
            colorInput.addEventListener("pointerdown", e => e.stopPropagation());
            faceCell.appendChild(colorInput);
            if (qmStyle === "shape") {
              const shapeSel = document.createElement("select");
              QM_SHAPES.forEach(s => {
                const o = document.createElement("option");
                o.value = s;
                o.textContent = s;
                if (messages[idx].shape === s) o.selected = true;
                shapeSel.appendChild(o);
              });
              Object.assign(shapeSel.style, {
                maxWidth: "70px",
                background: "transparent",
                border: "none",
                color: THEME.textMute,
                fontSize: "11px",
                fontWeight: "500",
                outline: "none"
              });
              shapeSel.addEventListener("change", () => {
                messages[idx].shape = shapeSel.value;
                qmDirty.add(idx);
                syncAction();
              });
              shapeSel.addEventListener("pointerdown", e => e.stopPropagation());
              faceCell.appendChild(shapeSel);
            } else {
              faceCell.appendChild(makeQmFaceEl(messages[idx], "dot"));
            }
          } else {
            const numInput = document.createElement("input");
            numInput.type = "text";
            numInput.placeholder = "#";
            numInput.value = messages[idx].number || String(idx + 1);
            styleQmField(numInput);
            Object.assign(numInput.style, {
              width: "100%",
              textAlign: "center",
              fontWeight: "600",
              color: messages[idx].color || THEME.accent
            });
            numInput.addEventListener("input", () => {
              messages[idx].number = numInput.value.slice(0, 3);
              qmDirty.add(idx);
              syncAction();
            });
            numInput.addEventListener("pointerdown", e => e.stopPropagation());
            faceCell.appendChild(numInput);
          }
        };

        const textInput = document.createElement("input");
        textInput.type = "text";
        textInput.placeholder = "Message text";
        textInput.value = msg.text || "";
        styleQmField(textInput);
        Object.assign(textInput.style, { width: "100%", minWidth: "0" });

        const actionBtn = document.createElement("button");
        actionBtn.type = "button";
        Object.assign(actionBtn.style, {
          width: "32px",
          height: "32px",
          border: "none",
          background: "transparent",
          color: THEME.textMute,
          fontSize: "16px",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "0"
        });

        const syncAction = () => {
          const dirty = qmDirty.has(idx);
          actionBtn.textContent = dirty ? "\u2713" : "\u2715";
          actionBtn.title = dirty ? "Save quick message" : "Delete";
          actionBtn.setAttribute("aria-label", dirty ? "Save" : "Delete");
          actionBtn.style.color = dirty ? THEME.green : THEME.textMute;
        };

        actionBtn.onclick = e => {
          e.preventDefault();
          e.stopPropagation();
          if (qmDirty.has(idx)) {
            messages[idx].text = textInput.value;
            persistMsgQuiet();
            qmDirty.delete(idx);
            syncAction();
            flashSettingsSaved(savedPill);
            renderBar(resolveViewState());
            keepSettingsBarVisible();
            return;
          }
          messages.splice(idx, 1);
          qmDirty.clear();
          persistMsgQuiet();
          renderQmRows();
          renderBar(resolveViewState());
          keepSettingsBarVisible();
        };

        textInput.addEventListener("input", () => {
          messages[idx].text = textInput.value;
          qmDirty.add(idx);
          syncAction();
        });

        [textInput, actionBtn].forEach(el => {
          el.addEventListener("pointerdown", e => e.stopPropagation());
          el.addEventListener("mousedown", e => e.stopPropagation());
        });

        row.addEventListener("dragstart", e => {
          e.dataTransfer.setData("text/plain", String(idx));
          e.dataTransfer.effectAllowed = "move";
          row.style.opacity = "0.45";
          row.style.cursor = "grabbing";
        });
        row.addEventListener("dragend", () => {
          row.style.opacity = "1";
          row.style.cursor = "grab";
        });
        row.addEventListener("dragover", e => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          row.style.background = "rgba(47,111,237,0.08)";
        });
        row.addEventListener("dragleave", () => {
          row.style.background = "transparent";
        });
        row.addEventListener("drop", e => {
          e.preventDefault();
          row.style.background = "transparent";
          const from = parseInt(e.dataTransfer.getData("text/plain"), 10);
          const to = idx;
          if (!Number.isFinite(from) || from === to || from < 0 || from >= messages.length) return;
          const [item] = messages.splice(from, 1);
          messages.splice(to, 0, item);
          qmDirty.clear();
          persistMsgQuiet();
          renderQmRows();
          renderBar(resolveViewState());
          keepSettingsBarVisible();
        });

        paintFaceControls();
        syncAction();
        row.appendChild(handle);
        row.appendChild(faceCell);
        row.appendChild(textInput);
        row.appendChild(actionBtn);
        rowsHost.appendChild(row);
      });

      if (!messages.length) {
        const empty = document.createElement("div");
        empty.textContent = "No presets yet.";
        Object.assign(empty.style, { fontSize: "12px", color: THEME.textMute, fontWeight: "400", padding: "8px 2px" });
        rowsHost.appendChild(empty);
      }

      const addRow = document.createElement("button");
      addRow.type = "button";
      addRow.textContent = "+ Add";
      Object.assign(addRow.style, {
        marginTop: "8px",
        alignSelf: "flex-start",
        border: "none",
        background: "transparent",
        color: THEME.accent,
        fontSize: "13px",
        fontWeight: "500",
        padding: "6px 2px",
        cursor: "pointer"
      });
      addRow.onclick = () => {
        messages.push(
          normalizeQuickMessage(
            {
              id: String(Date.now()),
              label: "New",
              text: ""
            },
            messages.length
          )
        );
        persistMsgQuiet();
        renderQmRows();
        renderBar(resolveViewState());
        keepSettingsBarVisible();
      };
      rowsHost.appendChild(addRow);
      paintCatalog();
    };

    overlay._flushSettings = () => {
      saveQuickMessages(messages);
      patchState({ quickMessageStyle: qmStyle });
      qmDirty.clear();
    };
    savedPill.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      if (typeof overlay._flushSettings === "function") overlay._flushSettings();
      flashSettingsSaved(savedPill);
      renderQmRows();
      renderBar(resolveViewState());
      keepSettingsBarVisible();
    };

    renderQmRows();
    body.appendChild(qmCard);

    /* Appearance */
    body.appendChild(makeSectionLabel("Look"));
    const look = card();
    look.appendChild(makeSettingsRow({
      label: "Appearance",
      control: makeSmallSelect(
        [{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }],
        st.uiTheme === "light" ? "light" : "dark",
        val => {
          patchState({ uiTheme: val });
          applyUiTheme(val);
          markSaved();
          rebuildBar();
          renderBar(resolveViewState());
          keepSettingsBarVisible();
          renderSettingsModal();
        }
      )
    }));
    look.appendChild(makeSettingsRow({
      label: "Nav style",
      control: makeSmallSelect(
        [{ value: "icons", label: "Icons" }, { value: "text", label: "Text" }],
        st.navIcons ? "icons" : "text",
        val => {
          patchState({ navIcons: val === "icons" });
          markSaved();
          rebuildBar();
          renderBar(resolveViewState());
          keepSettingsBarVisible();
        }
      )
    }));

    const colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.value = st.accentColor || DEFAULTS.accentColor;
    Object.assign(colorInput.style, {
      width: "36px",
      height: "28px",
      border: "none",
      borderRadius: "8px",
      background: "transparent",
      cursor: "pointer",
      padding: "0",
      flexShrink: "0"
    });

    const accentWrap = document.createElement("div");
    Object.assign(accentWrap.style, {
      display: "flex",
      alignItems: "center",
      gap: "6px",
      flexWrap: "wrap",
      justifyContent: "flex-end",
      maxWidth: "220px"
    });

    const paintAccentSwatches = () => {
      [...accentWrap.querySelectorAll("[data-accent-swatch]")].forEach(el => {
        const on = (el.getAttribute("data-accent-swatch") || "").toLowerCase() ===
          (colorInput.value || "").toLowerCase();
        el.style.outline = on ? `2px solid ${THEME.text}` : "2px solid transparent";
        el.style.outlineOffset = "1px";
      });
    };

    const applyAccentPick = hex => {
      if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return;
      colorInput.value = hex;
      patchState({ accentColor: hex });
      applyAccentColor(hex);
      markSaved();
      paintAccentSwatches();
      rebuildBar();
      renderBar(resolveViewState());
      keepSettingsBarVisible();
    };

    ACCENT_PRESETS.forEach(hex => {
      const sw = document.createElement("button");
      sw.type = "button";
      sw.setAttribute("data-accent-swatch", hex);
      sw.setAttribute("aria-label", "Accent " + hex);
      Object.assign(sw.style, {
        width: "22px",
        height: "22px",
        borderRadius: "999px",
        border: "1px solid rgba(255,255,255,0.18)",
        background: hex,
        padding: "0",
        cursor: "pointer",
        flexShrink: "0"
      });
      sw.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        applyAccentPick(hex);
      };
      accentWrap.appendChild(sw);
    });

    colorInput.oninput = () => applyAccentPick(colorInput.value);
    accentWrap.appendChild(colorInput);
    paintAccentSwatches();
    look.appendChild(makeSettingsRow({ label: "Accent", control: accentWrap }));

    const opacityWrap = document.createElement("div");
    Object.assign(opacityWrap.style, { display: "flex", alignItems: "center", gap: "8px" });
    const opacitySlider = document.createElement("input");
    opacitySlider.type = "range";
    opacitySlider.min = "50";
    opacitySlider.max = "100";
    opacitySlider.value = String(clampBarOpacity(st.barOpacity));
    Object.assign(opacitySlider.style, { width: "110px", accentColor: THEME.accent });
    const opacityVal = document.createElement("span");
    opacityVal.textContent = clampBarOpacity(st.barOpacity) + "%";
    Object.assign(opacityVal.style, { fontSize: "12px", color: THEME.textDim, minWidth: "36px" });
    opacitySlider.oninput = () => {
      const pct = clampBarOpacity(parseInt(opacitySlider.value, 10));
      opacitySlider.value = String(pct);
      opacityVal.textContent = pct + "%";
      patchState({ barOpacity: pct });
      applyBarOpacity(pct);
      markSaved();
      const b = document.getElementById(BAR_ID);
      if (b) b.style.background = THEME.barBg;
    };
    opacityWrap.appendChild(opacitySlider);
    opacityWrap.appendChild(opacityVal);
    look.appendChild(makeSettingsRow({ label: "Bar opacity", control: opacityWrap }));
    body.appendChild(look);

    /* Behavior */
    body.appendChild(makeSectionLabel("Behavior"));
    const beh = card();
    beh.appendChild(makeSettingsRow({
      label: "Auto-send presets",
      control: makeToggle(st.autoSend, val => {
        patchState({ autoSend: val });
        markSaved();
      })
    }));
    beh.appendChild(makeSettingsRow({
      label: "DOM probe chip",
      control: makeToggle(!!st.probeEnabled, val => {
        patchState({ probeEnabled: val });
        syncDomProbe();
        markSaved();
      })
    }));
    body.appendChild(beh);

    /* AI — compact essentials + advanced disclosure */
    body.appendChild(makeSectionLabel("AI replies", "Free options: Gemini, Groq, OpenRouter Free."));
    const ai = card();
    Object.assign(ai.style, { gap: "7px", padding: "10px" });
    ai.appendChild(makeSettingsRow({
      label: "Enable AI fill",
      control: makeToggle(st.aiEnabled, val => {
        patchState({ aiEnabled: val });
        if (!val) { aiSuggestionsCache = []; aiFillArmed = false; aiFillIndex = 0; }
        markSaved();
        renderBar(resolveViewState());
        keepSettingsBarVisible();
      })
    }));

    const providerSel = makeSmallSelect(
      Object.keys(AI_PROVIDERS).map(k => ({ value: k, label: AI_PROVIDERS[k].label })),
      st.aiProvider && AI_PROVIDERS[st.aiProvider] ? st.aiProvider : "gemini",
      val => {
        const p = AI_PROVIDERS[val];
        const patch = { aiProvider: val };
        if (p && p.baseUrl) {
          patch.aiBaseUrl = p.baseUrl;
          baseUrlInput.value = p.baseUrl;
        }
        if (p && p.model && (!modelInput.value.trim() || Object.values(AI_PROVIDERS).some(x => x.model === modelInput.value.trim()))) {
          patch.aiModel = p.model;
          modelInput.value = p.model;
        }
        patchState(patch);
        if (providerHint) {
          providerHint.textContent = (p && p.hint) || (p && p.free ? "Free-tier API key required." : "Paste your API key below.");
        }
        markSaved();
      }
    );
    providerSel.style.width = "100%";
    ai.appendChild(fieldLabel("Provider"));
    ai.appendChild(providerSel);

    const providerHint = document.createElement("div");
    const curProv = AI_PROVIDERS[st.aiProvider] || AI_PROVIDERS.gemini;
    providerHint.textContent = curProv.hint || (curProv.free ? "Free-tier API key required." : "Paste your API key below.");
    Object.assign(providerHint.style, { fontSize: "11px", color: THEME.textMute, lineHeight: "1.3", marginTop: "-2px" });
    ai.appendChild(providerHint);

    const apiKeyInput = document.createElement("input");
    apiKeyInput.type = "password";
    apiKeyInput.placeholder = "API key";
    apiKeyInput.value = st.aiApiKey || "";
    apiKeyInput.autocomplete = "off";
    styleInput(apiKeyInput);
    Object.assign(apiKeyInput.style, {
      width: "100%", padding: "8px 10px", fontSize: "14px", borderRadius: "11px", boxSizing: "border-box"
    });

    const modelInput = document.createElement("input");
    modelInput.type = "text";
    modelInput.placeholder = "Model";
    modelInput.value = st.aiModel || DEFAULTS.aiModel;
    styleInput(modelInput);
    Object.assign(modelInput.style, {
      width: "100%", padding: "8px 10px", fontSize: "14px", borderRadius: "11px", boxSizing: "border-box"
    });

    const baseUrlInput = document.createElement("input");
    baseUrlInput.type = "url";
    baseUrlInput.placeholder = "https://…/v1";
    baseUrlInput.value = st.aiBaseUrl || DEFAULTS.aiBaseUrl;
    styleInput(baseUrlInput);
    Object.assign(baseUrlInput.style, {
      width: "100%", padding: "8px 10px", fontSize: "13px", borderRadius: "11px", boxSizing: "border-box"
    });

    const personaInput = document.createElement("textarea");
    personaInput.rows = 2;
    personaInput.placeholder = "System / persona prompt";
    personaInput.value = st.aiPersona || DEFAULTS.aiPersona;
    styleInput(personaInput);
    Object.assign(personaInput.style, {
      width: "100%", padding: "8px 10px", fontSize: "12px", borderRadius: "11px",
      boxSizing: "border-box", resize: "vertical", minHeight: "56px", lineHeight: "1.35"
    });

    const ctxWrap = document.createElement("div");
    Object.assign(ctxWrap.style, { display: "flex", alignItems: "center", gap: "8px" });
    const ctxSlider = document.createElement("input");
    ctxSlider.type = "range";
    ctxSlider.min = "6";
    ctxSlider.max = "30";
    ctxSlider.value = String(st.aiContextMsgs || 16);
    Object.assign(ctxSlider.style, { flex: "1", accentColor: THEME.accent });
    const ctxVal = document.createElement("span");
    ctxVal.textContent = (st.aiContextMsgs || 16) + " msgs";
    Object.assign(ctxVal.style, { fontSize: "12px", color: THEME.textDim, minWidth: "52px" });
    ctxSlider.oninput = () => { ctxVal.textContent = ctxSlider.value + " msgs"; persistAi(); };
    ctxWrap.appendChild(ctxSlider);
    ctxWrap.appendChild(ctxVal);

    const tempWrap = document.createElement("div");
    Object.assign(tempWrap.style, { display: "flex", alignItems: "center", gap: "8px" });
    const tempSlider = document.createElement("input");
    tempSlider.type = "range";
    tempSlider.min = "0";
    tempSlider.max = "14";
    tempSlider.value = String(Math.round((st.aiTemperature || 0.9) * 10));
    Object.assign(tempSlider.style, { flex: "1", accentColor: THEME.accent });
    const tempVal = document.createElement("span");
    tempVal.textContent = (st.aiTemperature || 0.9).toFixed(1);
    Object.assign(tempVal.style, { fontSize: "12px", color: THEME.textDim, minWidth: "28px" });
    tempSlider.oninput = () => { tempVal.textContent = (parseInt(tempSlider.value, 10) / 10).toFixed(1); persistAi(); };
    tempWrap.appendChild(tempSlider);
    tempWrap.appendChild(tempVal);

    function persistAi() {
      patchState({
        aiApiKey: (apiKeyInput.value || "").trim(),
        aiBaseUrl: (baseUrlInput.value || "").trim().replace(/\/+$/, ""),
        aiModel: (modelInput.value || "").trim(),
        aiPersona: personaInput.value || "",
        aiContextMsgs: parseInt(ctxSlider.value, 10) || 16,
        aiTemperature: parseInt(tempSlider.value, 10) / 10,
        aiProvider: providerSel.value
      });
      markSaved();
    }

    overlay._flushSettings = () => {
      saveQuickMessages(messages);
      patchState({ quickMessageStyle: qmStyle });
      qmDirty.clear();
      persistAi();
    };

    [apiKeyInput, modelInput].forEach(el => {
      el.addEventListener("input", persistAi);
      el.addEventListener("change", persistAi);
    });
    [baseUrlInput, personaInput].forEach(el => {
      el.addEventListener("input", persistAi);
      el.addEventListener("change", persistAi);
    });

    ai.appendChild(fieldLabel("API key"));
    ai.appendChild(apiKeyInput);
    ai.appendChild(fieldLabel("Model"));
    ai.appendChild(modelInput);

    const advToggle = document.createElement("button");
    advToggle.type = "button";
    advToggle.textContent = "Advanced ▾";
    Object.assign(advToggle.style, {
      alignSelf: "flex-start",
      border: "none",
      background: "transparent",
      color: THEME.textMute,
      fontSize: "12px",
      fontWeight: "600",
      padding: "2px 0",
      cursor: "pointer"
    });
    const advBox = document.createElement("div");
    Object.assign(advBox.style, { display: "none", flexDirection: "column", gap: "7px" });
    advToggle.onclick = () => {
      const open = advBox.style.display === "none";
      advBox.style.display = open ? "flex" : "none";
      advToggle.textContent = open ? "Advanced ▴" : "Advanced ▾";
    };

    advBox.appendChild(fieldLabel("Base URL"));
    advBox.appendChild(baseUrlInput);
    advBox.appendChild(fieldLabel("Persona"));
    advBox.appendChild(personaInput);
    advBox.appendChild(fieldLabel("Chat context"));
    advBox.appendChild(ctxWrap);
    advBox.appendChild(fieldLabel("Creativity"));
    advBox.appendChild(tempWrap);

    const profileRow = document.createElement("div");
    Object.assign(profileRow.style, { display: "flex", alignItems: "center", gap: "10px", marginTop: "2px" });
    const profileLbl = document.createElement("div");
    profileLbl.textContent = "Include profile stats";
    Object.assign(profileLbl.style, { flex: "1", fontSize: "13px", fontWeight: "500" });
    profileRow.appendChild(profileLbl);
    profileRow.appendChild(makeToggle(!!st.aiUseProfile, val => {
      patchState({ aiUseProfile: val });
      markSaved();
    }));
    advBox.appendChild(profileRow);

    ai.appendChild(advToggle);
    ai.appendChild(advBox);

    const testAiBtn = makeBtn("Test AI", () => {
      persistAi();
      const s = loadState();
      if (!s.aiApiKey) {
        showToast("Paste an API key first", "error");
        return;
      }
      showToast("Testing AI…", "success");
      refreshAiSuggestions(list => {
        if (list && list.length) showToast("AI ok — " + list[0].text.slice(0, 42), "success");
        else showToast("AI test returned nothing", "error");
      }, { forceFresh: true, showErrors: true });
    }, { bg: THEME.accentBg, color: "#fff", bold: true, primary: true, compact: true });
    Object.assign(testAiBtn.style, { width: "100%", minHeight: "36px", fontSize: "13px", borderRadius: "12px", marginTop: "2px" });
    ai.appendChild(testAiBtn);

    const threadHint = document.createElement("div");
    const nMsgs = scrapeChatThread(st.aiContextMsgs || 16).length;
    threadHint.textContent = nMsgs
      ? `Sees ${nMsgs} message${nMsgs === 1 ? "" : "s"} in the open chat.`
      : "Open a chat to let AI read the thread.";
    Object.assign(threadHint.style, { fontSize: "11px", color: THEME.textMute, lineHeight: "1.35" });
    ai.appendChild(threadHint);
    body.appendChild(ai);

    /* Export */
    body.appendChild(makeSectionLabel("Export", "Writes JSON into SniffiesMenuBar/probes/ via local receiver."));
    const exp = card();
    const queueInfo = document.createElement("div");
    queueInfo.textContent = `${webhookEventsQueue.length} events queued`;
    Object.assign(queueInfo.style, { color: THEME.textMute, fontSize: "12px", lineHeight: "1.35" });
    const hint = document.createElement("div");
    hint.textContent = "Keep probes/start-receiver.sh running on this Mac.";
    Object.assign(hint.style, { color: THEME.textMute, fontSize: "12px", lineHeight: "1.35" });
    const pushWebhookBtn = makeBtn("Push now", () => {
      pushWebhook(true).then(() => {
        queueInfo.textContent = `${webhookEventsQueue.length} events queued`;
      });
    }, { bg: THEME.accentBg, color: "#fff", bold: true, primary: true, compact: true });
    Object.assign(pushWebhookBtn.style, { width: "100%", minHeight: "40px", fontSize: "13px", borderRadius: "14px" });
    exp.appendChild(queueInfo);
    exp.appendChild(hint);
    exp.appendChild(pushWebhookBtn);
    body.appendChild(exp);

    const foot = document.createElement("div");
    foot.textContent = "Changes save as you go · tap ✕ or the nav bar to leave";
    Object.assign(foot.style, {
      textAlign: "center",
      color: THEME.textMute,
      fontSize: "11px",
      padding: "8px 4px 4px",
      lineHeight: "1.35"
    });
    body.appendChild(foot);

    sheet.appendChild(body);
    overlay.appendChild(sheet);
    document.body.appendChild(overlay);
    renderBar(resolveViewState());
  }

  // --- UI.BottomNav (+ Sidebar / DetailsSheet impls) ---

  function onBarAction(cmd) {
    try {
      // Leaf cmds (back/pics/album) already pulse; other bar taps vibrate here.
      if (cmd !== "back" && cmd !== "pics" && cmd !== "album") haptic();
      if (cmd === "map") cmdGoToMap();
      else if (cmd === "chats") cmdOpenChats();
      else if (cmd === "pinned") cmdPinned();
      else if (cmd === "saved") {
        if (resolveViewState() === "PROFILE") cmdFavoriteProfile();
        else cmdSaved();
      } else if (cmd === "chat" || cmd === "message") cmdStartChat();
      else if (cmd === "pics") cmdSendAllPicsFromProfile();
      else if (cmd === "album") cmdSendAlbumFromProfile();
      else if (cmd === "details") cmdShowProfileDetails();
      else if (cmd === "pin") cmdFavoriteProfile();
      else if (cmd === "block") cmdBlockProfile();
      else if (cmd === "back") cmdBack();
      else if (cmd === "settings") renderSettingsModal();
      emitWebhookEvent("bar_cmd", { cmd: cmd, view: resolveViewState() });
    } catch (err) {
      console.error("[Sniffies iPhone] bar action:", err);
      showToast("Action failed", "error");
    }
  }

  function rebuildBar() {
    const bar = document.getElementById(BAR_ID);
    if (bar) bar.remove();
  }

  function fillNavRow(navRow, useIcons) {
    navRow.innerHTML = "";
    // Back · Pinned · Messages · Map · Settings — equal short icons
    navRow.appendChild(makeNavBtn("back", { useIcons, color: "#fff" }));
    navRow.appendChild(makeNavBtn("pinned", { useIcons, color: THEME.barText }));
    navRow.appendChild(makeNavBtn("chats", { useIcons, color: THEME.barText, label: "Messages" }));
    navRow.appendChild(makeNavBtn("map", { useIcons, color: THEME.barText }));
    navRow.appendChild(makeNavBtn("settings", { useIcons, color: THEME.barMute }));
  }


  // --- UI.Sidebar ---
  function makeSidebarBtn(cmd) {
    const meta = NAV_META[cmd] || { icon: "back", label: cmd };
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("data-cmd", cmd);
    b.setAttribute("aria-label", meta.label);
    b.title = meta.label;
    b.appendChild(makeSvgIcon(meta.icon, 22));
    Object.assign(b.style, {
      width: "40px",
      height: "40px",
      minWidth: "40px",
      minHeight: "40px",
      padding: "0",
      margin: "0",
      border: "none",
      background: "transparent",
      color: "rgba(255,255,255,0.94)",
      cursor: "pointer",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      borderRadius: "12px",
      webkitTapHighlightColor: "transparent",
      userSelect: "none",
      touchAction: "manipulation"
    });
    return b;
  }

  function findProfileThumbStripBottom(profile) {
    if (!profile) return null;
    const thumbs = [];
    const nodes = qsa("img", profile);
    for (const el of nodes) {
      if (!el || isOurUi(el) || !isVisible(el)) continue;
      if (el.closest && el.closest('[data-testid="markerUserContainer"], [data-testid="mainMap"], canvas')) {
        continue;
      }
      const r = el.getBoundingClientRect();
      // Real gallery thumbs — not the full-bleed hero
      if (r.width < 56 || r.height < 56) continue;
      if (r.width > 200 || r.height > 200) continue;
      if (r.top < 48 || r.top > window.innerHeight * 0.55) continue;
      thumbs.push(r);
    }
    if (thumbs.length < 2) return null;
    thumbs.sort((a, b) => a.top - b.top || a.left - b.left);
    const stripTop = thumbs[0].top;
    const strip = thumbs
      .filter(r => Math.abs(r.top - stripTop) < 70)
      .sort((a, b) => a.left - b.left);
    if (strip.length < 2) return null;
    const pick = strip[Math.min(2, strip.length - 1)];
    return pick ? pick.bottom : null;
  }

  function positionSidebar() {
    const side = document.getElementById(SIDEBAR_ID);
    if (!side || side.style.display === "none") return;

    const bar = document.getElementById(BAR_ID);
    const topChrome = document.getElementById(TOP_CHROME_ID);
    const barVisible = bar && bar.style.display !== "none";
    const barTop = barVisible ? bar.getBoundingClientRect().top : window.innerHeight - 8;
    const chromeBottom =
      topChrome && topChrome.style.display !== "none"
        ? topChrome.getBoundingClientRect().bottom
        : Math.round(56 + (parseFloat(getComputedStyle(document.documentElement).paddingTop) || 0));
    const sideH = side.offsetHeight || 240;

    // Stable anchor: right edge, vertically centered between top chrome and bottom nav
    const minTop = Math.round(Math.max(chromeBottom + 12, 64));
    const maxTop = Math.round(barTop - sideH - 12);
    let top = Math.round(minTop + Math.max(0, maxTop - minTop) / 2);
    if (Number.isFinite(maxTop) && top > maxTop) top = maxTop;
    if (top < minTop) top = minTop;

    side.style.top = top + "px";
    side.style.right = "8px";
    side.style.bottom = "auto";
    side.style.transform = "none";
  }

  function expandHeight(raw) {
    if (!raw) return "";
    const s = String(raw).trim();
    // 6'1" / 6′1″ / 6'1
    let m = s.match(/^(\d+)\s*['′]\s*(\d{1,2})\s*["″]?$/);
    if (m) return m[1] + " ft " + parseInt(m[2], 10) + " in";
    // 6ft 1in / 6 ft 1
    m = s.match(/^(\d+)\s*(?:ft|feet)\s*(\d{1,2})?\s*(?:in|inches)?$/i);
    if (m) return m[1] + " ft" + (m[2] != null ? " " + parseInt(m[2], 10) + " in" : "");
    // cm → leave readable
    m = s.match(/^(\d{2,3})\s*cm$/i);
    if (m) {
      const cm = parseInt(m[1], 10);
      const totalIn = Math.round(cm / 2.54);
      const ft = Math.floor(totalIn / 12);
      const inch = totalIn % 12;
      return ft + " ft " + inch + " in";
    }
    return s;
  }

  function expandEndowment(raw) {
    if (!raw) return "";
    const s = String(raw).trim();
    const m = s.match(/^(\d+(?:\.\d+)?)\s*["″]?$/);
    if (m) return m[1] + " in";
    const m2 = s.match(/^(\d+(?:\.\d+)?)\s*(?:in|inches)\b/i);
    if (m2) return m2[1] + " in";
    return s;
  }

  function expandGender(raw) {
    const s = String(raw || "").trim().toLowerCase();
    if (!s) return "";
    if (/^(m|male|man|guy)$/.test(s)) return "Male";
    if (/^(f|female|woman|girl)$/.test(s)) return "Female";
    if (/trans/.test(s)) return "Trans";
    if (/^(nb|non-?binary|enby)$/.test(s)) return "Non-binary";
    return s.replace(/\b\w/g, c => c.toUpperCase());
  }

  function expandSexuality(raw) {
    const s = String(raw || "").trim().toLowerCase();
    if (!s) return "";
    if (/^(bi|bisexual)$/.test(s)) return "Bi-Sexual";
    if (/^(gay|homo)$/.test(s)) return "Gay";
    if (/^(straight|hetero)$/.test(s)) return "Straight";
    if (/^pan/.test(s)) return "Pansexual";
    if (/^queer$/.test(s)) return "Queer";
    return s.replace(/\b\w/g, c => c.toUpperCase());
  }

  function expandPosition(raw) {
    const s = String(raw || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (!s) return "";
    if (/^vers(?:atile)?\s*top$/.test(s) || s === "verse top") return "Vers Top";
    if (/^vers(?:atile)?\s*bot/.test(s) || s === "verse bottom") return "Vers Bottom";
    if (/^(vers|verse|versatile)$/.test(s)) return "Versatile";
    if (/^top$/.test(s)) return "Top";
    if (/^bot(tom)?$/.test(s)) return "Bottom";
    if (/^side$/.test(s)) return "Side";
    if (/^oral/.test(s)) return "Oral / Side";
    return s.replace(/\b\w/g, c => c.toUpperCase());
  }

  function expandAge(raw) {
    const s = String(raw || "").trim();
    const m = s.match(/^(\d{2})m?$/i);
    if (m) return m[1] + " year old";
    if (/^\d{2}\s*(?:y(?:ears?)?\s*o(?:ld)?)?$/i.test(s)) {
      return s.match(/\d{2}/)[0] + " year old";
    }
    return s;
  }

  function parseStatsShorthand(text) {
    const out = {
      age: "",
      height: "",
      gender: "",
      sexuality: "",
      position: "",
      endowment: "",
      weight: ""
    };
    if (!text) return out;
    const parts = String(text)
      .split(/[,|/•·]+/)
      .map(p => p.trim())
      .filter(Boolean);

    for (const part of parts) {
      const low = part.toLowerCase();

      // 26m → age + male
      let m = part.match(/^(\d{2})m$/i);
      if (m && !out.age) {
        out.age = m[1];
        if (!out.gender) out.gender = "m";
        continue;
      }

      if (/^\d{2}$/.test(part) && !out.age) {
        out.age = part;
        continue;
      }

      if (/^\d+\s*['′]\s*\d{1,2}/.test(part) || /^\d+\s*(?:ft|feet)/i.test(part) || /^\d{2,3}\s*cm$/i.test(part)) {
        if (!out.height) out.height = part;
        continue;
      }

      if (/^\d+(?:\.\d+)?\s*["″]?$/.test(part) || /^\d+(?:\.\d+)?\s*(?:in|inches)\b/i.test(part)) {
        // Prefer as endowment when looks like inches (usually < 14)
        const n = parseFloat(part);
        if (!out.endowment && n > 0 && n < 14) {
          out.endowment = part;
          continue;
        }
      }

      if (/^\d{2,3}\s*(?:kg|lbs?)$/i.test(part) && !out.weight) {
        out.weight = part;
        continue;
      }

      if (/^(m|f|male|female|man|woman|trans|nb|non-?binary)$/i.test(low) && !out.gender) {
        out.gender = part;
        continue;
      }

      if (/^(bi|bisexual|gay|straight|hetero|pan|pansexual|queer)$/i.test(low) && !out.sexuality) {
        out.sexuality = part;
        continue;
      }

      if (/^(top|bot(?:tom)?|vers(?:atile)?|verse|side|vers\s*top|vers\s*bot(?:tom)?)$/i.test(low) && !out.position) {
        out.position = part;
        continue;
      }
    }
    return out;
  }

  function buildExpandedStatsLine(stats) {
    const parts = [];
    if (stats.age) parts.push(expandAge(stats.age));
    if (stats.height) parts.push(expandHeight(stats.height));
    if (stats.weight) parts.push(stats.weight);
    if (stats.gender) parts.push(expandGender(stats.gender));
    if (stats.sexuality) parts.push(expandSexuality(stats.sexuality));
    if (stats.position) parts.push(expandPosition(stats.position));
    if (stats.endowment) parts.push(expandEndowment(stats.endowment));
    return parts.filter(Boolean).join("  |  ");
  }


  // --- UI.DetailsSheet ---
  function scrapeProfileDetailsLite() {
    const profile = findProfileHost() || qs(SEL.profile);
    if (!profile) {
      return { title: "Profile", statsLine: "", stats: {}, sections: [], bio: "" };
    }

    let title = "Profile details";
    const headline =
      qs('[data-testid="profileHeadlineTableContainer"]', profile) ||
      qs('[data-testid*="profileHeadline"]', profile);
    if (headline) {
      const ht = (headline.textContent || "").replace(/\s+/g, " ").trim();
      if (ht) title = ht.slice(0, 80);
    }

    const stats = {
      age: "",
      height: "",
      gender: "",
      sexuality: "",
      position: "",
      endowment: "",
      weight: ""
    };

    const fromTestId = {
      ageStat: "age",
      genderStat: "gender",
      heightInCmStat: "height",
      weightInKgStat: "weight",
      endowmentStat: "endowment",
      spectrumStat: "sexuality",
      attitudeStat: "position"
    };
    Object.keys(fromTestId).forEach(id => {
      const el = qs(`[data-testid="${id}"]`, profile);
      const v = ((el && el.textContent) || "").replace(/\s+/g, " ").trim();
      if (v) stats[fromTestId[id]] = v;
    });

    // Fallback: parse shorthand summary like 26,m,6'1", 8.5", bi, bottom
    const rawBits = [];
    Object.keys(fromTestId).forEach(id => {
      const el = qs(`[data-testid="${id}"]`, profile);
      const v = ((el && el.textContent) || "").replace(/\s+/g, " ").trim();
      if (v) rawBits.push(v);
    });
    let shorthand = rawBits.join(", ");
    if (!shorthand) {
      const blob = (profile.innerText || "").split("\n").map(l => l.trim()).filter(Boolean);
      for (const line of blob) {
        if (/,/.test(line) && line.length < 80 && /\d{2}/.test(line)) {
          shorthand = line;
          break;
        }
      }
    }
    const parsed = parseStatsShorthand(shorthand);
    Object.keys(stats).forEach(k => {
      if (!stats[k] && parsed[k]) stats[k] = parsed[k];
    });

    const statsLine = buildExpandedStatsLine(stats);

    const sections = [];
    const place = qs("app-profile-place-and-time, [data-testid='profilePlaceAndTimeComponent']", profile);
    if (place) {
      const t = (place.textContent || "").replace(/\s+/g, " ").trim();
      if (t) sections.push({ label: "Location", body: t });
    }

    let bio = "";
    const paras = qsa("p, [class*='bio'], [data-testid*='bio'], [class*='about']", profile);
    for (const p of paras) {
      if (isOurUi(p) || !isVisible(p)) continue;
      const t = (p.textContent || "").replace(/\s+/g, " ").trim();
      if (t.length < 12 || t.length > 420) continue;
      if (/^(message|back|block|report|pin|favorite)/i.test(t)) continue;
      if (statsLine && t.toLowerCase() === shorthand.toLowerCase()) continue;
      if (!bio) bio = t;
      else if (sections.length < 4 && t !== bio) sections.push({ label: "More", body: t });
      if (bio && sections.length >= 3) break;
    }

    if (bio) sections.unshift({ label: "About", body: bio });

    return { title, statsLine, stats, sections, bio, shorthand };
  }

  function cmdShowProfileDetails() {
    if (!findProfileHost()) {
      showToast("Open a profile first", "error");
      return;
    }
    renderProfileDetailsModal();
  }


  function presenceDotColor(status) {
    const s = String(status || "").toLowerCase();
    if (!s) return "#6b7380";
    if (/connected now|online now|a few seconds|just now|active now/i.test(s)) return "#3dd68c";
    if (/\d+\s*min|\bminutes?\s*ago\b/i.test(s)) return "#f0a43a";
    if (/\d+\s*h(?:ou)?rs?\s*ago\b/i.test(s)) return "#f07178";
    if (/\d+\s*days?\s*ago\b|offline|last seen|last online/i.test(s)) return "#6b7380";
    if (/last (?:seen|online)/i.test(s)) return "#f0a43a";
    return "#6b7380";
  }

  function shortenPresenceLabel(status) {
    const s = String(status || "").trim();
    if (!s) return "";
    if (/connected now|online now/i.test(s)) return "Online";
    if (/a few seconds|just now/i.test(s)) return "Just now";
    const m = s.match(/^(\d+)\s*(minutes?|mins?|hours?|hrs?|days?)\s*ago$/i);
    if (m) {
      const n = m[1];
      const u = m[2].toLowerCase();
      if (/^min/.test(u)) return n + "m ago";
      if (/^h/.test(u)) return n + "h ago";
      if (/^d/.test(u)) return n + "d ago";
    }
    return s.length > 18 ? s.slice(0, 16) + "…" : s;
  }

  function detailsSectionEmoji(label) {
    const s = String(label || "").toLowerCase();
    if (/looking/.test(s)) return "👀";
    if (/into|interest|kink|play/.test(s)) return "🔥";
    if (/body|vibe|physique|tribe|build/.test(s)) return "💪";
    if (/host/.test(s)) return "🏠";
    if (/health|status|prep|hiv/.test(s)) return "❤️";
    if (/friend|social|people/.test(s)) return "👋";
    if (/more|note|extra/.test(s)) return "📝";
    if (/about/.test(s)) return "💬";
    if (/place|time|location|where/.test(s)) return "📍";
    return "✨";
  }

  function detailsPageBreak() {
    const hr = document.createElement("div");
    Object.assign(hr.style, {
      height: "1px",
      background: "rgba(255,255,255,0.08)",
      margin: "18px 0",
      border: "none",
      flexShrink: "0"
    });
    return hr;
  }

  function detailsSectionHead(label) {
    const head = document.createElement("div");
    Object.assign(head.style, {
      display: "flex",
      alignItems: "center",
      gap: "10px",
      marginBottom: "10px"
    });
    const icon = document.createElement("div");
    icon.textContent = detailsSectionEmoji(label);
    Object.assign(icon.style, {
      width: "30px",
      height: "30px",
      borderRadius: "10px",
      background: accentRgba(0.14),
      color: THEME.accent,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: "15px",
      lineHeight: "1",
      flexShrink: "0"
    });
    const lab = document.createElement("div");
    lab.textContent = label || "More";
    Object.assign(lab.style, {
      fontSize: "12px",
      fontWeight: "600",
      color: THEME.accent,
      letterSpacing: "0.05em",
      textTransform: "uppercase"
    });
    head.appendChild(icon);
    head.appendChild(lab);
    return head;
  }

  /** Tag list without pills — wrapped prose separated by commas. */
  function detailsTagFlow(parts) {
    const flow = document.createElement("div");
    flow.textContent = parts.join(", ");
    Object.assign(flow.style, {
      fontSize: "15px",
      fontWeight: "450",
      lineHeight: "1.55",
      color: "rgba(242,244,248,0.92)",
      border: "none",
      background: "transparent",
      padding: "0"
    });
    return flow;
  }

  function renderProfileDetailsModal() {
    closeModals();
    const data = scrapeProfileDetailsLite();
    const stats = data.stats || {};
    const chrome = typeof scrapeProfileChromeMeta === "function" ? scrapeProfileChromeMeta() : {};

    const about = (data.sections || []).find(s => /about/i.test(s.label || ""));
    const location = (data.sections || []).find(s => /location/i.test(s.label || ""));
    const rest = (data.sections || []).filter(s => s !== about && s !== location);

    let distance = (chrome && chrome.distance) || "";
    let status = (chrome && chrome.status) || "";
    if ((!distance || !status) && location && location.body) {
      const loc = String(location.body);
      if (!distance) {
        const dm = loc.match(/(\d+(?:\.\d+)?\s*(?:mi|miles|km|ft)\b)/i);
        if (dm) distance = dm[1].trim();
      }
      if (!status) {
        const sm = loc.match(/(Connected now|Online now|Last (?:seen|online)[^·|]{0,40}|A few seconds ago|\d+ (?:minutes?|hours?|days?) ago)/i);
        if (sm) status = sm[1].trim();
      }
    }

    const overlay = document.createElement("div");
    overlay.id = DETAILS_ID;
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      background: "rgba(2, 6, 12, 0.58)",
      zIndex: "1000025",
      display: "flex",
      alignItems: "stretch",
      justifyContent: "center",
      paddingTop: "max(8px, env(safe-area-inset-top, 0px))",
      paddingBottom: "env(safe-area-inset-bottom, 0px)",
      backdropFilter: "blur(10px)",
      webkitBackdropFilter: "blur(10px)"
    });
    overlay.onclick = e => {
      if (e.target === overlay) overlay.remove();
    };

    const sheet = document.createElement("div");
    Object.assign(sheet.style, {
      background:
        "radial-gradient(90% 40% at 0% 0%, " + accentRgba(0.2) + " 0%, transparent 48%)," +
        "linear-gradient(180deg, #161c26 0%, #0a0e14 28%, " + THEME.bgSolid + " 100%)",
      border: "none",
      borderRadius: "28px 28px 0 0",
      padding: "10px 18px 24px",
      width: "100%",
      maxWidth: "560px",
      height: "100%",
      maxHeight: "100%",
      minHeight: "0",
      overflowY: "auto",
      color: THEME.text,
      fontFamily: "-apple-system, system-ui, sans-serif",
      boxShadow: "0 -20px 60px rgba(0,0,0,0.55)",
      boxSizing: "border-box",
      WebkitOverflowScrolling: "touch",
      display: "flex",
      flexDirection: "column"
    });

    const handle = document.createElement("div");
    Object.assign(handle.style, {
      width: "40px",
      height: "4px",
      borderRadius: "999px",
      background: "rgba(255,255,255,0.14)",
      margin: "2px auto 16px",
      flexShrink: "0"
    });
    sheet.appendChild(handle);

    const body = document.createElement("div");
    Object.assign(body.style, {
      flex: "1",
      minHeight: "0",
      display: "flex",
      flexDirection: "column",
      gap: "0"
    });

    // Name · presence · close
    const titleRow = document.createElement("div");
    Object.assign(titleRow.style, {
      display: "flex",
      alignItems: "baseline",
      gap: "10px",
      marginBottom: "10px",
      flexShrink: "0"
    });

    const title = document.createElement("div");
    title.textContent = data.title || (chrome && chrome.title) || "Profile";
    Object.assign(title.style, {
      flex: "1",
      minWidth: "0",
      fontWeight: "700",
      fontSize: "28px",
      lineHeight: "1.08",
      letterSpacing: "-0.04em",
      color: "#fff",
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis"
    });
    titleRow.appendChild(title);

    const meta = document.createElement("div");
    Object.assign(meta.style, {
      display: "flex",
      alignItems: "center",
      gap: "6px",
      flexShrink: "0",
      fontSize: "14px",
      fontWeight: "500",
      lineHeight: "1",
      color: THEME.textDim,
      maxWidth: "44%"
    });
    if (distance) {
      const distEl = document.createElement("span");
      distEl.textContent = distance;
      distEl.style.whiteSpace = "nowrap";
      meta.appendChild(distEl);
    }
    {
      const statusWrap = document.createElement("span");
      Object.assign(statusWrap.style, {
        display: "inline-flex",
        alignItems: "center",
        gap: "5px",
        whiteSpace: "nowrap",
        minWidth: "0"
      });
      const dot = document.createElement("span");
      Object.assign(dot.style, {
        width: "7px",
        height: "7px",
        borderRadius: "999px",
        background: presenceDotColor(status),
        flexShrink: "0",
        boxShadow: "0 0 0 2px " + presenceDotColor(status) + "33"
      });
      statusWrap.appendChild(dot);
      const statusLab = document.createElement("span");
      statusLab.textContent = shortenPresenceLabel(status) || "Away";
      statusLab.style.overflow = "hidden";
      statusLab.style.textOverflow = "ellipsis";
      statusWrap.appendChild(statusLab);
      meta.appendChild(statusWrap);
    }
    titleRow.appendChild(meta);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.textContent = "✕";
    Object.assign(closeBtn.style, {
      width: "28px",
      height: "28px",
      borderRadius: "999px",
      border: "none",
      background: "rgba(255,255,255,0.06)",
      color: THEME.textMute,
      fontSize: "12px",
      cursor: "pointer",
      flexShrink: "0",
      alignSelf: "center"
    });
    closeBtn.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      overlay.remove();
    };
    titleRow.appendChild(closeBtn);
    body.appendChild(titleRow);

    // Intro: position + about
    const intro = document.createElement("div");
    Object.assign(intro.style, {
      marginBottom: "20px",
      flexShrink: "0"
    });

    if (stats.position) {
      const sub = document.createElement("div");
      sub.textContent = expandPosition(stats.position);
      Object.assign(sub.style, {
        fontSize: "20px",
        fontWeight: "650",
        letterSpacing: "-0.025em",
        color: THEME.accent,
        marginBottom: about && about.body ? "10px" : "0"
      });
      intro.appendChild(sub);
    }

    if (about && about.body) {
      const aboutEl = document.createElement("div");
      aboutEl.textContent = about.body;
      Object.assign(aboutEl.style, {
        fontSize: "15px",
        fontWeight: "400",
        lineHeight: "1.55",
        color: "rgba(242,244,248,0.88)",
        whiteSpace: "pre-wrap"
      });
      intro.appendChild(aboutEl);
    }
    if (intro.childNodes.length) body.appendChild(intro);

    // Stats chips
    const chips = [];
    if (stats.age) {
      chips.push({
        label: "Age",
        value: String(stats.age).replace(/\D/g, "").slice(0, 2) || expandAge(stats.age)
      });
    }
    if (stats.height) {
      chips.push({
        label: "Height",
        value: expandHeight(stats.height).replace(/\s+in$/, '"').replace(" ft ", "'")
      });
    }
    if (stats.weight) chips.push({ label: "Weight", value: stats.weight });
    if (stats.endowment) chips.push({ label: "Endowment", value: expandEndowment(stats.endowment) });

    if (chips.length) {
      body.appendChild(detailsPageBreak());
      const chipRow = document.createElement("div");
      Object.assign(chipRow.style, {
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        marginBottom: "4px",
        flexShrink: "0"
      });
      chips.forEach(c => {
        const row = document.createElement("div");
        Object.assign(row.style, {
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: "12px",
          padding: "0",
          border: "none",
          background: "transparent"
        });
        const lab = document.createElement("div");
        lab.textContent = c.label;
        Object.assign(lab.style, {
          fontSize: "13px",
          fontWeight: "500",
          color: THEME.textMute,
          flexShrink: "0"
        });
        const val = document.createElement("div");
        val.textContent = c.value;
        Object.assign(val.style, {
          fontSize: "15px",
          fontWeight: "600",
          color: "#fff",
          letterSpacing: "-0.01em",
          textAlign: "right"
        });
        row.appendChild(lab);
        row.appendChild(val);
        chipRow.appendChild(row);
      });
      body.appendChild(chipRow);
    }

    // Identity as one quiet line
    const idBits = [];
    if (stats.gender) idBits.push(expandGender(stats.gender));
    if (stats.sexuality) idBits.push(expandSexuality(stats.sexuality));
      if (idBits.length) {
      const idLine = document.createElement("div");
      idLine.textContent = idBits.join("\n");
      Object.assign(idLine.style, {
        fontSize: "14px",
        fontWeight: "500",
        color: THEME.textDim,
        marginTop: "12px",
        marginBottom: "0",
        letterSpacing: "-0.01em",
        flexShrink: "0",
        whiteSpace: "pre-line",
        lineHeight: "1.45"
      });
      body.appendChild(idLine);
    }

    if (!stats.position && !chips.length && !idBits.length && !(about && about.body) && data.statsLine) {
      const fallback = document.createElement("div");
      fallback.textContent = data.statsLine;
      Object.assign(fallback.style, {
        color: THEME.text,
        fontSize: "15px",
        marginBottom: "16px"
      });
      body.appendChild(fallback);
    }

    // Sections: Looking for first if present, then others
    const looking = rest.filter(s => /looking/i.test(s.label || ""));
    const other = rest.filter(s => !/looking/i.test(s.label || ""));
    const ordered = looking.concat(other);

    const sectionsWrap = document.createElement("div");
    Object.assign(sectionsWrap.style, {
      display: "flex",
      flexDirection: "column",
      gap: "0",
      flex: "1",
      minHeight: "0"
    });

    ordered.forEach(sec => {
      if (!sec || !sec.body) return;
      sectionsWrap.appendChild(detailsPageBreak());
      const block = document.createElement("div");
      block.appendChild(detailsSectionHead(sec.label || "More"));

      const parts = String(sec.body)
        .split(/\s*[·|,]\s*/)
        .map(s => s.trim())
        .filter(Boolean);
      if (parts.length > 1 && parts.every(p => p.length <= 28)) {
        block.appendChild(detailsTagFlow(parts));
      } else {
        const text = document.createElement("div");
        text.textContent = sec.body;
        Object.assign(text.style, {
          fontSize: "15px",
          fontWeight: "400",
          lineHeight: "1.55",
          color: "rgba(242,244,248,0.9)",
          whiteSpace: "pre-wrap"
        });
        block.appendChild(text);
      }
      sectionsWrap.appendChild(block);
    });

    if (
      !stats.position &&
      !chips.length &&
      !idBits.length &&
      !(about && about.body) &&
      !ordered.length &&
      !data.statsLine
    ) {
      const empty = document.createElement("div");
      empty.textContent = "Couldn't read profile text — scroll the profile and try again.";
      Object.assign(empty.style, {
        color: THEME.textMute,
        fontSize: "14px",
        padding: "8px 2px"
      });
      sectionsWrap.appendChild(empty);
    }

    body.appendChild(sectionsWrap);

    const foot = document.createElement("div");
    foot.textContent = "Tap outside to close";
    Object.assign(foot.style, {
      textAlign: "center",
      color: "rgba(155,163,178,0.6)",
      fontSize: "11px",
      marginTop: "auto",
      paddingTop: "20px",
      flexShrink: "0"
    });
    body.appendChild(foot);

    sheet.appendChild(body);
    overlay.appendChild(sheet);
    document.body.appendChild(overlay);
  }



  // --- UI.Sidebar ensure/render ---
  function ensureSidebar() {
    let side = document.getElementById(SIDEBAR_ID);
    if (side && side.getAttribute("data-ready") === "9") return side;
    if (side) side.remove();
    const legacy = document.getElementById("sniffies-iphone-profile-actions");
    if (legacy) legacy.remove();

    side = document.createElement("div");
    side.id = SIDEBAR_ID;
    side.setAttribute("data-ready", "9");
    Object.assign(side.style, {
      position: "fixed",
      top: "30%",
      right: "8px",
      bottom: "auto",
      transform: "none",
      zIndex: "1000016",
      display: "none",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: "6px",
      padding: "10px 7px",
      boxSizing: "border-box",
      width: "52px",
      borderRadius: "20px",
      background: "rgba(14, 18, 26, 0.94)",
      border: "1px solid " + THEME.border,
      boxShadow: "0 10px 28px rgba(0,0,0,0.38)",
      backdropFilter: "blur(16px) saturate(1.15)",
      webkitBackdropFilter: "blur(16px) saturate(1.15)",
      pointerEvents: "auto"
    });

    // Top → bottom: Block · Pin · Details · Photos · Album · Message
    ["block", "pin", "details", "pics", "album", "message"].forEach(cmd => {
      side.appendChild(makeSidebarBtn(cmd));
    });

    side.addEventListener(
      "click",
      e => {
        let t = e.target;
        while (t && t !== side && !(t.getAttribute && t.getAttribute("data-cmd"))) t = t.parentNode;
        if (!t || t === side) return;
        e.preventDefault();
        e.stopPropagation();
        onBarAction(t.getAttribute("data-cmd"));
      },
      true
    );

    document.body.appendChild(side);
    return side;
  }

  function renderSidebar(state) {
    const side = ensureSidebar();
    const onProfile = state === "PROFILE";
    side.style.display = onProfile ? "flex" : "none";
    side.setAttribute("aria-hidden", onProfile ? "false" : "true");
    if (!onProfile) {
      side.style.pointerEvents = "none";
      return;
    }
    side.style.pointerEvents = "auto";
    requestAnimationFrame(() => positionSidebar());
  }

  // --- UI.MapRail (covers native plane / eye / locate FABs) ---

  function mapFabBlob(el) {
    if (!el) return "";
    const icon = el.querySelector && el.querySelector("i, svg, [class*='fa-']");
    return (
      (el.getAttribute("data-testid") || "") +
      " " +
      (el.getAttribute("aria-label") || "") +
      " " +
      (el.getAttribute("title") || "") +
      " " +
      (typeof el.className === "string" ? el.className : "") +
      " " +
      (icon && typeof icon.className === "string" ? icon.className : "") +
      " " +
      ((el.textContent || "").trim().slice(0, 40))
    ).toLowerCase();
  }

  function isRightMapFabCandidate(el) {
    if (!el || isOurUi(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 18 || r.height < 18 || r.width > 72 || r.height > 72) return false;
    if (r.right < window.innerWidth * 0.7) return false;
    if (r.top < 72 || r.bottom > window.innerHeight - 56) return false;
    return isVisible(el) || r.width > 0;
  }

  function scoreMapFab(el, kind) {
    const blob = mapFabBlob(el);
    const patterns = {
      travel: [/travel/, /explore/, /plane/, /paper-plane/, /fly/, /roam/],
      eye: [/ghost/, /incognito/, /hide/, /visibility/, /invisible/, /\beye\b/, /eye-slash/, /stealth/],
      locate: [/location/, /locate/, /recenter/, /crosshair/, /my.?pos/, /geoloc/, /gps/, /center.?map/, /near.?me/]
    }[kind] || [];
    let score = 0;
    for (const re of patterns) if (re.test(blob)) score += 3;
    if (isRightMapFabCandidate(el)) score += 1;
    return score;
  }

  function pickClickableHost(el) {
    if (!el) return null;
    let n = el;
    for (let i = 0; i < 4 && n; i++) {
      const tag = (n.tagName || "").toLowerCase();
      if (tag === "button" || n.getAttribute("role") === "button" || n.onclick || n.getAttribute("data-testid")) {
        return n;
      }
      n = n.parentElement;
    }
    return el;
  }

  function findMapFab(kind) {
    const sel =
      kind === "travel" ? SEL.mapTravel : kind === "eye" ? SEL.mapEye : SEL.mapLocate;
    let best = null;
    let bestScore = 0;
    const pool = [];
    qsa(sel).forEach(el => pool.push(el));
    qsa("button, [role='button'], a, i.fa, [class*='fa-']").forEach(el => {
      if (pool.indexOf(el) < 0) pool.push(el);
    });
    for (const el of pool) {
      if (isOurUi(el)) continue;
      // Ignore chat send plane icon
      if ((el.getAttribute("data-testid") || "").toLowerCase().includes("send")) continue;
      if (el.closest && el.closest('[data-testid="chatInputPanel"], #chat-input-panel, app-chat-input')) {
        continue;
      }
      const score = scoreMapFab(el, kind);
      if (score < 2) continue;
      if (!isRightMapFabCandidate(el) && score < 4) continue;
      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }
    // Fallback: stacked right-side FABs ordered top→bottom as travel, eye, locate
    if (!best) {
      const rights = qsa("button, [role='button']")
        .filter(isRightMapFabCandidate)
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      if (rights.length >= 3) {
        best = kind === "travel" ? rights[0] : kind === "eye" ? rights[1] : rights[2];
      } else if (rights.length === 1 && kind === "locate") {
        best = rights[0];
      }
    }
    return pickClickableHost(best);
  }

  function absorbNativeMapFabs() {
    ["travel", "eye", "locate"].forEach(kind => {
      const el = findMapFab(kind);
      if (!el) return;
      let mark = el;
      let climb = el.parentElement;
      for (let i = 0; i < 3 && climb; i++) {
        const kids = [...climb.children].filter(c => isRightMapFabCandidate(c) || c.contains(el));
        if (kids.length >= 2 && kids.length <= 5) {
          mark = climb;
          break;
        }
        const r = climb.getBoundingClientRect();
        if (r.width > 0 && r.width < 90 && r.height < 220 && r.right > window.innerWidth * 0.7) {
          mark = climb;
        }
        climb = climb.parentElement;
      }
      mark.setAttribute("data-sniffies-absorbed-meta", "1");
      if (mark !== el) el.setAttribute("data-sniffies-absorbed-meta", "1");
    });
  }

  function clickMapFab(kind) {
    const el = findMapFab(kind);
    if (!el) {
      showToast("Map control not found", "error");
      return false;
    }
    const restore = revealAbsorbedForClick(el);
    try {
      clickNative(el);
      return true;
    } finally {
      setTimeout(restore, 400);
    }
  }

  function makeMapRailBtn(cmd, iconKey, label) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("data-cmd", cmd);
    b.setAttribute("aria-label", label);
    b.title = label;
    b.appendChild(makeSvgIcon(iconKey, 22));
    Object.assign(b.style, {
      position: "absolute",
      width: "40px",
      height: "40px",
      minWidth: "40px",
      minHeight: "40px",
      padding: "0",
      margin: "0",
      border: "none",
      background: "transparent",
      color: "rgba(255,255,255,0.94)",
      cursor: "pointer",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      borderRadius: "12px",
      webkitTapHighlightColor: "transparent",
      userSelect: "none",
      touchAction: "manipulation",
      zIndex: "2"
    });
    return b;
  }

  function ensureMapRail() {
    let rail = document.getElementById(MAP_RAIL_ID);
    if (rail && rail.getAttribute("data-ready") === "2") return rail;
    if (rail) rail.remove();
    rail = document.createElement("div");
    rail.id = MAP_RAIL_ID;
    rail.setAttribute("data-ready", "2");
    Object.assign(rail.style, {
      position: "fixed",
      top: "0",
      left: "0",
      right: "0",
      bottom: "0",
      zIndex: "1000016",
      display: "none",
      pointerEvents: "none",
      background: "transparent",
      border: "none",
      boxShadow: "none"
    });
    rail.appendChild(makeMapRailBtn("map-travel", "relocate", "Change location"));
    rail.appendChild(makeMapRailBtn("map-eye", "eye", "Profile visibility"));
    rail.appendChild(makeMapRailBtn("map-locate", "recenter", "Recenter on me"));
    // Top-right settings overlay — slightly larger glyph, same bar height
    const settingsBtn = makeMapRailBtn("map-settings", "sliders", "Settings");
    while (settingsBtn.firstChild) settingsBtn.removeChild(settingsBtn.firstChild);
    settingsBtn.appendChild(makeSvgIcon("sliders", 26));
    rail.appendChild(settingsBtn);
    rail.addEventListener(
      "click",
      e => {
        let t = e.target;
        while (t && t !== rail && !(t.getAttribute && t.getAttribute("data-cmd"))) t = t.parentNode;
        if (!t || t === rail) return;
        e.preventDefault();
        e.stopPropagation();
        const cmd = t.getAttribute("data-cmd");
        if (cmd === "map-travel") clickMapFab("travel");
        else if (cmd === "map-eye") clickMapFab("eye");
        else if (cmd === "map-locate") clickMapFab("locate");
        else if (cmd === "map-settings") onBarAction("settings");
      },
      true
    );
    document.body.appendChild(rail);
    return rail;
  }

  function findViewersMillTop() {
    // Horizontal "who viewed me" strip near the bottom — keep rail above it
    const bar = document.getElementById(BAR_ID);
    const barTop = bar && bar.style.display !== "none" ? bar.getBoundingClientRect().top : window.innerHeight - 8;
    let millTop = barTop - 12;
    qsa("div, section, aside, ul").forEach(el => {
      if (!el || isOurUi(el)) return;
      const r = el.getBoundingClientRect();
      if (r.width < window.innerWidth * 0.45 || r.height < 36 || r.height > 120) return;
      if (r.bottom < barTop - 8 || r.top > barTop) return;
      if (r.top < window.innerHeight * 0.45) return;
      const blob = ((el.getAttribute("aria-label") || "") + " " + (el.className || "") + " " + (el.textContent || ""))
        .toLowerCase()
        .slice(0, 160);
      if (/viewed|viewer|who.?view|seen.?you|view.?me/.test(blob) || (r.width > window.innerWidth * 0.7 && r.right > window.innerWidth * 0.85)) {
        if (r.top < millTop) millTop = r.top;
      }
    });
    // Also treat a right-bottom thumbnail pill as clearance
    qsa("button, [role='button'], div").forEach(el => {
      if (!el || isOurUi(el)) return;
      const r = el.getBoundingClientRect();
      if (r.right < window.innerWidth * 0.55 || r.bottom < barTop - 4) return;
      if (r.height < 28 || r.height > 72 || r.width < 48 || r.width > 200) return;
      if (r.top < window.innerHeight * 0.55) return;
      if (r.top < millTop) millTop = r.top;
    });
    return millTop;
  }

  function placeOverlayBtn(btn, rect, fallback) {
    if (!btn) return;
    btn.style.pointerEvents = "auto";
    if (rect && rect.width > 0) {
      const size = Math.max(36, Math.min(48, Math.round(Math.max(rect.width, rect.height))));
      btn.style.width = size + "px";
      btn.style.height = size + "px";
      btn.style.left = Math.round(rect.left + rect.width / 2 - size / 2) + "px";
      btn.style.top = Math.round(rect.top + rect.height / 2 - size / 2) + "px";
      btn.style.display = "flex";
      return;
    }
    if (fallback) {
      btn.style.width = "40px";
      btn.style.height = "40px";
      btn.style.left = fallback.left + "px";
      btn.style.top = fallback.top + "px";
      btn.style.display = "flex";
    } else {
      btn.style.display = "none";
    }
  }

  function positionMapRail() {
    const rail = document.getElementById(MAP_RAIL_ID);
    if (!rail || rail.style.display === "none") return;
    const travelBtn = rail.querySelector('[data-cmd="map-travel"]');
    const eyeBtn = rail.querySelector('[data-cmd="map-eye"]');
    const locateBtn = rail.querySelector('[data-cmd="map-locate"]');
    const settingsBtn = rail.querySelector('[data-cmd="map-settings"]');

    const travelEl = findMapFab("travel");
    const eyeEl = findMapFab("eye");
    const locateEl = findMapFab("locate");
    const millTop = findViewersMillTop();

    const tR = travelEl && travelEl.getBoundingClientRect();
    const eR = eyeEl && eyeEl.getBoundingClientRect();
    const lR = locateEl && locateEl.getBoundingClientRect();

    // Soft-hide native glyphs under our overlays (keep hit targets for script clicks)
    [travelEl, eyeEl, locateEl].forEach(el => {
      if (!el) return;
      el.setAttribute("data-sniffies-absorbed-meta", "1");
      let p = el.parentElement;
      for (let i = 0; i < 2 && p; i++) {
        const kids = [...p.children].filter(c => isRightMapFabCandidate(c) || (el && p.contains(el)));
        if (kids.length >= 2 && kids.length <= 5) {
          p.setAttribute("data-sniffies-absorbed-meta", "1");
          break;
        }
        p = p.parentElement;
      }
    });

    // Prefer snapping exactly onto native FAB centers
    if (tR && eR && lR && tR.bottom < millTop - 4) {
      placeOverlayBtn(travelBtn, tR);
      placeOverlayBtn(eyeBtn, eR);
      placeOverlayBtn(locateBtn, lR);
    } else {
      // Fallback stack: right edge, raised above viewers mill
      const right = window.innerWidth - 48;
      const stackBottom = Math.min(millTop - 16, window.innerHeight - 120);
      const gap = 46;
      placeOverlayBtn(locateBtn, null, { left: right, top: stackBottom - 40 });
      placeOverlayBtn(eyeBtn, null, { left: right, top: stackBottom - 40 - gap });
      placeOverlayBtn(travelBtn, null, { left: right, top: stackBottom - 40 - gap * 2 });
    }

    // Native top-right settings/filters — overlay slightly larger icon, open Intent Settings
    let settingsRect = null;
    qsa('[data-testid="mapLayersButton"], button, [role="button"], a').forEach(el => {
      if (isOurUi(el) || settingsRect) return;
      const r = el.getBoundingClientRect();
      if (r.top > 64 || r.bottom < 0 || r.height > 56 || r.width > 56) return;
      if (r.left < window.innerWidth * 0.72) return;
      const blob = mapFabBlob(el);
      if (/setting|filter|slider|preference|gear|cog|layer/i.test(blob) || /fa-sliders|fa-cog|fa-gear|fa-bars/.test(blob)) {
        settingsRect = r;
        el.setAttribute("data-sniffies-absorbed-meta", "1");
      }
    });
    if (settingsRect) {
      placeOverlayBtn(settingsBtn, settingsRect);
    } else {
      placeOverlayBtn(settingsBtn, null, {
        left: window.innerWidth - 48,
        top: Math.round(10 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("env(safe-area-inset-top)")) || 0))
      });
    }
  }

  function renderMapRail(state) {
    const rail = ensureMapRail();
    const on = state === "MAP" && !document.getElementById(SETTINGS_ID);
    rail.style.display = on ? "block" : "none";
    rail.setAttribute("aria-hidden", on ? "false" : "true");
    if (!on) return;
    requestAnimationFrame(() => positionMapRail());
  }

  // --- UI.TopChrome ---

  function clearNativeChromeMarks() {
    qsa('[data-sniffies-native-chrome="1"]').forEach(el => {
      el.removeAttribute("data-sniffies-native-chrome");
    });
    qsa('[data-sniffies-absorbed-meta="1"]').forEach(el => {
      el.removeAttribute("data-sniffies-absorbed-meta");
    });
    qsa('[data-sniffies-absorbed-plus="1"]').forEach(el => {
      el.removeAttribute("data-sniffies-absorbed-plus");
    });
    document.documentElement.classList.remove("sniffies-iphone-chrome-on");
  }

  function markPlusBanners() {
    const hits = [];
    qsa(
      [
        "[data-testid='houseAddsTopBannerContainerLink']",
        "img[src*='plus-dark']",
        "img[src*='plus.svg']",
        "[data-testid*='plusBanner' i]",
        "[data-testid*='PlusBanner']",
        "[data-testid*='upsell' i]",
        "app-plus-banner",
        "app-advertisement"
      ].join(", ")
    ).forEach(el => {
      if (el && !isOurUi(el)) hits.push(el);
    });
    qsa("a, button, section, div").forEach(el => {
      if (hits.length > 24 || !el || isOurUi(el)) return;
      const t = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!/Explore Now/i.test(t) || t.length > 90) return;
      const r = getCachedRect(el) || el.getBoundingClientRect();
      if (r.height < 28 || r.height > 120) return;
      if (r.width < window.innerWidth * 0.65) return;
      if (r.top < 36 || r.top > 200) return;
      hits.push(el);
    });
    hits.forEach(el => {
      let mark = el;
      let climb = el.parentElement;
      for (let i = 0; i < 5 && climb && !isOurUi(climb); i++) {
        const pr = getCachedRect(climb) || climb.getBoundingClientRect();
        if (pr.height <= 130 && pr.width >= window.innerWidth * 0.75) {
          mark = climb;
          climb = climb.parentElement;
        } else {
          break;
        }
      }
      mark.setAttribute("data-sniffies-absorbed-plus", "1");
    });
  }

  function markAbsorbedMetaRows(root, opts) {
    if (!root) return;
    opts = opts || {};
    const hostRect = opts.host && opts.host.getBoundingClientRect ? getCachedRect(opts.host) : null;
    // Prefer likely meta bands; fall back to a capped broad scan
    let nodes = qsa(
      [
        '[class*="meta"]',
        '[class*="status"]',
        '[class*="info"]',
        '[class*="stats"]',
        '[class*="distance"]',
        '[class*="ago"]',
        '[data-testid*="profileHeadline"]',
        '[data-testid*="status"]',
        "header",
        '[role="status"]',
        '[aria-label*="ago" i]',
        '[aria-label*="mile" i]',
        '[aria-label*="km" i]'
      ].join(", "),
      root
    );
    if (nodes.length < 8) {
      nodes = qsa("div, span, button, section, a, p", root);
    }
    let checked = 0;
    for (const el of nodes) {
      if (checked++ > 400) break;
      if (!el || isOurUi(el)) continue;
      if (el.getAttribute && el.getAttribute("data-sniffies-absorbed-meta") === "1") continue;

      // Text filter BEFORE layout reads (cheap early-out on SPA trees)
      const t = ((el.textContent || "") + " " + (el.getAttribute("aria-label") || ""))
        .replace(/\s+/g, " ")
        .trim();
      if (!t || t.length > 200) continue;

      const hasAgo = /\b(\d+\s*(?:min|minute|hour|hr|day|sec)s?\s*ago|a few seconds ago|connected now|online now|last (?:seen|online))\b/i.test(t);
      const hasDist = /\b\d+(?:\.\d+)?\s*(?:mi|miles|km|ft)\b/i.test(t);
      const hasStats =
        (/\d{2}m?\b/.test(t) && /\d+\s*['′]\s*\d+/.test(t) && /\d+\s*lb/i.test(t)) ||
        (/\d+\s*['′]\s*\d+/.test(t) && /\d+\s*lb/i.test(t) && /(?:gay|bi|top|bot|fit|uncut|cut)\b/i.test(t) && t.length < 120);

      if (!(hasAgo && hasDist) && !hasStats && !(hasAgo && t.length < 80)) continue;

      const r = getCachedRect(el);
      if (!r) continue;
      // Thin-to-medium bands only — never whole profile panels
      if (r.width < 72 || r.height < 12 || r.height > 96) continue;
      if (r.top < 28) continue;
      if (r.bottom > window.innerHeight - 36) continue;
      if (hostRect && (r.bottom < hostRect.top - 8 || r.top > hostRect.bottom + 8)) continue;
      if (!(hasAgo && hasDist) && !hasStats && !(hasAgo && r.width > window.innerWidth * 0.55)) {
        continue;
      }

      // Climb to a compact row container when the match is a tiny label
      let mark = el;
      let climb = el.parentElement;
      for (let i = 0; i < 3 && climb && !isOurUi(climb); i++) {
        const pr = getCachedRect(climb);
        const pt = ((climb.textContent || "") + "").replace(/\s+/g, " ").trim();
        if (pr && pr.height > 12 && pr.height <= 100 && pr.width >= r.width && pt.length < 220) {
          mark = climb;
          climb = climb.parentElement;
        } else {
          break;
        }
      }
      mark.setAttribute("data-sniffies-absorbed-meta", "1");
    }
  }

  function markProfileAbsorbedChrome(root) {
    if (!root) return;
    markAbsorbedMetaRows(root, { host: root });

    // Duplicate headline — already shown in our top bar
    qsa(
      '[data-testid="profileHeadlineTableContainer"], [data-testid*="profileHeadline"]',
      root
    ).forEach(el => {
      if (!el || isOurUi(el)) return;
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.height < 90 && r.width > 80) {
        el.setAttribute("data-sniffies-absorbed-meta", "1");
      }
    });

    // Photo overlay stats / place-time (shown in our top subtitle instead)
    qsa(
      '[data-testid="profileCruiserFullStatsContainer"], [data-testid="profilePlaceAndTimeComponent"], [data-testid="cruiserProfileLabel"]',
      root
    ).forEach(el => {
      if (!el || isOurUi(el)) return;
      el.setAttribute("data-sniffies-absorbed-meta", "1");
    });

    // Native open-chat control in the profile action strip (we expose Message in top bar + sidebar)
    qsa('[data-testid="openProfileChat"], [data-testid="chatDefaultMsgIcon"]', root).forEach(el => {
      if (!el || isOurUi(el)) return;
      let mark = el;
      const parent = el.parentElement;
      if (parent && !isOurUi(parent)) {
        const pr = parent.getBoundingClientRect();
        if (pr.height > 20 && pr.height <= 72 && pr.width > 120) mark = parent;
      }
      // Prefer marking a horizontal action strip that also mentions ago/miles
      let climb = mark.parentElement;
      for (let i = 0; i < 2 && climb && !isOurUi(climb); i++) {
        const pt = ((climb.textContent || "") + "").replace(/\s+/g, " ").trim();
        const pr = climb.getBoundingClientRect();
        if (
          pr.height <= 88 &&
          pr.width > window.innerWidth * 0.6 &&
          /(ago|miles|km|\bmi\b)/i.test(pt)
        ) {
          mark = climb;
          break;
        }
        climb = climb.parentElement;
      }
      mark.setAttribute("data-sniffies-absorbed-meta", "1");
    });
  }

  function markNativeChromeCandidates(state) {
    clearNativeChromeMarks();
    markPlusBanners();
    if (state === "PROFILE") {
      const host = findProfileHost();
      // Soft-hide / collapse native ago·miles, stats overlays, and action strips
      markProfileAbsorbedChrome(host || document);
      // Floating status pills that sit on the photo (may be outside tight host text)
      if (host) markAbsorbedMetaRows(document.body, { host });
      document.documentElement.classList.add("sniffies-iphone-chrome-on");
      return;
    }
    if (state !== "CHAT" && state !== "CHATS_LIST") return;

    const profileHosts = qsa("#sniffies-infowindow, app-profile, .his-profile");
    const insideProfile = el => profileHosts.some(h => h && (h === el || h.contains(el)));

    const roots = [document.body];
    const seen = new Set();
    for (const root of roots) {
      if (!root) continue;
      const nodes = qsa(
        "div, header, section, nav, toolbar, mat-toolbar, [class*='header'], [class*='toolbar'], [class*='status']",
        root
      );
      for (const el of nodes) {
        if (!el || seen.has(el) || isOurUi(el) || insideProfile(el)) continue;
        seen.add(el);
        const r = el.getBoundingClientRect();
        if (r.width < 120) continue;
        const text = ((el.textContent || "") + " " + (el.getAttribute("aria-label") || ""))
          .replace(/\s+/g, " ")
          .trim();
        const cls = (typeof el.className === "string" ? el.className : "").toLowerCase();
        const tid = (el.getAttribute("data-testid") || "").toLowerCase();

        // Only soft-fade thin top headers for chat views (opacity only — no height collapse)
        const isTopBand =
          r.top >= 0 &&
          r.top < 72 &&
          r.height > 28 &&
          r.height < 72 &&
          (/messages|chat|recents/i.test(text) || /header|toolbar|title/i.test(cls + " " + tid));

        if (isTopBand) {
          if (r.height > 100) continue;
          if (el.closest && el.closest("app-tray-slider-bottom, app-chat-list, app-private-chat")) {
            continue;
          }
          el.setAttribute("data-sniffies-native-chrome", "1");
        }
      }
    }
    // Chat also has a Connected now / miles strip above the composer — absorb that too
    if (state === "CHAT") markAbsorbedMetaRows(document.body);
    if (state === "CHATS_LIST") absorbChatListSafetyAndFilters();
    document.documentElement.classList.add("sniffies-iphone-chrome-on");
  }

  function cleanChromeTitle(raw) {
    const t = String(raw || "").replace(/\s+/g, " ").trim();
    if (!t || t.length > 42) return "";
    if (/^(profile|chat|messages|in progress|plus|sniffies|you|explore now|official)$/i.test(t)) return "";
    if (/using my photos|obviously|cruising tip|hygiene is a must/i.test(t)) return "";
    return t;
  }

  function scrapeProfileChromeMeta() {
    const profile = findProfileHost() || document;
    let title = "Profile";
    let subtitle = "";
    let status = "";
    let distance = "";

    const nameEl =
      qs('[data-testid="cruiserNameLabel"]', profile) ||
      qs('[data-testid="cruiserNameLabel"]') ||
      qs('[data-testid="profileHeadlineTableContainer"]', profile) ||
      qs('[data-testid*="profileHeadline"]', profile) ||
      qs('[class*="profile-name"], [class*="display-name"]', profile);
    title = cleanChromeTitle(nameEl && nameEl.textContent) || title;

    const labelEl =
      qs('[data-testid="cruiserProfileLabel"]', profile) || qs('[data-testid="cruiserProfileLabel"]');
    const labelText = ((labelEl && labelEl.textContent) || "").replace(/\s+/g, " ").trim();
    if (labelText && labelText.length < 90) subtitle = labelText.slice(0, 52);

    const blob = ((profile && profile.innerText) || "").replace(/\s+/g, " ").slice(0, 1600);
    if (/Anonymous Profile/i.test(blob) && !subtitle) subtitle = "Anonymous Profile";
    if (!subtitle) {
      const stats = blob.match(/(\d+'\d+"?\s*,?\s*\d+\s*lb[^.]{0,24})/i);
      if (stats) subtitle = stats[1].replace(/\s+/g, " ").trim().slice(0, 36);
    }

    const online = blob.match(/(Connected now|Online now|Last (?:seen|online)[^.\n]{0,40}|A few seconds ago|\d+ (?:minutes?|hours?|days?) ago)/i);
    if (online) status = online[1].trim();

    const dist = blob.match(/(\d+(?:\.\d+)?\s*(?:mi|miles|km|ft)\b)/i);
    if (dist) distance = dist[1].trim();

    return { title, subtitle, status, distance };
  }

  function scrapeChatChromeMeta() {
    let title = "Chat";
    let subtitle = "";
    let status = "";
    let distance = "";

    const header =
      qs('[data-testid*="chatHeader"], [class*="chat-header"], [class*="private-chat-header"]') ||
      qs("app-chat-header, app-private-chat-header");
    const nameEl =
      qs('[data-testid="cruiserNameLabel"]') ||
      (header && qs("h1, h2, [class*='title'], [class*='name'], [class*='cruiser']", header));
    title = cleanChromeTitle(nameEl && nameEl.textContent) || title;

    const blob = ((header && header.innerText) || (document.body && document.body.innerText) || document.title || "")
      .replace(/\s+/g, " ")
      .slice(0, 1200);
    const online = blob.match(/(Connected now|Online now|Last (?:seen|online)[^.\n]{0,40}|A few seconds ago|\d+ (?:minutes?|hours?|days?) ago)/i);
    if (online) status = online[1].trim();
    const dist = blob.match(/(\d+(?:\.\d+)?\s*(?:mi|miles|km|ft)\b)/i);
    if (dist) distance = dist[1].trim();
    if (/verified cruiser/i.test(blob) && title === "Chat") title = "Verified Cruiser";
    else if (/registered cruiser/i.test(blob) && title === "Chat") title = "Registered Cruiser";
    if (/verified cruiser/i.test(title) && !/verified/i.test(subtitle)) subtitle = "Verified Member";
    if (/pinned by them/i.test(blob)) subtitle = (subtitle ? subtitle + " · " : "") + "Pinned by them";
    if (/chat list|messages/i.test(document.title || "")) {
      title = "Messages";
      subtitle = "All chats";
      status = "";
      distance = "";
    }
    return { title, subtitle, status, distance };
  }

  function ensureChatFooter() {
    let el = document.getElementById(CHAT_FOOTER_ID);
    if (el) return el;
    el = document.createElement("div");
    el.id = CHAT_FOOTER_ID;
    Object.assign(el.style, {
      position: "fixed",
      left: "0",
      right: "0",
      bottom: "var(--sniffies-iphone-bar-h, 64px)",
      zIndex: "1000019",
      display: "none",
      alignItems: "center",
      gap: "8px",
      padding: "8px 12px",
      boxSizing: "border-box",
      background: THEME.bgSolid,
      borderTop: "1px solid rgba(255,255,255,0.08)",
      color: THEME.text,
      fontFamily: "-apple-system, system-ui, sans-serif",
      pointerEvents: "auto"
    });
    document.body.appendChild(el);
    return el;
  }

  function absorbChatListSafetyAndFilters() {
    const mark = el => {
      if (!el || isOurUi(el)) return;
      el.setAttribute("data-sniffies-absorbed-meta", "1");
    };
    qsa(".filters-container, .filters-wrapper, [class*='filters-container']").forEach(mark);
    qsa("app-chat-list-tabs, [data-testid^='chatListTab-']").forEach(el => {
      // Soft-hide the tab strip host; keep individual tabs script-clickable via reveal if needed
      const host = el.closest("app-chat-list-tabs") || (el.tagName === "APP-CHAT-LIST-TABS" ? el : null);
      if (host) host.setAttribute("data-sniffies-native-chrome", "1");
      else el.setAttribute("data-sniffies-native-chrome", "1");
    });
    // Safety / fraud awareness banner near the bottom of the chat list
    qsa("a, div, span, section, aside").forEach(el => {
      if (!el || isOurUi(el) || el.getAttribute("data-sniffies-absorbed-meta") === "1") return;
      const t = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!t || t.length > 120) return;
      if (!/protect yourself|online safety|fraud awareness/i.test(t)) return;
      const r = el.getBoundingClientRect();
      if (r.height < 18 || r.height > 90) return;
      // Prefer the banner band near the bottom
      if (r.bottom < window.innerHeight * 0.55) return;
      let markEl = el;
      let climb = el.parentElement;
      for (let i = 0; i < 4 && climb; i++) {
        const pr = climb.getBoundingClientRect();
        if (pr.height > 0 && pr.height < 100 && pr.width > r.width * 0.7) markEl = climb;
        climb = climb.parentElement;
      }
      mark(markEl);
    });
  }

  function clickChatFilter(testId) {
    const el = qs(`[data-testid="${testId}"]`);
    if (!el) return false;
    try {
      el.click();
      return true;
    } catch (e) {
      return false;
    }
  }

  function isChatFilterActive(testId) {
    const el = qs(`[data-testid="${testId}"]`);
    if (!el) return false;
    const aria = (el.getAttribute("aria-pressed") || el.getAttribute("aria-selected") || "").toLowerCase();
    if (aria === "true") return true;
    return (
      el.classList.contains("active") ||
      el.classList.contains("selected") ||
      el.classList.contains("mdc-chip--selected")
    );
  }

  function renderChatFooter(state) {
    const el = ensureChatFooter();
    if (state !== "CHATS_LIST") {
      el.style.display = "none";
      el.innerHTML = "";
      document.documentElement.style.setProperty("--sniffies-iphone-footer-h", "0px");
      return;
    }

    absorbChatListSafetyAndFilters();
    el.innerHTML = "";
    el.style.display = "flex";
    Object.assign(el.style, {
      display: "grid",
      gridTemplateColumns: "repeat(5, 1fr)",
      alignItems: "stretch",
      gap: "0",
      padding: "0"
    });

    const label = document.createElement("div");
    label.textContent = "Filters";
    Object.assign(label.style, {
      display: "grid",
      placeItems: "center",
      fontSize: "10px",
      fontWeight: "400",
      color: THEME.textMute,
      letterSpacing: "0.04em",
      textTransform: "uppercase"
    });
    el.appendChild(label);

    [
      { id: "filterScreenedBtn", label: "Screened" },
      { id: "filterUnreadBtn", label: "Unread" },
      { id: "filterNewBtn", label: "New" },
      { id: "filterDeletedBtn", label: "Deleted" }
    ].forEach(f => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = f.label;
      const on = isChatFilterActive(f.id);
      Object.assign(b.style, {
        border: "none",
        borderRadius: "0",
        padding: "8px 2px",
        fontSize: "11px",
        fontWeight: on ? "500" : "400",
        cursor: "pointer",
        background: "transparent",
        color: on ? THEME.barActive : THEME.textDim,
        boxShadow: on ? `inset 0 -2px 0 ${THEME.barActive}` : "none",
        textAlign: "center"
      });
      b.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        const native = qs(`[data-testid="${f.id}"]`);
        if (native) {
          const prev = native.getAttribute("data-sniffies-absorbed-meta");
          native.removeAttribute("data-sniffies-absorbed-meta");
          let p = native.parentElement;
          for (let i = 0; i < 3 && p; i++) {
            p.removeAttribute("data-sniffies-absorbed-meta");
            p = p.parentElement;
          }
          clickChatFilter(f.id);
          if (prev) native.setAttribute("data-sniffies-absorbed-meta", prev);
        } else {
          clickChatFilter(f.id);
        }
        setTimeout(() => renderChatFooter(resolveViewState()), 120);
      };
      el.appendChild(b);
    });

    requestAnimationFrame(() => {
      const h = Math.ceil(el.getBoundingClientRect().height || 44);
      document.documentElement.style.setProperty("--sniffies-iphone-footer-h", h + "px");
    });
  }

  function ensureTopChrome() {
    let el = document.getElementById(TOP_CHROME_ID);
    if (el) return el;
    el = document.createElement("div");
    el.id = TOP_CHROME_ID;
    Object.assign(el.style, {
      position: "fixed",
      top: "0",
      left: "0",
      right: "0",
      zIndex: "1000018",
      display: "none",
      alignItems: "center",
      gap: "10px",
      padding: "calc(4px + env(safe-area-inset-top, 0px)) 10px 6px",
      boxSizing: "border-box",
      background: "linear-gradient(180deg, rgba(10,14,20,0.98) 0%, rgba(10,14,20,0.88) 100%)",
      borderBottom: "1px solid " + THEME.border,
      backdropFilter: "blur(16px) saturate(1.2)",
      webkitBackdropFilter: "blur(16px) saturate(1.2)",
      color: THEME.text,
      fontFamily: "-apple-system, system-ui, sans-serif",
      pointerEvents: "auto"
    });
    document.body.appendChild(el);
    return el;
  }

  function ensureStatusChrome() {
    let el = document.getElementById(STATUS_CHROME_ID);
    if (el) return el;
    el = document.createElement("div");
    el.id = STATUS_CHROME_ID;
    Object.assign(el.style, {
      position: "fixed",
      left: "10px",
      right: "10px",
      zIndex: "1000017",
      display: "none",
      alignItems: "center",
      justifyContent: "space-between",
      gap: "8px",
      padding: "8px 12px",
      boxSizing: "border-box",
      borderRadius: "14px",
      background: "rgba(14, 18, 26, 0.92)",
      border: "1px solid " + THEME.border,
      boxShadow: "0 8px 22px rgba(0,0,0,0.35)",
      backdropFilter: "blur(14px)",
      webkitBackdropFilter: "blur(14px)",
      color: THEME.text,
      fontFamily: "-apple-system, system-ui, sans-serif",
      pointerEvents: "auto"
    });
    document.body.appendChild(el);
    return el;
  }

  function makeTopChromeBtn(iconKey, label, onClick, opts) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", label);
    b.appendChild(makeSvgIcon(iconKey, opts && opts.size ? opts.size : 20));
    Object.assign(b.style, {
      width: "40px",
      height: "40px",
      border: "none",
      borderRadius: "12px",
      background: (opts && opts.bg) || THEME.chipBg,
      color: (opts && opts.color) || THEME.barText,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: "0",
      cursor: "pointer"
    });
    b.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    };
    return b;
  }

  function renderChrome(state) {
    const top = ensureTopChrome();
    const status = ensureStatusChrome();
    // Top bar on profile / chat / messages — carries title + excess actions
    const show = state === "PROFILE" || state === "CHAT" || state === "CHATS_LIST";

    if (!show) {
      top.style.display = "none";
      status.style.display = "none";
      clearNativeChromeMarks();
      markPlusBanners();
      document.documentElement.style.setProperty("--sniffies-iphone-top-h", "0px");
      document.documentElement.style.setProperty("--sniffies-iphone-status-h", "0px");
      renderChatFooter(state);
      return;
    }

    // Scrape before collapsing native meta so title/status stay available
    const meta =
      state === "PROFILE" ? scrapeProfileChromeMeta() : scrapeChatChromeMeta();
    markNativeChromeCandidates(state);

    top.innerHTML = "";
    top.style.display = "flex";

    if (state === "CHATS_LIST") {
      top.appendChild(makeTopChromeBtn("back", "Back", cmdBack, { size: 22 }));
      const tabs = document.createElement("div");
      Object.assign(tabs.style, {
        flex: "1",
        minWidth: "0",
        display: "flex",
        alignItems: "stretch",
        gap: "2px",
        background: "rgba(255,255,255,0.04)",
        borderRadius: "12px",
        padding: "2px"
      });
      const tabDefs = [
        { testId: "chatListTab-RECENTS", icon: "chat", label: "Recents" },
        { testId: "chatListTab-PINNED", icon: "pin", label: "Pinned" },
        { testId: "chatListTab-PLACES", icon: "map", label: "Places" },
        { testId: "chatListTab-GROUPS", icon: "people", label: "Groups" }
      ];
      const activeTid = (() => {
        for (const t of tabDefs) {
          const el = qs(`[data-testid="${t.testId}"]`);
          if (!el) continue;
          const aria = (el.getAttribute("aria-selected") || el.getAttribute("aria-current") || "").toLowerCase();
          if (aria === "true" || aria === "page") return t.testId;
          if (el.classList.contains("active") || el.classList.contains("selected") || el.classList.contains("mdc-tab--active")) {
            return t.testId;
          }
        }
        return isPinnedTabActive() ? "chatListTab-PINNED" : "chatListTab-RECENTS";
      })();
      tabDefs.forEach(t => {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("aria-label", t.label);
        b.title = t.label;
        b.appendChild(makeSvgIcon(t.icon, 18));
        const on = t.testId === activeTid;
        Object.assign(b.style, {
          flex: "1 1 0",
          height: "36px",
          border: "none",
          borderRadius: "10px",
          background: on ? "rgba(47,111,237,0.22)" : "transparent",
          color: on ? THEME.barActive : THEME.barText,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          opacity: on ? "1" : "0.72",
          boxShadow: on ? `inset 0 -2px 0 ${THEME.barActive}` : "none"
        });
        b.onclick = e => {
          e.preventDefault();
          e.stopPropagation();
          clickChatListTabExact(t.testId);
          setTimeout(() => {
            renderChrome(resolveViewState());
            renderBar(resolveViewState());
          }, 140);
        };
        tabs.appendChild(b);
      });
      top.appendChild(tabs);
      const topH = Math.ceil(top.getBoundingClientRect().height || 48);
      document.documentElement.style.setProperty("--sniffies-iphone-top-h", topH + "px");
      status.style.display = "none";
      document.documentElement.style.setProperty("--sniffies-iphone-status-h", "0px");
      renderChatFooter(state);
      return;
    }

    // Chat already has Back in the composer — keep top bar for title / excess only
    if (state !== "CHAT") {
      top.appendChild(makeTopChromeBtn("back", "Back", cmdBack, { size: 22 }));
    }

    const titles = document.createElement("div");
    Object.assign(titles.style, { flex: "1", minWidth: "0" });
    const t1 = document.createElement("div");
    t1.textContent = meta.title || "Sniffies";
    Object.assign(t1.style, {
      fontSize: "15px",
      fontWeight: "550",
      letterSpacing: "-0.01em",
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis"
    });
    titles.appendChild(t1);

    // Absorb ago / miles / connected into the top bar (replaces native meta row + floating status pill)
    const subBits = [];
    if (meta.subtitle) subBits.push(meta.subtitle);
    if (meta.status) subBits.push(meta.status);
    if (meta.distance) subBits.push(meta.distance);
    if (subBits.length) {
      const t2 = document.createElement("div");
      Object.assign(t2.style, {
        display: "flex",
        alignItems: "center",
        gap: "6px",
        marginTop: "2px",
        minWidth: "0",
        overflow: "hidden"
      });
      if (meta.status && /connected|online now/i.test(meta.status)) {
        const dot = document.createElement("span");
        Object.assign(dot.style, {
          width: "7px",
          height: "7px",
          borderRadius: "50%",
          background: THEME.accent,
          flexShrink: "0"
        });
        t2.appendChild(dot);
      }
      const sub = document.createElement("span");
      sub.textContent = subBits.join(" · ");
      Object.assign(sub.style, {
        fontSize: "12px",
        color: THEME.textMute,
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis"
      });
      t2.appendChild(sub);
      titles.appendChild(t2);
    }
    top.appendChild(titles);

    if (state === "PROFILE") {
      top.appendChild(
        makeTopChromeBtn("send", "Open chat", cmdStartChat, { bg: THEME.accentBg })
      );
    } else if (state === "CHAT") {
      top.appendChild(makeTopChromeBtn("block", "Block profile", cmdBlockProfile, { size: 18, color: THEME.danger }));
      top.appendChild(makeTopChromeBtn("pin", "Pin chat", cmdPinned));
    }

    const topH = Math.ceil(top.getBoundingClientRect().height || 48);
    document.documentElement.style.setProperty("--sniffies-iphone-top-h", topH + "px");
    // Floating status pill removed — ago/miles live in the top bar subtitle
    status.style.display = "none";
    document.documentElement.style.setProperty("--sniffies-iphone-status-h", "0px");
    renderChatFooter(state);
  }

  function ensureBar() {
    let bar = document.getElementById(BAR_ID);
    const useIcons = !!loadState().navIcons;
    const modeKey = useIcons ? "icons-v5" : "text-v5";

    if (bar && bar.getAttribute("data-ready") === "1" && bar.getAttribute("data-nav-mode") === modeKey) {
      return bar;
    }

    if (bar) bar.remove();
    bar = document.createElement("div");
    bar.id = BAR_ID;
    bar.setAttribute("data-ready", "1");
    bar.setAttribute("data-nav-mode", modeKey);
    Object.assign(bar.style, {
      position: "fixed",
      bottom: "0",
      left: "0",
      right: "0",
      width: "100%",
      zIndex: "1000015",
      background: THEME.barBg,
      border: "none",
      borderTop: "1px solid rgba(255,255,255,0.08)",
      borderRadius: "0",
      boxSizing: "border-box",
      display: "flex",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-around",
      gap: "0",
      minHeight: "56px",
      padding: "4px 2px calc(8px + env(safe-area-inset-bottom, 0px))",
      boxShadow: "none",
      backdropFilter: "none",
      webkitBackdropFilter: "none",
      pointerEvents: "auto"
    });

    fillNavRow(bar, useIcons);

    bar.addEventListener(
      "click",
      e => {
        let t = e.target;
        while (t && t !== bar && !(t.getAttribute && t.getAttribute("data-cmd"))) t = t.parentNode;
        if (!t || t === bar) return;
        e.preventDefault();
        e.stopPropagation();
        onBarAction(t.getAttribute("data-cmd"));
      },
      true
    );

    document.body.appendChild(bar);
    return bar;
  }

  function setBtnTone(btn, active, baseColor) {
    if (!btn) return;
    const useIcons = !!(document.getElementById(BAR_ID)?.getAttribute("data-nav-mode") || "").startsWith("icons");
    btn.style.color = active ? THEME.barActive : baseColor || THEME.barText;
    btn.style.opacity = active ? "1" : "0.5";
    btn.setAttribute("aria-current", active ? "page" : "false");
    if (!useIcons) {
      btn.style.fontWeight = active ? "600" : "500";
      btn.style.background = active ? "rgba(47, 111, 237, 0.14)" : THEME.chipBg;
      btn.style.borderColor = active ? "rgba(47, 111, 237, 0.28)" : THEME.border;
    } else {
      btn.style.background = "transparent";
      btn.style.border = "none";
      // Native-style active cue: short hairline under the icon
      btn.style.boxShadow = active ? `inset 0 -2px 0 ${THEME.barActive}` : "none";
    }
  }

  function isPinnedTabActive() {
    if (resolveViewState() !== "CHATS_LIST") return false;
    const tab = qs(SEL.chatListTabPinned);
    if (tab) {
      const aria = (tab.getAttribute("aria-selected") || tab.getAttribute("aria-current") || "").toLowerCase();
      if (aria === "true" || aria === "page") return true;
      if (
        tab.classList.contains("active") ||
        tab.classList.contains("selected") ||
        tab.classList.contains("mdc-tab--active")
      ) {
        return true;
      }
      // Selected sibling heuristic: PINNED tab looks pressed vs neighbors
      const recents = qs(SEL.chatListTabRecents);
      if (recents && tab.getAttribute("aria-selected") === "true") return true;
    }
    const blob = ((document.body && document.body.innerText) || "").slice(0, 1200).toLowerCase();
    // Prefer explicit pinned-panel copy over generic "pin" words
    if (blob.includes("pinned conversations") || blob.includes("pinned for later")) return true;
    if (/\byou\s+pinned\b/.test(blob) && !/\brecents\b/.test(blob.slice(0, 200))) return true;
    return false;
  }

  function renderBar(state) {
    try {
      ensureHideNativeStyle();
      const bar = ensureBar();
      bar.setAttribute("data-view", state || "MAP");
      document.documentElement.setAttribute("data-sniffies-view", state || "MAP");

      // Profile message thread: hide bottom nav — Back lives in the composer bar
      const hideNav = state === "CHAT" || state === "LOGIN";
      bar.style.display = hideNav ? "none" : "flex";
      bar.setAttribute("aria-hidden", hideNav ? "true" : "false");
      document.documentElement.classList.toggle("sniffies-iphone-chat-only", hideNav);

      const btns = {};
      qsa("[data-cmd]", bar).forEach(b => {
        btns[b.getAttribute("data-cmd")] = b;
      });

      const pinnedOn = state === "CHATS_LIST" && isPinnedTabActive();
      const settingsOn = !!document.getElementById(SETTINGS_ID);
      setBtnTone(btns.map, state === "MAP" && !settingsOn, THEME.barText);
      setBtnTone(btns.chats, (state === "CHATS_LIST" || state === "CHAT") && !pinnedOn && !settingsOn, THEME.barText);
      setBtnTone(btns.pinned, pinnedOn && !settingsOn, THEME.barText);
      setBtnTone(btns.back, false, "#ffffff");
      setBtnTone(btns.settings, settingsOn, THEME.barMute);

      if (!hideNav) {
        const barH = Math.ceil(bar.getBoundingClientRect().height || 48);
        document.documentElement.style.setProperty("--sniffies-iphone-bar-h", `${barH}px`);
      }

      renderSidebar(state);
      renderChrome(state);
      renderMapRail(state);
      renderComposer(state);
    } catch (e) {
      console.error("[Sniffies iPhone] render error:", e);
    }
  }

  const UI = {
    BottomNav: {
      ensure: ensureBar,
      render: renderBar,
      rebuild: rebuildBar,
      fillNavRow,
      onAction: onBarAction,
      setBtnTone
    },
    TopChrome: {
      ensure: ensureTopChrome,
      ensureStatus: ensureStatusChrome,
      render: renderChrome,
      makeBtn: makeTopChromeBtn,
      clearMarks: clearNativeChromeMarks,
      markAbsorbedMetaRows,
      markProfileAbsorbedChrome,
      markNativeChromeCandidates,
      scrapeProfile: scrapeProfileChromeMeta,
      scrapeChat: scrapeChatChromeMeta
    },
    Sidebar: {
      ensure: ensureSidebar,
      render: renderSidebar,
      position: positionSidebar,
      makeBtn: makeSidebarBtn
    },
    MapRail: {
      ensure: ensureMapRail,
      render: renderMapRail,
      position: positionMapRail,
      findFab: findMapFab,
      clickFab: clickMapFab
    },
    Composer: {
      ensure: ensureComposerHost,
      render: renderComposer,
      hide: hideComposer,
      getTextarea: getComposerTextarea,
      setText: setComposerText,
      send: cmdComposerSend,
      setTakeover: setComposerTakeover,
      isTakeoverOn,
      withNativeExposed: withNativeComposerExposed,
      restoreTakeoverSoon,
      makeIconBtn: makeComposerIconBtn
    },
    SettingsSheet: {
      render: renderSettingsModal,
      keepBarVisible: keepSettingsBarVisible,
      close: closeModals
    },
    DetailsSheet: {
      render: renderProfileDetailsModal,
      show: cmdShowProfileDetails,
      scrape: scrapeProfileDetailsLite
    },
    Toast: {
      show: showToast,
      flashSaved: flashSettingsSaved
    },
    hideNative: {
      ensure: ensureHideNativeStyle,
      ensurePhotosMode: ensurePhotosModeStyle
    },
    // shared primitives
    makeBtn,
    makeIconBtn,
    makeSvgIcon,
    makeNavBtn,
    makeRow,
    makeChipRow,
    spacer,
    makeSectionLabel,
    styleInput,
    whenReady,
    lighten
  };


  // ============================================================
  // 6. Actions layer
  // ============================================================

  function openChatListPanel() {
    // Temporarily restore native lower-nav hit targets (we soft-hide with opacity)
    const zone = qs("#lower-nav-zone") || qs("app-nav-lower-container");
    const prev = zone ? zone.style.opacity : null;
    if (zone) zone.style.opacity = "1";

    const btn = getChatListNav();
    let ok = false;
    if (btn) {
      clickNative(btn);
      ok = true;
    } else {
      showToast("Could not open chats", "error");
    }

    setTimeout(() => {
      if (zone) {
        if (prev != null && prev !== "") zone.style.opacity = prev;
        else zone.style.removeProperty("opacity");
      }
    }, 400);
    return ok;
  }

  function cmdOpenChats() {
    // Always land on Recents (all chats), not Pinned / Places / Groups
    openChatListThenTab(["recents", "recent", "all", "chats"], "Chats", "chatListTab-RECENTS");
    return true;
  }

  function cmdClosePanels() {
    const state = resolveViewState();
    if (state === "CHATS_LIST" || state === "CHAT") {
      getChatListNav()?.click();
    }
    const profile = qs(SEL.profile);
    if (profile && isVisible(profile)) {
      findBackButton(profile)?.click();
    }
  }

  function cmdGoToMap() {
    if (resolveViewState() === "MAP") return;
    cmdClosePanels();
  }

  function findBackButton(root) {
    return qsa('button, [role="button"]', root || document).find(b => {
      if (isOurUi(b) || !isVisible(b)) return false;
      const label = ((b.getAttribute("aria-label") || "") + " " + (b.textContent || ""))
        .toLowerCase()
        .trim();
      return label.includes("back") || label.includes("close");
    });
  }

  function clickChatListTabExact(testId) {
    const tab = qs(`[data-testid="${testId}"]`);
    if (!tab) return false;
    clickNative(tab);
    return true;
  }

  function clickChatListTab(hints) {
    hints = hints.map(h => h.toLowerCase());
    const tabs = qsa(SEL.chatListTab);
    for (const tab of tabs) {
      if (!isVisible(tab) && tab.getBoundingClientRect().width === 0) continue;
      const blob = (
        (tab.getAttribute("data-testid") || "") +
        " " +
        (tab.getAttribute("aria-label") || "") +
        " " +
        (tab.textContent || "")
      ).toLowerCase();
      for (const hint of hints) {
        if (blob.includes(hint)) {
          clickNative(tab);
          return true;
        }
      }
    }

    const root = qs(SEL.chatList) || document;
    const candidates = qsa('button, [role="tab"], [role="button"]', root);
    for (const node of candidates) {
      if (isOurUi(node)) continue;
      const text = ((node.getAttribute("aria-label") || "") + " " + (node.textContent || ""))
        .toLowerCase()
        .trim();
      for (const hint of hints) {
        if (text.includes(hint)) {
          clickNative(node);
          return true;
        }
      }
    }
    return false;
  }

  function openChatListThenTab(hintsOrTestId, label, exactTestId) {
    const finish = ok => {
      if (ok) showToast(label, "success");
      else showToast(`Couldn't open ${label}`, "error");
      // Refresh active tones (Pinned vs Messages) after the native tab settles
      setTimeout(() => renderBar(resolveViewState()), 120);
      setTimeout(() => renderBar(resolveViewState()), 450);
    };

    const tryClick = () => {
      if (exactTestId && clickChatListTabExact(exactTestId)) return true;
      if (Array.isArray(hintsOrTestId)) return clickChatListTab(hintsOrTestId);
      return false;
    };

    if (resolveViewState() === "CHATS_LIST") {
      finish(tryClick());
      return;
    }

    // Open the chat list panel without selecting a tab yet
    if (resolveViewState() === "CHAT") {
      // Leave the thread back to the list
      const back = findBackButton(document);
      if (back) clickNative(back);
      else if (!openChatListPanel()) return;
    } else if (!openChatListPanel()) {
      return;
    }

    whenReady(
      () =>
        !!qs(exactTestId ? `[data-testid="${exactTestId}"]` : SEL.chatListTab) ||
        !!qs(SEL.chatList) ||
        !!findChatListHost(),
      () => {
        finish(tryClick());
      }
    );
  }

  function cmdPinned() {
    openChatListThenTab(["pinned", "pin"], "Pinned", "chatListTab-PINNED");
  }

  function cmdSaved() {
    openChatListThenTab(["places", "place", "saved", "favorit"], "Saved", "chatListTab-PLACES");
  }

  let profileChatBackTapAt = 0;

  function cmdBack() {
    haptic();
    // Settings sits above the bar — Back must dismiss it first
    if (document.getElementById(SETTINGS_ID)) {
      closeModals();
      renderBar(resolveViewState());
      return;
    }

    const state = resolveViewState();
    const path = location.pathname || "";

    // Profile message thread: single Back → profile; double Back → map
    if (state === "CHAT" && /\/profile\/[^/]+\/chat\/?$/.test(path)) {
      const now = Date.now();
      if (now - profileChatBackTapAt < 500) {
        profileChatBackTapAt = 0;
        cmdGoToMap();
        return;
      }
      profileChatBackTapAt = now;
      history.back();
      return;
    }

    profileChatBackTapAt = 0;
    if (state === "PROFILE") {
      const back = findBackButton(qs(SEL.profile) || document);
      if (back) back.click();
      else history.back();
    } else if (state === "CHAT") {
      const back = findBackButton(document);
      if (back) back.click();
      else history.back();
    } else if (state === "CHATS_LIST") {
      getChatListNav()?.click() || history.back();
    } else {
      history.back();
    }
  }

  function getProfileChatButton() {
    // Prefer exact testids even when we soft-hide/absorb the native strip
    const exact = qs(SEL.openProfileChat);
    if (exact) {
      return exact.closest("button") || exact;
    }
    const profile = qs(SEL.profile) || document.getElementById("sniffies-infowindow");
    const root = profile || document;
    const candidates = qsa('button, [role="button"], a', root);
    for (const el of candidates) {
      if (isOurUi(el)) continue;
      if ((el.getAttribute("data-testid") || "") === "openProfileChat") return el;
      if ((el.getAttribute("data-testid") || "") === "chatDefaultMsgIcon") {
        return el.closest("button") || el;
      }
      if (!isVisible(el)) continue;
      const label = ((el.getAttribute("aria-label") || "") + " " + (el.textContent || ""))
        .toLowerCase()
        .trim();
      if (label.includes("message") || label.includes("chat")) return el;
    }
    return null;
  }

  function revealAbsorbedForClick(el) {
    const restored = [];
    let n = el;
    for (let i = 0; i < 6 && n; i++) {
      if (n.getAttribute && n.getAttribute("data-sniffies-absorbed-meta") === "1") {
        n.removeAttribute("data-sniffies-absorbed-meta");
        restored.push(n);
      }
      n = n.parentElement;
    }
    return () => {
      restored.forEach(node => node.setAttribute("data-sniffies-absorbed-meta", "1"));
    };
  }

  function cmdStartChat() {
    const btn = getProfileChatButton();
    if (!btn) {
      showToast("Chat button not found", "error");
      return;
    }
    // Absorbed native strip uses pointer-events:none — lift marks for one click
    const restore = revealAbsorbedForClick(btn);
    const unlock = document.createElement("style");
    unlock.id = "sniffies-temp-chat-unlock";
    unlock.textContent =
      '[data-testid="openProfileChat"], [data-testid="chatDefaultMsgIcon"],' +
      '[data-testid="openProfileChat"] *, [data-testid="chatDefaultMsgIcon"] * {' +
      "opacity:1!important;visibility:visible!important;pointer-events:auto!important;" +
      "height:auto!important;max-height:none!important;min-height:0!important;" +
      "}";
    document.getElementById("sniffies-temp-chat-unlock")?.remove();
    document.head.appendChild(unlock);
    requestAnimationFrame(() => {
      try {
        clickNative(btn);
      } finally {
        setTimeout(() => {
          unlock.remove();
          restore();
        }, 500);
      }
    });
  }

  function getFavoriteButton() {
    const profile = qs(SEL.profile) || document.getElementById("sniffies-infowindow");
    if (!profile) return null;
    const buttons = qsa('button, [role="button"]', profile);
    for (const b of buttons) {
      if (isOurUi(b) || !isVisible(b)) continue;
      const label = ((b.getAttribute("aria-label") || "") + " " + (b.textContent || "")).toLowerCase();
      if (
        label.includes("favorit") ||
        label.includes("bookmark") ||
        label.includes("pin") ||
        label.includes("save")
      ) {
        return b;
      }
    }
    return null;
  }

  function cmdFavoriteProfile() {
    const fav = getFavoriteButton();
    if (fav) {
      clickNative(fav);
      showToast("Pinned", "success");
    } else showToast("Pin control not found", "error");
  }

  function getBlockButton() {
    const profile = qs(SEL.profile) || document.getElementById("sniffies-infowindow");
    const roots = [profile, document.body].filter(Boolean);
    let best = null;
    let bestScore = 0;
    for (const root of roots) {
      const buttons = qsa('button, [role="button"], a', root);
      for (const b of buttons) {
        if (isOurUi(b) || !isVisible(b)) continue;
        const label = ((b.getAttribute("aria-label") || "") + " " + (b.textContent || ""))
          .toLowerCase()
          .replace(/\s+/g, " ")
          .trim();
        let score = 0;
        if (label === "block" || label === "block cruiser") score = 80;
        else if (/\bblock\b/.test(label) && !/report/.test(label)) score = 60;
        else if (/\bblock\b/.test(label)) score = 35;
        else continue;
        if (score > bestScore) {
          bestScore = score;
          best = b;
        }
      }
    }
    return bestScore >= 35 ? best : null;
  }

  function confirmBlockInDialog() {
    const nodes = qsa('button, [role="button"]');
    for (const el of nodes) {
      if (isOurUi(el) || !isVisible(el)) continue;
      const t = ((el.getAttribute("aria-label") || "") + " " + (el.textContent || ""))
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
      if (
        t === "block" ||
        t === "block cruiser" ||
        t === "yes, block" ||
        t.indexOf("block") === 0
      ) {
        if (
          el.closest(
            '[role="dialog"], mat-dialog-container, .modal, [class*="modal"], [class*="dialog"], [class*="sheet"]'
          ) ||
          t === "block" ||
          t === "yes, block"
        ) {
          clickNative(el);
          return true;
        }
      }
    }
    return false;
  }

  function cmdBlockProfile() {
    const btn = getBlockButton();
    if (!btn) {
      showToast("Block control not found", "error");
      return;
    }
    clickNative(btn);
    setTimeout(() => {
      if (!confirmBlockInDialog()) setTimeout(confirmBlockInDialog, 350);
    }, 280);
  }

  function runPhotoSendFromProfile(sendFn) {
    if (isChatThreadOpen()) {
      sendFn();
      return;
    }
    cmdStartChat();
    setTimeout(() => {
      if (isChatThreadOpen() || qsNative(SEL.chatInputPanel)) sendFn();
      else showToast("Open chat, then try again", "error");
    }, 700);
  }

  function cmdSendAllPicsFromProfile() {
    runPhotoSendFromProfile(cmdPics);
  }

  function cmdSendAlbumFromProfile() {
    runPhotoSendFromProfile(cmdAlbum);
  }

  // --- send photos / album (native gallery) ---
  function ensurePhotosModeStyle() {
    if (document.getElementById(PHOTOS_STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = PHOTOS_STYLE_ID;
    style.textContent = `
      body.sniffies-iphone-native-photos #${COMPOSER_ID} {
        display: none !important;
        pointer-events: none !important;
        visibility: hidden !important;
      }
      body.sniffies-iphone-native-photos #${BAR_ID} {
        opacity: 0.2 !important;
        pointer-events: none !important;
      }
      body.sniffies-iphone-native-photos #${SIDEBAR_ID} {
        display: none !important;
      }
      body.sniffies-iphone-native-photos [data-testid='chatInputPanel'],
      body.sniffies-iphone-native-photos #chat-input-panel,
      body.sniffies-iphone-native-photos app-chat-input {
        opacity: 1 !important;
        pointer-events: auto !important;
        position: relative !important;
        left: auto !important;
        right: auto !important;
        bottom: auto !important;
        top: auto !important;
        height: auto !important;
        width: auto !important;
        max-width: 100% !important;
        overflow: visible !important;
        transform: none !important;
        z-index: 1000025 !important;
      }
      body.sniffies-iphone-native-photos .saved-image-container,
      body.sniffies-iphone-native-photos [data-testid='unselectedPhoto'],
      body.sniffies-iphone-native-photos [data-testid='selectedImageId'],
      body.sniffies-iphone-native-photos [data-testid='photoGalleryContainer'],
      body.sniffies-iphone-native-photos [class*='saved-image'],
      body.sniffies-iphone-native-photos [class*='photo-gallery'],
      body.sniffies-iphone-native-photos [class*='photoGallery'],
      body.sniffies-iphone-native-photos [aria-label*='Select This Photo'] {
        pointer-events: auto !important;
        opacity: 1 !important;
        visibility: visible !important;
      }
    `;
    document.head.appendChild(style);
  }

  function getSavedPhotoContainers() {
    const sels = [
      '[data-testid="unselectedPhoto"]',
      '[data-testid="selectedImageId"]',
      '.saved-image-container[aria-label="Select This Photo"]',
      '.saved-image-container[aria-label*="Select This Photo"]',
      ".saved-image-container"
    ];
    const out = [];
    const seen = new Set();
    for (const sel of sels) {
      for (const el of qsa(sel)) {
        if (!el || isOurUi(el) || seen.has(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 8 || r.height < 8) continue;
        const img = qs(".hidden-img, img", el);
        const src = img ? img.getAttribute("src") || img.currentSrc || "" : "";
        // Prefer nodes with a real image, but allow testid tiles without nested img
        if (!src && !el.getAttribute("data-testid")) continue;
        if (src && src.indexOf("data:") === 0) continue;
        seen.add(el);
        out.push(el);
      }
    }
    return out;
  }

  function isNativePhotoGalleryOpen() {
    if (getSavedPhotoContainers().length) return true;
    if (qsNative('[data-testid="photoGalleryContainer"]')) return true;
    const nodes = qsa(
      "[class*='photo-gallery'], [class*='photoGallery'], [class*='saved-image'], [aria-label*='Select This Photo'], [aria-label*='photo gallery' i]"
    );
    for (const el of nodes) {
      if (isOurUi(el)) continue;
      if (isVisible(el)) return true;
    }
    return false;
  }

  function setNativePhotosMode(on) {
    ensurePhotosModeStyle();
    nativePhotosOpen = !!on;
    if (on) {
      document.body.classList.add("sniffies-iphone-native-photos");
      setComposerTakeover(false);
      hideComposer();
    } else {
      document.body.classList.remove("sniffies-iphone-native-photos");
    }
  }

  function collectSavedPhotoSrcs(limit) {
    limit = limit || SEND_PICS_COUNT;
    const srcs = [];
    const seen = {};
    for (const el of getSavedPhotoContainers()) {
      if (srcs.length >= limit) break;
      const img = qs(".hidden-img, img", el);
      const src = img ? img.getAttribute("src") || img.currentSrc || "" : "";
      if (!src || seen[src]) continue;
      seen[src] = true;
      srcs.push(src);
    }
    return srcs;
  }

  function findSavedPhotoBySrc(src) {
    if (!src) return null;
    const imgs = qsa(".hidden-img, .saved-image-container img, [data-testid='unselectedPhoto'] img, [data-testid='selectedImageId'] img");
    for (const img of imgs) {
      const s = img.getAttribute("src") || img.currentSrc || "";
      if (s === src) {
        return (
          img.closest("[data-testid='unselectedPhoto'], [data-testid='selectedImageId'], .saved-image-container") ||
          img.closest("button, [role='button'], [aria-label]") ||
          img
        );
      }
    }
    return null;
  }

  function openNativePhotoGallery(done, opts) {
    opts = opts || {};
    setNativePhotosMode(true);
    setTimeout(() => {
      const afterOpen = () => {
        if (opts.preferMediaTab) clickNativeMediaTab();
        setTimeout(() => done(isNativePhotoGalleryOpen()), opts.preferMediaTab ? 120 : 0);
      };
      if (isNativePhotoGalleryOpen()) {
        afterOpen();
        return;
      }
      const media = getNativeMediaButton();
      if (media) clickNative(media);
      waitUntil(() => isNativePhotoGalleryOpen(), ok => {
        if (!ok) {
          done(false);
          return;
        }
        afterOpen();
      }, 50);
    }, 80);
  }

  function clickNativeMediaTab() {
    const tabs = qsa('button[aria-label="Media"], button.tab-button, [role="tab"]');
    for (const t of tabs) {
      if (!t || isOurUi(t)) continue;
      const label = ((t.getAttribute("aria-label") || "") + " " + (t.textContent || ""))
        .replace(/\s+/g, " ")
        .trim();
      if (!/^media$/i.test(label) && !/\bmedia\b/i.test(label)) continue;
      if (!isVisible(t) && t.getBoundingClientRect().width < 4) continue;
      clickNative(t);
      return true;
    }
    // Fallback: "Manage Media" control
    const manage = qsa("button, a, [role='button']").find(el => {
      if (!el || isOurUi(el)) return false;
      const t = ((el.textContent || "") + " " + (el.getAttribute("aria-label") || "")).replace(/\s+/g, " ").trim();
      return /manage\s*media/i.test(t);
    });
    if (manage) {
      clickNative(manage);
      return true;
    }
    return false;
  }

  function clickNativePhotoSend() {
    const btn =
      qs("#chat-input-send-text-or-saved-photo") ||
      getNativeSendButton() ||
      qs('[data-testid="sendButton"]');
    if (!btn) {
      // Probe: drawer "Send" row when photos are selected
      const sendish = qsa("button, [role='button'], div.drawer-content").find(el => {
        if (isOurUi(el)) return false;
        const t = ((el.textContent || "") + " " + (el.getAttribute("aria-label") || "")).replace(/\s+/g, " ").trim();
        return /^send$/i.test(t) || /^submit$/i.test(t);
      });
      if (!sendish) return false;
      return clickNative(sendish);
    }
    const host = btn.closest("button, [role='button']") || btn;
    if (host.disabled || host.getAttribute("aria-disabled") === "true") return false;
    return clickNative(host);
  }

  function finishSendPics(sent) {
    sendingPics = false;
    setNativePhotosMode(false);
    setComposerTakeover(isChatThreadOpen());
    if (resolveViewState() === "CHAT" || isChatThreadOpen()) {
      try {
        renderComposer("CHAT");
      } catch (e) {}
    }
    if (sent > 0) showToast("Sent " + sent + " photo" + (sent === 1 ? "" : "s"), "success");
    else showToast("Couldn't send photos — open chat & try again", "error");
  }

  function selectUnselectedPhotos(limit) {
    limit = limit || SEND_PICS_COUNT;
    const tiles = qsa(
      '[data-testid="unselectedPhoto"], [aria-label="Select This Photo"], .saved-image-container[aria-label*="Select This Photo"]'
    ).filter(el => {
      if (!el || isOurUi(el)) return false;
      const r = el.getBoundingClientRect();
      return r.width > 8 && r.height > 8;
    });
    let n = 0;
    for (const el of tiles) {
      if (n >= limit) break;
      clickNative(el);
      n += 1;
    }
    return n;
  }

  /** Send saved chat photos into the open thread. Album mode selects all + prefers Media tab. */
  function sendSavedPhotosToChat(count, opts) {
    opts = opts || {};
    count = count || SEND_PICS_COUNT;
    if (sendingPics) {
      showToast("Already sending photos…", "error");
      return;
    }
    if (!isChatThreadOpen() && !qsNative(SEL.chatInputPanel)) {
      showToast("Open a chat first", "error");
      return;
    }

    sendingPics = true;
    showToast(opts.preferMediaTab ? "Sending album…" : "Sending photos…", "success");

    openNativePhotoGallery(opened => {
      if (!opened) {
        finishSendPics(0);
        return;
      }

      // Prefer batch select → one Send (current Sniffies multi-select UI)
      const selected = selectUnselectedPhotos(count);
      setTimeout(() => {
        const alreadySelected = qsa('[data-testid="selectedImageId"]').filter(el => {
          if (!el || isOurUi(el)) return false;
          const r = el.getBoundingClientRect();
          return r.width > 8 && r.height > 8;
        }).length;
        const n = selected || alreadySelected;
        if (n > 0 && clickNativePhotoSend()) {
          setTimeout(() => finishSendPics(n), 600);
          return;
        }

        // Fallback: send one-by-one (older gallery behavior)
        const srcs = collectSavedPhotoSrcs(count);
        if (!srcs.length) {
          finishSendPics(0);
          return;
        }

        const sendAt = (idx, sent) => {
          if (idx >= srcs.length) {
            finishSendPics(sent);
            return;
          }

          const pickAndSend = () => {
            let container = findSavedPhotoBySrc(srcs[idx]);
            if (!container) {
              openNativePhotoGallery(ok2 => {
                container = findSavedPhotoBySrc(srcs[idx]);
                if (!ok2 || !container) {
                  sendAt(idx + 1, sent);
                  return;
                }
                clickNative(container);
                waitUntil(
                  () => !!(qs("#chat-input-send-text-or-saved-photo") || getNativeSendButton()),
                  () => {
                    setTimeout(() => {
                      if (clickNativePhotoSend()) setTimeout(() => sendAt(idx + 1, sent + 1), 700);
                      else sendAt(idx + 1, sent);
                    }, 350);
                  },
                  30
                );
              }, opts);
              return;
            }
            clickNative(container);
            waitUntil(
              () => !!(qs("#chat-input-send-text-or-saved-photo") || getNativeSendButton()),
              () => {
                setTimeout(() => {
                  if (clickNativePhotoSend()) setTimeout(() => sendAt(idx + 1, sent + 1), 700);
                  else sendAt(idx + 1, sent);
                }, 350);
              },
              30
            );
          };

          if (idx === 0 && getSavedPhotoContainers().length) pickAndSend();
          else {
            openNativePhotoGallery(ok => {
              if (!ok) {
                finishSendPics(sent);
                return;
              }
              pickAndSend();
            }, opts);
          }
        };

        sendAt(0, 0);
      }, 350);
    }, opts);
  }

  const Actions = {
    openChats: cmdOpenChats,
    openChatList: openChatListPanel,
    closePanels: cmdClosePanels,
    goToMap: cmdGoToMap,
    pinned: cmdPinned,
    saved: cmdSaved,
    back: cmdBack,
    startChat: cmdStartChat,
    favorite: cmdFavoriteProfile,
    pin: cmdFavoriteProfile,
    block: cmdBlockProfile,
    showDetails: cmdShowProfileDetails,
    sendMessage: insertAndSendMessage,
    sendViaNative,
    sendPics: cmdPics,
    sendAlbum: cmdAlbum,
    sendPicsFromProfile: cmdSendAllPicsFromProfile,
    sendAlbumFromProfile: cmdSendAlbumFromProfile,
    sendSavedPhotos: sendSavedPhotosToChat,
    composerSend: cmdComposerSend,
    aiFill: cmdAiFill,
    navigate: onBarAction
  };


  // ============================================================
  // 7. AI module
  // ============================================================

  function aiHttp({ url, method, headers, body, timeoutMs }) {
    const gm = getGmXhr();
    if (gm) {
      return new Promise((resolve, reject) => {
        gm({
          method: method || "POST",
          url,
          headers: headers || {},
          data: body,
          timeout: timeoutMs || 45000,
          onload: res => {
            resolve({
              ok: res.status >= 200 && res.status < 300,
              status: res.status,
              text: () => Promise.resolve(res.responseText || ""),
              json: () => {
                try {
                  return Promise.resolve(JSON.parse(res.responseText || "{}"));
                } catch (e) {
                  return Promise.reject(e);
                }
              }
            });
          },
          onerror: () => reject(new Error("AI network error")),
          ontimeout: () => reject(new Error("AI request timed out"))
        });
      });
    }
    return Promise.reject(new Error("GM_xmlhttpRequest unavailable"));
  }

  function scrapeChatThread(limit) {
    limit = Math.max(4, Math.min(40, limit || 16));
    const roots = [
      qs(".chat-messages-panel"),
      qs("app-private-chat"),
      qs('[class*="private-chat"]'),
      qs('[class*="chat-thread"]'),
      qs('[data-testid="chatThread"]'),
      document.body
    ].filter(Boolean);

    const root = roots[0] || document.body;
    const candidates = qsa(
      [
        '[class*="sent_message"]',
        '[class*="received_message"]',
        '[class*="message-body"]',
        '[class*="chat-message"]',
        '[class*="ChatMessage"]',
        '[data-testid*="chatMessage"]',
        '[data-testid*="Message"]',
        ".message",
        "app-chat-message",
        "app-private-chat-message"
      ].join(", "),
      root
    );

    const msgs = [];
    const seen = new Set();
    for (const node of candidates) {
      if (isOurUi(node)) continue;
      if (node.closest && (node.closest("#" + COMPOSER_ID) || node.closest("#" + BAR_ID))) continue;
      // Prefer leaf-ish nodes
      const cls = String(node.className || "").toLowerCase();
      const text = (node.textContent || "").replace(/\s+/g, " ").trim();
      if (!text || text.length < 1 || text.length > 500) continue;
      if (/^(connected now|online now|last seen|typing)/i.test(text)) continue;
      // Skip containers that wrap many messages
      const childMsgCount = qsa(
        '[class*="sent_message"], [class*="received_message"], [class*="message-body"]',
        node
      ).length;
      if (childMsgCount > 1) continue;

      let role = "them";
      if (/sent|outgoing|mine|self|from-me|own/.test(cls)) role = "me";
      else if (/received|incoming|their|other|from-them/.test(cls)) role = "them";
      else {
        // Heuristic: right-aligned ≈ me
        try {
          const r = node.getBoundingClientRect();
          const pr = (node.parentElement && node.parentElement.getBoundingClientRect()) || {
            left: 0,
            width: window.innerWidth
          };
          const mid = pr.left + pr.width / 2;
          if (r.left > mid - 20) role = "me";
        } catch (e) {}
      }

      const key = role + "|" + text;
      if (seen.has(key)) continue;
      seen.add(key);
      msgs.push({ role, text });
    }

    // Fallback: previews / loose text lines
    if (msgs.length < 2) {
      const loose = qsa(
        '[data-testid="chatListMsgPreview"], [class*="chat-message"], [class*="message-body"]',
        root
      );
      for (const node of loose) {
        if (isOurUi(node)) continue;
        const t = (node.textContent || "").replace(/\s+/g, " ").trim();
        if (!t || t.length < 2 || t.length > 280) continue;
        const key = "them|" + t;
        if (seen.has(key)) continue;
        seen.add(key);
        msgs.push({ role: "them", text: t });
      }
    }

    return msgs.slice(-limit);
  }

  function getRecentChatTexts() {
    return scrapeChatThread(loadState().aiContextMsgs || 16).map(m => m.text);
  }

  function scrapeAiProfileContext() {
    if (!loadState().aiUseProfile) return "";
    try {
      const lite = typeof scrapeProfileDetailsLite === "function" ? scrapeProfileDetailsLite() : null;
      if (lite && lite.statsLine) return lite.statsLine;
      const host = findProfileHost && findProfileHost();
      if (!host) return "";
      const blob = (host.innerText || "").replace(/\s+/g, " ").trim();
      return blob.slice(0, 220);
    } catch (e) {
      return "";
    }
  }

  function localAiSuggestions(recent) {
    const last = (recent[recent.length - 1] || "").toLowerCase();
    const out = [];

    const add = (label, text) => {
      if (out.length >= 4) return;
      if (!out.some(s => s.text === text)) {
        out.push({ label, text });
      }
    };

    if (!last) {
      add("Hey", "Hey, what's up?");
      add("Wyd", "Wyd rn?");
      add("Into", "What are you into?");
      add("Pics", "Got any pics?");
      return out;
    }

    if (/pic|photo|face|body|snap/i.test(last)) {
      add("Sure", "Sure, sending now.");
      add("You first", "You first?");
      add("Trade", "Wanna trade?");
    }
    if (/where|locat|area|near|hotel|host|place/i.test(last)) {
      add("Nearby", "I'm nearby — you?");
      add("Host", "I can host.");
      add("Come thru", "Want to come through?");
    }
    if (/wyd|up to|doing|free|now|tonight/i.test(last)) {
      add("Free", "Free now, you?");
      add("Looking", "Looking for fun.");
      add("Chill", "Just chilling, bored.");
    }
    if (/into|like|down for|want/i.test(last)) {
      add("Vers", "Vers here, open-minded.");
      add("Top", "Top here.");
      add("Same", "Same — what are you looking for?");
    }

    add("Nice", "Nice.");
    add("Sounds good", "Sounds good.");
    add("Where", "Where you at?");
    return out.slice(0, 4);
  }

  function parseAiSuggestionPayload(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw
        .map(s =>
          typeof s === "string"
            ? { label: s.slice(0, 18), text: s }
            : { label: (s.label || String(s.text || "")).slice(0, 18), text: s.text || "" }
        )
        .filter(s => s.text);
    }
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      try {
        const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
        const jsonText = fence ? fence[1] : trimmed;
        const start = jsonText.indexOf("[");
        const end = jsonText.lastIndexOf("]");
        if (start >= 0 && end > start) {
          return parseAiSuggestionPayload(JSON.parse(jsonText.slice(start, end + 1)));
        }
        return parseAiSuggestionPayload(JSON.parse(jsonText));
      } catch (e) {
        const lines = trimmed
          .split(/\n+/)
          .map(l => l.replace(/^[-*\d.)\s]+/, "").replace(/^["']|["']$/g, "").trim())
          .filter(l => l.length > 1 && l.length < 280);
        return lines.slice(0, 4).map(t => ({ label: t.slice(0, 18), text: t }));
      }
    }
    if (raw.suggestions) return parseAiSuggestionPayload(raw.suggestions);
    if (raw.replies) return parseAiSuggestionPayload(raw.replies);
    if (raw.choices && raw.choices[0]) {
      const c = raw.choices[0];
      const content = (c.message && c.message.content) || c.text || "";
      return parseAiSuggestionPayload(content);
    }
    return [];
  }

  function resolveAiConfig(state) {
    const provider = AI_PROVIDERS[state.aiProvider] || AI_PROVIDERS.gemini;
    const baseUrl = (state.aiBaseUrl || provider.baseUrl || DEFAULTS.aiBaseUrl).replace(/\/+$/, "");
    const model = (state.aiModel && String(state.aiModel).trim()) || provider.model || DEFAULTS.aiModel;
    return { providerKey: state.aiProvider || "gemini", baseUrl, model, apiKey: (state.aiApiKey || "").trim() };
  }

  function aiSuggestSessionUrl() {
    return location.origin + location.pathname;
  }

  function persistAiSuggestionsToSession(list) {
    try {
      if (!list || !list.length) return;
      sessionStorage.setItem(
        AI_SUGGEST_SESSION_KEY,
        JSON.stringify({
          at: Date.now(),
          url: aiSuggestSessionUrl(),
          suggestions: list
        })
      );
    } catch (e) {}
  }

  function restoreAiSuggestionsFromSession() {
    try {
      const raw = sessionStorage.getItem(AI_SUGGEST_SESSION_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.suggestions) || !data.suggestions.length) return null;
      if (Date.now() - (data.at || 0) > AI_SUGGEST_TTL_MS) return null;
      if (data.url !== aiSuggestSessionUrl()) return null;
      return data.suggestions;
    } catch (e) {
      return null;
    }
  }

  async function fetchChatCompletionsSuggestions(state, thread, forceFresh) {
    const cfg = resolveAiConfig(state);
    if (!cfg.apiKey) throw new Error("Add an AI API key in Settings");
    if (!cfg.baseUrl) throw new Error("Set an AI base URL in Settings");

    const transcript = thread.length
      ? thread.map(m => `${m.role === "me" ? "Me" : "Them"}: ${m.text}`).join("\n")
      : "(no messages yet — suggest a short opener)";
    const profile = scrapeAiProfileContext();
    const voice = loadQuickMessages()
      .map(m => m.text)
      .filter(Boolean)
      .slice(0, 5)
      .join(" | ");

    const userPrompt = [
      "Conversation so far:",
      transcript,
      profile ? "\nTheir profile notes: " + profile : "",
      voice ? "\nMy usual phrasing (match loosely, don't copy): " + voice : "",
      forceFresh ? "\nGive different replies than a typical first suggestion set." : "",
      "\nReturn ONLY a JSON array of 3 short reply strings I can send next."
    ].join("\n");

    const url = cfg.baseUrl + "/chat/completions";
    const headers = {
      "Content-Type": "application/json",
      Authorization: "Bearer " + cfg.apiKey
    };
    if (cfg.providerKey === "openrouter" || cfg.providerKey === "openrouter_free") {
      headers["HTTP-Referer"] = "https://sniffies.com";
      headers["X-Title"] = "Sniffies Intent Bar";
    }

    const body = JSON.stringify({
      model: cfg.model,
      temperature: Math.max(0, Math.min(1.5, Number(state.aiTemperature) || 0.9)),
      messages: [
        { role: "system", content: state.aiPersona || DEFAULTS.aiPersona },
        { role: "user", content: userPrompt }
      ]
    });

    const retries = 2;
    let lastErr = null;
    for (let i = 0; i <= retries; i++) {
      try {
        const res = await aiHttp({
          url,
          method: "POST",
          headers,
          body
        });

        if (!res.ok) {
          let detail = "";
          try {
            const errBody = await res.json();
            detail = (errBody.error && errBody.error.message) || JSON.stringify(errBody).slice(0, 120);
          } catch (e) {
            try {
              detail = (await res.text()).slice(0, 120);
            } catch (e2) {}
          }
          throw new Error(detail || "AI HTTP " + res.status);
        }

        const data = await res.json();
        const list = parseAiSuggestionPayload(data).slice(0, 4);
        if (!list.length) throw new Error("AI returned no replies");
        return list;
      } catch (e) {
        lastErr = e;
        if (i < retries) await sleep(500 * Math.pow(2, i));
      }
    }
    throw lastErr || new Error("AI request failed");
  }

  async function refreshAiSuggestions(done, opts) {
    opts = opts || {};
    const state = loadState();
    if (!state.aiEnabled) {
      aiSuggestionsCache = [];
      if (done) done([]);
      return;
    }

    const thread = scrapeChatThread(state.aiContextMsgs || 16);
    const recent = thread.map(m => m.text);
    const local = localAiSuggestions(recent);
    const cfg = resolveAiConfig(state);

    // Prefer real chat-completions API when key is set
    if (cfg.apiKey && cfg.baseUrl) {
      aiLoading = true;
      try {
        const list = await fetchChatCompletionsSuggestions(state, thread, !!opts.forceFresh);
        aiSuggestionsCache = list;
        persistAiSuggestionsToSession(list);
        if (done) done(list);
        return;
      } catch (e) {
        console.warn("[Sniffies] AI API failed:", e);
        if (opts.showErrors) showToast(String(e.message || e).slice(0, 80), "error");
        // fall through to legacy / local
      } finally {
        aiLoading = false;
      }
    }

    // Legacy custom suggestions endpoint
    if (state.aiEndpoint) {
      aiLoading = true;
      try {
        const response = await aiHttp({
          url: state.aiEndpoint,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recentMessages: recent,
            thread,
            quickMessages: loadQuickMessages(),
            profile: scrapeAiProfileContext()
          })
        });
        const data = await response.json();
        const list = parseAiSuggestionPayload(data).slice(0, 4);
        aiSuggestionsCache = list.length ? list : local;
        if (list.length) persistAiSuggestionsToSession(aiSuggestionsCache);
      } catch (e) {
        aiSuggestionsCache = local;
        if (opts.showErrors) showToast("AI endpoint failed — using offline", "error");
      } finally {
        aiLoading = false;
        if (done) done(aiSuggestionsCache);
      }
      return;
    }

    aiSuggestionsCache = local;
    if (done) done(local);
  }

  const AI = {
    providers: AI_PROVIDERS,
    resolveConfig: resolveAiConfig,
    http: aiHttp,
    scrapeThread: scrapeChatThread,
    getRecentTexts: getRecentChatTexts,
    scrapeProfile: scrapeAiProfileContext,
    localSuggestions: localAiSuggestions,
    parsePayload: parseAiSuggestionPayload,
    fetchSuggestions: fetchChatCompletionsSuggestions,
    refresh: refreshAiSuggestions,
    fill: cmdAiFill,
    getSuggestionList: getAiSuggestionList,
    get cache() {
      return aiSuggestionsCache;
    },
    get loading() {
      return aiLoading;
    }
  };


  // ============================================================
  // 8. Probe module (Settings → DOM probe)
  // ============================================================
  const LOG_KEY = "sniffies-dom-probe-log-v2";
  const CFG_KEY = "sniffies-dom-probe-cfg-v2";
  const LATEST_KEY = "sniffies-dom-probe-latest-v2";
  const MAX_EVENTS = 60;
  const AUTO_PUSH_EVERY = 8;
  const DEDUPE_MS = 700;
  const PROBE_LOCAL_SINK_URL = "http://127.0.0.1:8765/probe";

  const PROBE_DEFAULT_CFG = {
    quiet: true,
    autoSnap: true,
    autoPush: true,
    autoDownload: true,
    chipSide: "left",
    cfgRev: 4
  };

  let probeCfg = loadProbeCfg();
  let probeLog = loadProbeLog();
  let recording = !!probeCfg.quiet;
  let expanded = false;
  let statusMsg = "";
  let lastTarget = null;
  let lastSig = "";
  let lastSigAt = 0;
  let eventsSincePush = 0;
  let lastUrl = location.href;
  let lastTitle = document.title;
  let pushInFlight = false;


  // ============================================================
  // STORAGE
  // ============================================================

  function loadProbeCfg() {
    let next;
    try {
      next = { ...PROBE_DEFAULT_CFG, ...(JSON.parse(localStorage.getItem(CFG_KEY) || "{}") || {}) };
    } catch (e) {
      next = { ...PROBE_DEFAULT_CFG };
    }
    // Always force local auto-push — ignore stale/manual webhook settings
    next.autoPush = true;
    next.autoDownload = next.autoDownload !== false;
    delete next.webhookUrl;
    next.cfgRev = PROBE_DEFAULT_CFG.cfgRev;
    try {
      localStorage.setItem(CFG_KEY, JSON.stringify(next));
    } catch (e) {}
    return next;
  }

  function saveProbeCfg() {
    try {
      localStorage.setItem(CFG_KEY, JSON.stringify(probeCfg));
    } catch (e) {}
  }

  function loadProbeLog() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
      return Array.isArray(parsed) ? parsed.slice(0, MAX_EVENTS) : [];
    } catch (e) {
      return [];
    }
  }

  function persistProbeLog() {
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(probeLog.slice(0, MAX_EVENTS)));
    } catch (e) {}
  }

  function setStatus(msg) {
    statusMsg = msg || "";
    renderChip();
    if (expanded) renderSheet();
  }

  // ============================================================
  // DOM HELPERS
  // ============================================================

  function cssEscape(value) {
    if (window.CSS && CSS.escape) return CSS.escape(value);
    return String(value).replace(/([ !"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, "\\$1");
  }

  function attr(el, name) {
    try {
      return el.getAttribute(name);
    } catch (e) {
      return null;
    }
  }

  function textSample(el) {
    try {
      return (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60);
    } catch (e) {
      return "";
    }
  }

  function isProbeUi(el) {
    if (!el || !el.closest) return false;
    return !!el.closest(
      `#${CHIP_ID}, #${SHEET_ID}, #${EXPORT_ID}, #${HIGHLIGHT_ID}, #sniffies-iphone-bar, #sniffies-iphone-composer, #sniffies-iphone-settings, #sniffies-iphone-toast, #sniffies-iphone-profile-details`
    );
  }

  function probeIsVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    try {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    } catch (e) {}
    return true;
  }

  function buildSelector(el) {
    if (!el || el.nodeType !== 1) return "";
    const testId = attr(el, "data-testid");
    if (testId) return `[data-testid="${testId}"]`;
    const id = attr(el, "id");
    if (id) return `#${cssEscape(id)}`;
    const name = attr(el, "name");
    if (name) return `${el.tagName.toLowerCase()}[name="${cssEscape(name)}"]`;
    const aria = attr(el, "aria-label");
    if (aria) return `${el.tagName.toLowerCase()}[aria-label="${cssEscape(aria)}"]`;
    const parts = [];
    let node = el;
    let depth = 0;
    while (node && node.nodeType === 1 && depth < 4 && node !== document.body) {
      let part = node.tagName.toLowerCase();
      const tid = attr(node, "data-testid");
      const nid = attr(node, "id");
      if (tid) {
        parts.unshift(`[data-testid="${tid}"]`);
        break;
      }
      if (nid) {
        parts.unshift(`#${cssEscape(nid)}`);
        break;
      }
      const parent = node.parentElement;
      if (parent) {
        const siblings = Array.prototype.filter.call(parent.children, c => c.tagName === node.tagName);
        if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      node = parent;
      depth += 1;
    }
    return parts.join(" > ");
  }

  function ancestry(el) {
    const out = [];
    let node = el;
    let i = 0;
    while (node && node.nodeType === 1 && i < 6) {
      out.push({
        tag: node.tagName.toLowerCase(),
        testId: attr(node, "data-testid"),
        id: attr(node, "id"),
        role: attr(node, "role"),
        ariaLabel: attr(node, "aria-label")
      });
      node = node.parentElement;
      i += 1;
    }
    return out;
  }

  function describe(el) {
    if (!el || el.nodeType !== 1) return null;
    const rect = el.getBoundingClientRect();
    const classes =
      typeof el.className === "string" ? el.className : (el.className && el.className.baseVal) || "";
    return {
      tag: el.tagName.toLowerCase(),
      id: attr(el, "id"),
      testId: attr(el, "data-testid"),
      name: attr(el, "name"),
      type: attr(el, "type"),
      role: attr(el, "role"),
      ariaLabel: attr(el, "aria-label"),
      text: textSample(el),
      className: String(classes).slice(0, 100),
      visible: probeIsVisible(el),
      disabled: !!(el.disabled || attr(el, "aria-disabled") === "true"),
      rect: {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        w: Math.round(rect.width),
        h: Math.round(rect.height)
      },
      selector: buildSelector(el),
      path: ancestry(el)
    };
  }

  function clickableAncestor(el) {
    let node = el;
    while (node && node !== document.body) {
      if (
        node.matches &&
        node.matches(
          "button, a, [role='button'], [role='tab'], input, textarea, select, [data-testid], [onclick]"
        )
      ) {
        return node;
      }
      node = node.parentElement;
    }
    return el;
  }

  function highlight(el) {
    document.getElementById(HIGHLIGHT_ID)?.remove();
    if (!el || probeCfg.quiet) return; // quiet: no flash overlay
    const r = el.getBoundingClientRect();
    const box = document.createElement("div");
    box.id = HIGHLIGHT_ID;
    Object.assign(box.style, {
      position: "fixed",
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
      border: "2px solid #5b9dff",
      background: "rgba(91,157,255,0.15)",
      zIndex: "2147483646",
      pointerEvents: "none",
      borderRadius: "6px"
    });
    document.body.appendChild(box);
    setTimeout(() => {
      try {
        box.remove();
      } catch (e) {}
    }, 500);
  }

  // ============================================================
  // RECORDING
  // ============================================================

  function eventSig(kind, clickable) {
    const c = clickable || {};
    return [kind, location.pathname, c.testId || "", c.id || "", c.ariaLabel || "", c.selector || ""].join("|");
  }

  function pushEntry(entry) {
    const sig = eventSig(entry.kind, entry.clickable || entry.target);
    const now = Date.now();
    if (sig === lastSig && now - lastSigAt < DEDUPE_MS) return null;
    lastSig = sig;
    lastSigAt = now;

    probeLog.unshift(entry);
    if (probeLog.length > MAX_EVENTS) probeLog.length = MAX_EVENTS;
    persistProbeLog();
    eventsSincePush += 1;
    if (entry.clickable || entry.target) lastTarget = entry.clickable || entry.target;
    renderChip();
    if (expanded) renderSheet();

    if (probeCfg.autoPush && eventsSincePush >= AUTO_PUSH_EVERY) {
      eventsSincePush = 0;
      pushProbeSink(false);
    }
    return entry;
  }

  function recordTap(el, mode) {
    if (!el || isProbeUi(el)) return;
    const clickable = describe(clickableAncestor(el));
    const target = describe(el);
    highlight(clickableAncestor(el));
    pushEntry({
      t: new Date().toISOString(),
      kind: "tap",
      mode: mode || (probeCfg.quiet ? "passive" : "armed"),
      url: location.href,
      title: document.title,
      target,
      clickable
    });
  }

  function snapshotKnownControls() {
    const takeoverWasOn = document.body.classList.contains("sniffies-iphone-composer-takeover");
    if (takeoverWasOn) document.body.classList.remove("sniffies-iphone-composer-takeover");

    const queries = [
      { key: "chatInputPanel", sel: "[data-testid='chatInputPanel'], #chat-input-panel, app-chat-input-private-chat, app-chat-input" },
      { key: "chatTextArea", sel: "[data-testid='chatTextArea'], textarea[name='chatTextArea']" },
      {
        key: "sendButton",
        sel: "[data-testid='sendButton'], [data-testid='sendButtonIcon'], button[aria-label='Submit']"
      },
      { key: "addMedia", sel: "button[aria-label='Photos'], button[aria-label='Media'], [data-testid='addMediaButton']" },
      {
        key: "photoGallery",
        sel: "[data-testid='photoGalleryContainer'], [data-testid='selectedImageId'], [data-testid='unselectedPhoto']"
      },
      { key: "chatButtonIcon", sel: "[data-testid='chatButtonIcon']" },
      { key: "openProfileChat", sel: "[data-testid='openProfileChat'], [data-testid='chatDefaultMsgIcon']" },
      { key: "chatListTab", sel: "[data-testid^='chatListTab-']" },
      { key: "selectPinMode", sel: "[data-testid='selectChatListControlBtn']" },
      { key: "profile", sel: "app-profile, #sniffies-infowindow" },
      { key: "map", sel: "[data-testid='mainMap'], [data-testid='mapFrameRoot']" }
    ];

    const found = {};
    for (const q of queries) {
      found[q.key] = Array.prototype.slice
        .call(document.querySelectorAll(q.sel))
        .filter(n => !isProbeUi(n))
        .slice(0, 8)
        .map(describe)
        .filter(Boolean);
    }

    if (takeoverWasOn) document.body.classList.add("sniffies-iphone-composer-takeover");

    return pushEntry({
      t: new Date().toISOString(),
      kind: "snapshot",
      url: location.href,
      title: document.title,
      takeoverLiftedForSnapshot: takeoverWasOn,
      found,
      ourUiPresent: {
        intentBar: !!document.getElementById("sniffies-iphone-bar"),
        composer: !!document.getElementById("sniffies-iphone-composer"),
        takeoverClass: document.body.classList.contains("sniffies-iphone-composer-takeover")
      }
    });
  }

  function maybeAutoSnap() {
    if (!probeCfg.autoSnap || !recording) return;
    if (location.href === lastUrl && document.title === lastTitle) return;
    lastUrl = location.href;
    lastTitle = document.title;
    setTimeout(() => snapshotKnownControls(), 350);
  }

  // ============================================================
  // EXPORT / LOCAL SINK
  // ============================================================

  function exportPayload() {
    return {
      probeVersion: VERSION,
      exportedAt: new Date().toISOString(),
      url: location.href,
      title: document.title,
      userAgent: navigator.userAgent,
      dropIntoProjectPath: "SniffiesMenuBar/probes/",
      cfg: {
        quiet: probeCfg.quiet,
        autoSnap: probeCfg.autoSnap,
        autoPush: true,
        autoDownload: !!probeCfg.autoDownload,
        localSink: PROBE_LOCAL_SINK_URL
      },
      events: probeLog
    };
  }

  function exportFileName() {
    return `sniffies-dom-probe-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  }

  function exportJsonText() {
    const payload = exportPayload();
    try {
      localStorage.setItem(LATEST_KEY, JSON.stringify(payload));
    } catch (e) {}
    return JSON.stringify(payload, null, 2);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch (err) {
        return false;
      }
    }
  }

  function downloadJson() {
    const text = exportJsonText();
    const name = exportFileName();
    if (downloadJsonFile(name, text)) {
      setStatus(`Saved ${name}`);
      return true;
    }
    showExportSheet(text, name);
    return false;
  }

  async function shareJson() {
    const text = exportJsonText();
    const name = exportFileName();
    try {
      const file = new File([text], name, { type: "application/json" });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        setStatus("Shared");
        return true;
      }
      if (navigator.share) {
        await navigator.share({ title: name, text: text.slice(0, 50000) });
        setStatus("Shared text");
        return true;
      }
    } catch (e) {
      if (e && e.name === "AbortError") return false;
    }
    showExportSheet(text, name);
    return false;
  }


  async function pushProbeSink(manual) {
    if (pushInFlight) return false;
    pushInFlight = true;
    if (manual) setStatus("Saving…");
    try {
      const payload = exportPayload();
      const localRes = await httpPostJson(PROBE_LOCAL_SINK_URL, payload);
      const localOk = localRes && localRes.ok;

      let downloaded = false;
      if (probeCfg.autoDownload || manual || !localOk) {
        downloaded = downloadJson();
      }

      eventsSincePush = 0;
      const bits = [];
      if (localOk) bits.push("folder ✓");
      else bits.push("folder ✗ (start receiver)");
      if (downloaded) bits.push("download ✓");
      setStatus(bits.join(" · "));
      return localOk || downloaded;
    } catch (e) {
      eventsSincePush = 0;
      downloadJson();
      setStatus("Push failed — downloaded JSON");
      return false;
    } finally {
      pushInFlight = false;
    }
  }

  function showExportSheet(text, name) {
    document.getElementById(EXPORT_ID)?.remove();
    const sheet = document.createElement("div");
    sheet.id = EXPORT_ID;
    Object.assign(sheet.style, {
      position: "fixed",
      inset: "0",
      zIndex: "2147483647",
      background: "rgba(0,0,0,0.7)",
      display: "flex",
      alignItems: "flex-end",
      justifyContent: "center",
      padding: "12px",
      paddingBottom: "calc(12px + env(safe-area-inset-bottom, 0px))",
      boxSizing: "border-box"
    });
    const card = document.createElement("div");
    Object.assign(card.style, {
      width: "100%",
      maxWidth: "520px",
      maxHeight: "80vh",
      background: THEME.bgSolid,
      color: "#f2f4f8",
      borderRadius: "16px",
      border: "1px solid rgba(255,255,255,0.12)",
      padding: "14px",
      display: "flex",
      flexDirection: "column",
      gap: "8px",
      fontFamily: "-apple-system, system-ui, sans-serif",
      boxSizing: "border-box"
    });
    card.innerHTML = `<div style="font-weight:650">${probeEscapeHtml(name)}</div>
      <div style="color:#9aa3b2;font-size:12px;line-height:1.35">AirDrop / Save into <code>SniffiesMenuBar/probes/</code> so Cursor can read it.</div>`;
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.readOnly = true;
    Object.assign(ta.style, {
      width: "100%",
      minHeight: "40vh",
      flex: "1",
      background: "rgba(255,255,255,0.04)",
      color: "#c9d1d9",
      border: "1px solid rgba(255,255,255,0.1)",
      borderRadius: "10px",
      padding: "10px",
      fontSize: "11px",
      fontFamily: "ui-monospace, Menlo, monospace",
      boxSizing: "border-box"
    });
    const row = document.createElement("div");
    Object.assign(row.style, { display: "flex", gap: "8px", flexWrap: "wrap" });
    const mk = (label, bg, fn) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      Object.assign(b.style, {
        flex: "1",
        minWidth: "90px",
        border: "0",
        borderRadius: "999px",
        padding: "10px 12px",
        background: bg,
        color: "#fff",
        fontWeight: "600",
        fontSize: "12px"
      });
      b.onclick = fn;
      return b;
    };
    row.appendChild(
      mk("Select All", "#3a4454", () => {
        ta.focus();
        ta.select();
      })
    );
    row.appendChild(
      mk("Copy", "#2f6fed", async () => {
        setStatus((await copyText(ta.value)) ? "Copied" : "Copy failed");
      })
    );
    row.appendChild(mk("Close", "#3a4454", () => sheet.remove()));
    card.appendChild(ta);
    card.appendChild(row);
    sheet.appendChild(card);
    sheet.onclick = e => {
      if (e.target === sheet) sheet.remove();
    };
    document.body.appendChild(sheet);
  }

  // ============================================================
  // UI — tiny chip + optional sheet
  // ============================================================

  function probeEscapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function btnCss(bg) {
    return `border:0;background:${bg};color:#fff;border-radius:999px;padding:8px 12px;font-size:12px;font-weight:600;cursor:pointer;-webkit-tap-highlight-color:transparent`;
  }

  function ensureChip() {
    let chip = document.getElementById(CHIP_ID);
    if (chip) return chip;
    chip = document.createElement("button");
    chip.id = CHIP_ID;
    chip.type = "button";
    Object.assign(chip.style, {
      position: "fixed",
      top: "calc(10px + env(safe-area-inset-top, 0px))",
      left: probeCfg.chipSide === "right" ? "auto" : "8px",
      right: probeCfg.chipSide === "right" ? "8px" : "auto",
      zIndex: "2147483647",
      border: "1px solid rgba(255,255,255,0.14)",
      background: "rgba(10,14,20,0.88)",
      color: "#f2f4f8",
      borderRadius: "999px",
      padding: "8px 12px",
      fontSize: "12px",
      fontWeight: "650",
      fontFamily: "-apple-system, system-ui, sans-serif",
      boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
      backdropFilter: "blur(12px)",
      webkitBackdropFilter: "blur(12px)",
      cursor: "pointer",
      touchAction: "manipulation"
    });
    chip.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      expanded = !expanded;
      if (expanded) ensureSheet();
      else document.getElementById(SHEET_ID)?.remove();
      renderChip();
      if (expanded) renderSheet();
    });
    document.body.appendChild(chip);
    return chip;
  }

  function renderChip() {
    const chip = ensureChip();
    const n = probeLog.length;
    const dot = recording ? "●" : "○";
    const color = recording ? "#3dd68c" : "#9aa3b2";
    chip.innerHTML = `<span style="color:${color}">${dot}</span> Probe ${n}${statusMsg ? " · " + probeEscapeHtml(statusMsg.slice(0, 18)) : ""}`;
  }

  function ensureSheet() {
    let sheet = document.getElementById(SHEET_ID);
    if (sheet) return sheet;
    sheet = document.createElement("div");
    sheet.id = SHEET_ID;
    Object.assign(sheet.style, {
      position: "fixed",
      top: "calc(48px + env(safe-area-inset-top, 0px))",
      left: "8px",
      width: "min(92vw, 320px)",
      zIndex: "2147483647",
      background: "rgba(8,12,18,0.96)",
      color: "#f2f4f8",
      border: "1px solid rgba(255,255,255,0.12)",
      borderRadius: "14px",
      padding: "10px",
      fontFamily: "-apple-system, system-ui, sans-serif",
      fontSize: "12px",
      boxShadow: "0 12px 36px rgba(0,0,0,0.45)",
      boxSizing: "border-box"
    });
    sheet.addEventListener("click", async e => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const act = btn.getAttribute("data-act");
      if (act === "toggle-rec") {
        recording = !recording;
        probeCfg.quiet = recording;
        saveProbeCfg();
        setStatus(recording ? "Recording" : "Paused");
      } else if (act === "snap") {
        snapshotKnownControls();
        setStatus("Snapshot");
      } else if (act === "share") {
        await shareJson();
      } else if (act === "download") {
        downloadJson();
      } else if (act === "push") {
        await pushProbeSink(true);
      } else if (act === "clear") {
        probeLog = [];
        persistProbeLog();
        lastTarget = null;
        eventsSincePush = 0;
        setStatus("Cleared");
      } else if (act === "close") {
        expanded = false;
        sheet.remove();
        renderChip();
      }
    });
    document.body.appendChild(sheet);
    return sheet;
  }

  function renderSheet() {
    const sheet = ensureSheet();
    const latest = probeLog[0];
    const summary = latest
      ? latest.kind === "snapshot"
        ? `snap · ${Object.keys(latest.found || {})
            .map(k => `${k}:${(latest.found[k] || []).length}`)
            .filter(s => !s.endsWith(":0"))
            .slice(0, 4)
            .join(" ")}`
        : `tap · ${((latest.clickable || {}).testId || (latest.clickable || {}).ariaLabel || (latest.clickable || {}).selector || "").slice(0, 42)}`
      : "No events yet — use the app normally";

    sheet.innerHTML = `
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:8px">
        <strong style="flex:1">Probe ${VERSION}</strong>
        <button data-act="close" type="button" style="${btnCss("#3a4454")}">Close</button>
      </div>
      <div style="color:#9aa3b2;margin-bottom:8px;line-height:1.35">
        Auto-saves every ~${AUTO_PUSH_EVERY} events to your Mac probes folder
        (<code style="color:#c8d0dc">local-receiver</code>). No webhook URL needed.
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">
        <button data-act="toggle-rec" type="button" style="${btnCss(recording ? "#1f6a45" : "#3a4454")}">${recording ? "● Recording" : "○ Paused"}</button>
        <button data-act="snap" type="button" style="${btnCss("#3a4454")}">Snapshot</button>
        <button data-act="share" type="button" style="${btnCss("#2f6fed")}">Share</button>
        <button data-act="download" type="button" style="${btnCss("#3a4454")}">Download</button>
        <button data-act="push" type="button" style="${btnCss("#2f6fed")}">Push now</button>
        <button data-act="clear" type="button" style="${btnCss("#3a4454")}">Clear</button>
      </div>
      <div style="margin-bottom:6px;color:#6b7380">${probeLog.length} events</div>
      <div style="padding:8px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);margin-bottom:8px;word-break:break-word">${probeEscapeHtml(summary)}</div>
      ${statusMsg ? `<div style="color:#3dd68c;margin-bottom:8px">${probeEscapeHtml(statusMsg)}</div>` : ""}
      <div style="color:#6b7380;font-size:11px;line-height:1.4">
        Keep receiver running: <code style="color:#c8d0dc">SniffiesMenuBar/probes/start-receiver.sh</code>
      </div>
    `;
  }



  // ============================================================
  // LISTENERS (start/stop — gated by Settings → DOM probe)
  // ============================================================

  let probeStarted = false;
  let probeSnapTimer = null;
  let probePopHandler = null;

  function onProbePointerDown(e) {
    if (!recording) return;
    const t = e.target;
    if (!t || isProbeUi(t)) return;

    if (!probeCfg.quiet) {
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
      recordTap(t, "armed");
      recording = false;
      setStatus("Captured — paused");
      return;
    }
    recordTap(t, "passive");
  }

  function stopDomProbe() {
    if (!probeStarted) return;
    probeStarted = false;
    document.removeEventListener("pointerdown", onProbePointerDown, true);
    if (probeSnapTimer) {
      clearInterval(probeSnapTimer);
      probeSnapTimer = null;
    }
    if (probePopHandler) {
      window.removeEventListener("popstate", probePopHandler);
      probePopHandler = null;
    }
    document.getElementById(CHIP_ID)?.remove();
    document.getElementById(SHEET_ID)?.remove();
    document.getElementById(EXPORT_ID)?.remove();
    document.getElementById(HIGHLIGHT_ID)?.remove();
    expanded = false;
    try {
      delete window.__sniffiesDomProbeApi;
    } catch (e) {}
  }

  function startDomProbe() {
    if (probeStarted) {
      renderChip();
      return;
    }
    probeStarted = true;
    recording = !!probeCfg.quiet;
    document.addEventListener("pointerdown", onProbePointerDown, true);
    probeSnapTimer = setInterval(maybeAutoSnap, 1000);
    probePopHandler = () => setTimeout(maybeAutoSnap, 200);
    window.addEventListener("popstate", probePopHandler);
    setTimeout(() => {
      if (probeStarted && recording && probeCfg.autoSnap && probeLog.length === 0) {
        snapshotKnownControls();
      }
    }, 1200);
    ensureChip();
    renderChip();
    window.__sniffiesDomProbeApi = {
      version: VERSION,
      exportPayload,
      snapshot: snapshotKnownControls,
      pushWebhook: () => pushProbeSink(true),
      share: shareJson,
      getLog: () => probeLog.slice(),
      localSink: PROBE_LOCAL_SINK_URL,
      stop: stopDomProbe
    };
    console.log(`[Sniffies] DOM Probe (built-in) → ${PROBE_LOCAL_SINK_URL}`);
  }

  function syncDomProbe() {
    const on = !!(loadState().probeEnabled);
    if (on) startDomProbe();
    else stopDomProbe();
  }


  const Probe = {
    sync: syncDomProbe,
    start: startDomProbe,
    stop: stopDomProbe,
    snapshot: snapshotKnownControls,
    exportPayload,
    pushSink: pushProbeSink,
    localSinkUrl: PROBE_LOCAL_SINK_URL
  };



  // ============================================================
  // 9. Observer / view lifecycle
  // ============================================================

  const Observer = {
    lastState: null,
    lastChat: null,
    scheduled: false,
    renderLockUntil: 0,
    _intervalId: null,
    _mutationObs: null,

    reconcile() {
      this.scheduled = false;
      clearRectCache();
      try {
        if (Date.now() < this.renderLockUntil) return;
        if (isActivelySending || nativePhotosOpen) return;

        const state = resolveViewState();
        const chat = isChatThreadOpen();
        const changed =
          state !== this.lastState ||
          chat !== this.lastChat ||
          !document.getElementById(BAR_ID);

        if (changed) {
          // Restore AI suggestions when entering a chat thread (same URL, ~30s TTL)
          if (state === "CHAT" && this.lastState !== "CHAT" && !aiSuggestionsCache.length) {
            const restored = restoreAiSuggestionsFromSession();
            if (restored && restored.length) aiSuggestionsCache = restored;
          }
          UI.BottomNav.render(state);
          this.lastState = state;
          this.lastChat = chat;
        } else if (state === "CHAT") {
          const comp = document.getElementById(COMPOSER_ID);
          if (!comp || comp.style.display === "none") UI.Composer.render("CHAT");
          else if (!isActivelySending) setComposerTakeover(true);
        } else {
          hideComposer();
        }
        if (state === "PROFILE") positionSidebar();
      } catch (e) {
        Log.error("tick error:", e);
      }
    },

    schedule() {
      if (this.scheduled) return;
      this.scheduled = true;
      setTimeout(() => this.reconcile(), 250);
    },

    lockBriefly(ms) {
      this.renderLockUntil = Date.now() + (ms || 600);
    },

    start() {
      document.addEventListener(
        "pointerdown",
        e => {
          if (isOurUi(e.target)) this.lockBriefly(600);
        },
        true
      );

      // Cross-tab settings: invalidate in-memory cache when another tab writes state
      window.addEventListener("storage", e => {
        if (e.key === STORAGE_KEY || e.key === CFG_KEY) {
          invalidateStateCache();
          this.schedule();
        }
      });

      // MutationObserver for SPA DOM changes; slow interval as Safari safety net
      try {
        const scheduleThrottled = throttle(() => this.schedule(), 200);
        this._mutationObs = new MutationObserver(() => scheduleThrottled());
        this._mutationObs.observe(document.documentElement || document.body, {
          childList: true,
          subtree: true
        });
      } catch (e) {
        Log.warn("MutationObserver unavailable", e);
      }
      this._intervalId = setInterval(() => this.schedule(), 3000);
      const hookHistory = method => {
        const orig = history[method];
        if (typeof orig !== "function") return;
        history[method] = function () {
          const ret = orig.apply(this, arguments);
          try {
            Observer.schedule();
          } catch (e) {}
          return ret;
        };
      };
      hookHistory("pushState");
      hookHistory("replaceState");
      window.addEventListener("popstate", () => this.schedule());
      window.addEventListener("resize", () => this.schedule());
      if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", () => this.schedule());
      }

      document.addEventListener("keydown", e => {
        if (e.key === "Escape") closeModals();
      });

      this.reconcile();
      setTimeout(() => this.reconcile(), 800);
    }
  };

  // ============================================================
  // 10. init() bootstrap
  // ============================================================

  function init() {
    const restored = restoreAiSuggestionsFromSession();
    if (restored && restored.length) aiSuggestionsCache = restored;

    Observer.start();

    window.__sniffiesIntentBarIPhoneApi = {
      resolveViewState,
      renderBar,
      renderComposer,
      refreshAiSuggestions,
      getChatTextArea: getNativeChatTextArea,
      getSendButton: getNativeSendButton,
      insertAndSendMessage,
      findChatListHost,
      SEL,
      getDebugState() {
        const st = Object.assign({}, loadState());
        st.aiApiKey = st.aiApiKey ? "[redacted]" : "";
        return st;
      },
      Actions,
      UI,
      Probe,
      Observer,
      DOMScanner,
      version: VERSION
    };
    // Alias for harness scripts that expect the desktop API name
    window.__sniffiesIntentBarApi = window.__sniffiesIntentBarIPhoneApi;

    Probe.sync();
    Log.info(`Intent Bar ${VERSION} — modular nav + quick bar`);
  }

  // Back-compat alias
  const boot = init;

  if (document.body) {
    init();
  } else {
    document.addEventListener("DOMContentLoaded", init);
  }
})();
