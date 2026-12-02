// The Contrast Equalizer panel — a faithful clone of darktable's UI (atrous.c
// gui: area_draw / area_motion_notify / area_button_press / area_scrolled).
//
// Three tabs (luma / chroma / edges). The graph shows ALL channel groups (the
// inactive ones dimmed): x runs coarse→fine, y is the boost. Interaction is
// darktable's, not a node editor: press anywhere and drag vertically — every
// node is pulled toward the pointer with a Gaussian weight over x, the wheel
// sets that radius (the circle riding the curve), and the pull keeps the offset
// between the grab point and the curve. Hovering picks the boost or threshold
// curve by proximity; the strip under the graph drags a node's x position (the
// little triangles). Double-click resets the active curve. While hovering, the
// curve shows raw values; at rest it shows them with mix folded in — exactly
// darktable. The plot sits on the panel's themed surface like every other
// panel; its marks take the theme's text colours and the channel
// fills flip brightness against it, so no theme can swallow the curves or the
// circle (SafeLight #96).
//
// It edits whatever useParamScope hands it: the photo's bag in the dock, a
// mask's in the Masking panel's Adjust tab. Nothing here measures the photo,
// so a mask's panel has all of it.
//
// Runtime-loaded extensions aren't Tailwind-scanned, so all styling is inline +
// CSS variables.

import { h, api } from "./runtime";
import type { ResolvedTokens } from "./safelight";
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

const MIX_STEP = 0.01;
const MIX_STEPS_PER_UNIT = 100;
/** Core prints a slider's value raw, so a typed mix is kept on the step. */
const snapMix = (v: number): number => Math.round(v * MIX_STEPS_PER_UNIT) / MIX_STEPS_PER_UNIT;

// darktable's plot layout, drawn on the panel's themed surface
// (var(--color-surface-0), like every other panel). Canvas strokes can't
// reference CSS variables, so the chrome takes the kit's resolved tokens. The
// channel fills depict the data and flip brightness against the resolved
// surface instead — dark on light surfaces, light on dark.
interface Palette {
  /** Border, grid, stripes, labels and triangles. */
  ink: string;
  /** The surface behind the plot, ringed around each label. */
  halo: string;
  circle: string;
  dotBoost: string;
  dotThr: string;
  /** The labels' font: the theme's small text size, which follows Larger text. */
  font: string;
  fontPx: number;
  ch: Record<"L" | "c" | "s", readonly [number, number, number, number]>;
}

function isDark(colour: string): boolean {
  const rgb = colour.match(/\d+(?:\.\d+)?/g);
  return rgb ? (Number(rgb[0]) + Number(rgb[1]) + Number(rgb[2])) / (3 * 255) < 0.5 : true;
}

function palette(t: ResolvedTokens): Palette {
  const darkSurface = isDark(t.surface0);
  return {
    ink: t.textSecondary,
    halo: t.surface0,
    circle: t.textPrimary,
    dotBoost: t.textMuted,
    dotThr: t.textPrimary,
    font: `bold ${t.textXs} ${t.fontFamily}`,
    fontPx: parseFloat(t.textXs) || 10,
    ch: {
      L: [153, 153, 153, 0.3],
      c: darkSurface ? [214, 140, 70, 0.4] : [102, 51, 0, 0.4],
      s: darkSurface ? [122, 160, 200, 0.4] : [26, 51, 77, 0.4],
    },
  };
}

const chColor = (pal: Palette, p: "L" | "c" | "s", dim: boolean): string => {
  const [r, g, b, a] = pal.ch[p];
  return `rgba(${r},${g},${b},${a * (dim ? 0.5 : 1)})`;
};

const PAD = 6;
const DOT_R = 3;
const LABEL_GAP = 2;
const XSTRIP = 13; // strip under the plot holding the node-x triangles
/** Between a dot on the plot's bottom border and the apex of the triangle under it. */
const TRIANGLE_GAP = 2;
const TRIANGLE_H = 7;
const RES = 64; // curve tessellation, darktable's RES
const RADIUS_DEFAULT = 1 / BANDS;
const RADIUS_MIN = 0.25 / BANDS;
const RADIUS_MAX = 1;
/** Neighbouring node positions stay this far apart. */
const NODE_GAP = 0.001;
/** One arrow press, as the core curve editor's; Shift ×10 and Ctrl ×0.1, as Base Curve's. */
const KEY_STEP = 0.01;
const keyStep = (e: { shiftKey: boolean; ctrlKey: boolean }): number => KEY_STEP * (e.shiftKey ? 10 : 1) * (e.ctrlKey ? 0.1 : 1);
const MIDDLE_NODE = Math.floor((BANDS - 1) / 2);

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** darktable's get_params: pull every node toward `target` with a Gaussian in x
 *  around `mx` of width `rad` — y_k' = (1−f)·y_k + f·target, f = e^(−Δx²/rad²). */
function pullCurve(
  ys: number[],
  xsArr: number[],
  mx: number,
  target: number,
  rad: number,
): number[] {
  return ys.map((y, k) => {
    const dx = mx - xsArr[k];
    const f = Math.exp(-(dx * dx) / (rad * rad));
    return clamp01((1 - f) * y + f * target);
  });
}

/** A keyboard nudge of node `k` by `dy`: the node moves the whole way and the
 *  others follow by the drag's Gaussian weight, so a press shapes the curve as a
 *  short drag at that node would, without pulling far nodes toward it. */
function nudgeCurve(ys: number[], xsArr: number[], k: number, dy: number, rad: number): number[] {
  return ys.map((y, j) => {
    const dx = xsArr[j] - xsArr[k];
    return clamp01(y + Math.exp(-(dx * dx) / (rad * rad)) * dy);
  });
}

/** Node `node` moved to `to` between its neighbours, on the tab's boost and
 *  threshold curves together (darktable moves both). The end nodes stay put. */
function movedNode(xs: CurveXs, tab: TabInfo, node: number, to: number): CurveXs {
  const next = cloneXs(xs);
  if (node <= 0 || node >= BANDS - 1) return next;
  const xsP = xs[tab.primary];
  const nx = Math.min(xsP[node + 1] - NODE_GAP, Math.max(xsP[node - 1] + NODE_GAP, to));
  next[tab.primary][node] = nx;
  if (tab.thr) next[tab.thr][node] = nx;
  return next;
}

interface Hover {
  x: number;
  y: number;
  strip: boolean;
}

// ── Canvas drawing ───────────────────────────────────────────────────────────

function drawGraph(
  ctx: CanvasRenderingContext2D,
  w: number,
  hTotal: number,
  curves: Curves,
  xs: CurveXs,
  tab: TabInfo,
  ch2: ChannelKey,
  mixShown: number,
  hover: Hover | null,
  dragging: boolean,
  radius: number,
  xMove: number,
  pal: Palette,
) {
  const pw = w - 2 * PAD;
  const ph = hTotal - 2 * PAD - XSTRIP;
  const cx = (t: number) => PAD + t * pw;
  const cy = (v: number) => PAD + (1 - v) * ph;

  // The themed surface shows through (the canvas CSS background); only the
  // marks are drawn.
  ctx.clearRect(0, 0, w, hTotal);

  // Border + 8×8 grid (darktable's dt_draw_grid(8)).
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.8;
  ctx.strokeRect(PAD, PAD, pw, ph);
  ctx.globalAlpha = 0.22;
  for (let i = 1; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(cx(i / 8), PAD);
    ctx.lineTo(cx(i / 8), PAD + ph);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(PAD, PAD + (i / 8) * ph);
    ctx.lineTo(PAD + pw, PAD + (i / 8) * ph);
    ctx.stroke();
  }

  // Alternating stripes over the real octave spans (darktable shades between
  // its per-scale sample positions; ours sit at the fixed i0=8 level t's).
  ctx.fillStyle = pal.ink;
  ctx.globalAlpha = 0.1;
  for (let k = 1; k < LEVEL_T.length; k += 2) {
    const a = cx(Math.min(LEVEL_T[k - 1], LEVEL_T[k]));
    const b = cx(Math.max(LEVEL_T[k - 1], LEVEL_T[k]));
    ctx.fillRect(a, PAD, b - a, ph);
  }
  ctx.globalAlpha = 1;

  // Channel groups, active tab's last (drawn brightest) — darktable's rotation.
  const order: TabInfo[] = [...TABS.filter((t) => t.key !== tab.key), tab];
  for (const g of order) {
    const dim = g.key !== tab.key;
    const mp = applyMix(g.primary, xs[g.primary], curves[g.primary], mixShown);
    ctx.beginPath();
    if (g.thr) {
      const mq = applyMix(g.thr, xs[g.thr], curves[g.thr], mixShown);
      ctx.moveTo(cx(1), cy(evalCurve(mq.xs, mq.ys, 1)));
      for (let k = RES - 2; k >= 0; k--) {
        const t = k / (RES - 1);
        ctx.lineTo(cx(t), cy(evalCurve(mq.xs, mq.ys, t)));
      }
      for (let k = 0; k < RES; k++) {
        const t = k / (RES - 1);
        ctx.lineTo(cx(t), cy(evalCurve(mp.xs, mp.ys, t)));
      }
    } else {
      ctx.moveTo(cx(0), cy(0));
      for (let k = 0; k < RES; k++) {
        const t = k / (RES - 1);
        ctx.lineTo(cx(t), cy(evalCurve(mp.xs, mp.ys, t)));
      }
      ctx.lineTo(cx(1), cy(0));
    }
    ctx.closePath();
    const col = chColor(pal, g.primary, dim);
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fill();
  }

  // Hover/drag overlays (darktable: mouse_y > 0 || dragging).
  const overlays = dragging || (hover !== null && !hover.strip && hover.y > 0);
  if (overlays && hover) {
    const x2 = xs[ch2];
    const y2 = curves[ch2];

    // Node dots on the active curve: muted when editing the boost curve, full
    // strength for the threshold curve; a node armed for x-dragging is filled.
    ctx.lineWidth = 1;
    const dotCol = ch2 === tab.primary ? pal.dotBoost : pal.dotThr;
    for (let k = 0; k < BANDS; k++) {
      ctx.beginPath();
      ctx.arc(cx(x2[k]), cy(y2[k]), DOT_R, 0, Math.PI * 2);
      ctx.strokeStyle = dotCol;
      ctx.fillStyle = dotCol;
      if (xMove === k) ctx.fill();
      else ctx.stroke();
    }

    // Reachable-range envelope: the curve pulled fully up and fully down at the
    // current radius.
    const up = pullCurve(y2, x2, hover.x, 1, radius);
    const dn = pullCurve(y2, x2, hover.x, 0, radius);
    ctx.beginPath();
    for (let k = 0; k < RES; k++) {
      const t = k / (RES - 1);
      const v = evalCurve(x2, up, t);
      if (k === 0) ctx.moveTo(cx(t), cy(v));
      else ctx.lineTo(cx(t), cy(v));
    }
    for (let k = RES - 1; k >= 0; k--) {
      const t = k / (RES - 1);
      ctx.lineTo(cx(t), cy(evalCurve(x2, dn, t)));
    }
    ctx.closePath();
    ctx.fillStyle = chColor(pal, tab.primary, false);
    ctx.fill();

    // Influence circle, riding the active curve at the pointer's x.
    ctx.beginPath();
    ctx.arc(cx(hover.x), cy(evalCurve(x2, y2, hover.x)), radius * pw, 0, Math.PI * 2);
    ctx.strokeStyle = pal.circle;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Labels: rotated coarse/fine plus the active curve's semantic ends. Each
    // sits on a ring of the surface so the channel fills under it, dark on
    // light themes, can't swallow the ink.
    ctx.font = pal.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const label = (text: string, x: number, y: number, rotated: boolean) => {
      ctx.save();
      ctx.translate(x, y);
      if (rotated) ctx.rotate(-Math.PI / 2);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = pal.halo;
      ctx.lineWidth = 3;
      ctx.strokeText(text, 0, 0);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = pal.ink;
      ctx.fillText(text, 0, 0);
      ctx.restore();
    };
    // Rotated, a label spans half its text size either side of its centre;
    // this keeps it clear of the end nodes' dots at any text size.
    const inset = DOT_R + LABEL_GAP + pal.fontPx / 2;
    label("coarse", PAD + inset, PAD + ph * 0.5, true);
    label("fine", PAD + pw - inset, PAD + ph * 0.5, true);
    const [upLbl, dnLbl] =
      ch2 === "Lt" || ch2 === "ct"
        ? ["smooth", "noisy"]
        : ch2 === "s"
          ? ["bold", "dull"]
          : ["contrasty", "smooth"];
    const rim = LABEL_GAP + pal.fontPx / 2 + 2;
    label(upLbl, PAD + pw / 2, PAD + rim, false);
    label(dnLbl, PAD + pw / 2, PAD + ph - rim, false);
    ctx.globalAlpha = 1;
  }

  // Node-x triangles in the strip (interior nodes only, like darktable).
  ctx.strokeStyle = pal.ink;
  ctx.fillStyle = pal.ink;
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 1;
  const baseY = PAD + ph + DOT_R + TRIANGLE_GAP;
  for (let k = 1; k < BANDS - 1; k++) {
    const tx = cx(xs[tab.primary][k]);
    ctx.beginPath();
    ctx.moveTo(tx - 3.5, baseY + TRIANGLE_H);
    ctx.lineTo(tx, baseY);
    ctx.lineTo(tx + 3.5, baseY + TRIANGLE_H);
    ctx.closePath();
    if (xMove === k) ctx.fill();
    else ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// ── Panel component ──────────────────────────────────────────────────────────

interface DragState {
  mode: "y" | "x";
  ch2: ChannelKey;
  node: number;
  snapC: Curves;
  snapX: CurveXs;
  pick: number;
  fx: number;
  moved: boolean;
}

const GRAPH_TIP =
  "Drag to shape the curve · wheel sets the radius · drag under the graph to move a node · double-click resets the curve";
/** Added to the graph's tooltip while Keyboard canvas editing is on. */
const GRAPH_KEYS_TIP =
  "Focused: the arrow keys move the selected node (Shift ×10, Ctrl ×0.1), Page Up and Page Down select the next or previous node, Home and End the first or last, T switches between the boost and threshold curves";
const MIX_TIP = "Strength of the whole effect: 0 is off, 1 is the curves as drawn, higher strengthens them";
const PRESETS_TIP = "Replaces the curves, the node positions and the mix";

export function EqualizerPanel() {
  const react = api().react;
  const { useState, useRef, useEffect } = react;
  const Slider = api().components.Slider;
  const { SegmentedControl, Select, Stack, tokens, useResolvedTokens } = api().ui;
  const resolved = useResolvedTokens();
  // Accessibility ▸ Keyboard canvas editing, as the core curves and Base Curve
  // follow it: off, the graph takes no focus and no keys.
  const kbd = api().accessibility.useKeyboardCanvasEditing();

  const scope = api().develop.useParamScope();
  const paramBag = scope.getParams();

  const curves = readCurves(paramBag);
  const xs = readXs(paramBag);
  const mix = readMix(paramBag);

  // api().react is untyped (any), so hooks can't take type arguments — cast the
  // returned tuples/refs instead.
  const [tabKey, setTabKey] = useState(() => api().settings.get("channel", "luma")) as [
    TabKey,
    (v: TabKey) => void,
  ];
  const [channel2, setChannel2] = useState("L") as [ChannelKey, (v: ChannelKey) => void];
  const [radius, setRadius] = useState(() => api().settings.get("radius", RADIUS_DEFAULT)) as [
    number,
    (v: number) => void,
  ];
  const [hover, setHover] = useState(null) as [Hover | null, (v: Hover | null) => void];
  const [xMove, setXMove] = useState(-1) as [number, (v: number) => void];
  const [size, setSize] = useState({ w: 240, h: 160 }) as [
    { w: number; h: number },
    (v: { w: number; h: number }) => void,
  ];
  const [selected, setSelected] = useState(MIDDLE_NODE) as [number, (v: number) => void];
  // The focus ring and the selected node show for a keyboard arrival or a key
  // press, not for a click.
  const [ring, setRing] = useState(false) as [boolean, (v: boolean) => void];

  const wrapRef = useRef(null) as { current: HTMLDivElement | null };
  const canvasRef = useRef(null) as { current: HTMLCanvasElement | null };
  const dragRef = useRef(null) as { current: DragState | null };
  // Mirror for the native (non-React) wheel listener below.
  const radiusRef = useRef(radius) as { current: number };
  radiusRef.current = radius;
  const pressingRef = useRef(false) as { current: boolean };
  // The history label of a run of key presses, committed when the key comes up.
  const keyRunRef = useRef(null) as { current: string | null };

  const tab = TABS.find((t) => t.key === tabKey)!;
  // The hover pick can lag a tab switch; fall back to the tab's boost curve.
  const ch2: ChannelKey = channel2 === tab.primary || channel2 === tab.thr ? channel2 : tab.primary;
  const keyboardShown = kbd && ring;
  const shownHover: Hover | null =
    hover ?? (keyboardShown ? { x: xs[ch2][selected], y: curves[ch2][selected], strip: false } : null);
  const shownXMove = hover ? xMove : keyboardShown ? selected : -1;

  // Track width; darktable's graph proportions plus the triangle strip.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries: ResizeObserverEntry[]) => {
      const w = entries[0].contentRect.width;
      if (w > 0) setSize({ w: Math.round(w), h: Math.round(w * 0.6) + XSTRIP });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel = influence radius (darktable: ×(1 − 0.1·dy), clamped). Attached
  // natively (non-passive) so the dock doesn't scroll; React's onWheel is
  // passive and can't preventDefault.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const factor = 1 - 0.1 * Math.sign(e.deltaY);
      const next = Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, radiusRef.current * factor));
      setRadius(next);
      api().settings.set("radius", next);
    };
    el.addEventListener("wheel", onWheelNative, { passive: false });
    return () => el.removeEventListener("wheel", onWheelNative);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Hovering (and dragging) shows the raw curves; at rest mix is folded in.
    const active = shownHover !== null || dragRef.current !== null;
    drawGraph(
      ctx,
      size.w,
      size.h,
      curves,
      xs,
      tab,
      ch2,
      active ? 1 : mix,
      shownHover,
      dragRef.current !== null,
      radius,
      shownXMove,
      palette(resolved),
    );
  }, [paramBag, tabKey, channel2, radius, size, hover, xMove, resolved, selected, keyboardShown]);

  // ── Geometry helpers ──
  const pw = size.w - 2 * PAD;
  const ph = size.h - 2 * PAD - XSTRIP;
  const toData = (e: { clientX: number; clientY: number; currentTarget: HTMLCanvasElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sx = r.width > 0 ? size.w / r.width : 1;
    const sy = r.height > 0 ? size.h / r.height : 1;
    const px = (e.clientX - r.left) * sx;
    const py = (e.clientY - r.top) * sy;
    return {
      x: clamp01((px - PAD) / pw),
      y: clamp01(1 - (py - PAD) / ph),
      strip: py > PAD + ph,
    };
  };
  const nearestNode = (x: number): number => {
    const xsP = xs[tab.primary];
    let best = 0;
    let bd = Math.abs(xsP[0] - x);
    for (let k = 1; k < BANDS; k++) {
      const d = Math.abs(xsP[k] - x);
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    return best;
  };

  // ── Apply / commit ──
  const applyState = (c: Curves, x: CurveXs, m = mix) => scope.setParams(deriveAll(c, x, m));
  const commit = (what: string) => scope.commit(`${TITLE}: ${what}`);

  // ── Pointer handlers (darktable's area_* callbacks) ──
  const onPointerDown = (e: PointerEvent & { currentTarget: HTMLCanvasElement }) => {
    const { x, y, strip } = toData(e);
    pressingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (strip) {
      dragRef.current = {
        mode: "x",
        ch2,
        node: nearestNode(x),
        snapC: cloneCurves(curves),
        snapX: cloneXs(xs),
        pick: 0,
        fx: x,
        moved: false,
      };
    } else {
      // Keep the offset between the grab point and the curve (mouse_pick), so
      // the curve doesn't jump to the pointer.
      const pick = evalCurve(xs[ch2], curves[ch2], x) - y;
      dragRef.current = {
        mode: "y",
        ch2,
        node: -1,
        snapC: cloneCurves(curves),
        snapX: cloneXs(xs),
        pick,
        fx: x,
        moved: false,
      };
    }
  };

  const onPointerMove = (e: PointerEvent & { currentTarget: HTMLCanvasElement }) => {
    const { x, y, strip } = toData(e);
    const d = dragRef.current;
    if (d) {
      if (d.mode === "x") {
        // Interior nodes only, clamped between their neighbours; the boost and
        // threshold curves share the position (darktable moves both).
        if (d.node > 0 && d.node < BANDS - 1) {
          d.moved = true;
          applyState(d.snapC, movedNode(d.snapX, tab, d.node, x));
        }
        setHover({ x, y, strip: false });
      } else {
        // The pull centre x is frozen at the press position; vertical motion
        // shapes the curve.
        const next = cloneCurves(d.snapC);
        next[d.ch2] = pullCurve(d.snapC[d.ch2], d.snapX[d.ch2], d.fx, y + d.pick, radius);
        d.moved = true;
        applyState(next, d.snapX);
        setHover({ x: d.fx, y, strip: false });
      }
      return;
    }
    setHover({ x, y, strip });
    if (strip) {
      setXMove(nearestNode(x));
    } else {
      setXMove(-1);
      // Choose between the boost and threshold curve by which is vertically
      // closer at the node nearest the pointer.
      if (tab.thr) {
        const k = nearestNode(x);
        const dp = Math.abs(y - curves[tab.primary][k]);
        const dq = Math.abs(y - curves[tab.thr][k]);
        setChannel2(dp <= dq ? tab.primary : tab.thr);
      } else {
        setChannel2(tab.primary);
      }
    }
  };

  const onPointerUp = () => {
    pressingRef.current = false;
    const d = dragRef.current;
    dragRef.current = null;
    if (d && d.moved) commit(d.mode === "x" ? `${tab.key} node position` : CURVE_NAMES[d.ch2]);
  };

  const onPointerLeave = () => {
    if (!dragRef.current) {
      setHover(null);
      setXMove(-1);
    }
  };

  const onDoubleClick = () => {
    // Resets the active curve's values. The node positions are the tab's, shared
    // by its boost and threshold curves (movedNode moves both), so both reset,
    // or the other curve's nodes would sit off the triangles.
    const next = cloneCurves(curves);
    next[ch2] = Array.from({ length: BANDS }, () => CHANNEL_DEFAULT[ch2]);
    const nextXs = cloneXs(xs);
    nextXs[tab.primary] = [...NODE_X];
    if (tab.thr) nextXs[tab.thr] = [...NODE_X];
    applyState(next, nextXs);
    commit(`reset ${CURVE_NAMES[ch2]}`);
  };

  // ── Keys (Keyboard canvas editing): the core node curves' keys ──
  const commitKeyRun = () => {
    const label = keyRunRef.current;
    keyRunRef.current = null;
    if (label) commit(label);
  };

  const keyEdit = (e: KeyboardEvent): boolean => {
    if (e.altKey || e.metaKey) return false;
    if (!e.ctrlKey) {
      const pick: Record<string, number> = {
        PageUp: Math.min(BANDS - 1, selected + 1),
        PageDown: Math.max(0, selected - 1),
        Home: 0,
        End: BANDS - 1,
      };
      if (e.key in pick) {
        setSelected(pick[e.key]);
        return true;
      }
      if (e.key === "t" || e.key === "T") {
        if (tab.thr) setChannel2(ch2 === tab.primary ? tab.thr : tab.primary);
        return true;
      }
    }
    const now = scope.getParams();
    const c = readCurves(now);
    const x = readXs(now);
    const step = keyStep(e);
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const next = cloneCurves(c);
      next[ch2] = nudgeCurve(c[ch2], x[ch2], selected, e.key === "ArrowUp" ? step : -step, radius);
      applyState(next, x, readMix(now));
      keyRunRef.current = CURVE_NAMES[ch2];
      return true;
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      if (selected > 0 && selected < BANDS - 1) {
        const to = x[tab.primary][selected] + (e.key === "ArrowRight" ? step : -step);
        applyState(c, movedNode(x, tab, selected, to), readMix(now));
        keyRunRef.current = `${tab.key} node position`;
      }
      return true;
    }
    return false;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!keyEdit(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setRing(true);
  };

  // ── UI ──
  const tabBar = h(SegmentedControl, {
    value: tabKey,
    size: "sm",
    options: TABS.map((t) => ({ value: t.key, label: t.label, title: t.title })),
    onChange: (v: string) => {
      const t = TABS.find((x) => x.key === v)!;
      setTabKey(t.key);
      setChannel2(t.primary);
      api().settings.set("channel", t.key);
    },
  });

  const graph = h(
    "div",
    { ref: wrapRef, style: { width: "100%" } },
    h("canvas", {
      ref: canvasRef,
      role: kbd ? "application" : "img",
      "aria-roledescription": kbd ? "curve graph" : undefined,
      "aria-label": kbd
        ? `${TITLE} ${CURVE_NAMES[ch2]}, node ${selected + 1} of ${BANDS}`
        : `${TITLE} ${CURVE_NAMES[ch2]}`,
      tabIndex: kbd ? 0 : undefined,
      // The core's window shortcuts defer their bare keys to a focused target with it.
      "data-keyboard-capture": kbd ? "" : undefined,
      title: kbd ? `${GRAPH_TIP}\n${GRAPH_KEYS_TIP}` : GRAPH_TIP,
      style: {
        width: size.w,
        height: size.h,
        touchAction: "none",
        borderRadius: 4,
        background: tokens.surface0,
        cursor: "crosshair",
        display: "block",
        outline: keyboardShown ? `1px solid ${tokens.textPrimary}` : "none",
        outlineOffset: 1,
      },
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerLeave,
      onDoubleClick,
      onKeyDown: kbd ? onKeyDown : undefined,
      onKeyUp: kbd ? commitKeyRun : undefined,
      onFocus: kbd ? () => setRing(!pressingRef.current) : undefined,
      onBlur: kbd
        ? () => {
            setRing(false);
            commitKeyRun();
          }
        : undefined,
    }),
  );

  const presetRow = h(Select, {
    value: "",
    placeholder: "Presets",
    ariaLabel: `${TITLE} presets`,
    title: PRESETS_TIP,
    onChange: (v: string) => {
      const p = PRESETS.find((x) => x.id === v);
      if (!p) return;
      // darktable presets store node positions and mix = 1.0 — applying one
      // resets both alongside the curves.
      applyState(p.build(), defaultXs(), DEFAULT_MIX);
      commit(p.label);
    },
    options: PRESETS.map((p) => ({ value: p.id, label: p.label })),
  });

  return h(
    Stack,
    // The dock gives a panel no inset of its own and core panels sit 12px in;
    // the Masking panel's Adjust card already pads its rows.
    { gap: 6, style: scope.maskId === null ? { padding: 12 } : undefined },
    tabBar,
    graph,
    h(Slider, {
      label: "Mix",
      title: MIX_TIP,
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
