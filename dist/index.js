let te = null, ae = null;
function Ue(e) {
  te = e.react, ae = e;
}
function g() {
  if (!ae) throw new Error("[contrast-equalizer] api used before activate()");
  return ae;
}
function Oe() {
  if (!te) throw new Error("[contrast-equalizer] runtime used before activate()");
  return te;
}
function D(e, t, ...n) {
  return Oe().createElement(e, t, ...n);
}
const m = 6, H = Array.from({ length: m }, (e, t) => t / (m - 1)), y = {
  L: 0.5,
  c: 0.5,
  s: 0.5,
  Lt: 0,
  ct: 0
}, ze = ["L", "c", "s", "Lt", "ct"];
function U() {
  const e = (t) => Array.from({ length: m }, () => t);
  return {
    L: e(y.L),
    c: e(y.c),
    s: e(y.s),
    Lt: e(y.Lt),
    ct: e(y.ct)
  };
}
function F() {
  const e = {};
  for (const t of ze) e[t] = [...H];
  return e;
}
function se(e) {
  return { L: [...e.L], c: [...e.c], s: [...e.s], Lt: [...e.Lt], ct: [...e.ct] };
}
function ne(e) {
  return { L: [...e.L], c: [...e.c], s: [...e.s], Lt: [...e.Lt], ct: [...e.ct] };
}
const X = 8, P = Array.from(
  { length: X },
  (e, t) => 1 - (t + 0.5) / X
);
function oe(e) {
  return e < 0 ? 0 : e > 1 ? 1 : e;
}
function ce(e, t, n) {
  const a = t.length;
  let s = a - 2;
  for (let b = 0; b < a - 2; b++)
    if (n < e[b + 1]) {
      s = b;
      break;
    }
  const c = (b, B) => (t[B] - t[b]) / (e[B] - e[b]), d = s === 0 ? c(0, 1) : c(s - 1, s + 1), f = s === a - 2 ? c(a - 2, a - 1) : c(s, s + 2), l = e[s + 1] - e[s], v = (n - e[s]) / l, L = v * v, C = L * v, R = 2 * C - 3 * L + 1, I = C - 2 * L + v, _ = -2 * C + 3 * L, z = C - L;
  return oe(R * t[s] + I * l * d + _ * t[s + 1] + z * l * f);
}
function Ae(e, t, n, a) {
  if (a === 1) return { xs: t, ys: n };
  const s = y[e];
  return {
    xs: t.map((c, d) => oe(c + (a - 1) * (c - H[d]))),
    ys: n.map((c) => oe(c + (a - 1) * (c - s)))
  };
}
function T(e, t, n, a, s) {
  const { xs: c, ys: d } = Ae(n, t[n], e[n], s);
  return ce(c, d, a);
}
function He(e, t, n, a) {
  const s = P[n], c = T(e, t, "L", s, a), d = T(e, t, "c", s, a), f = T(e, t, "Lt", s, a), l = T(e, t, "ct", s, a), v = Math.pow(2, -7 * (1 - s));
  return {
    gainL: 2 * c * (2 * c) - 1,
    gainC: 2 * d * (2 * d) - 1,
    thrL: v * 10 * f,
    thrC: v * 20 * l
  };
}
function Xe(e, t, n) {
  return P.map((a) => 25e-4 * T(e, t, "s", a, n));
}
const O = "contrast-equalizer", de = ["luma", "chroma-red", "chroma-blue"];
function ve(e) {
  let t = 0;
  for (let n = 0; n < e.length; n++) t = (t << 5) - t + e.charCodeAt(n) | 0;
  return (t >>> 0).toString(36).slice(0, 4);
}
const Fe = (() => {
  const e = {}, t = /* @__PURE__ */ new Set();
  for (const n of de) {
    const a = `${O}.${n}`;
    let s = a;
    for (let c = 1; t.has(ve(s)) && c < 1e3; c++) s = `${a}-${c}`;
    t.add(ve(s)), e[n] = s;
  }
  return e;
})(), q = (e) => Fe[e], Pe = "0.2126", re = "0.7152", Ie = "0.0722", _e = `
// B3 spline 1D weights [1,4,6,4,1]/16.
float ceB3(int d) { d = d < 0 ? -d : d; return d == 0 ? 0.375 : (d == 1 ? 0.25 : 0.0625); }
// Level i of a per-level table split across two vec4s.
float ceLevel(vec4 a, vec4 b, int i) {
  vec4 v = i < 4 ? a : b;
  int k = i < 4 ? i : i - 4;
  return k == 0 ? v.x : (k == 1 ? v.y : (k == 2 ? v.z : v.w));
}
// model.ts levelStep / levelFade; version 1 steps 2^level pass texels and
// applies every level in full.
float ceDilation(int level) {
#if SL_PROCESS_VERSION >= 2
  vec2 res = 1.0 / uTexel;
  float source = max(uSourceSize.x, uSourceSize.y);
  return exp2(float(level)) * (source > 0.0 ? max(res.x, res.y) / source : 1.0);
#else
  return exp2(float(level));
#endif
}
float ceFade(float dilation) {
#if SL_PROCESS_VERSION >= 2
  return clamp(1.0 + log2(dilation), 0.0, 1.0);
#else
  return 1.0;
#endif
}
`, qe = `${_e}
vec3 ceState(vec2 uv) {
  vec3 p = readPrev(uv);
  return uPassIndex == 0 ? vec3(luma(p), 0.0, 0.0) : p;
}
float ceCoarse(vec3 st) { return (st.x + st.y) * 100.0; }
`, Ge = `
{
  float dilation = ceDilation(uPassIndex);
  float fade = ceFade(dilation);
  float sharp = ceLevel(sharpA, sharpB, uPassIndex);
  vec3 st = ceState(vUv);
  float Lc = ceCoarse(st);
  float sum = 0.0;
  float wsum = 0.0;
  if (fade > 0.0) {
    for (int dy = -2; dy <= 2; dy++) {
      for (int dx = -2; dx <= 2; dx++) {
        float Ls = ceCoarse(ceState(vUv + vec2(float(dx), float(dy)) * dilation * uTexel));
        float dL = Lc - Ls;
        float w = ceB3(dx) * ceB3(dy) * exp(-sharp * dL * dL);
        sum += w * Ls;
        wsum += w;
      }
    }
  }
  float coarse = wsum > 0.0 ? sum / wsum : Lc;
  float d = Lc - coarse;
  float core = sign(d) * max(abs(d) - ceLevel(thrA, thrB, uPassIndex), 0.0);
  float acc = st.z + fade * ((1.0 + ceLevel(gainA, gainB, uPassIndex)) * core - d) * 0.01;
  c = uPassIndex == uPassCount - 1 ? vec3(acc, 0.0, 0.0) : vec3(st.x, coarse * 0.01 - st.x, acc);
}
`, pe = (e) => `${_e}
const int CE_COMP = ${e};
vec3 ceState(vec2 uv) {
  vec3 p = readPrev(uv);
  if (uPassIndex == 0) {
    float L = luma(p);
    return vec3(p.r - L, p.b - L, 0.0);
  }
  return p;
}
// The zero-luma chroma vector from its (R−L, B−L) coordinates.
vec3 ceChroma(vec2 ab) { return vec3(ab.x, -(${Pe} * ab.x + ${Ie} * ab.y) / ${re}, ab.y); }
`, Le = `
{
  float dilation = ceDilation(uPassIndex);
  float fade = ceFade(dilation);
  float sharp = ceLevel(sharpA, sharpB, uPassIndex);
  vec3 st = ceState(vUv);
  vec2 abC = st.xy * 100.0;
  vec3 abC3 = ceChroma(abC);
  vec2 sum = vec2(0.0);
  float wsum = 0.0;
  if (fade > 0.0) {
    for (int dy = -2; dy <= 2; dy++) {
      for (int dx = -2; dx <= 2; dx++) {
        vec2 abS = ceState(vUv + vec2(float(dx), float(dy)) * dilation * uTexel).xy * 100.0;
        vec3 dab = abC3 - ceChroma(abS);
        float w = ceB3(dx) * ceB3(dy) * exp(-sharp * dot(dab, dab));
        sum += w * abS;
        wsum += w;
      }
    }
  }
  vec2 coarse = wsum > 0.0 ? sum / wsum : abC;
  vec2 d = abC - coarse;
  float mag = length(ceChroma(d));
  float thr = ceLevel(thrA, thrB, uPassIndex);
  // Below the epsilon the magnitude division is unstable; pass the (≤1e-7
  // linear) chroma through uncored so the zero-gain case stays an exact identity.
  float fac = mag > 1e-5 ? max(mag - thr, 0.0) / mag : 1.0;
  float dX = CE_COMP == 0 ? d.x : d.y;
  float acc = st.z + fade * ((1.0 + ceLevel(gainA, gainB, uPassIndex)) * fac * dX - dX) * 0.01;
  c = uPassIndex == uPassCount - 1 ? vec3(acc, 0.0, 0.0) : vec3(coarse * 0.01, acc);
}
`, Ke = ["gainA", "gainB", "thrA", "thrB", "sharpA", "sharpB"].map(
  (e) => ({ key: e, glslType: "vec4", default: [0, 0, 0, 0] })
), Ve = [
  { key: "active", glslType: "float", default: 0, label: "In use" }
], Ye = "lin += vec3(stageResult.x * active);", ge = {
  0: `{
  float d = stageResult.x * active;
  lin += vec3(d, -d * (${Pe} / ${re}), 0.0);
}`,
  1: `{
  float d = stageResult.x * active;
  lin += vec3(0.0, -d * (${Ie} / ${re}), d);
}`
};
function W(e, t, n, a, s, c) {
  return {
    id: q(e),
    name: `Contrast Equalizer · ${t}`,
    // Scene-linear, after exposure/white balance; the three changes are
    // additive so their order among themselves doesn't matter.
    phase: "scene-linear",
    priority: n,
    // darktable decomposes the image as edited so far. Its thresholds and edge
    // weights are absolute, so the source's decomposition rescaled to the
    // exposure would not be the same answer. A later chain's input holds the
    // earlier ones' changes: the luma change is achromatic, so the chroma
    // chains decompose the same chroma, but the B−L chain's edge weights see
    // the R−L chain's change. Version 1 decomposed the decode, the look
    // those edits were made with.
    reads: "current",
    readsCurrentFrom: 2,
    glsl: c,
    uniforms: Ve,
    passes: [{ glsl: a, helpers: s, iterations: X, uniforms: Ke }],
    // A mask's copy runs its own decomposition with the mask's tables; a chain
    // the mask's curves leave idle is all zeros, so its passes are skipped too.
    mask: { maskable: !0 },
    dormantWhen: { active: 0 }
  };
}
function je() {
  return [
    W("luma", "luma detail", 70, Ge, qe, Ye),
    W("chroma-red", "red chroma detail", 71, Le, pe(0), ge[0]),
    W("chroma-blue", "blue chroma detail", 72, Le, pe(1), ge[1])
  ];
}
const G = ["L", "c", "s", "Lt", "ct"], he = (e) => `${O}.curve.${e}`, Be = (e) => `${O}.curvex.${e}`, Re = `${O}.mix`, N = 1;
function me(e) {
  return Array.isArray(e) && e.length === m && e.every((t) => typeof t == "number");
}
function le(e) {
  const t = se(U());
  for (const n of G) {
    const a = e[he(n)];
    me(a) && (t[n] = [...a]);
  }
  return t;
}
function ie(e) {
  const t = ne(F());
  for (const n of G) {
    const a = e[Be(n)];
    me(a) && (t[n] = [...a]);
  }
  return t;
}
function ue(e) {
  const t = e[Re];
  return typeof t == "number" ? t : N;
}
const We = [0, 0, 0, 0];
function Z(e, t, n, a, s) {
  const c = q(e), d = t.some((l) => l !== 0) || n.some((l) => l !== 0), f = (l) => d ? l : We;
  s[`${c}.gainA`] = f(t.slice(0, 4)), s[`${c}.gainB`] = f(t.slice(4, 8)), s[`${c}.thrA`] = f(n.slice(0, 4)), s[`${c}.thrB`] = f(n.slice(4, 8)), s[`${c}.sharpA`] = f(a.slice(0, 4)), s[`${c}.sharpB`] = f(a.slice(4, 8)), s[`${c}.active`] = d ? 1 : 0;
}
function K(e, t, n) {
  const a = {};
  for (const l of G)
    a[he(l)] = [...e[l]], a[Be(l)] = [...t[l]];
  a[Re] = n;
  const s = Array.from({ length: X }, (l, v) => He(e, t, v, n)), c = Xe(e, t, n), d = s.map((l) => l.gainC), f = s.map((l) => l.thrC);
  return Z("luma", s.map((l) => l.gainL), s.map((l) => l.thrL), c, a), Z("chroma-red", d, f, c, a), Z("chroma-blue", d, f, c, a), a;
}
function be(e) {
  return !G.some((t) => me(e[he(t)])) || de.every((t) => `${q(t)}.active` in e) ? null : K(le(e), ie(e), ue(e));
}
const S = m - 1, i = (e) => Array.from({ length: m }, (t, n) => e(n)), x = (e) => ({ ...U(), ...e }), Ze = (e, t) => Math.exp(-((1 - e) * (1 - e)) / (t * t)) / (2 * t * Math.sqrt(Math.PI)), Je = 3 / S, Qe = (e, t, n) => {
  const a = (s) => [0.5, 1, 2].slice(0, e).reduce((c, d) => c + Ze(s, d * Je), 0);
  return x({
    L: i((s) => 0.5 + a(s / S) / t),
    s: i((s) => 0.5 + a(s / S) / t),
    Lt: i((s) => a(s / S) / n),
    ct: i((s) => a(s / S) / n)
  });
}, et = [
  [3, 16, 128],
  [2, 24, 192],
  [1, 32, 128]
], tt = [
  ["large", 3],
  ["medium", 2],
  ["fine", 1]
], Se = [
  { id: "flat", label: "Flat (reset)", build: () => U() },
  {
    id: "coarse",
    label: "Coarse",
    build: () => x({
      L: i((e) => Math.max(0.5, 0.75 - 0.5 * e / S)),
      c: i((e) => Math.max(0.5, 0.55 - 0.5 * e / S)),
      s: i((e) => Math.min(0.5, 0.2 + 0.35 * e / S))
    })
  },
  {
    id: "denoise-sharpen",
    label: "Denoise & sharpen",
    build: () => x({
      L: i((e) => 0.5 + 0.25 * e / m),
      Lt: i((e) => 0.2 * e / m),
      ct: i((e) => 0.3 * e / m)
    })
  },
  {
    id: "sharpen",
    label: "Sharpen",
    build: () => x({ L: i((e) => 0.5 + 0.25 * e / m) })
  },
  {
    id: "denoise-chroma",
    label: "Denoise chroma",
    build: () => x({
      s: i(() => 0),
      ct: i((e) => Math.max(0, 0.6 * e / m - 0.3))
    })
  },
  {
    id: "denoise",
    label: "Denoise",
    build: () => x({
      Lt: i((e) => 0.2 * e / m),
      ct: i((e) => 0.3 * e / m)
    })
  },
  {
    id: "bloom",
    label: "Bloom",
    build: () => x({
      L: i((e) => e === 0 ? 0.5 : Math.min(0.5, 0.3 + 0.35 * e / S)),
      s: i(() => 0)
    })
  },
  {
    id: "clarity",
    label: "Clarity (local contrast)",
    build: () => x({ L: i(() => 0.6), c: i(() => 0.55), s: i(() => 0) })
  },
  ...et.flatMap(
    ([e, t, n]) => tt.map(([a, s]) => ({
      id: `deblur-${a}-${e}`,
      label: `Deblur · ${a} blur · strength ${e}`,
      build: () => Qe(s, t, n)
    }))
  )
], J = "Contrast Equalizer", Q = [
  {
    key: "luma",
    label: "Luma",
    title: "Lightness detail at each scale, and the noise threshold that smooths it",
    primary: "L",
    thr: "Lt"
  },
  {
    key: "chroma",
    label: "Chroma",
    title: "Colour detail at each scale, and the noise threshold that smooths it",
    primary: "c",
    thr: "ct"
  },
  {
    key: "edges",
    label: "Edges",
    title: "How strongly each scale holds back at edges, trading crisp edges against halos",
    primary: "s",
    thr: null
  }
], k = {
  L: "luma curve",
  Lt: "luma threshold",
  c: "chroma curve",
  ct: "chroma threshold",
  s: "edges curve"
}, ee = (e) => k[e].replace(/^./, (t) => t.toUpperCase()), at = 0.01, Ce = 100, xe = (e) => Math.round(e * Ce) / Ce, A = ["L", "Lt", "c", "ct", "s"], st = { L: { curve: 1 }, Lt: void 0, c: { curve: 3 }, ct: void 0, s: 0 }, nt = 1 / m, ot = [0.25 / m, 1], ct = 0.1;
function rt(e) {
  const [t, n] = e === "Lt" || e === "ct" ? ["smooth", "noisy"] : e === "s" ? ["bold", "dull"] : ["contrasty", "smooth"];
  return { left: "coarse", right: "fine", top: t, bottom: n };
}
function lt(e, t, n) {
  e.fillStyle = n, e.globalAlpha = ct;
  for (let a = 1; a < P.length; a += 2) {
    const s = t.x(Math.min(P[a - 1], P[a])), c = t.x(Math.max(P[a - 1], P[a]));
    e.fillRect(s, t.top, c - s, t.height);
  }
  e.globalAlpha = 1;
}
const it = "Drag to shape the curve · wheel sets the radius · drag under the graph to move a node · double-click resets the curve", ut = "Strength of the whole effect: 0 is off, 1 is the curves as drawn, higher strengthens them", dt = "Replaces the curves, the node positions and the mix";
function ye() {
  const e = g().react, { useState: t } = e, { BandCurveEditor: n, Slider: a } = g().components, { SegmentedControl: s, Select: c, Stack: d, useResolvedTokens: f } = g().ui, l = f(), v = g().stores.useSettings((o) => o.colourInControls), L = g().develop.useParamScope(), C = L.getParams(), R = le(C), I = ie(C), _ = ue(C), [z, b] = t(() => g().settings.get("channel", "luma")), [B, fe] = t("L"), [$e, we] = t(() => g().settings.get("radius", nt)), h = Q.find((o) => o.key === z), V = B === h.primary || B === h.thr ? B : h.primary, $ = (o, r, u = _) => L.setParams(K(o, r, u)), w = (o, r) => L.commit(`${J}: ${o}`, { detail: r }), Y = () => {
    const o = L.getParams();
    return { curves: le(o), xs: ie(o), mix: ue(o) };
  }, Me = {
    L: void 0,
    Lt: void 0,
    c: v ? l.labelYellow : void 0,
    ct: v ? l.labelYellow : void 0,
    s: v ? l.labelBlue : void 0
  }, De = A.map((o) => {
    const r = _ === 1 ? null : Ae(o, I[o], R[o], _);
    return {
      values: R[o],
      label: k[o],
      color: Me[o],
      baseline: y[o],
      pickable: o === h.primary || o === h.thr,
      fill: st[o],
      evaluate: (u, p) => ce(I[o], p, u),
      evaluateAtRest: r ? (u) => ce(r.xs, r.ys, u) : void 0
    };
  }), Te = D(s, {
    value: z,
    size: "sm",
    options: Q.map((o) => ({ value: o.key, label: o.label, title: o.title })),
    onChange: (o) => {
      const r = Q.find((u) => u.key === o);
      b(r.key), fe(r.primary), g().settings.set("channel", r.key);
    }
  }), ke = D(n, {
    label: `${J} ${k[V]}`,
    positions: I[h.primary],
    curves: De,
    active: A.indexOf(V),
    onActiveChange: (o) => fe(A[o]),
    radius: $e,
    radiusBounds: ot,
    onRadiusChange: (o) => {
      we(o), g().settings.set("radius", o);
    },
    labels: rt(V),
    title: it,
    paintBackground: (o, r) => lt(o, r, l.textSecondary),
    onChange: (o, r) => {
      const u = Y(), p = se(u.curves);
      p[A[r]] = o, $(p, u.xs, u.mix);
    },
    // The tab's boost and threshold curves share their node positions
    // (darktable moves both); the end nodes stay put.
    onPositionsChange: (o) => {
      const r = Y(), u = r.xs[h.primary], p = ne(r.xs);
      p[h.primary] = o, h.thr && (p[h.thr] = p[h.thr].map((M, j) => o[j] !== u[j] ? o[j] : M)), $(r.curves, p, r.mix);
    },
    onCommit: (o, r) => {
      o === "position" ? w(`${h.key} node position`, ee(h.primary)) : w(k[A[r]], ee(A[r]));
    },
    // Resets the active curve's values. The node positions are the tab's,
    // shared by its boost and threshold curves, so both reset, or the other
    // curve's nodes would sit off the strip's marks.
    onReset: (o) => {
      const r = A[o], u = Y(), p = se(u.curves);
      p[r] = Array.from({ length: m }, () => y[r]);
      const M = ne(u.xs);
      M[h.primary] = [...H], h.thr && (M[h.thr] = [...H]), $(p, M, u.mix), w(`reset ${k[r]}`, ee(r));
    }
  }), Ne = D(c, {
    value: "",
    placeholder: "Presets",
    ariaLabel: `${J} presets`,
    title: dt,
    onChange: (o) => {
      const r = Se.find((u) => u.id === o);
      r && ($(r.build(), F(), N), w(r.label, "Curves and mix"));
    },
    options: Se.map((o) => ({ value: o.id, label: o.label }))
  });
  return D(
    d,
    // The dock gives a panel no inset of its own and core panels sit 12px in;
    // the Masking panel's Adjust card already pads its rows.
    { gap: 6, style: L.maskId === null ? { padding: 12 } : void 0 },
    Te,
    ke,
    D(a, {
      label: "Mix",
      title: ut,
      value: xe(_),
      min: 0,
      max: 3,
      step: at,
      defaultValue: N,
      onChange: (o) => $(R, I, xe(o)),
      onCommit: () => w("mix")
    }),
    Ne
  );
}
const ht = `${O}.panel`;
function Ee(e, t) {
  if (!t || e.params.masks !== t.params.masks)
    for (const a of e.params.masks) {
      if (t != null && t.params.masks.some((c) => c.id === a.id && c.bag === a.bag)) continue;
      const s = a.bag ? be(a.bag) : null;
      s && e.updateMaskBag(a.id, s);
    }
  if (t && e.paramBag === t.paramBag) return;
  const n = be(e.paramBag);
  n && e.setDynParams(n);
}
let E = null;
function mt(e) {
  const t = e.stores.useDevelopStore.getState();
  t.setDynParams(K(U(), F(), N)), t.commitEdit("Contrast Equalizer reset", { detail: "All settings" });
}
function ft(e) {
  Ue(e);
  for (const t of je()) e.registerProcessingStage(t);
  e.registerPanel({
    id: ht,
    title: "Contrast Equalizer",
    component: ye,
    defaultDock: { module: "develop", direction: "right", order: 7, width: 268 },
    modules: ["develop"],
    onReset: () => mt(e),
    // The same panel edits a mask's curves in the Masking panel's Adjust tab.
    // It writes the curves and every chain's tables together, so it owns both.
    mask: { component: ye, owns: Object.keys(K(U(), F(), N)) }
  }), E == null || E(), E = e.stores.useDevelopStore.subscribe(Ee), Ee(e.stores.useDevelopStore.getState(), null);
}
function vt() {
  E == null || E(), E = null;
  for (const e of de) g().unregisterProcessingStage(q(e));
}
export {
  ft as activate,
  vt as deactivate
};
//# sourceMappingURL=index.js.map
