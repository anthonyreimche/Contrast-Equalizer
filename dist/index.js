let Ee = null, Re = null;
function wt(e) {
  Ee = e.react, Re = e;
}
function X() {
  if (!Re) throw new Error("[contrast-equalizer] api used before activate()");
  return Re;
}
function Et() {
  if (!Ee) throw new Error("[contrast-equalizer] runtime used before activate()");
  return Ee;
}
function Z(e, t, ...s) {
  return Et().createElement(e, t, ...s);
}
const p = 6, he = Array.from({ length: p }, (e, t) => t / (p - 1)), j = {
  L: 0.5,
  c: 0.5,
  s: 0.5,
  Lt: 0,
  ct: 0
}, Rt = ["L", "c", "s", "Lt", "ct"];
function re() {
  const e = (t) => Array.from({ length: p }, () => t);
  return {
    L: e(j.L),
    c: e(j.c),
    s: e(j.s),
    Lt: e(j.Lt),
    ct: e(j.ct)
  };
}
function ve() {
  const e = {};
  for (const t of Rt) e[t] = [...he];
  return e;
}
function Q(e) {
  return { L: [...e.L], c: [...e.c], s: [...e.s], Lt: [...e.Lt], ct: [...e.ct] };
}
function oe(e) {
  return { L: [...e.L], c: [...e.c], s: [...e.s], Lt: [...e.Lt], ct: [...e.ct] };
}
const me = 8, J = Array.from(
  { length: me },
  (e, t) => 1 - (t + 0.5) / me
);
function Me(e) {
  return e < 0 ? 0 : e > 1 ? 1 : e;
}
function H(e, t, s) {
  const r = t.length;
  let n = r - 2;
  for (let y = 0; y < r - 2; y++)
    if (s < e[y + 1]) {
      n = y;
      break;
    }
  const a = (y, O) => (t[O] - t[y]) / (e[O] - e[y]), d = n === 0 ? a(0, 1) : a(n - 1, n + 1), v = n === r - 2 ? a(r - 2, r - 1) : a(n, n + 2), i = e[n + 1] - e[n], $ = (s - e[n]) / i, D = $ * $, A = D * $, b = 2 * A - 3 * D + 1, T = A - 2 * D + $, L = -2 * A + 3 * D, h = A - D;
  return Me(b * t[n] + T * i * d + L * t[n + 1] + h * i * v);
}
function Ie(e, t, s, r) {
  if (r === 1) return { xs: t, ys: s };
  const n = j[e];
  return {
    xs: t.map((a, d) => Me(a + (r - 1) * (a - he[d]))),
    ys: s.map((a) => Me(a + (r - 1) * (a - n)))
  };
}
function ne(e, t, s, r, n) {
  const { xs: a, ys: d } = Ie(s, t[s], e[s], n);
  return H(a, d, r);
}
function Mt(e, t, s, r) {
  const n = J[s], a = ne(e, t, "L", n, r), d = ne(e, t, "c", n, r), v = ne(e, t, "Lt", n, r), i = ne(e, t, "ct", n, r), $ = Math.pow(2, -7 * (1 - n));
  return {
    gainL: 2 * a * (2 * a) - 1,
    gainC: 2 * d * (2 * d) - 1,
    thrL: $ * 10 * v,
    thrC: $ * 20 * i
  };
}
function It(e, t, s) {
  return J.map((r) => 25e-4 * ne(e, t, "s", r, s));
}
const ae = "contrast-equalizer", Ne = ["luma", "chroma-red", "chroma-blue"];
function Ge(e) {
  let t = 0;
  for (let s = 0; s < e.length; s++) t = (t << 5) - t + e.charCodeAt(s) | 0;
  return (t >>> 0).toString(36).slice(0, 4);
}
const Tt = (() => {
  const e = {}, t = /* @__PURE__ */ new Set();
  for (const s of Ne) {
    const r = `${ae}.${s}`;
    let n = r;
    for (let a = 1; t.has(Ge(n)) && a < 1e3; a++) n = `${r}-${a}`;
    t.add(Ge(n)), e[s] = n;
  }
  return e;
})(), ye = (e) => Tt[e], lt = "0.2126", Te = "0.7152", ct = "0.0722", it = `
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
`, $t = `${it}
vec3 ceState(vec2 uv) {
  vec3 p = readPrev(uv);
  return uPassIndex == 0 ? vec3(luma(p), 0.0, 0.0) : p;
}
float ceCoarse(vec3 st) { return (st.x + st.y) * 100.0; }
`, _t = `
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
`, qe = (e) => `${it}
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
vec3 ceChroma(vec2 ab) { return vec3(ab.x, -(${lt} * ab.x + ${ct} * ab.y) / ${Te}, ab.y); }
`, We = `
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
`, Dt = ["gainA", "gainB", "thrA", "thrB", "sharpA", "sharpB"].map(
  (e) => ({ key: e, glslType: "vec4", default: [0, 0, 0, 0] })
), Bt = [
  { key: "active", glslType: "float", default: 0, label: "In use" }
], Nt = "lin += vec3(stageResult.x * active);", Ye = {
  0: `{
  float d = stageResult.x * active;
  lin += vec3(d, -d * (${lt} / ${Te}), 0.0);
}`,
  1: `{
  float d = stageResult.x * active;
  lin += vec3(0.0, -d * (${ct} / ${Te}), d);
}`
};
function Ae(e, t, s, r, n, a) {
  return {
    id: ye(e),
    name: `Contrast Equalizer · ${t}`,
    // Scene-linear, after exposure/white balance; the three changes are
    // additive so their order among themselves doesn't matter.
    phase: "scene-linear",
    priority: s,
    // darktable decomposes the image as edited so far. Its thresholds and edge
    // weights are absolute, so the source's decomposition rescaled to the
    // exposure would not be the same answer. A later chain's input holds the
    // earlier ones' changes: the luma change is achromatic, so the chroma
    // chains decompose the same chroma, but the B−L chain's edge weights see
    // the R−L chain's change. Version 1 decomposed the decode, the look
    // those edits were made with.
    reads: "current",
    readsCurrentFrom: 2,
    glsl: a,
    uniforms: Bt,
    passes: [{ glsl: r, helpers: n, iterations: me, uniforms: Dt }],
    // A mask's copy runs its own decomposition with the mask's tables; a chain
    // the mask's curves leave idle is all zeros, so its passes are skipped too.
    mask: { maskable: !0 },
    dormantWhen: { active: 0 }
  };
}
function Ut() {
  return [
    Ae("luma", "luma detail", 70, _t, $t, Nt),
    Ae("chroma-red", "red chroma detail", 71, We, qe(0), Ye[0]),
    Ae("chroma-blue", "blue chroma detail", 72, We, qe(1), Ye[1])
  ];
}
const ge = ["L", "c", "s", "Lt", "ct"], Ue = (e) => `${ae}.curve.${e}`, ut = (e) => `${ae}.curvex.${e}`, dt = `${ae}.mix`, se = 1;
function xe(e) {
  return Array.isArray(e) && e.length === p && e.every((t) => typeof t == "number");
}
function $e(e) {
  const t = Q(re());
  for (const s of ge) {
    const r = e[Ue(s)];
    xe(r) && (t[s] = [...r]);
  }
  return t;
}
function _e(e) {
  const t = oe(ve());
  for (const s of ge) {
    const r = e[ut(s)];
    xe(r) && (t[s] = [...r]);
  }
  return t;
}
function de(e) {
  const t = e[dt];
  return typeof t == "number" ? t : se;
}
const xt = [0, 0, 0, 0];
function Ce(e, t, s, r, n) {
  const a = ye(e), d = t.some((i) => i !== 0) || s.some((i) => i !== 0), v = (i) => d ? i : xt;
  n[`${a}.gainA`] = v(t.slice(0, 4)), n[`${a}.gainB`] = v(t.slice(4, 8)), n[`${a}.thrA`] = v(s.slice(0, 4)), n[`${a}.thrB`] = v(s.slice(4, 8)), n[`${a}.sharpA`] = v(r.slice(0, 4)), n[`${a}.sharpB`] = v(r.slice(4, 8)), n[`${a}.active`] = d ? 1 : 0;
}
function be(e, t, s) {
  const r = {};
  for (const i of ge)
    r[Ue(i)] = [...e[i]], r[ut(i)] = [...t[i]];
  r[dt] = s;
  const n = Array.from({ length: me }, (i, $) => Mt(e, t, $, s)), a = It(e, t, s), d = n.map((i) => i.gainC), v = n.map((i) => i.thrC);
  return Ce("luma", n.map((i) => i.gainL), n.map((i) => i.thrL), a, r), Ce("chroma-red", d, v, a, r), Ce("chroma-blue", d, v, a, r), r;
}
function Ve(e) {
  return !ge.some((t) => xe(e[Ue(t)])) || Ne.every((t) => `${ye(t)}.active` in e) ? null : be($e(e), _e(e), de(e));
}
const z = p - 1, P = (e) => Array.from({ length: p }, (t, s) => e(s)), W = (e) => ({ ...re(), ...e }), Xt = (e, t) => Math.exp(-((1 - e) * (1 - e)) / (t * t)) / (2 * t * Math.sqrt(Math.PI)), Ht = 3 / z, zt = (e, t, s) => {
  const r = (n) => [0.5, 1, 2].slice(0, e).reduce((a, d) => a + Xt(n, d * Ht), 0);
  return W({
    L: P((n) => 0.5 + r(n / z) / t),
    s: P((n) => 0.5 + r(n / z) / t),
    Lt: P((n) => r(n / z) / s),
    ct: P((n) => r(n / z) / s)
  });
}, Ot = [
  [3, 16, 128],
  [2, 24, 192],
  [1, 32, 128]
], Kt = [
  ["large", 3],
  ["medium", 2],
  ["fine", 1]
], je = [
  { id: "flat", label: "Flat (reset)", build: () => re() },
  {
    id: "coarse",
    label: "Coarse",
    build: () => W({
      L: P((e) => Math.max(0.5, 0.75 - 0.5 * e / z)),
      c: P((e) => Math.max(0.5, 0.55 - 0.5 * e / z)),
      s: P((e) => Math.min(0.5, 0.2 + 0.35 * e / z))
    })
  },
  {
    id: "denoise-sharpen",
    label: "Denoise & sharpen",
    build: () => W({
      L: P((e) => 0.5 + 0.25 * e / p),
      Lt: P((e) => 0.2 * e / p),
      ct: P((e) => 0.3 * e / p)
    })
  },
  {
    id: "sharpen",
    label: "Sharpen",
    build: () => W({ L: P((e) => 0.5 + 0.25 * e / p) })
  },
  {
    id: "denoise-chroma",
    label: "Denoise chroma",
    build: () => W({
      s: P(() => 0),
      ct: P((e) => Math.max(0, 0.6 * e / p - 0.3))
    })
  },
  {
    id: "denoise",
    label: "Denoise",
    build: () => W({
      Lt: P((e) => 0.2 * e / p),
      ct: P((e) => 0.3 * e / p)
    })
  },
  {
    id: "bloom",
    label: "Bloom",
    build: () => W({
      L: P((e) => e === 0 ? 0.5 : Math.min(0.5, 0.3 + 0.35 * e / z)),
      s: P(() => 0)
    })
  },
  {
    id: "clarity",
    label: "Clarity (local contrast)",
    build: () => W({ L: P(() => 0.6), c: P(() => 0.55), s: P(() => 0) })
  },
  ...Ot.flatMap(
    ([e, t, s]) => Kt.map(([r, n]) => ({
      id: `deblur-${r}-${e}`,
      label: `Deblur · ${r} blur · strength ${e}`,
      build: () => zt(n, t, s)
    }))
  )
], ue = "Contrast Equalizer", fe = [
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
], te = {
  L: "luma curve",
  Lt: "luma threshold",
  c: "chroma curve",
  ct: "chroma threshold",
  s: "edges curve"
}, Ft = 0.01, Je = 100, Ze = (e) => Math.round(e * Je) / Je;
function Gt(e) {
  const t = e.match(/\d+(?:\.\d+)?/g);
  return t ? (Number(t[0]) + Number(t[1]) + Number(t[2])) / (3 * 255) < 0.5 : !0;
}
function qt(e) {
  const t = Gt(e.surface0);
  return {
    ink: e.textSecondary,
    halo: e.surface0,
    circle: e.textPrimary,
    dotBoost: e.textMuted,
    dotThr: e.textPrimary,
    font: `bold ${e.textXs} ${e.fontFamily}`,
    fontPx: parseFloat(e.textXs) || 10,
    ch: {
      L: [153, 153, 153, 0.3],
      c: t ? [214, 140, 70, 0.4] : [102, 51, 0, 0.4],
      s: t ? [122, 160, 200, 0.4] : [26, 51, 77, 0.4]
    }
  };
}
const Qe = (e, t, s) => {
  const [r, n, a, d] = e.ch[t];
  return `rgba(${r},${n},${a},${d * (s ? 0.5 : 1)})`;
}, m = 6, we = 3, et = 2, De = 13, Wt = 2, tt = 7, x = 64, Yt = 1 / p, Vt = 0.25 / p, jt = 1, nt = 1e-3, Jt = 0.01, Zt = (e) => Jt * (e.shiftKey ? 10 : 1) * (e.ctrlKey ? 0.1 : 1), Qt = Math.floor((p - 1) / 2);
function pe(e) {
  return e < 0 ? 0 : e > 1 ? 1 : e;
}
function Be(e, t, s, r, n) {
  return e.map((a, d) => {
    const v = s - t[d], i = Math.exp(-(v * v) / (n * n));
    return pe((1 - i) * a + i * r);
  });
}
function en(e, t, s, r, n) {
  return e.map((a, d) => {
    const v = t[d] - t[s];
    return pe(a + Math.exp(-(v * v) / (n * n)) * r);
  });
}
function ot(e, t, s, r) {
  const n = oe(e);
  if (s <= 0 || s >= p - 1) return n;
  const a = e[t.primary], d = Math.min(a[s + 1] - nt, Math.max(a[s - 1] + nt, r));
  return n[t.primary][s] = d, t.thr && (n[t.thr][s] = d), n;
}
function tn(e, t, s, r, n, a, d, v, i, $, D, A, b) {
  const T = t - 2 * m, L = s - 2 * m - De, h = (c) => m + c * T, y = (c) => m + (1 - c) * L;
  e.clearRect(0, 0, t, s), e.strokeStyle = b.ink, e.lineWidth = 1, e.globalAlpha = 0.8, e.strokeRect(m, m, T, L), e.globalAlpha = 0.22;
  for (let c = 1; c < 8; c++)
    e.beginPath(), e.moveTo(h(c / 8), m), e.lineTo(h(c / 8), m + L), e.stroke(), e.beginPath(), e.moveTo(m, m + c / 8 * L), e.lineTo(m + T, m + c / 8 * L), e.stroke();
  e.fillStyle = b.ink, e.globalAlpha = 0.1;
  for (let c = 1; c < J.length; c += 2) {
    const k = h(Math.min(J[c - 1], J[c])), N = h(Math.max(J[c - 1], J[c]));
    e.fillRect(k, m, N - k, L);
  }
  e.globalAlpha = 1;
  const O = [...fe.filter((c) => c.key !== a.key), a];
  for (const c of O) {
    const k = c.key !== a.key, N = Ie(c.primary, n[c.primary], r[c.primary], v);
    if (e.beginPath(), c.thr) {
      const M = Ie(c.thr, n[c.thr], r[c.thr], v);
      e.moveTo(h(1), y(H(M.xs, M.ys, 1)));
      for (let E = x - 2; E >= 0; E--) {
        const B = E / (x - 1);
        e.lineTo(h(B), y(H(M.xs, M.ys, B)));
      }
      for (let E = 0; E < x; E++) {
        const B = E / (x - 1);
        e.lineTo(h(B), y(H(N.xs, N.ys, B)));
      }
    } else {
      e.moveTo(h(0), y(0));
      for (let M = 0; M < x; M++) {
        const E = M / (x - 1);
        e.lineTo(h(E), y(H(N.xs, N.ys, E)));
      }
      e.lineTo(h(1), y(0));
    }
    e.closePath();
    const F = Qe(b, c.primary, k);
    e.strokeStyle = F, e.fillStyle = F, e.lineWidth = 2, e.stroke(), e.fill();
  }
  if (($ || i !== null && !i.strip && i.y > 0) && i) {
    const c = n[d], k = r[d];
    e.lineWidth = 1;
    const N = d === a.primary ? b.dotBoost : b.dotThr;
    for (let C = 0; C < p; C++)
      e.beginPath(), e.arc(h(c[C]), y(k[C]), we, 0, Math.PI * 2), e.strokeStyle = N, e.fillStyle = N, A === C ? e.fill() : e.stroke();
    const F = Be(k, c, i.x, 1, D), M = Be(k, c, i.x, 0, D);
    e.beginPath();
    for (let C = 0; C < x; C++) {
      const U = C / (x - 1), G = H(c, F, U);
      C === 0 ? e.moveTo(h(U), y(G)) : e.lineTo(h(U), y(G));
    }
    for (let C = x - 1; C >= 0; C--) {
      const U = C / (x - 1);
      e.lineTo(h(U), y(H(c, M, U)));
    }
    e.closePath(), e.fillStyle = Qe(b, a.primary, !1), e.fill(), e.beginPath(), e.arc(h(i.x), y(H(c, k, i.x)), D * T, 0, Math.PI * 2), e.strokeStyle = b.circle, e.lineWidth = 1, e.stroke(), e.font = b.font, e.textAlign = "center", e.textBaseline = "middle", e.lineJoin = "round";
    const E = (C, U, G, le) => {
      e.save(), e.translate(U, G), le && e.rotate(-Math.PI / 2), e.globalAlpha = 1, e.strokeStyle = b.halo, e.lineWidth = 3, e.strokeText(C, 0, 0), e.globalAlpha = 0.85, e.fillStyle = b.ink, e.fillText(C, 0, 0), e.restore();
    }, B = we + et + b.fontPx / 2;
    E("coarse", m + B, m + L * 0.5, !0), E("fine", m + T - B, m + L * 0.5, !0);
    const [_, Le] = d === "Lt" || d === "ct" ? ["smooth", "noisy"] : d === "s" ? ["bold", "dull"] : ["contrasty", "smooth"], I = et + b.fontPx / 2 + 2;
    E(_, m + T / 2, m + I, !1), E(Le, m + T / 2, m + L - I, !1), e.globalAlpha = 1;
  }
  e.strokeStyle = b.ink, e.fillStyle = b.ink, e.globalAlpha = 0.9, e.lineWidth = 1;
  const K = m + L + we + Wt;
  for (let c = 1; c < p - 1; c++) {
    const k = h(n[a.primary][c]);
    e.beginPath(), e.moveTo(k - 3.5, K + tt), e.lineTo(k, K), e.lineTo(k + 3.5, K + tt), e.closePath(), A === c ? e.fill() : e.stroke();
  }
  e.globalAlpha = 1;
}
const st = "Drag to shape the curve · wheel sets the radius · drag under the graph to move a node · double-click resets the curve", nn = "Focused: the arrow keys move the selected node (Shift ×10, Ctrl ×0.1), Page Up and Page Down select the next or previous node, Home and End the first or last, T switches between the boost and threshold curves", on = "Strength of the whole effect: 0 is off, 1 is the curves as drawn, higher strengthens them", sn = "Replaces the curves, the node positions and the mix";
function rt() {
  const e = X().react, { useState: t, useRef: s, useEffect: r } = e, n = X().components.Slider, { SegmentedControl: a, Select: d, Stack: v, tokens: i, useResolvedTokens: $ } = X().ui, D = $(), A = X().accessibility.useKeyboardCanvasEditing(), b = X().develop.useParamScope(), T = b.getParams(), L = $e(T), h = _e(T), y = de(T), [O, Xe] = t(() => X().settings.get("channel", "luma")), [K, c] = t("L"), [k, N] = t(() => X().settings.get("radius", Yt)), [F, M] = t(null), [E, B] = t(-1), [_, Le] = t({ w: 240, h: 160 }), [I, C] = t(Qt), [U, G] = t(!1), le = s(null), Se = s(null), q = s(null), He = s(k);
  He.current = k;
  const ke = s(!1), ce = s(null), g = fe.find((o) => o.key === O), R = K === g.primary || K === g.thr ? K : g.primary, ie = A && U, ze = F ?? (ie ? { x: h[R][I], y: L[R][I], strip: !1 } : null), ft = F ? E : ie ? I : -1;
  r(() => {
    const o = le.current;
    if (!o) return;
    const l = new ResizeObserver((f) => {
      const S = f[0].contentRect.width;
      S > 0 && Le({ w: Math.round(S), h: Math.round(S * 0.6) + De });
    });
    return l.observe(o), () => l.disconnect();
  }, []), r(() => {
    const o = Se.current;
    if (!o) return;
    const l = (f) => {
      f.preventDefault();
      const S = 1 - 0.1 * Math.sign(f.deltaY), u = Math.min(jt, Math.max(Vt, He.current * S));
      N(u), X().settings.set("radius", u);
    };
    return o.addEventListener("wheel", l, { passive: !1 }), () => o.removeEventListener("wheel", l);
  }, []), r(() => {
    const o = Se.current;
    if (!o) return;
    const l = window.devicePixelRatio || 1;
    o.width = _.w * l, o.height = _.h * l;
    const f = o.getContext("2d");
    if (!f) return;
    f.setTransform(l, 0, 0, l, 0, 0);
    const S = ze !== null || q.current !== null;
    tn(
      f,
      _.w,
      _.h,
      L,
      h,
      g,
      R,
      S ? 1 : y,
      ze,
      q.current !== null,
      k,
      ft,
      qt(D)
    );
  }, [T, O, K, k, _, F, E, D, I, ie]);
  const ht = _.w - 2 * m, Oe = _.h - 2 * m - De, Ke = (o) => {
    const l = o.currentTarget.getBoundingClientRect(), f = l.width > 0 ? _.w / l.width : 1, S = l.height > 0 ? _.h / l.height : 1, u = (o.clientX - l.left) * f, w = (o.clientY - l.top) * S;
    return {
      x: pe((u - m) / ht),
      y: pe(1 - (w - m) / Oe),
      strip: w > m + Oe
    };
  }, Pe = (o) => {
    const l = h[g.primary];
    let f = 0, S = Math.abs(l[0] - o);
    for (let u = 1; u < p; u++) {
      const w = Math.abs(l[u] - o);
      w < S && (S = w, f = u);
    }
    return f;
  }, V = (o, l, f = y) => b.setParams(be(o, l, f)), ee = (o) => b.commit(`${ue}: ${o}`), mt = (o) => {
    const { x: l, y: f, strip: S } = Ke(o);
    if (ke.current = !0, o.currentTarget.setPointerCapture(o.pointerId), S)
      q.current = {
        mode: "x",
        ch2: R,
        node: Pe(l),
        snapC: Q(L),
        snapX: oe(h),
        pick: 0,
        fx: l,
        moved: !1
      };
    else {
      const u = H(h[R], L[R], l) - f;
      q.current = {
        mode: "y",
        ch2: R,
        node: -1,
        snapC: Q(L),
        snapX: oe(h),
        pick: u,
        fx: l,
        moved: !1
      };
    }
  }, pt = (o) => {
    const { x: l, y: f, strip: S } = Ke(o), u = q.current;
    if (u) {
      if (u.mode === "x")
        u.node > 0 && u.node < p - 1 && (u.moved = !0, V(u.snapC, ot(u.snapX, g, u.node, l))), M({ x: l, y: f, strip: !1 });
      else {
        const w = Q(u.snapC);
        w[u.ch2] = Be(u.snapC[u.ch2], u.snapX[u.ch2], u.fx, f + u.pick, k), u.moved = !0, V(w, u.snapX), M({ x: u.fx, y: f, strip: !1 });
      }
      return;
    }
    if (M({ x: l, y: f, strip: S }), S)
      B(Pe(l));
    else if (B(-1), g.thr) {
      const w = Pe(l), At = Math.abs(f - L[g.primary][w]), Ct = Math.abs(f - L[g.thr][w]);
      c(At <= Ct ? g.primary : g.thr);
    } else
      c(g.primary);
  }, vt = () => {
    ke.current = !1;
    const o = q.current;
    q.current = null, o && o.moved && ee(o.mode === "x" ? `${g.key} node position` : te[o.ch2]);
  }, yt = () => {
    q.current || (M(null), B(-1));
  }, gt = () => {
    const o = Q(L);
    o[R] = Array.from({ length: p }, () => j[R]);
    const l = oe(h);
    l[g.primary] = [...he], g.thr && (l[g.thr] = [...he]), V(o, l), ee(`reset ${te[R]}`);
  }, Fe = () => {
    const o = ce.current;
    ce.current = null, o && ee(o);
  }, bt = (o) => {
    if (o.altKey || o.metaKey) return !1;
    if (!o.ctrlKey) {
      const w = {
        PageUp: Math.min(p - 1, I + 1),
        PageDown: Math.max(0, I - 1),
        Home: 0,
        End: p - 1
      };
      if (o.key in w)
        return C(w[o.key]), !0;
      if (o.key === "t" || o.key === "T")
        return g.thr && c(R === g.primary ? g.thr : g.primary), !0;
    }
    const l = b.getParams(), f = $e(l), S = _e(l), u = Zt(o);
    if (o.key === "ArrowUp" || o.key === "ArrowDown") {
      const w = Q(f);
      return w[R] = en(f[R], S[R], I, o.key === "ArrowUp" ? u : -u, k), V(w, S, de(l)), ce.current = te[R], !0;
    }
    if (o.key === "ArrowLeft" || o.key === "ArrowRight") {
      if (I > 0 && I < p - 1) {
        const w = S[g.primary][I] + (o.key === "ArrowRight" ? u : -u);
        V(f, ot(S, g, I, w), de(l)), ce.current = `${g.key} node position`;
      }
      return !0;
    }
    return !1;
  }, Lt = (o) => {
    bt(o) && (o.preventDefault(), o.stopPropagation(), G(!0));
  }, St = Z(a, {
    value: O,
    size: "sm",
    options: fe.map((o) => ({ value: o.key, label: o.label, title: o.title })),
    onChange: (o) => {
      const l = fe.find((f) => f.key === o);
      Xe(l.key), c(l.primary), X().settings.set("channel", l.key);
    }
  }), kt = Z(
    "div",
    { ref: le, style: { width: "100%" } },
    Z("canvas", {
      ref: Se,
      role: A ? "application" : "img",
      "aria-roledescription": A ? "curve graph" : void 0,
      "aria-label": A ? `${ue} ${te[R]}, node ${I + 1} of ${p}` : `${ue} ${te[R]}`,
      tabIndex: A ? 0 : void 0,
      // The core's window shortcuts defer their bare keys to a focused target with it.
      "data-keyboard-capture": A ? "" : void 0,
      title: A ? `${st}
${nn}` : st,
      style: {
        width: _.w,
        height: _.h,
        touchAction: "none",
        borderRadius: 4,
        background: i.surface0,
        cursor: "crosshair",
        display: "block",
        outline: ie ? `1px solid ${i.textPrimary}` : "none",
        outlineOffset: 1
      },
      onPointerDown: mt,
      onPointerMove: pt,
      onPointerUp: vt,
      onPointerLeave: yt,
      onDoubleClick: gt,
      onKeyDown: A ? Lt : void 0,
      onKeyUp: A ? Fe : void 0,
      onFocus: A ? () => G(!ke.current) : void 0,
      onBlur: A ? () => {
        G(!1), Fe();
      } : void 0
    })
  ), Pt = Z(d, {
    value: "",
    placeholder: "Presets",
    ariaLabel: `${ue} presets`,
    title: sn,
    onChange: (o) => {
      const l = je.find((f) => f.id === o);
      l && (V(l.build(), ve(), se), ee(l.label));
    },
    options: je.map((o) => ({ value: o.id, label: o.label }))
  });
  return Z(
    v,
    // The dock gives a panel no inset of its own and core panels sit 12px in;
    // the Masking panel's Adjust card already pads its rows.
    { gap: 6, style: b.maskId === null ? { padding: 12 } : void 0 },
    St,
    kt,
    Z(n, {
      label: "Mix",
      title: on,
      value: Ze(y),
      min: 0,
      max: 3,
      step: Ft,
      defaultValue: se,
      onChange: (o) => V(L, h, Ze(o)),
      onCommit: () => ee("mix")
    }),
    Pt
  );
}
const rn = `${ae}.panel`;
function at(e, t) {
  if (!t || e.params.masks !== t.params.masks)
    for (const r of e.params.masks) {
      if (t != null && t.params.masks.some((a) => a.id === r.id && a.bag === r.bag)) continue;
      const n = r.bag ? Ve(r.bag) : null;
      n && e.updateMaskBag(r.id, n);
    }
  if (t && e.paramBag === t.paramBag) return;
  const s = Ve(e.paramBag);
  s && e.setDynParams(s);
}
let Y = null;
function an(e) {
  const t = e.stores.useDevelopStore.getState();
  t.setDynParams(be(re(), ve(), se)), t.commitEdit("Contrast Equalizer reset");
}
function ln(e) {
  wt(e);
  for (const t of Ut()) e.registerProcessingStage(t);
  e.registerPanel({
    id: rn,
    title: "Contrast Equalizer",
    component: rt,
    defaultDock: { module: "develop", direction: "right", order: 7, width: 268 },
    modules: ["develop"],
    onReset: () => an(e),
    // The same panel edits a mask's curves in the Masking panel's Adjust tab.
    // It writes the curves and every chain's tables together, so it owns both.
    mask: { component: rt, owns: Object.keys(be(re(), ve(), se)) }
  }), Y == null || Y(), Y = e.stores.useDevelopStore.subscribe(at), at(e.stores.useDevelopStore.getState(), null);
}
function cn() {
  Y == null || Y(), Y = null;
  for (const e of Ne) X().unregisterProcessingStage(ye(e));
}
export {
  ln as activate,
  cn as deactivate
};
//# sourceMappingURL=index.js.map
