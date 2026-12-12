// The panel, mounted over a stand-in React: it keeps no explanation text of its
// own (the graph's tooltip carries it), and its graph is core's band curve
// editor over darktable's six nodes. Every gesture's values land in the param
// bag exactly as 2.2's hand-drawn graph stored them: a drag's pulled values
// (core's Gaussian pull is darktable's get_params; core's tests pin it to
// 2.2's), a node moved along the strip on the tab's boost and threshold
// curves together, a double-click reset, and the history labels.
const path = require("path");
const { initRuntime } = require(path.join(__dirname, ".build", "runtime.js"));
const { EqualizerPanel } = require(path.join(__dirname, ".build", "Equalizer.js"));
const M = require(path.join(__dirname, ".build", "model.js"));
const P = require(path.join(__dirname, ".build", "params.js"));
const i18nStub = require("./i18n-stub.cjs");

let fails = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) fails++;
};

const walk = (node) => (node && typeof node === "object" && "children" in node ? [node, ...node.children.flatMap(walk)] : Array.isArray(node) ? node.flatMap(walk) : []);

/** State the panel holds, by its initial value: a test sets one to stand in
 *  for a pick the editor made, and reads what the panel's setters were given. */
const held = new Map();
const setterCalls = [];
const react = {
  createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
  useState: (init) => {
    const value = typeof init === "function" ? init() : init;
    return [held.has(value) ? held.get(value) : value, (next) => setterCalls.push({ init: value, next })];
  },
  useRef: (current) => ({ current }),
  useEffect: () => undefined,
};

const listeners = new Set();
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const Slider = () => null;
const BandCurveEditor = () => null;
const SegmentedControl = () => null;
const Select = () => null;
const Stack = () => null;
const bag = {};
let lastPatch = null;
const commits = [];
const details = [];
const settings = new Map();
const resolved = { labelYellow: "resolved(labelYellow)", labelBlue: "resolved(labelBlue)", surface0: "rgb(30, 30, 30)", textSecondary: "resolved(textSecondary)", textPrimary: "resolved(textPrimary)", textMuted: "resolved(textMuted)", fontFamily: "Theme UI", textXs: "12px" };
let resolvedHookCalls = 0;
const prefs = { colourInControls: true };
initRuntime({
  react,
  i18n: i18nStub(),
  accessibility: { useKeyboardCanvasEditing: () => false },
  settings: { get: (k, fallback) => (settings.has(k) ? settings.get(k) : fallback), set: (k, v) => settings.set(k, v) },
  components: { Slider, BandCurveEditor },
  ui: {
    SegmentedControl,
    Select,
    Stack,
    useResolvedTokens: () => {
      resolvedHookCalls++;
      return resolved;
    },
    tokens: { surface0: "surface-token", textMuted: "muted-token" },
  },
  stores: { useThemeStore: { subscribe }, useSettings: (select) => select(prefs) },
  develop: {
    useParamScope: () => ({
      maskId: null,
      getParams: () => bag,
      getParam: (k) => bag[k],
      setParams: (patch) => (lastPatch = patch),
      commit: (label, options) => void (commits.push(label), details.push(options && options.detail)),
    }),
  },
});

let observers = 0;
globalThis.MutationObserver = class {
  constructor() {
    observers++;
  }
  observe() {}
  disconnect() {}
};

const KEYS = ["L", "Lt", "c", "ct", "s"];
const mount = () => {
  const root = EqualizerPanel();
  const tree = walk(root);
  return { root, tree, graph: tree.find((e) => e.type === BandCurveEditor)?.props };
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

{
  const { root, tree, graph } = mount();
  check("the panel is laid out with the kit's Stack", root.type === Stack);
  check("no explanation paragraph in the panel", !tree.some((e) => e.type === "p"));
  check("no canvas of its own: the graph is core's band curve editor", !tree.some((e) => e.type === "canvas") && !!graph);
  check("the graph carries the how-to as its tooltip", !!graph && /Drag to shape the curve/.test(graph.title || ""));
  check("the graph is named for its curve", !!graph && graph.label === "Contrast Equalizer luma curve", graph && graph.label);
  check("no theme store subscription of its own", listeners.size === 0);
  check("no MutationObserver on the document", observers === 0);
  check("the theme is followed through the kit's resolved tokens", resolvedHookCalls === 1, String(resolvedHookCalls));
}

if (!mount().graph) {
  console.log("\nno band curve editor drawn: 1 FAILURE(S)");
  process.exit(1);
}

// ── What the editor draws ────────────────────────────────────────────────────
{
  const { graph } = mount();
  check("the nodes sit on the tab's positions", same(graph.positions, M.NODE_X));
  check("all five curves are drawn, the luma curve active", same(graph.curves.map((c) => c.values), KEYS.map((k) => M.defaultCurves()[k])) && graph.active === 0);
  check("on the luma tab the pointer and T pick between the luma curve and its threshold", same(graph.curves.map((c) => !!c.pickable), [true, true, false, false, false]) && typeof graph.onActiveChange === "function");
  check("each curve's line is its no-change value", same(graph.curves.map((c) => c.baseline), KEYS.map((k) => M.CHANNEL_DEFAULT[k])));
  check("the drag is core's Gaussian pull, darktable's get_params", graph.pull === undefined);
  check("the reach starts at darktable's 1/bands and the wheel keeps it in darktable's bounds", graph.radius === 1 / 6 && same(graph.radiusBounds, [0.25 / 6, 1]));
  check("the labels name coarse and fine, and what the luma curve does up and down", same(graph.labels, { left: "coarse", right: "fine", top: "contrasty", bottom: "smooth" }));
  const ys = [0.1, 0.7, 0.3, 0.9, 0.2, 0.6];
  const xs = [0, 0.15, 0.42, 0.6, 0.85, 1];
  bag["contrast-equalizer.curvex.c"] = xs;
  const shaped = mount().graph.curves[2];
  delete bag["contrast-equalizer.curvex.c"];
  check("every curve is darktable's spline through its own node positions", [0, 0.13, 0.5, 0.77, 1].every((t) => shaped.evaluate(t, ys) === M.evalCurve(xs, ys, t)));
}

// ── 2.2's shading and the mix at rest ────────────────────────────────────────
{
  const { graph } = mount();
  check(
    "the band between each boost curve and its threshold is shaded, edges down to 0, as 2.2 filled them",
    same(graph.curves.map((c) => c.fill), [{ curve: 1 }, undefined, { curve: 3 }, undefined, 0]),
    JSON.stringify(graph.curves.map((c) => c.fill)),
  );
  check(
    "luma keeps the theme's curve colour, chroma and edges 2.2's orange and blue from the theme",
    same(graph.curves.map((c) => c.color), [undefined, undefined, "resolved(labelYellow)", "resolved(labelYellow)", "resolved(labelBlue)"]),
  );
  prefs.colourInControls = false;
  check(
    "with Colour in controls off every curve keeps the theme's curve colour",
    mount().graph.curves.every((c) => c.color === undefined),
  );
  prefs.colourInControls = true;
  check("at a mix of 1 the curves at rest are the curves as drawn", graph.curves.every((c) => c.evaluateAtRest === undefined));
  const curves = M.defaultCurves();
  curves.L = [0.5, 0.6, 0.7, 0.6, 0.5, 0.4];
  curves.Lt = [0.1, 0.1, 0.2, 0.1, 0.1, 0.1];
  const xs = M.defaultXs();
  xs.L = [0, 0.2, 0.47, 0.6, 0.8, 1];
  Object.assign(bag, P.deriveAll(curves, xs, 1.4));
  const mixed = mount().graph;
  const ok = KEYS.every((k, i) => {
    const m = M.applyMix(k, xs[k], curves[k], 1.4);
    return [0, 0.13, 0.5, 0.77, 1].every((t) => mixed.curves[i].evaluateAtRest(t) === M.evalCurve(m.xs, m.ys, t));
  });
  check("at rest every curve is drawn with the mix folded in, as the stage applies it", ok);
  for (const k of Object.keys(bag)) delete bag[k];
}

// ── Picking the threshold curve ──────────────────────────────────────────────
{
  held.set("L", "Lt");
  const { graph } = mount();
  held.delete("L");
  check("with the threshold picked, it is the active curve", graph.active === 1 && graph.label === "Contrast Equalizer luma threshold", graph.label);
  check("the threshold's labels say what it does", same(graph.labels, { left: "coarse", right: "fine", top: "smooth", bottom: "noisy" }));
  setterCalls.length = 0;
  mount().graph.onActiveChange(1);
  check("the editor's pick is held as the panel's curve", setterCalls.some((c) => c.init === "L" && c.next === "Lt"));
}

// ── Gestures land as 2.2 stored them ─────────────────────────────────────────
{
  const curves = M.defaultCurves();
  curves.L = [0.5, 0.6, 0.7, 0.6, 0.5, 0.4];
  const xs = M.defaultXs();
  Object.assign(bag, P.deriveAll(curves, xs, 1.4));
  const { graph } = mount();
  const pulled = [0.1, 0.2, 0.35, 0.3, 0.2, 0.1];
  lastPatch = null;
  graph.onChange(pulled, 1);
  const expected = M.cloneCurves(curves);
  expected.Lt = pulled;
  check("a drag's values land on the curve it edits, the rest and the mix as they were", same(lastPatch, P.deriveAll(expected, xs, 1.4)));
  commits.length = 0;
    details.length = 0;
  graph.onCommit("pull", 1);
  graph.onCommit("nudge", 0);
  graph.onCommit("position", 0);
  check("each gesture says which curve it edited", same(details, ["Luma threshold", "Luma curve", "Luma curve"]), details.join(" | "));
  check("each gesture commits under 2.2's label", same(commits, ["Contrast Equalizer: luma threshold", "Contrast Equalizer: luma curve", "Contrast Equalizer: luma node position"]), commits.join(" | "));
  lastPatch = null;
  const moved = [0, 0.2, 0.471, 0.6, 0.8, 1];
  graph.onPositionsChange(moved);
  const movedXs = M.cloneXs(xs);
  movedXs.L = moved;
  movedXs.Lt = moved;
  check("a node moved along the strip moves on the luma curve and its threshold together", same(lastPatch, P.deriveAll(curves, movedXs, 1.4)));
  for (const k of Object.keys(bag)) delete bag[k];
}

{
  const X = "contrast-equalizer.curvex.";
  // An edit whose threshold positions differ from its curve's keeps the
  // threshold's other nodes where they were, as 2.2 moved one node at a time.
  bag[X + "L"] = [0, 0.2, 0.471, 0.6, 0.8, 1];
  bag[X + "Lt"] = [0, 0.2, 0.4, 0.6, 0.75, 1];
  lastPatch = null;
  mount().graph.onPositionsChange([0, 0.2, 0.5, 0.6, 0.8, 1]);
  check("only the moved node moves on the threshold", !!lastPatch && same(lastPatch[X + "Lt"], [0, 0.2, 0.5, 0.6, 0.75, 1]), lastPatch && String(lastPatch[X + "Lt"]));
  delete bag[X + "L"];
  delete bag[X + "Lt"];
}

// ── Double-click reset ───────────────────────────────────────────────────────
// A strip drag moves the node on the tab's boost and threshold curves together,
// so resetting either curve puts both back on the triangles.
{
  const X = "contrast-equalizer.curvex.";
  const moved = [0, 0.2, 0.471, 0.6, 0.8, 1];
  const resetFrom = (index) => {
    bag[X + "L"] = [...moved];
    bag[X + "Lt"] = [...moved];
    lastPatch = null;
    commits.length = 0;
    details.length = 0;
    mount().graph.onReset(index);
    delete bag[X + "L"];
    delete bag[X + "Lt"];
    return lastPatch || {};
  };
  const even = (a) => Array.isArray(a) && a.every((x, k) => Math.abs(x - k / 5) < 1e-9);
  const fromBoost = resetFrom(0);
  check("resetting the luma curve resets the luma threshold's node positions too", even(fromBoost[X + "L"]) && even(fromBoost[X + "Lt"]), `${fromBoost[X + "L"]} / ${fromBoost[X + "Lt"]}`);
  check("the reset says which curve it reset", same(details, ["Luma curve"]), details.join(" | "));
  check("the reset commits under 2.2's label", same(commits, ["Contrast Equalizer: reset luma curve"]), commits.join(" | "));
  const fromThr = resetFrom(1);
  check("resetting the luma threshold resets the luma curve's node positions too", even(fromThr[X + "L"]) && even(fromThr[X + "Lt"]), `${fromThr[X + "L"]} / ${fromThr[X + "Lt"]}`);
  check("resetting the threshold puts it back at 0", same(fromThr["contrast-equalizer.curve.Lt"], [0, 0, 0, 0, 0, 0]));
}

// ── The wheel's reach is remembered ──────────────────────────────────────────
{
  setterCalls.length = 0;
  mount().graph.onRadiusChange(0.3);
  check("the wheel's reach is kept in the extension's settings", settings.get("radius") === 0.3 && setterCalls.some((c) => c.next === 0.3));
  settings.set("radius", 0.25);
  check("the remembered reach comes back", mount().graph.radius === 0.25);
  settings.delete("radius");
}

// ── The octave stripes behind the curves ─────────────────────────────────────
{
  const marks = [];
  let fill = "";
  let alpha = 1;
  const ctx = new Proxy(
    {},
    {
      get: (_t, key) =>
        key === "globalAlpha"
          ? alpha
          : (...args) => {
              if (key === "fillRect") marks.push({ fill, alpha, args });
            },
      set: (_t, key, value) => {
        if (key === "fillStyle") fill = value;
        if (key === "globalAlpha") alpha = value;
        return true;
      },
    },
  );
  const plot = { left: 8, top: 8, width: 200, height: 120, x: (p) => 8 + p * 200, y: (v) => 8 + (1 - v) * 120 };
  mount().graph.paintBackground(ctx, plot);
  check("the wavelet levels' octaves are shaded behind the curves, faint, in the secondary text colour", marks.length === 4 && marks.every((m) => m.fill === "resolved(textSecondary)" && m.alpha === 0.1), JSON.stringify(marks.map((m) => m.fill)));
  check("the shading leaves the alpha at 1", alpha === 1);
}

console.log(fails ? `\n${fails} FAILURE(S)` : "\nALL PANEL CHECKS PASS");
process.exit(fails ? 1 : 0);
