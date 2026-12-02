// The panel's chrome, mounted over a stand-in React: it keeps no explanation
// text of its own (the graph's tooltip carries it), takes its colours from the
// ui tokens, and follows the theme through the kit's resolved tokens.
const path = require("path");
const { initRuntime } = require(path.join(__dirname, ".build", "runtime.js"));
const { EqualizerPanel } = require(path.join(__dirname, ".build", "Equalizer.js"));

let fails = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) fails++;
};

const walk = (node) => (node && typeof node === "object" && "children" in node ? [node, ...node.children.flatMap(walk)] : Array.isArray(node) ? node.flatMap(walk) : []);

let effects = [];
let effectDeps = [];
const react = {
  createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
  useState: (init) => [typeof init === "function" ? init() : init, () => undefined],
  useRef: (current) => ({ current }),
  useEffect: (effect, deps) => {
    effects.push(effect);
    effectDeps.push(deps || []);
  },
};

const listeners = new Set();
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const Slider = () => null;
const SegmentedControl = () => null;
const Select = () => null;
const Stack = () => null;
const bag = {};
let lastPatch = null;
const TOKEN_NAMES = ["surface0", "border", "textPrimary", "textSecondary", "textMuted"];
const resolvedFor = (surface) => {
  const t = { fontFamily: "Theme UI", textXs: "12px" };
  for (const name of TOKEN_NAMES) t[name] = `resolved(${name})`;
  t.surface0 = surface;
  return t;
};
let resolved = resolvedFor("rgb(30, 30, 30)");
let resolvedHookCalls = 0;
const useResolvedTokens = () => {
  resolvedHookCalls++;
  return resolved;
};
let keyboardEditing = false;
initRuntime({
  react,
  accessibility: { useKeyboardCanvasEditing: () => keyboardEditing },
  settings: { get: (_k, fallback) => fallback, set: () => undefined },
  components: { Slider },
  ui: { SegmentedControl, Select, Stack, useResolvedTokens, tokens: { surface0: "surface-token", textMuted: "muted-token" } },
  stores: { useThemeStore: { subscribe } },
  develop: { useParamScope: () => ({ maskId: null, getParams: () => bag, getParam: (k) => bag[k], setParams: (patch) => (lastPatch = patch), commit: () => undefined }) },
});

let observers = 0;
globalThis.MutationObserver = class {
  constructor() {
    observers++;
  }
  observe() {}
  disconnect() {}
};
globalThis.ResizeObserver = class {
  observe() {}
  disconnect() {}
};

const root = EqualizerPanel();
const tree = walk(root);
check("the panel is laid out with the kit's Stack", root.type === Stack);
const canvas = tree.find((e) => e.type === "canvas");
check("no explanation paragraph in the panel", !tree.some((e) => e.type === "p"));
check("the graph carries the how-to as its tooltip", !!canvas && /Drag to shape the curve/.test(canvas.props.title || ""));
check("the graph's surface is the ui token", !!canvas && canvas.props.style.background === "surface-token");

check("the theme is followed through the kit's resolved tokens", resolvedHookCalls === 1);
check("the graph redraws when the resolved tokens change", effectDeps.some((deps) => deps.includes(resolved)));
const cleanups = effects.map((e) => e({})).filter(Boolean);
effects = [];
effectDeps = [];
check("no theme store subscription of its own", listeners.size === 0);
check("no MutationObserver on the document", observers === 0);
cleanups.forEach((c) => c());

// ── The graph's marks ────────────────────────────────────────────────────────
// The chrome strokes are the kit's resolved tokens; only the channel fills,
// which depict the data, keep their own colours, flipped against the resolved
// surface.
const CHANNEL_FILL = /^rgba\((153,153,153|214,140,70|102,51,0|122,160,200|26,51,77),/;
const DARK_SURFACE_FILL = /^rgba\((214,140,70|122,160,200),/;
const LIGHT_SURFACE_FILL = /^rgba\((102,51,0|26,51,77),/;
globalThis.window = { devicePixelRatio: 1 };
let computedStyleReads = 0;
globalThis.getComputedStyle = () => {
  computedStyleReads++;
  return { backgroundColor: "rgb(30, 30, 30)", fontFamily: "Other", getPropertyValue: () => "" };
};

const STROKES = new Set(["stroke", "strokeRect"]);
const FILLS = new Set(["fill", "fillRect", "fillText"]);

function drawn(hovering) {
  const styles = [];
  const fonts = [];
  const marks = [];
  const texts = [];
  const dots = [];
  const dotYs = [];
  const points = [];
  let alpha = 1;
  let stroke = "";
  let fill = "";
  let origin = 0;
  const ctx = new Proxy(
    {},
    {
      get: (_t, key) => {
        if (key === "globalAlpha") return alpha;
        return (...args) => {
          if (STROKES.has(key)) marks.push({ op: key, style: stroke, alpha });
          if (FILLS.has(key)) marks.push({ op: key, style: fill, alpha });
          if (key === "translate") origin = args[0];
          if (key === "restore") origin = 0;
          if (key === "fillText" || key === "strokeText") texts.push({ op: key, text: args[0], x: origin + args[1], style: key === "fillText" ? fill : stroke });
          if (key === "arc" && args[2] === 3) {
            dots.push(args[0]);
            dotYs.push(args[1]);
          }
          if (key === "lineTo") points.push({ x: args[0], y: args[1] });
        };
      },
      set: (_t, key, value) => {
        if (key === "strokeStyle" || key === "fillStyle") styles.push(value);
        if (key === "strokeStyle") stroke = value;
        if (key === "fillStyle") fill = value;
        if (key === "font") fonts.push(value);
        if (key === "globalAlpha") alpha = value;
        return true;
      },
    },
  );
  const fakeCanvas = { getContext: () => ctx, addEventListener() {}, removeEventListener() {} };
  const useState = react.useState;
  react.useState = (init) =>
    hovering && init === null ? [{ x: 0.5, y: 0.5, strip: false }, () => undefined] : useState(init);
  effects = [];
  effectDeps = [];
  const panelTree = walk(EqualizerPanel());
  react.useState = useState;
  panelTree.find((e) => e.type === "canvas").props.ref.current = fakeCanvas;
  effects.map((e) => e({})).filter(Boolean).forEach((c) => c());
  effects = [];
  effectDeps = [];
  return { styles, fonts, marks, alpha, texts, dots, dotYs, points };
}

for (const hovering of [false, true]) {
  const { styles, fonts, marks, alpha, texts, dots } = drawn(hovering);
  const when = hovering ? "while hovering" : "at rest";
  const literal = styles.filter((s) => !/^resolved\([A-Za-z0-9]+\)$/.test(s) && !CHANNEL_FILL.test(s) && s !== resolved.surface0);
  check(`the graph chrome takes only theme tokens ${when}`, styles.length > 0 && literal.length === 0, literal.join(" | "));
  // The border token sits a few levels off the surface, so a grid drawn in it
  // at 0.22 would vanish; the plot keeps its text-ink frame and grid.
  const frame = marks.filter((m) => m.op === "strokeRect");
  check(`the frame is the secondary text token at 0.8 ${when}`, frame.length === 1 && frame[0].style === "resolved(textSecondary)" && frame[0].alpha === 0.8, JSON.stringify(frame));
  const grid = marks.filter((m) => m.op === "stroke" && m.alpha === 0.22);
  check(`the grid's 14 lines are the secondary text token at 0.22 ${when}`, grid.length === 14 && grid.every((m) => m.style === "resolved(textSecondary)"), `${grid.length} lines`);
  check(`nothing is drawn in the border token ${when}`, !marks.some((m) => m.style === "resolved(border)"));
  check(`the stripes and triangles are the secondary text token ${when}`, styles.includes("resolved(textSecondary)"));
  check(`the alpha is back to 1 after drawing ${when}`, alpha === 1);
  check(`nothing is read from the canvas's computed style ${when}`, computedStyleReads === 0);
  if (hovering) {
    check("the influence circle is the primary text token", styles.includes("resolved(textPrimary)"));
    check("the labels use the theme's small text size, which follows Larger text", fonts.length > 0 && fonts.every((f) => f === "bold 12px Theme UI"), fonts.join(" | "));
    const labels = texts.filter((t) => t.op === "fillText");
    check("the graph's labels are drawn", labels.length === 4, labels.map((t) => t.text).join(", "));
    check(
      "every label sits on a halo of the panel surface, so a channel's fill can't swallow it",
      labels.every((l) => texts.some((h) => h.op === "strokeText" && h.text === l.text && h.x === l.x && h.style === resolved.surface0)),
    );
    // Rotated, a label spans half the font size either side of its centre.
    const clear = 3 + 12 / 2 + 1;
    const at = (name) => (labels.find((t) => t.text === name) || {}).x;
    check("the coarse label clears the first node's dot", dots.length === 6 && at("coarse") - Math.min(...dots) >= clear, `${at("coarse")} vs ${Math.min(...dots)}`);
    check("the fine label clears the last node's dot", dots.length === 6 && Math.max(...dots) - at("fine") >= clear, `${at("fine")} vs ${Math.max(...dots)}`);
  }
}

resolved = resolvedFor("rgb(30, 30, 30)");
const onDark = drawn(true).styles;
check("the channel fills are light on a dark resolved surface", onDark.some((s) => DARK_SURFACE_FILL.test(s)) && !onDark.some((s) => LIGHT_SURFACE_FILL.test(s)));
resolved = resolvedFor("rgb(240, 240, 240)");
const onLight = drawn(true).styles;
check("the channel fills are dark on a light resolved surface", onLight.some((s) => LIGHT_SURFACE_FILL.test(s)) && !onLight.some((s) => DARK_SURFACE_FILL.test(s)));

// ── Node dots against the node-x triangles ───────────────────────────────────
// A curve at rest on 0 (a threshold, or edges after Clarity) puts its hover dots
// on the plot's bottom border; the triangles in the strip below must clear them.
{
  resolved = resolvedFor("rgb(30, 30, 30)");
  bag["contrast-equalizer.curve.L"] = [0, 0, 0, 0, 0, 0];
  const { dots, dotYs, points } = drawn(true);
  delete bag["contrast-equalizer.curve.L"];
  const dotY = Math.max(...dotYs);
  const apexes = points.filter((p) => dots.slice(1, -1).includes(p.x) && p.y > dotY);
  const gap = Math.min(...apexes.map((p) => p.y)) - (dotY + 3);
  check("a dot on the bottom border clears the triangle below it", apexes.length === 4 && gap >= 2, `${apexes.length} apexes, gap ${gap}`);
}

// ── The graph to a screen reader and the keyboard ────────────────────────────
// As the core curves and Base Curve: an image with a name; with Keyboard canvas
// editing on, a focusable application that keeps the window's bare keys.
{
  effects = [];
  effectDeps = [];
  keyboardEditing = false;
  const off = walk(EqualizerPanel()).find((e) => e.type === "canvas").props;
  check("the graph is an image with a name", off.role === "img" && /Contrast Equalizer/.test(off["aria-label"] || ""), `${off.role} / ${off["aria-label"]}`);
  check("without keyboard editing the graph takes no focus and no keys", off.tabIndex === undefined && off.onKeyDown === undefined && off["data-keyboard-capture"] === undefined);
  keyboardEditing = true;
  const on = walk(EqualizerPanel()).find((e) => e.type === "canvas").props;
  keyboardEditing = false;
  check("with keyboard editing the graph is a focusable application", on.role === "application" && on.tabIndex === 0 && /Contrast Equalizer/.test(on["aria-label"] || ""), `${on.role} / ${on.tabIndex}`);
  check("with keyboard editing the graph keeps its keys from the window's shortcuts", on["data-keyboard-capture"] === "" && typeof on.onKeyDown === "function" && typeof on.onKeyUp === "function");
  check("with keyboard editing the tooltip names the keys", /Page Up/.test(on.title || "") && !/\.$/.test(on.title || ""), on.title);
  effects = [];
  effectDeps = [];
}

// ── Double-click reset and the node-x triangles ─────────────────────────────
// A triangle drag moves the node on the tab's boost and threshold curves
// together, so resetting either curve puts both back on the triangles.
{
  const X = "contrast-equalizer.curvex.";
  const moved = [0, 0.2, 0.471, 0.6, 0.8, 1];
  const resetFrom = (picked) => {
    bag[X + "L"] = [...moved];
    bag[X + "Lt"] = [...moved];
    const useState = react.useState;
    react.useState = (init) => (init === "L" ? [picked, () => undefined] : useState(init));
    effects = [];
    effectDeps = [];
    lastPatch = null;
    walk(EqualizerPanel()).find((e) => e.type === "canvas").props.onDoubleClick();
    react.useState = useState;
    delete bag[X + "L"];
    delete bag[X + "Lt"];
    effects = [];
    effectDeps = [];
    return lastPatch || {};
  };
  const even = (a) => Array.isArray(a) && a.every((x, k) => Math.abs(x - k / 5) < 1e-9);
  const fromBoost = resetFrom("L");
  check("resetting the luma curve resets the luma threshold's node positions too", even(fromBoost[X + "L"]) && even(fromBoost[X + "Lt"]), `${fromBoost[X + "L"]} / ${fromBoost[X + "Lt"]}`);
  const fromThr = resetFrom("Lt");
  check("resetting the luma threshold resets the luma curve's node positions too", even(fromThr[X + "L"]) && even(fromThr[X + "Lt"]), `${fromThr[X + "L"]} / ${fromThr[X + "Lt"]}`);
}

console.log(fails ? `\n${fails} FAILURE(S)` : "\nALL PANEL CHECKS PASS");
process.exit(fails ? 1 : 0);
