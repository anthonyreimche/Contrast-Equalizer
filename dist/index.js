let ae = null, se = null;
function ze(e) {
  ae = e.react, se = e;
}
function g() {
  if (!se) throw new Error("[contrast-equalizer] api used before activate()");
  return se;
}
function Oe() {
  if (!ae) throw new Error("[contrast-equalizer] runtime used before activate()");
  return ae;
}
function k(e, t, ...o) {
  return Oe().createElement(e, t, ...o);
}
const f = 6, X = Array.from({ length: f }, (e, t) => t / (f - 1)), E = {
  L: 0.5,
  c: 0.5,
  s: 0.5,
  Lt: 0,
  ct: 0
}, He = ["L", "c", "s", "Lt", "ct"];
function z() {
  const e = (t) => Array.from({ length: f }, () => t);
  return {
    L: e(E.L),
    c: e(E.c),
    s: e(E.s),
    Lt: e(E.Lt),
    ct: e(E.ct)
  };
}
function q() {
  const e = {};
  for (const t of He) e[t] = [...X];
  return e;
}
function ne(e) {
  return { L: [...e.L], c: [...e.c], s: [...e.s], Lt: [...e.Lt], ct: [...e.ct] };
}
function oe(e) {
  return { L: [...e.L], c: [...e.c], s: [...e.s], Lt: [...e.Lt], ct: [...e.ct] };
}
const F = 8, $ = Array.from(
  { length: F },
  (e, t) => 1 - (t + 0.5) / F
);
function ce(e) {
  return e < 0 ? 0 : e > 1 ? 1 : e;
}
function re(e, t, o) {
  const a = t.length;
  let s = a - 2;
  for (let S = 0; S < a - 2; S++)
    if (o < e[S + 1]) {
      s = S;
      break;
    }
  const c = (S, H) => (t[H] - t[S]) / (e[H] - e[S]), h = s === 0 ? c(0, 1) : c(s - 1, s + 1), v = s === a - 2 ? c(a - 2, a - 1) : c(s, s + 2), l = e[s + 1] - e[s], L = (o - e[s]) / l, u = L * L, b = u * L, R = 2 * b - 3 * u + 1, w = b - 2 * u + L, I = -2 * b + 3 * u, _ = b - u;
  return ce(R * t[s] + w * l * h + I * t[s + 1] + _ * l * v);
}
function Pe(e, t, o, a) {
  if (a === 1) return { xs: t, ys: o };
  const s = E[e];
  return {
    xs: t.map((c, h) => ce(c + (a - 1) * (c - X[h]))),
    ys: o.map((c) => ce(c + (a - 1) * (c - s)))
  };
}
function N(e, t, o, a, s) {
  const { xs: c, ys: h } = Pe(o, t[o], e[o], s);
  return re(c, h, a);
}
function Xe(e, t, o, a) {
  const s = $[o], c = N(e, t, "L", s, a), h = N(e, t, "c", s, a), v = N(e, t, "Lt", s, a), l = N(e, t, "ct", s, a), L = Math.pow(2, -7 * (1 - s));
  return {
    gainL: 2 * c * (2 * c) - 1,
    gainC: 2 * h * (2 * h) - 1,
    thrL: L * 10 * v,
    thrC: L * 20 * l
  };
}
function Fe(e, t, o) {
  return $.map((a) => 25e-4 * N(e, t, "s", a, o));
}
const O = "contrast-equalizer", he = ["luma", "chroma-red", "chroma-blue"];
function Le(e) {
  let t = 0;
  for (let o = 0; o < e.length; o++) t = (t << 5) - t + e.charCodeAt(o) | 0;
  return (t >>> 0).toString(36).slice(0, 4);
}
const qe = (() => {
  const e = {}, t = /* @__PURE__ */ new Set();
  for (const o of he) {
    const a = `${O}.${o}`;
    let s = a;
    for (let c = 1; t.has(Le(s)) && c < 1e3; c++) s = `${a}-${c}`;
    t.add(Le(s)), e[o] = s;
  }
  return e;
})(), G = (e) => qe[e], $e = "0.2126", le = "0.7152", Ie = "0.0722", _e = `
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
`, Ge = `${_e}
vec3 ceState(vec2 uv) {
  vec3 p = readPrev(uv);
  return uPassIndex == 0 ? vec3(luma(p), 0.0, 0.0) : p;
}
float ceCoarse(vec3 st) { return (st.x + st.y) * 100.0; }
`, Ke = `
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
vec3 ceChroma(vec2 ab) { return vec3(ab.x, -(${$e} * ab.x + ${Ie} * ab.y) / ${le}, ab.y); }
`, ge = `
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
`, Ve = ["gainA", "gainB", "thrA", "thrB", "sharpA", "sharpB"].map(
  (e) => ({ key: e, glslType: "vec4", default: [0, 0, 0, 0] })
), Ye = [
  { key: "active", glslType: "float", default: 0, label: "In use" }
], je = "lin += vec3(stageResult.x * active);", be = {
  0: `{
  float d = stageResult.x * active;
  lin += vec3(d, -d * (${$e} / ${le}), 0.0);
}`,
  1: `{
  float d = stageResult.x * active;
  lin += vec3(0.0, -d * (${Ie} / ${le}), d);
}`
};
function J(e, t, o, a, s, c) {
  return {
    id: G(e),
    name: `Contrast Equalizer · ${t}`,
    // Scene-linear, after exposure/white balance; the three changes are
    // additive so their order among themselves doesn't matter.
    phase: "scene-linear",
    priority: o,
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
    uniforms: Ye,
    passes: [{ glsl: a, helpers: s, iterations: F, uniforms: Ve }],
    // A mask's copy runs its own decomposition with the mask's tables; a chain
    // the mask's curves leave idle is all zeros, so its passes are skipped too.
    mask: { maskable: !0 },
    dormantWhen: { active: 0 }
  };
}
function We() {
  return [
    J("luma", "luma detail", 70, Ke, Ge, je),
    J("chroma-red", "red chroma detail", 71, ge, pe(0), be[0]),
    J("chroma-blue", "blue chroma detail", 72, ge, pe(1), be[1])
  ];
}
const K = ["L", "c", "s", "Lt", "ct"], me = (e) => `${O}.curve.${e}`, Be = (e) => `${O}.curvex.${e}`, Re = `${O}.mix`, U = 1;
function fe(e) {
  return Array.isArray(e) && e.length === f && e.every((t) => typeof t == "number");
}
function ie(e) {
  const t = ne(z());
  for (const o of K) {
    const a = e[me(o)];
    fe(a) && (t[o] = [...a]);
  }
  return t;
}
function ue(e) {
  const t = oe(q());
  for (const o of K) {
    const a = e[Be(o)];
    fe(a) && (t[o] = [...a]);
  }
  return t;
}
function de(e) {
  const t = e[Re];
  return typeof t == "number" ? t : U;
}
const Ze = [0, 0, 0, 0];
function Q(e, t, o, a, s) {
  const c = G(e), h = t.some((l) => l !== 0) || o.some((l) => l !== 0), v = (l) => h ? l : Ze;
  s[`${c}.gainA`] = v(t.slice(0, 4)), s[`${c}.gainB`] = v(t.slice(4, 8)), s[`${c}.thrA`] = v(o.slice(0, 4)), s[`${c}.thrB`] = v(o.slice(4, 8)), s[`${c}.sharpA`] = v(a.slice(0, 4)), s[`${c}.sharpB`] = v(a.slice(4, 8)), s[`${c}.active`] = h ? 1 : 0;
}
function V(e, t, o) {
  const a = {};
  for (const l of K)
    a[me(l)] = [...e[l]], a[Be(l)] = [...t[l]];
  a[Re] = o;
  const s = Array.from({ length: F }, (l, L) => Xe(e, t, L, o)), c = Fe(e, t, o), h = s.map((l) => l.gainC), v = s.map((l) => l.thrC);
  return Q("luma", s.map((l) => l.gainL), s.map((l) => l.thrL), c, a), Q("chroma-red", h, v, c, a), Q("chroma-blue", h, v, c, a), a;
}
function Se(e) {
  return !K.some((t) => fe(e[me(t)])) || he.every((t) => `${G(t)}.active` in e) ? null : V(ie(e), ue(e), de(e));
}
const y = f - 1, i = (e) => Array.from({ length: f }, (t, o) => e(o)), x = (e) => ({ ...z(), ...e }), Je = (e, t) => Math.exp(-((1 - e) * (1 - e)) / (t * t)) / (2 * t * Math.sqrt(Math.PI)), Qe = 3 / y, et = (e, t, o) => {
  const a = (s) => [0.5, 1, 2].slice(0, e).reduce((c, h) => c + Je(s, h * Qe), 0);
  return x({
    L: i((s) => 0.5 + a(s / y) / t),
    s: i((s) => 0.5 + a(s / y) / t),
    Lt: i((s) => a(s / y) / o),
    ct: i((s) => a(s / y) / o)
  });
}, tt = [
  [3, 16, 128],
  [2, 24, 192],
  [1, 32, 128]
], at = [
  ["large", 3],
  ["medium", 2],
  ["fine", 1]
], Ce = [
  { id: "flat", label: "Flat (reset)", build: () => z() },
  {
    id: "coarse",
    label: "Coarse",
    build: () => x({
      L: i((e) => Math.max(0.5, 0.75 - 0.5 * e / y)),
      c: i((e) => Math.max(0.5, 0.55 - 0.5 * e / y)),
      s: i((e) => Math.min(0.5, 0.2 + 0.35 * e / y))
    })
  },
  {
    id: "denoise-sharpen",
    label: "Denoise & sharpen",
    build: () => x({
      L: i((e) => 0.5 + 0.25 * e / f),
      Lt: i((e) => 0.2 * e / f),
      ct: i((e) => 0.3 * e / f)
    })
  },
  {
    id: "sharpen",
    label: "Sharpen",
    build: () => x({ L: i((e) => 0.5 + 0.25 * e / f) })
  },
  {
    id: "denoise-chroma",
    label: "Denoise chroma",
    build: () => x({
      s: i(() => 0),
      ct: i((e) => Math.max(0, 0.6 * e / f - 0.3))
    })
  },
  {
    id: "denoise",
    label: "Denoise",
    build: () => x({
      Lt: i((e) => 0.2 * e / f),
      ct: i((e) => 0.3 * e / f)
    })
  },
  {
    id: "bloom",
    label: "Bloom",
    build: () => x({
      L: i((e) => e === 0 ? 0.5 : Math.min(0.5, 0.3 + 0.35 * e / y)),
      s: i(() => 0)
    })
  },
  {
    id: "clarity",
    label: "Clarity (local contrast)",
    build: () => x({ L: i(() => 0.6), c: i(() => 0.55), s: i(() => 0) })
  },
  ...tt.flatMap(
    ([e, t, o]) => at.map(([a, s]) => ({
      id: `deblur-${a}-${e}`,
      label: `Deblur · ${a} blur · strength ${e}`,
      message: { key: `Deblur · ${a} blur · strength {strength}`, values: { strength: e } },
      build: () => et(s, t, o)
    }))
  )
], B = "Contrast Equalizer", ee = [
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
], C = {
  L: "luma curve",
  Lt: "luma threshold",
  c: "chroma curve",
  ct: "chroma threshold",
  s: "edges curve"
}, st = {
  L: `${B} ${C.L}`,
  Lt: `${B} ${C.Lt}`,
  c: `${B} ${C.c}`,
  ct: `${B} ${C.ct}`,
  s: `${B} ${C.s}`
}, te = (e) => C[e].replace(/^./, (t) => t.toUpperCase()), nt = 0.01, ye = 100, xe = (e) => Math.round(e * ye) / ye, P = ["L", "Lt", "c", "ct", "s"], ot = { L: { curve: 1 }, Lt: void 0, c: { curve: 3 }, ct: void 0, s: 0 }, ct = 1 / f, rt = [0.25 / f, 1], lt = 0.1;
function it(e) {
  const [t, o] = e === "Lt" || e === "ct" ? ["smooth", "noisy"] : e === "s" ? ["bold", "dull"] : ["contrasty", "smooth"];
  return { left: "coarse", right: "fine", top: t, bottom: o };
}
const ut = (e, t) => ({ left: t(e.left), right: t(e.right), top: t(e.top), bottom: t(e.bottom) });
function dt(e, t, o) {
  e.fillStyle = o, e.globalAlpha = lt;
  for (let a = 1; a < $.length; a += 2) {
    const s = t.x(Math.min($[a - 1], $[a])), c = t.x(Math.max($[a - 1], $[a]));
    e.fillRect(s, t.top, c - s, t.height);
  }
  e.globalAlpha = 1;
}
const ht = "Drag to shape the curve · wheel sets the radius · drag under the graph to move a node · double-click resets the curve", mt = "Strength of the whole effect: 0 is off, 1 is the curves as drawn, higher strengthens them", ft = "Replaces the curves, the node positions and the mix";
function Ee() {
  const e = g().react, { useState: t } = e, { BandCurveEditor: o, Slider: a } = g().components, { SegmentedControl: s, Select: c, Stack: h, useResolvedTokens: v } = g().ui, l = v(), L = g().stores.useSettings((n) => n.colourInControls), u = g().i18n.useT(), b = g().develop.useParamScope(), R = b.getParams(), w = ie(R), I = ue(R), _ = de(R), [S, H] = t(() => g().settings.get("channel", "luma")), [Y, ve] = t("L"), [we, De] = t(() => g().settings.get("radius", ct)), m = ee.find((n) => n.key === S), j = Y === m.primary || Y === m.thr ? Y : m.primary, D = (n, r, d = _) => b.setParams(V(n, r, d)), M = (n, r) => b.commit(`${B}: ${n}`, { detail: r }), W = () => {
    const n = b.getParams();
    return { curves: ie(n), xs: ue(n), mix: de(n) };
  }, Me = {
    L: void 0,
    Lt: void 0,
    c: L ? l.labelYellow : void 0,
    ct: L ? l.labelYellow : void 0,
    s: L ? l.labelBlue : void 0
  }, Te = P.map((n) => {
    const r = _ === 1 ? null : Pe(n, I[n], w[n], _);
    return {
      values: w[n],
      label: u(C[n]),
      color: Me[n],
      baseline: E[n],
      pickable: n === m.primary || n === m.thr,
      fill: ot[n],
      evaluate: (d, p) => re(I[n], p, d),
      evaluateAtRest: r ? (d) => re(r.xs, r.ys, d) : void 0
    };
  }), ke = k(s, {
    value: S,
    size: "sm",
    options: ee.map((n) => ({ value: n.key, label: u(n.label), title: u(n.title) })),
    onChange: (n) => {
      const r = ee.find((d) => d.key === n);
      H(r.key), ve(r.primary), g().settings.set("channel", r.key);
    }
  }), Ne = k(o, {
    label: u(st[j]),
    positions: I[m.primary],
    curves: Te,
    active: P.indexOf(j),
    onActiveChange: (n) => ve(P[n]),
    radius: we,
    radiusBounds: rt,
    onRadiusChange: (n) => {
      De(n), g().settings.set("radius", n);
    },
    labels: ut(it(j), u),
    title: u(ht),
    paintBackground: (n, r) => dt(n, r, l.textSecondary),
    onChange: (n, r) => {
      const d = W(), p = ne(d.curves);
      p[P[r]] = n, D(p, d.xs, d.mix);
    },
    // The tab's boost and threshold curves share their node positions
    // (darktable moves both); the end nodes stay put.
    onPositionsChange: (n) => {
      const r = W(), d = r.xs[m.primary], p = oe(r.xs);
      p[m.primary] = n, m.thr && (p[m.thr] = p[m.thr].map((T, Z) => n[Z] !== d[Z] ? n[Z] : T)), D(r.curves, p, r.mix);
    },
    onCommit: (n, r) => {
      n === "position" ? M(`${m.key} node position`, te(m.primary)) : M(C[P[r]], te(P[r]));
    },
    // Resets the active curve's values. The node positions are the tab's,
    // shared by its boost and threshold curves, so both reset, or the other
    // curve's nodes would sit off the strip's marks.
    onReset: (n) => {
      const r = P[n], d = W(), p = ne(d.curves);
      p[r] = Array.from({ length: f }, () => E[r]);
      const T = oe(d.xs);
      T[m.primary] = [...X], m.thr && (T[m.thr] = [...X]), D(p, T, d.mix), M(`reset ${C[r]}`, te(r));
    }
  }), Ue = k(c, {
    value: "",
    placeholder: u("Presets"),
    ariaLabel: u("Contrast Equalizer presets"),
    title: u(ft),
    onChange: (n) => {
      const r = Ce.find((d) => d.id === n);
      r && (D(r.build(), q(), U), M(r.label, "Curves and mix"));
    },
    options: Ce.map((n) => ({ value: n.id, label: n.message ? u(n.message.key, n.message.values) : u(n.label) }))
  });
  return k(
    h,
    // The dock gives a panel no inset of its own and core panels sit 12px in;
    // the Masking panel's Adjust card already pads its rows.
    { gap: 6, style: b.maskId === null ? { padding: 12 } : void 0 },
    ke,
    Ne,
    k(a, {
      label: u("Mix"),
      title: u(mt),
      value: xe(_),
      min: 0,
      max: 3,
      step: nt,
      defaultValue: U,
      onChange: (n) => D(w, I, xe(n)),
      onCommit: () => M("mix")
    }),
    Ue
  );
}
const vt = `${O}.panel`;
function Ae(e, t) {
  if (!t || e.params.masks !== t.params.masks)
    for (const a of e.params.masks) {
      if (t != null && t.params.masks.some((c) => c.id === a.id && c.bag === a.bag)) continue;
      const s = a.bag ? Se(a.bag) : null;
      s && e.updateMaskBag(a.id, s);
    }
  if (t && e.paramBag === t.paramBag) return;
  const o = Se(e.paramBag);
  o && e.setDynParams(o);
}
let A = null;
function Lt(e) {
  const t = e.stores.useDevelopStore.getState();
  t.setDynParams(V(z(), q(), U)), t.commitEdit("Contrast Equalizer reset", { detail: "All settings" });
}
function pt(e) {
  ze(e);
  for (const t of We()) e.registerProcessingStage(t);
  e.registerPanel({
    id: vt,
    title: "Contrast Equalizer",
    component: Ee,
    defaultDock: { module: "develop", direction: "right", order: 7, width: 268 },
    modules: ["develop"],
    onReset: () => Lt(e),
    // The same panel edits a mask's curves in the Masking panel's Adjust tab.
    // It writes the curves and every chain's tables together, so it owns both.
    mask: { component: Ee, owns: Object.keys(V(z(), q(), U)) }
  }), A == null || A(), A = e.stores.useDevelopStore.subscribe(Ae), Ae(e.stores.useDevelopStore.getState(), null);
}
function gt() {
  A == null || A(), A = null;
  for (const e of he) g().unregisterProcessingStage(G(e));
}
export {
  pt as activate,
  gt as deactivate
};
//# sourceMappingURL=index.js.map
