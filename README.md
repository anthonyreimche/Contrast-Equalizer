# Contrast Equalizer for Safelight

A [Safelight](https://github.com/anthonyreimche/SafeLight) extension that adds a
*contrast equalizer* — wavelet local contrast, sharpening and denoise — to
Safelight's Develop module. It equalizes detail by frequency band with a
three-tab curve UI over an edge-aware à trous wavelet decomposition.

## What it does

The image is decomposed into wavelet **detail scales** (à trous). On each scale you
independently raise or lower:

- **Luma** — lightness contrast, plus a luminance **denoise** threshold;
- **Chroma** — colour/saturation contrast, plus a chroma **denoise** threshold;
- **Edges** — how edge-aware the wavelet is (controls halos vs. crispness).

Each tab is a graph whose **x-axis runs coarse → fine** (left to right) and whose
**y-axis is the boost** — the centre line is *no change*, up boosts that band of
detail, down softens it. Six control nodes per curve.

### Interaction

- **Press anywhere and drag** vertically — every node is pulled toward the
  pointer with a Gaussian falloff over x, keeping the offset between the grab
  point and the curve. The **mouse wheel** sets that radius (the ring riding
  the curve; roll up to widen it); while hovering you see the reachable range
  as a shaded envelope.
- Hovering picks the **boost or threshold curve** by which is closer, and T
  switches between them; the Luma and Chroma tabs carry both.
- **Drag under the graph** (the small triangles) to move an interior node's x
  position.
- **Double-click** resets the active curve.
- With **Accessibility ▸ Keyboard canvas editing** on, the graph takes focus:
  Up and Down move the selected node by 0.01 (Shift 0.05), Left and Right move
  it along, Page Up and Page Down select the next or previous node, Home and
  End the first or last, and T switches between the boost and threshold
  curves.
- **Mix** scales the whole effect (deviation from the neutral curve); the graph
  shows the mixed curves at rest and the raw ones while you hover or edit.
- **Presets**: the upstream preset set with its exact values — Coarse, Denoise &
  sharpen, Sharpen, Denoise chroma, Denoise, Bloom, Clarity (local contrast)
  and the nine Deblur variants (large / medium / fine blur × strength 1–3) —
  plus Flat (reset). Applying one resets the node positions and the mix.
- The plot sits on the panel's themed surface like every other panel; the grid
  and overlays take the theme's text colours and the curves flip
  brightness against it, so no theme can hide them.
- **In masks:** add Contrast Equalizer to a mask from the Masking panel's Adjust
  tab to run a second equalizer inside that mask only, with its own curves, mix
  and presets. The mask's panel has everything the dock's has. It needs the
  current processing: on a photo edited in an earlier Safelight, use Update
  processing first. Each mask that uses it runs its own decomposition, up to
  three chains of eight draws, so many such masks take a moment longer to show.

## The math

- **B3-spline à trous** decomposition, `[1,4,6,4,1]/16` separable kernel, dilation
  `2^scale` over **eight levels**, made **edge-aware** with the weight
  `exp(-sharp·ΔL²)` (luma) / `exp(-sharp·(Δa²+Δb²))` (chroma).
- Detail is boosted by **`(2·curve)²`** and **soft-cored** against the denoise
  threshold `copysign(max(|d|−thr, 0))`, with the per-scale threshold scaling
  `2^(−7(1−t))·{10,20}·curve`. The sharpness curve feeds `0.0025·curve`. Every
  level takes its own coefficients from the curves at the reference
  implementation's sample positions.
- The 0.5 centre and 0 thresholds make the neutral curve an exact identity.

### How it maps onto Safelight

Safelight runs extension wavelet passes through its GPU pre-pass framework: a
chain of full-frame draws, each reading only the previous draw's three channels.
The equalizer registers **three chains** that each carry the whole recursion in
those three channels — the coarse level to blur next and the running result of
the levels already processed:

- **luma** — source luma, the coarse level as an offset from it, and the
  accumulated luma change;
- **red chroma** (R−L) and **blue chroma** (B−L) — the two coarse chroma coordinates plus the
  accumulated change of one of them (the chroma synthesis acts on a vector, so
  each chain runs the identical blur and keeps its own coordinate).

Each chain is the eight-level decomposition and synthesis in eight 26-tap
draws; the result is its full eight-octave answer, which the test suite checks
to float precision against an independent transcription of the reference
implementation. A chain whose curves are neutral costs nothing (its pre-pass is
skipped), and editing the luma curve reruns only the luma chain.

To be aware of:

- Detail is computed in linear scene RGB split into luma + chroma; the luma
  weight is taken to a 0–100 scale so the thresholds and edge weights keep the
  reference implementation's numeric feel.
- The decomposition is the same eight levels at every render size, so
  thumbnails and exports match the develop view. A level spans 2^scale pixels
  of the full-size photo. Photos on process version 1 keep the look they were
  edited with: 2^scale pixels of the render, whatever its size.
- The graph shades the fixed octave spans.
- The chains store signed values and need float render targets
  (`EXT_color_buffer_float`, present on every desktop GPU); on the 8-bit fallback
  the tool degrades.

### Tests

`npm test` runs on the CPU: the upstream presets recomputed from the reference
implementation, the param-bag contract (what idles a chain, how older edits are
brought forward), a **per-draw texture-fetch budget** on the actual pass GLSL,
the render model against the reference transcription for many curve shapes, and
the mask contract: every chain maskable and dormant at rest, the panel's
`owns`, and the panel writing a mask's curves rather than the photo's.

`npm run test:gpu` runs the chains through a Safelight checkout's WebGL harness
(headless Chromium on SwiftShader): every pass program compiles, an untouched
photo is a bit-exact no-op, the rendered change matches the reference
transcription to half-float precision, and a mask over the right half runs its
own chains there while the left half stays bit-identical. It needs the
Safelight repository beside this one (or `SAFELIGHT_CORE=<path>`) with its dev
dependencies installed.

The budget exists because 2.0.0's last draw per band re-evaluated a 26-tap level
at 26 positions — 676 fetches per pixel in one draw call, several seconds on an
integrated GPU at develop resolution. The driver's hang detection reset the GPU,
Chromium's GPU process went down with it and Safelight fell back to the Library.
The CPU harness never saw it because it computes each level once per frame; the
budget counts what the GPU executes.

## Languages

From 2.4.0, on Safelight 3.2.11 or newer, the panel follows Safelight's language: English, French, German, Simplified Chinese and Traditional Chinese. The translations are in `locales/`, keyed by the English text. Undo's step names stay in English, because they are saved with the edit.

## Install

Install from the Safelight **Extensions** window, or load this folder via
Developer Tools ▸ Extensions during development. A **Contrast Equalizer** panel
appears in Develop (right dock). Build from source with `npm install && npm run
build` (outputs `dist/index.js`). Needs Safelight 3.2.9 or later.

## License & credits

**GPL-3.0-or-later.** The algorithm and UI are a reimplementation of darktable's
contrast equalizer, which is GPL-3.0; this extension is licensed under the GPL to
respect that. darktable is © its authors — see
[darktable-org/darktable](https://github.com/darktable-org/darktable). This is an
independent port and is not affiliated with or endorsed by the darktable project.

### Relation to the upstream tool

This is a port of [**darktable**](https://www.darktable.org/)'s *contrast
equalizer* (the `atrous` module, `src/iop/atrous.c` and `src/common/eaw.c`): the
same three-tab curve UI and graph interaction, the same eight-level
decomposition, edge weights, threshold scaling and sample positions, and
darktable's shipped presets with their exact values. The CPU tests check the
presets and the render model against a transcription of that C code.

Differences from darktable to be aware of:

- darktable works in Lab; detail here is computed in linear scene RGB split into
  luma + chroma.
- darktable uses fewer levels below ~2.5k px; here every render size uses all
  eight.
- darktable draws a per-band energy histogram behind the curve and shifts its
  scale marks with the zoom; the graph here shades the fixed octave spans.
