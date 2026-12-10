import fs from "node:fs";
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

// Rules from docs/architecture.md: §5.1 dependency direction, D3 state rules,
// D5 one door to the backend, D8 semantic colours. The new layers get them as
// errors; legacy folders get everything as warnings until they're migrated (D7).

const LEGACY = [
  "src/components/**",
  "src/lib/**",
  "src/hooks/**",
  "src/contexts/**",
  "src/services/**",
  "src/stores/**",
  "src/types/**",
  "src/App.tsx",
  "src/main.tsx",
];

// Tailwind palette colours (incl. bg-white/5) and raw hex: use semantic theme tokens.
const PALETTE =
  "\\b(?:bg|text|border|ring|outline|fill|stroke|from|via|to|divide|placeholder|shadow|decoration|accent|caret)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d{2,3})\\b";
const PALETTE_MESSAGE =
  "Use a semantic theme token (bg-card, text-muted-foreground, …), not a palette colour.";
const rawColours = [
  { selector: `Literal[value=/${PALETTE}/]`, message: PALETTE_MESSAGE },
  { selector: `TemplateElement[value.raw=/${PALETTE}/]`, message: PALETTE_MESSAGE },
  {
    selector: "Literal[value=/^#[0-9a-fA-F]{3,8}$/]",
    message: "Hex colours belong in src/shared/theme.",
  },
];
// Cross-component signalling goes through store actions, not window events (D3).
const noWindowEvents = {
  selector: "NewExpression[callee.name='CustomEvent']",
  message: "Use a store action instead of a window CustomEvent.",
};

// Only src/platform talks to Tauri directly (D5), and only it touches localStorage (D3).
const TAURI_PATHS = [
  {
    name: "@tauri-apps/api/core",
    importNames: ["invoke"],
    message: "Call the backend through src/platform/ipc.",
  },
  {
    name: "@tauri-apps/api/event",
    message: "Subscribe to backend events through src/platform/events.",
  },
];

const restrictImports = (patterns, paths = TAURI_PATHS) => ({
  "no-restricted-imports": ["error", { paths, patterns }],
});
const layer = (group, message) => ({ group, message });

const features = fs.existsSync("src/features")
  ? fs
      .readdirSync("src/features", { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
  : [];

const NEW_LAYERS = [
  "src/app/**",
  "src/views/**",
  "src/features/**",
  "src/shared/**",
  "src/platform/**",
];

/** Every rule in `configs`, downgraded to "warn" (rules that are off stay off). */
function asWarnings(configs) {
  const rules = Object.assign({}, ...configs.map((c) => c.rules ?? {}));
  const isOff = (v) => v === "off" || v === 0;
  return Object.fromEntries(
    Object.entries(rules).map(([name, v]) => {
      const level = Array.isArray(v) ? v[0] : v;
      if (isOff(level)) return [name, v];
      return [name, Array.isArray(v) ? ["warn", ...v.slice(1)] : "warn"];
    }),
  );
}

const baseConfigs = [
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
];
const projectRules = {
  rules: {
    "no-restricted-syntax": ["error", ...rawColours, noWindowEvents],
    // `const { id, ...rest } = x` is how we drop a field.
    "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }],
  },
};

export default defineConfig(
  {
    ignores: ["dist/**", "src-tauri/**", "node_modules/**", "docs/**", "fixtures/**", "scripts/**"],
  },
  ...baseConfigs,
  { files: ["src/**/*.{ts,tsx}"], ...projectRules },
  {
    files: NEW_LAYERS,
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "localStorage", message: "Persist through src/platform/storage." },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "window",
          property: "localStorage",
          message: "Persist through src/platform/storage.",
        },
      ],
    },
  },
  {
    files: ["src/app/**"],
    rules: restrictImports([layer(["@/features/*/**"], "Import a feature through its index.")]),
  },
  {
    files: ["src/views/**"],
    rules: restrictImports([
      layer(["@/app", "@/app/**"], "Views can't import the app layer."),
      layer(["@/features/*/**"], "Import a feature through its index."),
    ]),
  },
  ...features.map((name) => ({
    files: [`src/features/${name}/**`],
    rules: restrictImports([
      layer(
        ["@/app", "@/app/**", "@/views", "@/views/**"],
        "Features can't import views or the app layer.",
      ),
      layer(
        ["@/features/*", "@/features/*/**", `!@/features/${name}`, `!@/features/${name}/**`],
        "Features don't import each other; the view wires them (D2).",
      ),
    ]),
  })),
  {
    files: ["src/shared/**"],
    rules: restrictImports([
      layer(
        ["@/app", "@/app/**", "@/views", "@/views/**", "@/features", "@/features/**"],
        "shared/ can't depend on app code.",
      ),
    ]),
  },
  {
    files: ["src/platform/**"],
    rules: restrictImports(
      [
        layer(
          [
            "@/app",
            "@/app/**",
            "@/views",
            "@/views/**",
            "@/features",
            "@/features/**",
            "@/shared",
            "@/shared/**",
          ],
          "platform/ only wraps Tauri.",
        ),
      ],
      [],
    ),
  },
  { files: LEGACY, rules: asWarnings([...baseConfigs, projectRules]) },
);
