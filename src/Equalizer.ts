// The Contrast Equalizer panel — darktable's UI (atrous.c gui) on core's band
// curve editor.
//
// Three tabs (luma / chroma / edges). The graph shows ALL channel groups (the
// inactive ones dimmed): x runs coarse→fine, y is the boost. Interaction is
// darktable's, not a node editor: press anywhere and drag vertically — every
// node is pulled toward the pointer with a Gaussian weight over x (core's pull,
// darktable's get_params), the wheel sets that radius (the ring riding the
// curve), and the pull keeps the offset between the grab point and the curve.
// Hovering picks the boost or threshold curve by proximity, as T does; the
// strip under the graph drags a node's x position on both. Double-click resets
// the active curve. Behind the curves, the eight wavelet levels' octaves are
// shaded; each channel's band is filled, and at rest the curves show the mix
// folded in, as darktable draws them.
//
// It edits whatever useParamScope hands it: the photo's bag in the dock, a
// mask's in the Masking panel's Adjust tab. Nothing here measures the photo,
// so a mask's panel has all of it.

import { h, api } from "./runtime";
import type { AppSettings, BandCurve, BandCurvePlot } from "./safelight";
import {
  BANDS,
  NODE_X,
  CHANNEL_DEFAULT,
  applyMix,
  cloneCurves,
  cloneXs,
  defaultXs,
  evalCurve,
  LEVEL_T,
  type ChannelKey,
  type Curves,
  type CurveXs,
} from "./model";
import { readCurves, readXs, readMix, deriveAll, DEFAULT_MIX } from "./params";
import { PRESETS } from "./presets";

type TabKey = "luma" | "chroma" | "edges";

interface TabInfo {
  key: TabKey;
  label: string;
  title: string;
  primary: "L" | "c" | "s";
  thr: ChannelKey | null;
}

const TITLE = "Contrast Equalizer";

const TABS: TabInfo[] = [
  {
    key: "luma",
    label: "Luma",
    title: "Lightness detail at each scale, and the noise threshold that smooths it",
    primary: "L",
    thr: "Lt",
  },
  {
    key: "chroma",
    label: "Chroma",
    title: "Colour detail at each scale, and the noise threshold that smooths it",
    primary: "c",
    thr: "ct",
  },
  {
    key: "edges",
    label: "Edges",
    title: "How strongly each scale holds back at edges, trading crisp edges against halos",
    primary: "s",
    thr: null,
  },
];

/** Each curve's name in a history step. */
const CURVE_NAMES: Record<ChannelKey, string> = {
  L: "luma curve",
  Lt: "luma threshold",
  c: "chroma curve",
  ct: "chroma threshold",
  s: "edges curve",
};

/** The graph's name for each curve. */
const GRAPH_LABELS: Record<ChannelKey, string> = {
  L: `${TITLE} ${CURVE_NAMES.L}`,
  Lt: `${TITLE} ${CURVE_NAMES.Lt}`,
  c: `${TITLE} ${CURVE_NAMES.c}`,
  ct: `${TITLE} ${CURVE_NAMES.ct}`,
  s: `${TITLE} ${CURVE_NAMES.s}`,
};

/** What a curve edit wrote, for History: the curve beside the many derived level tables. */
const curveDetail = (key: ChannelKey): string => CURVE_NAMES[key].replace(/^./, (c) => c.toUpperCase());

const MIX_STEP = 0.01;
const MIX_STEPS_PER_UNIT = 100;
/** Core prints a slider's value raw, so a typed mix is kept on the step. */
const snapMix = (v: number): number => Math.round(v * MIX_STEPS_PER_UNIT) / MIX_STEPS_PER_UNIT;

/** The editor's curves, in the order it draws and picks them: a tab's boost
 *  curve before its threshold, so the boost wins a tie. */
const KEYS: ChannelKey[] = ["L", "Lt", "c", "ct", "s"];

/** darktable's shading: each boost curve down to its threshold, edges down to 0. */
const FILLS: Record<ChannelKey, BandCurve["fill"]> = { L: { curve: 1 }, Lt: undefined, c: { curve: 3 }, ct: undefined, s: 0 };

const RADIUS_DEFAULT = 1 / BANDS;
const RADIUS_BOUNDS = [0.25 / BANDS, 1] as const;
const STRIPE_ALPHA = 0.1;

/** What raising and lowering the curve does, darktable's labels. */
function edgeLabels(ch: ChannelKey): { left: string; right: string; top: string; bottom: string } {
  const [top, bottom] = ch === "Lt" || ch === "ct" ? ["smooth", "noisy"] : ch === "s" ? ["bold", "dull"] : ["contrasty", "smooth"];
  return { left: "coarse", right: "fine", top, bottom };
}

const translatedEdges = (
  labels: ReturnType<typeof edgeLabels>,
  t: (key: string) => string,
): ReturnType<typeof edgeLabels> => ({ left: t(labels.left), right: t(labels.right), top: t(labels.top), bottom: t(labels.bottom) });

/** Alternating stripes over the real octave spans (darktable shades between
 *  its per-scale sample positions; ours sit at the fixed i0=8 level t's). */
function paintOctaves(ctx: CanvasRenderingContext2D, plot: BandCurvePlot, ink: string): void {
  ctx.fillStyle = ink;
  ctx.globalAlpha = STRIPE_ALPHA;
  for (let k = 1; k < LEVEL_T.length; k += 2) {
    const a = plot.x(Math.min(LEVEL_T[k - 1], LEVEL_T[k]));
    const b = plot.x(Math.max(LEVEL_T[k - 1], LEVEL_T[k]));
    ctx.fillRect(a, plot.top, b - a, plot.height);
  }
  ctx.globalAlpha = 1;
}

const GRAPH_TIP =
  "Drag to shape the curve · wheel sets the radius · drag under the graph to move a node · double-click resets the curve";
const MIX_TIP = "Strength of the whole effect: 0 is off, 1 is the curves as drawn, higher strengthens them";
const PRESETS_TIP = "Replaces the curves, the node positions and the mix";

export function EqualizerPanel() {
  const react = api().react;
  const { useState } = react;
  const { BandCurveEditor, Slider } = api().components;
  const { SegmentedControl, Select, Stack, useResolvedTokens } = api().ui;
  const resolved = useResolvedTokens();
  const colourInControls = api().stores.useSettings((s: AppSettings) => s.colourInControls);
  const t = api().i18n.useT();

  const scope = api().develop.useParamScope();
  const paramBag = scope.getParams();

  const curves = readCurves(paramBag);
  const xs = readXs(paramBag);
  const mix = readMix(paramBag);

  // api().react is untyped (any), so hooks can't take type arguments — cast the
  // returned tuples instead.
  const [tabKey, setTabKey] = useState(() => api().settings.get("channel", "luma")) as [
    TabKey,
    (v: TabKey) => void,
  ];
  const [channel2, setChannel2] = useState("L") as [ChannelKey, (v: ChannelKey) => void];
  const [radius, setRadius] = useState(() => api().settings.get("radius", RADIUS_DEFAULT)) as [
    number,
    (v: number) => void,
  ];

  const tab = TABS.find((info) => info.key === tabKey)!;
  // The pick can lag a tab switch; fall back to the tab's boost curve.
  const ch2: ChannelKey = channel2 === tab.primary || channel2 === tab.thr ? channel2 : tab.primary;

  // ── Apply / commit ──
  const applyState = (c: Curves, x: CurveXs, m = mix) => scope.setParams(deriveAll(c, x, m));
  // Undo's step names are stored with the edit, so they stay English.
  const commit = (what: string, detail?: string) => scope.commit(`${TITLE}: ${what}`, { detail });
  const now = () => {
    const bag = scope.getParams();
    return { curves: readCurves(bag), xs: readXs(bag), mix: readMix(bag) };
  };

  const inks: Record<ChannelKey, string | undefined> = {
    L: undefined,
    Lt: undefined,
    c: colourInControls ? resolved.labelYellow : undefined,
    ct: colourInControls ? resolved.labelYellow : undefined,
    s: colourInControls ? resolved.labelBlue : undefined,
  };
  const editorCurves: BandCurve[] = KEYS.map((key) => {
    // At rest the graph shows each curve as the stage applies it, with the mix
    // folded in on both axes (darktable's _apply_mix); while it is being
    // edited, the curve as drawn.
    const mixed = mix === 1 ? null : applyMix(key, xs[key], curves[key], mix);
    return {
      values: curves[key],
      label: t(CURVE_NAMES[key]),
      color: inks[key],
      baseline: CHANNEL_DEFAULT[key],
      pickable: key === tab.primary || key === tab.thr,
      fill: FILLS[key],
      evaluate: (t: number, ys: readonly number[]) => evalCurve(xs[key], ys, t),
      evaluateAtRest: mixed ? (t: number) => evalCurve(mixed.xs, mixed.ys, t) : undefined,
    };
  });

  // ── UI ──
  const tabBar = h(SegmentedControl, {
    value: tabKey,
    size: "sm",
    options: TABS.map((info) => ({ value: info.key, label: t(info.label), title: t(info.title) })),
    onChange: (v: string) => {
      const next = TABS.find((x) => x.key === v)!;
      setTabKey(next.key);
      setChannel2(next.primary);
      api().settings.set("channel", next.key);
    },
  });

  const graph = h(BandCurveEditor, {
    label: t(GRAPH_LABELS[ch2]),
    positions: xs[tab.primary],
    curves: editorCurves,
    active: KEYS.indexOf(ch2),
    onActiveChange: (i: number) => setChannel2(KEYS[i]),
    radius,
    radiusBounds: RADIUS_BOUNDS,
    onRadiusChange: (next: number) => {
      setRadius(next);
      api().settings.set("radius", next);
    },
    labels: translatedEdges(edgeLabels(ch2), t),
    title: t(GRAPH_TIP),
    paintBackground: (ctx: CanvasRenderingContext2D, plot: BandCurvePlot) => paintOctaves(ctx, plot, resolved.textSecondary),
    onChange: (values: number[], i: number) => {
      const cur = now();
      const next = cloneCurves(cur.curves);
      next[KEYS[i]] = values;
      applyState(next, cur.xs, cur.mix);
    },
    // The tab's boost and threshold curves share their node positions
    // (darktable moves both); the end nodes stay put.
    onPositionsChange: (positions: number[]) => {
      const cur = now();
      const was = cur.xs[tab.primary];
      const next = cloneXs(cur.xs);
      next[tab.primary] = positions;
      if (tab.thr) next[tab.thr] = next[tab.thr].map((x, k) => (positions[k] !== was[k] ? positions[k] : x));
      applyState(cur.curves, next, cur.mix);
    },
    onCommit: (edit: string, i: number) => {
      if (edit === "position") commit(`${tab.key} node position`, curveDetail(tab.primary));
      else commit(CURVE_NAMES[KEYS[i]], curveDetail(KEYS[i]));
    },
    // Resets the active curve's values. The node positions are the tab's,
    // shared by its boost and threshold curves, so both reset, or the other
    // curve's nodes would sit off the strip's marks.
    onReset: (i: number) => {
      const key = KEYS[i];
      const cur = now();
      const next = cloneCurves(cur.curves);
      next[key] = Array.from({ length: BANDS }, () => CHANNEL_DEFAULT[key]);
      const nextXs = cloneXs(cur.xs);
      nextXs[tab.primary] = [...NODE_X];
      if (tab.thr) nextXs[tab.thr] = [...NODE_X];
      applyState(next, nextXs, cur.mix);
      commit(`reset ${CURVE_NAMES[key]}`, curveDetail(key));
    },
  });

  const presetRow = h(Select, {
    value: "",
    placeholder: t("Presets"),
    ariaLabel: t("Contrast Equalizer presets"),
    title: t(PRESETS_TIP),
    onChange: (v: string) => {
      const p = PRESETS.find((x) => x.id === v);
      if (!p) return;
      // darktable presets store node positions and mix = 1.0 — applying one
      // resets both alongside the curves.
      applyState(p.build(), defaultXs(), DEFAULT_MIX);
      commit(p.label, "Curves and mix");
    },
    options: PRESETS.map((p) => ({ value: p.id, label: p.message ? t(p.message.key, p.message.values) : t(p.label) })),
  });

  return h(
    Stack,
    // The dock gives a panel no inset of its own and core panels sit 12px in;
    // the Masking panel's Adjust card already pads its rows.
    { gap: 6, style: scope.maskId === null ? { padding: 12 } : undefined },
    tabBar,
    graph,
    h(Slider, {
      label: t("Mix"),
      title: t(MIX_TIP),
      value: snapMix(mix),
      min: 0,
      max: 3,
      step: MIX_STEP,
      defaultValue: DEFAULT_MIX,
      onChange: (v: number) => applyState(curves, xs, snapMix(v)),
      onCommit: () => commit("mix"),
    }),
    presetRow,
  );
}
