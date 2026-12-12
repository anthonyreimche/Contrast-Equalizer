// Contrast Equalizer in the interface's language (Safelight 3.2.11, #326).
// Its text is keyed by the English: the panel reads it through api.i18n, and
// what it registers (the panel's title) Safelight translates under the same
// keys. The manifest declares exactly the locale files it ships; every locale
// file translates every key the extension shows, on every tab and curve, with
// the same placeholders and nothing unused; and the panel shows the language
// in use while History keeps its English step names.
const fs = require("fs");
const path = require("path");
const I = require(path.join(__dirname, ".build", "index.js"));
const E = require(path.join(__dirname, ".build", "Equalizer.js"));
const i18nStub = require("./i18n-stub.cjs");

const ROOT = path.join(__dirname, "..");
const LOCALES = path.join(ROOT, "locales");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "safelight.json"), "utf8"));
const locale = (code) => JSON.parse(fs.readFileSync(path.join(LOCALES, `${code}.json`), "utf8"));
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

let fails = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) fails++;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const Slider = () => null;
const BandCurveEditor = () => null;
const Select = () => null;
const SegmentedControl = () => null;
const Stack = () => null;

/** The API with the panel's tab and picked curve set, in `messages`' language. */
function rig({ tab = "luma", curve = "L", messages = {}, asked = new Set() } = {}) {
  const commits = [];
  const panels = [];
  const develop = Object.assign((select) => select(develop.getState()), {
    getState: () => ({ photoId: "p1", params: { masks: [] }, paramBag: {}, setDynParams: () => undefined, updateMaskBag: () => undefined }),
    subscribe: () => () => undefined,
  });
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: (init) => [init === "L" ? curve : typeof init === "function" ? init() : init, () => undefined],
    useRef: (current) => ({ current }),
    useEffect: () => undefined,
  };
  const api = {
    version: 1,
    extensionId: "contrast-equalizer",
    react,
    i18n: i18nStub(messages, asked),
    registerProcessingStage: () => undefined,
    unregisterProcessingStage: () => undefined,
    registerPanel: (c) => void panels.push(c),
    settings: { get: (key, fallback) => (key === "channel" ? tab : fallback), set: () => undefined },
    components: { Slider, BandCurveEditor },
    ui: { SegmentedControl, Select, Stack, useResolvedTokens: () => ({}), tokens: {} },
    stores: { useDevelopStore: develop, useSettings: (select) => select({ colourInControls: true }) },
    accessibility: { useKeyboardCanvasEditing: () => false },
    develop: {
      useParamScope: () => ({
        maskId: null,
        getParam: () => undefined,
        getParams: () => ({}),
        setParams: () => undefined,
        commit: (label) => void commits.push(label),
      }),
    },
  };
  return { api, asked, commits, panels };
}

const find = (node, type) =>
  !node || typeof node !== "object" ? [] : [...(node.type === type ? [node] : []), ...node.children.flatMap((c) => find(c, type))];

/** Renders the panel once against `r`. */
function mount(r) {
  I.activate(r.api);
  const root = E.EqualizerPanel();
  I.deactivate();
  return root;
}

// ── The manifest ─────────────────────────────────────────────────────────────
{
  const files = fs.readdirSync(LOCALES).map((f) => f.replace(/\.json$/, "")).sort();
  check("the manifest declares exactly the locale files it ships", same([...manifest.languages.available].sort(), files), files.join(", "));
  check("it needs the Safelight that reads them", manifest.minAppVersion === "3.2.11", manifest.minAppVersion);
}

// ── Every key it shows ───────────────────────────────────────────────────────
{
  const asked = new Set();
  const keys = new Set([manifest.name]);
  for (const [tab, curve] of [["luma", "L"], ["luma", "Lt"], ["chroma", "c"], ["chroma", "ct"], ["edges", "s"]]) {
    const r = rig({ tab, curve, asked });
    mount(r);
    for (const p of r.panels) keys.add(p.title);
  }
  for (const k of asked) keys.add(k);
  const sorted = [...keys].sort();
  for (const code of manifest.languages.available) {
    const table = locale(code);
    const missing = sorted.filter((k) => !(k in table));
    const unused = Object.keys(table).filter((k) => !keys.has(k));
    const mismatched = sorted.filter((k) => k in table && !same(placeholders(table[k]), placeholders(k)));
    check(`${code} translates every key it shows`, missing.length === 0, missing.join(" | "));
    check(`${code} has no unused keys`, unused.length === 0, unused.join(" | "));
    check(`${code} keeps every key's placeholders`, mismatched.length === 0, mismatched.join(" | "));
  }
}

// ── In another language ──────────────────────────────────────────────────────
{
  const fr = locale("fr");
  const r = rig({ messages: fr });
  const root = mount(r);
  const mix = find(root, Slider)[0];
  check("the Mix slider is labelled in the language in use", mix && mix.props.label === fr.Mix, mix && mix.props.label);
  const graph = find(root, BandCurveEditor)[0].props;
  check("the graph is named in the language in use", graph.label === fr["Contrast Equalizer luma curve"], graph.label);
  check("its edges are named in the language in use", same(graph.labels, { left: fr.coarse, right: fr.fine, top: fr.contrasty, bottom: fr.smooth }));
  const presets = find(root, Select)[0].props;
  const deblur = presets.options.find((o) => o.value === "deblur-large-1");
  check(
    "a preset's name keeps its number",
    deblur && deblur.label === fr["Deblur · large blur · strength {strength}"].replace("{strength}", "1"),
    deblur && deblur.label,
  );
  graph.onCommit("shape", 0);
  check("History keeps its English step name", same(r.commits, ["Contrast Equalizer: luma curve"]), r.commits.join(" | "));
}

console.log(fails ? `\n${fails} FAILURE(S)` : "\nALL LANGUAGE CHECKS PASS");
process.exit(fails ? 1 : 0);
