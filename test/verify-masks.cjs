// Local-adjustment masks: every chain runs again inside a mask that holds its
// keys, activate() offers the panel in the Masking panel's Adjust tab owning
// every key it writes, and the panel edits whatever scope it is handed. The
// panel renders here without React or a DOM: hooks hand back their initial
// state, effects never run, and the element tree is plain objects whose
// handlers are called as the core's controls would call them.
const path = require("path");
const M = require(path.join(__dirname, ".build", "model.js"));
const P = require(path.join(__dirname, ".build", "params.js"));
const W = require(path.join(__dirname, ".build", "wavelet.js"));
const I = require(path.join(__dirname, ".build", "index.js"));
const E = require(path.join(__dirname, ".build", "Equalizer.js"));
const i18nStub = require("./i18n-stub.cjs");

let fails = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) fails++;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function fakeStore(init) {
  let state = init;
  const listeners = new Set();
  const hook = (selector) => (selector ? selector(state) : state);
  hook.getState = () => state;
  hook.setState = (partial) => {
    const prev = state;
    state = { ...state, ...(typeof partial === "function" ? partial(state) : partial) };
    for (const l of listeners) l(state, prev);
  };
  hook.subscribe = (l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };
  return hook;
}

const Slider = () => null;
const BandCurveEditor = () => null;
const Select = () => null;
const SegmentedControl = () => null;
const Stack = () => null;

/** The API over a photo bag and its masks, inside a mask holding `maskBag`
 *  when one is given. */
function rig(photoBag = {}, maskBag, masks = []) {
  const commits = [];
  const details = [];
  const registered = { stages: [], panels: [], unregistered: [] };
  const develop = fakeStore({
    photoId: "p1",
    params: { masks },
    paramBag: photoBag,
    setDynParams: (patch) => develop.setState((s) => ({ paramBag: { ...s.paramBag, ...patch } })),
    updateMaskBag: (maskId, patch) =>
      develop.setState((s) => ({
        params: {
          ...s.params,
          masks: s.params.masks.map((m) => (m.id === maskId ? { ...m, bag: { ...m.bag, ...patch } } : m)),
        },
      })),
    commitEdit: async (label) => void commits.push(label),
  });
  const mask = fakeStore({ bag: maskBag ?? {} });
  const photoScope = {
    maskId: null,
    getParam: (key) => develop.getState().paramBag[key],
    getParams: () => develop.getState().paramBag,
    setParams: (patch) => develop.getState().setDynParams(patch),
    commit: (label) => void develop.getState().commitEdit(label),
  };
  const maskScope = {
    maskId: "mask-1",
    getParam: (key) => mask.getState().bag[key],
    getParams: () => mask.getState().bag,
    setParams: (patch) => mask.setState((s) => ({ bag: { ...s.bag, ...patch } })),
    commit: (label, options) => void (commits.push(`mask: ${label}`), details.push(options && options.detail)),
  };
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: (init) => [typeof init === "function" ? init() : init, () => undefined],
    useRef: (current) => ({ current }),
    useEffect: () => undefined,
  };
  const api = {
    version: 1,
    extensionId: "contrast-equalizer",
    react,
    i18n: i18nStub(),
    registerProcessingStage: (c) => void registered.stages.push(c),
    unregisterProcessingStage: (id) => void registered.unregistered.push(id),
    registerPanel: (c) => void registered.panels.push(c),
    registerSettings: () => undefined,
    settings: { get: (_key, fallback) => fallback, set: () => undefined, onChange: () => () => undefined },
    components: { Slider, BandCurveEditor },
    ui: { SegmentedControl, Select, Stack, useResolvedTokens: () => ({}), tokens: { surface0: "var(--color-surface-0)" } },
    stores: { useDevelopStore: develop, useSettings: (select) => select({ colourInControls: true }) },
    accessibility: { useKeyboardCanvasEditing: () => false },
    develop: { useParamScope: () => (maskBag === undefined ? photoScope : maskScope) },
  };
  return { api, develop, mask, commits, details, registered };
}

/** Every element of `type` in a rendered tree. */
function find(node, type) {
  if (!node || typeof node !== "object") return [];
  return [...(node.type === type ? [node] : []), ...node.children.flatMap((c) => find(c, type))];
}

/** Activates against the rig and renders the panel once. */
function mount(r) {
  I.activate(r.api);
  const tree = E.EqualizerPanel();
  I.deactivate();
  return tree;
}

const xs = M.defaultXs();
const neutral = () => P.deriveAll(M.defaultCurves(), xs, M.DEFAULT_MIX);
const boosted = (mix) => {
  const c = M.defaultCurves();
  c.L = [0.62, 0.68, 0.62, 0.54, 0.5, 0.5];
  return P.deriveAll(c, xs, mix);
};

// ── The chains ───────────────────────────────────────────────────────────────
{
  const stages = W.allChainStages();
  check("every chain runs again inside masks", stages.length === 3 && stages.every((s) => same(s.mask, { maskable: true })));
}
{
  const stages = W.allChainStages();
  check("every chain is dormant while inactive", stages.every((s) => same(s.dormantWhen, { active: 0 })));
  const rest = neutral();
  check("an untouched photo leaves every chain inactive", stages.every((s) => rest[`${s.id}.active`] === 0));
}

// ── activate() ───────────────────────────────────────────────────────────────
{
  const r = rig();
  I.activate(r.api);
  I.deactivate();
  const mask = r.registered.panels[0] && r.registered.panels[0].mask;
  check("the panel is offered in masks", !!mask && mask.component === E.EqualizerPanel);
  const owns = mask ? [...mask.owns].sort() : [];
  check("it owns every key the panel writes, curves and chain tables alike", same(owns, Object.keys(neutral()).sort()), `${owns.length} keys`);
}
{
  const r = rig();
  delete globalThis.safelight;
  I.activate(r.api);
  I.deactivate();
  check(
    "deactivate drops every chain through the extension's own api",
    same([...r.registered.unregistered].sort(), W.CHAINS.map((c) => W.chainStageId(c)).sort()),
    r.registered.unregistered.join(", "),
  );
}

// ── The panel in a mask ──────────────────────────────────────────────────────
// Nothing here measures or picks from the photo, so a mask's panel has all of it.
{
  const r = rig(boosted(0.5), boosted(2));
  const tree = mount(r);
  const mix = find(tree, Slider)[0];
  check("shows the mask's mix, not the photo's", !!mix && mix.props.value === 2, mix && String(mix.props.value));
  check(
    "has the dock's tabs, graph, mix and presets",
    find(tree, SegmentedControl).length === 1 && find(tree, BandCurveEditor).length === 1 && !!mix && find(tree, Select).length === 1,
  );
}
{
  const r = rig({}, {});
  const mix = find(mount(r), Slider)[0];
  mix.props.onChange(1.5);
  mix.props.onCommit();
  check("the mix writes the mask's curves and chain tables", same(r.mask.getState().bag, P.deriveAll(M.defaultCurves(), xs, 1.5)));
  check("the mix leaves the photo's bag alone", same(r.develop.getState().paramBag, {}));
  check("the mix commits once, to the mask, named for the mix", same(r.commits, ["mask: Contrast Equalizer: mix"]), r.commits.join(", "));
}
{
  const r = rig({}, {});
  const presets = find(mount(r), Select)[0];
  const preset = require(path.join(__dirname, ".build", "presets.js")).PRESETS[0];
  presets.props.onChange(preset.id);
  check("a preset lands in the mask", same(r.mask.getState().bag, P.deriveAll(preset.build(), xs, M.DEFAULT_MIX)), preset.id);
  check("a preset leaves the photo's bag alone", same(r.develop.getState().paramBag, {}));
  check("a preset says it set the curves and the mix", same(r.details, ["Curves and mix"]), r.details.join(", "));
  check("a preset commits once, to the mask, named for the preset", same(r.commits, [`mask: Contrast Equalizer: ${preset.label}`]), r.commits.join(", "));
}
{
  const r = rig({}, {});
  const graph = find(mount(r), BandCurveEditor)[0];
  graph.props.onChange([0.55, 0.6, 0.7, 0.75, 0.7, 0.6], 0);
  graph.props.onCommit("pull", 0);
  const L = P.readCurves(r.mask.getState().bag).L;
  check("a drag on the graph raises the mask's luma curve", L.some((y, k) => y > M.defaultCurves().L[k] + 0.1), L.map((y) => y.toFixed(2)).join(" "));
  check("a drag leaves the photo's bag alone", same(r.develop.getState().paramBag, {}));
  check("a drag commits once, to the mask, named for the curve", same(r.commits, ["mask: Contrast Equalizer: luma curve"]), r.commits.join(", "));
}

// ── The same panel in the dock ───────────────────────────────────────────────
{
  const r = rig();
  const mix = find(mount(r), Slider)[0];
  mix.props.onChange(1.5);
  mix.props.onCommit();
  check("in the dock the mix writes the photo's bag", same(r.develop.getState().paramBag, P.deriveAll(M.defaultCurves(), xs, 1.5)));
  check("in the dock the mix commits under the panel's name and the control's", same(r.commits, ["Contrast Equalizer: mix"]), r.commits.join(", "));
}

// ── Layout, matching the core panels ─────────────────────────────────────────
// The dock gives an extension panel no inset of its own; core panels sit 12px
// in. The Masking panel's Adjust card already pads its rows, so there the panel
// adds none or its rows sit further in than the core rows above them.
{
  const root = mount(rig());
  check("in the dock the panel is inset 12px, as the core panels are", !!root.props.style && root.props.style.padding === 12, JSON.stringify(root.props.style));
  const inMask = mount(rig({}, {}));
  const pad = inMask.props.style && inMask.props.style.padding;
  check("in a mask the panel adds no inset to the card's", pad === undefined || pad === 0, JSON.stringify(inMask.props.style));
}

// ── The mix is snapped to its step ───────────────────────────────────────────
{
  const r = rig();
  const mix = find(mount(r), Slider)[0];
  mix.props.onChange(1.234);
  check("a typed mix is stored on the 0.01 step", r.develop.getState().paramBag[P.MIX_KEY] === 1.23, String(r.develop.getState().paramBag[P.MIX_KEY]));
  const shown = find(mount(rig(P.deriveAll(M.defaultCurves(), xs, 1.234))), Slider)[0];
  check("an off-step mix is shown on the step", shown.props.value === 1.23, String(shown.props.value));
}

// ── Labels and tooltips ──────────────────────────────────────────────────────
{
  const tree = mount(rig());
  const tabs = find(tree, SegmentedControl)[0].props.options;
  check("the tabs are in sentence case", same(tabs.map((o) => o.label), ["Luma", "Chroma", "Edges"]), tabs.map((o) => o.label).join(", "));
  check("the tabs keep their stored values", same(tabs.map((o) => o.value), ["luma", "chroma", "edges"]));
  check("every tab has a tooltip", tabs.every((o) => typeof o.title === "string" && o.title.length > 0));
  const mix = find(tree, Slider)[0];
  check("the mix has a tooltip", typeof mix.props.title === "string" && mix.props.title.length > 0);
  const presets = find(tree, Select)[0];
  check("the presets have a tooltip", typeof presets.props.title === "string" && presets.props.title.length > 0);
  check("the presets name themselves through the placeholder", presets.props.value === "" && typeof presets.props.placeholder === "string" && presets.props.placeholder.length > 0);
  check("the placeholder isn't a choice in the menu", !presets.props.options.some((o) => o.value === ""));
  const tips = [...tabs.map((o) => o.title), mix.props.title, presets.props.title, find(tree, BandCurveEditor)[0].props.title];
  check("no tooltip ends with a full stop", tips.every((t) => !/\.$/.test(t)), tips.filter((t) => /\.$/.test(t)).join(" | "));
}

// ── History names the control ────────────────────────────────────────────────
{
  const r = rig();
  find(mount(r), BandCurveEditor)[0].props.onReset(0);
  check("a double-click reset is named for the curve it resets", same(r.commits, ["Contrast Equalizer: reset luma curve"]), r.commits.join(", "));
}
{
  const r = rig();
  const graph = find(mount(r), BandCurveEditor)[0];
  graph.props.onPositionsChange([0, 0.25, 0.4, 0.6, 0.8, 1]);
  graph.props.onCommit("position", 0);
  check("moving a node under the graph is named for the node", same(r.commits, ["Contrast Equalizer: luma node position"]), r.commits.join(", "));
}

// ── Edits saved by 1.x / 2.0 ─────────────────────────────────────────────────
// They carry curves but none of the chain tables, so the render would ignore
// them. Brought forward live: the photo's bag and every mask's, including what
// is already open when the extension activates.
{
  const curves = M.defaultCurves();
  curves.L = [0.62, 0.68, 0.62, 0.54, 0.5, 0.5];
  const legacy = () => {
    const bag = {};
    for (const ch of P.CHANNELS) bag[`contrast-equalizer.curve.${ch}`] = curves[ch];
    return bag;
  };
  const luma = `${W.chainStageId("luma")}.active`;
  const current = P.deriveAll(curves, xs, M.DEFAULT_MIX);
  const maskBag = (r, id) => (r.develop.getState().params.masks.find((m) => m.id === id) || {}).bag || {};

  const r = rig(legacy(), undefined, [{ id: "m1", bag: legacy() }, { id: "m2", bag: {} }]);
  I.activate(r.api);
  check("the open photo's legacy bag is brought forward at activation", r.develop.getState().paramBag[luma] === 1);
  const gains = `${W.chainStageId("luma")}.gainA`;
  check("an open mask's legacy bag is brought forward at activation", same(maskBag(r, "m1")[gains], current[gains]) && maskBag(r, "m1")[luma] === 1);
  check("a mask without equalizer keys is left alone", same(maskBag(r, "m2"), {}));
  r.develop.setState((s) => ({ params: { ...s.params, masks: [...s.params.masks, { id: "m3", bag: legacy() }] } }));
  check("a mask loaded later with a legacy bag is brought forward", maskBag(r, "m3")[luma] === 1);
  I.deactivate();
}

console.log(fails ? `\n${fails} FAILURE(S)` : "\nALL MASK CHECKS PASS");
process.exit(fails ? 1 : 0);
