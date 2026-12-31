# Afterlight • verification

[Camera and water notes](Water.md) · [Build guide](../README.md)

The measurements here describe a local production build on Apple Silicon. Mobile views use emulated screen sizes and touch input. They give layout and gesture evidence. They do not establish sustained performance on a phone.

## What is being measured

| Check | Result |
| --- | --- |
| Native film continuity | 1,140 exposures, zero findings in `studio.sh verify`. Seven project tests passed. |
| Blood camera against the TypeScript implementation | 3,280 poses and 22,960 rays in five frame shapes. Maximum hit difference 0.387 mm. The 9,111-byte WebAssembly module has no imports. |
| Browser alignment to Bloodshot | Maximum disagreement per screen axis across 82 measured points was 0.080 px in landscape and 0.067 px in portrait. |
| Lens delivery | 72,305 bytes for the turned profiles, repeated parts, motion and enamel label. The geometry is constructed locally. |
| Seeking | Four independent 60 Hz rolls per orientation, 1,140 indexed frames in each set. The byte stream tests cover a reversal, cancellation, invalid ranges and servers that return entire files. |
| Inspection | Opening from the hero and the index both showed the glass. In [the production check](water/web.json) the hero returned to the same −2.2232 radian turn after closing. Disabling WebGL selected a labeled photograph. |
| Live lake | Chrome ran WebGPU and WebGL 2 with the Blood camera. No video requests on direct lake entry. Tested drops, pause, portrait, print, changing renderer, reduced motion, Data Saver mode and recovery from a lost graphics context. |
| Transition | The overlap measured 48.2% live and 51.8% film at 40.8% scroll. The iris then revealed live water through its opening. Reversing restored the hero. A forced WebGPU shutdown during a ripple recovered on WebGL 2 and registered the next tap. |
| Offline graphics options | Forced a missing WebAssembly response and checked the JavaScript path. Forced a lost WebGL 2 context and checked that the film came back. |
| Prints | Landscape 1,512 × 1,412 and portrait 1,312 × 1,612 including the border. Both were decoded and checked for visible content. |

## Real-time water

[Desktop measurements](water/desktop.json) · [Phone layout on the same Mac](water/phone-layout.json) · [WGSL experiment](water/bands.json)

The test machine was an Apple M1 Max. Chrome 159.0.8154.113 ran headless with hardware acceleration. [The test](../tools/measure-water.mjs) moves the pointer and disturbs the water twice per measurement. For each sample count and renderer it excludes warmup, then measures 240 consecutive animation intervals. The desktop viewport was 1,440 × 900 at 1× pixel density. The portrait viewport was 390 × 844 at 2× pixel density. The large flat sky can use a single ray even at higher settings.

| Layout | Renderer | 4× callbacks/s | 4× 95th percentile | 8× callbacks/s | 8× intervals over 25 ms | Auto |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Desktop | WebGPU | 60 | 16.7 ms | 53.53 | 29 | 4×, 60 |
| Desktop | WebGL 2 | 60 | 16.8 ms | 58.07 | 7 | 4×, 60 |
| Portrait | WebGPU | 60 | 16.7 ms | 48.32 | 57 | 4×, 60 |
| Portrait | WebGL 2 | 60 | 16.7 ms | 49.32 | 50 | 4×, 60 |

At 1×, 2× and 4×, all four configurations delivered 240 intervals with none over 25 ms. Auto reached 4× and held it during each measured window. The site starts lower and adapts. These rates describe the browser's requestAnimationFrame clock. They cannot establish actual display presentation or sustained phone performance. The JSON also contains periodic GPU timestamps. GPU load, scheduling and clocks varied enough that a single timer sample or a small difference between renderers is a poor predictor of speed elsewhere.

**Image quality.** With the camera, wave time and crop fixed, the mean absolute difference between WebGPU and WebGL 2 at 4× was 0.07 out of 255 per color channel on desktop and 0.11 in portrait. On the desktop WebGPU run, mean difference from the 8× reference in the bottom 31% of the frame fell from 7.38 at 1× to 5.23 at 2× to 3.57 at 4×. Across the full desktop image, 4× WebGPU differed from the Bloodshot still by 3.02. The film and live images have different grain, glow and sampling. The 8× image is a higher sample reference, without a claim of ground truth.

**Where the time went.** [The paired test](../tools/measure-bands.mjs) generated two versions of the same WebGPU shader, changing just the storage of 22 wave descriptions. Two warmup pairs were followed by ten alternating pairs of twenty 1,440 × 900 offscreen draws each, using the same 4× camera sequence. Queue completion was awaited for every batch. The median dropped from 24.08 ms per draw with a local array to 8.57 ms with a 704-byte uniform buffer. All ten pairs favored the buffer, with a median paired time reduction of 64.16%. Outside the timing loop, readback at frames 0, 10 and 19 found no differing RGB pixels. These figures include submission overhead and omit display, page animation and readback.

**Camera.** In a separate warmed loop, the median cost of composing the desktop pose was 0.18 microseconds with Blood via WebAssembly and 0.13 with JavaScript. In portrait these values were 0.17 and 0.13. The timings include the host call. Both costs are tiny compared with filling a screen. We kept Blood to reuse the camera logic and verified that the TypeScript version agrees.

## Web delivery

| 60 fps roll | Landscape, 1,600 × 1,000 | Portrait, 720 × 1,350 |
| --- | ---: | ---: |
| Lens, frames 0–215 | 4.15 MB | 1.87 MB |
| Opening, 216–395 | 2.88 MB | 1.86 MB |
| Spectrum, 396–647 | 2.66 MB | 2.20 MB |
| Passage and water, 648–1,139 | 16.45 MB | 9.41 MB |
| Total indexed H.264 | 26.14 MB | 15.35 MB |

These are decimal sizes of whole files. The standard build requests the current orientation and byte ranges on demand. The self-contained HTML embeds both complete sets and has a higher initial cost. The direct water study loads its own shaders and reference images without the film player.

## Guided playback and seeking

[WebCodecs](water/tour.json) · [HTML video](water/tour-native.json) · [Range requests and seeks](water/seeking.json)

[The tour probe](../tools/measure-tour.mjs) started playback shortly after the hero became usable. It timed submitted scene updates on the ordinary browser clock for the full 36 seconds, excluding initial buffering. These measurements include the later camera setup behind the opening film. The guided tour retains the recorded water. The separate live-water test above covers the interactive view.

| Browser route | Median | 95th percentile | Longest gap | Intervals over 50 ms | Largest movie index difference |
| --- | ---: | ---: | ---: | ---: | ---: |
| WebCodecs desktop | 16.7 ms | 18.3 ms | 107.4 ms | 6 | 0 frames |
| WebCodecs portrait | 16.7 ms | 18.4 ms | 75.0 ms | 3 | 1 frame |
| HTML video desktop | 16.7 ms | 18.5 ms | 84.8 ms | 3 | 3 frames |
| HTML video portrait | 16.7 ms | 19.0 ms | 110.8 ms | 2 | 1 frame |

There were occasional hitches, especially when starting the tour immediately. Frame accuracy compares the decoded movie index with the requested index when a movie frame was drawn. It excludes 3D frames and photographic holds, and cannot detect a missed update between draws. On the primary route 1,124 of 1,124 desktop and 1,130 of 1,131 portrait decoder updates requested and showed the same frame. Chrome's HTML video clock was within one frame at the 95th percentile.

Each route and layout also went through 32 seeks including reversals. All 128 reached a resolved view within the 3.5-second test window. Two separate seeks with Chrome throttled to 12 Mbit/s and 85 ms latency requested byte ranges within the first landscape movie. Frame 5 arrived in 491 ms and frame 171 in 443 ms. Both initially held a photographic frame. These figures include the test's scroll steps. They describe a local simulation after page startup.

## Bloodshot to Blender

The [animated GLB](../masters/KRONOS%20-%20Mechanism.glb) contains a 16-second mechanical cycle. [A fresh headless Blender 5.2.1 LTS import](water/blender.json) found all 24 mesh instances, 859,040 triangles including instances, 13 materials and the 6,144 × 200 label. The seven glass elements retained their individual refractive indices, full transmission and connected absorption nodes. The registration mark retained 0.55 clearcoat weight.

[The comparison](../tools/check-blender.py) set Blender to 60 fps and evaluated all 21 transform channels at 961 sample times, including both ends of the loop. It converted the glTF Y-up transforms to Blender Z-up and accounted for parent scale. Maximum differences were 0.000020424 mm and 0.00002153°. This validates the transferred mechanism and the selected material parameters. Lighting, the dispersive beam, the mountain projection, the original render engine and the look of a final glass render are outside this comparison.

Running [the extractor](../tools/bench.mjs) on this GLB reproduced both the 44,153-byte web description and 28,152-byte bezel PNG byte for byte. The model file lives in the source archive. The website only requests the two small assets.

## Repeatable checks

- `npm run check` validates generated shaders, camera agreement, media, tracks, timeline and streaming.
- `npm run build` followed by `npm run check:live` drives Chrome, captures the actual screens and checks fallback behavior.
- `npm run check:live -- --lens` checks the opening frame, the beam and the return from inspection at desktop, portrait and touch sizes. Add `--webkit` or `--firefox` with the corresponding Playwright browser installed.
- `npm run measure:water` tests several sample counts against a fixed viewport. The rendered images and frame measurements stay under `.studio/qa`.
- `npm run measure:tour` measures the 36-second guided playback at two viewport sizes. Repeat with `-- --native` for the HTML video player.
- `npm run measure:bands` recreates the two WGSL programs and compares queue timings and RGB values. It requires a hardware WebGPU adapter.
- `npm run offline` followed by `npm run check:live -- --offline` checks the local file with the browser network disabled.
- `npm run check:capture` compares recordings to their browser frames and stereo source. Run it after making the recordings as described in the [build guide](../README.md).

## Film checks

The two clean 19-second MP4s each decoded to 1,140 different SHA-256 frame hashes. Both retained 48 kHz stereo audio, −21.49 LUFS integrated, −2.78 dBTP true peak, zero clipped samples and all 11 audio checks. The picture scan found zero flash violations, zero flash warnings and no black head or tail frames.

**The strict native picture check reports possible freezes.** Its linear-light, whole-image comparison flagged frames 0–59 in landscape, and 0–132 and 359–404 in portrait. The raw [landscape](film/wide.json) and [portrait](film/tall.json) reports retain `passed: false`. The production check already treats the nearly still 2.70–3.40 s portrait as an intentional hold. The warnings were reviewed without adding exclusions or changing the engine.

The first interval is a dark coated lens turning against black. In the later interval the element stack continues separating as the light enters from above. [check-arc.mjs](../tools/check-arc.mjs) decodes the actual files and measures changes after spatial averaging. In each film all 1,139 consecutive frame pairs had measurable change. Every one of the 1,134 overlapping 100 ms intervals exceeded a 1% area change of at least 8 out of 255 luma values. The minimum was [2.64% in landscape](film/wide-arc.json) and [1.70% in portrait](film/tall-arc.json). Within the three flagged spans the start and end images differed by this amount over 21.08%, 22.06% and 16.31% of the screen respectively. The independent check supports keeping these slow movements. The native command still returns its strict warning status.

[FFmpeg with libvmaf](../tools/check-web-video.mjs) compared each 60 Hz web roll with the corresponding ProRes source at the delivery size. Mean VMAF was 94.48 in landscape and 93.81 in portrait, with 5th percentiles of 91.77 and 91.17. [Per-roll results](film/web.json) include PSNR and SSIM. These compare film compression only. Shader quality and display cadence are measured separately.

## Browser recordings

Every capture includes stereo effects at 48 kHz. [walkthrough.mjs](../tools/walkthrough.mjs) drives the local browser with a frame clock and waits for each selected camera exposure. The lens and inspector use the site's real geometry. The 16-second take also uses the live water shader at four samples and the original print control. These directed captures demonstrate interactions. The real-time benchmarks use the ordinary browser clock.

[check-capture.mjs](../tools/check-capture.mjs) decodes the finished MP4s, checks timing, audio, dimensions and color tags, and compares the recorded screen with the corresponding browser images. The reported luma difference is the largest frame mean after both sources have been area-averaged to 160 × 90 or 90 × 160.

| Take | Frames at 60 Hz | Sampled poses | Worst mean luma difference, out of 255 | Stereo loudness |
| --- | ---: | ---: | ---: | ---: |
| [Orbit](captures/wide-turn.json) | 360 | 14 | 1.85 | −27.6 LUFS |
| [Orbit, portrait](captures/tall-turn.json) | 360 | 14 | 1.87 | −27.6 LUFS |
| [Walkthrough](captures/wide-site.json) | 2,520 | 41 | 2.07 | −22.6 LUFS |
| [Walkthrough, portrait](captures/tall-site.json) | 2,520 | 41 | 2.05 | −22.6 LUFS |
| [Lens to lake](captures/wide-live.json) | 960 | 31 | 1.92 | −26 LUFS |
| [Lens to lake, portrait](captures/tall-live.json) | 960 | 31 | 2.05 | −26 LUFS |

## Native engine checks

`bash studio.sh check` completed successfully. The main suite reported 1,946 passes. The separate frame selection, shot, transport, farm and platform groups also passed. The optional movie integration task skipped because this Mac lacks MagickWand-7.Q16HDRI. FFmpeg and ffprobe directly tested the encoded KRONOS movies.

Bloodshot's separate stock picture comparison returned a failure. Nine of 15 bundled references matched within tolerance. Grain, strokes, text, scaled text and both solids tests differed. I inspected the six differences and [checked the rendered pixels](film/controls.json) against the recorded hashes from the clean checkout of revision `99a90b43`. All 15 matched. The PNGs also matched all 15 earlier local test outputs byte for byte. This discrepancy reproduces independently of the KRONOS assets. The bundled references are unchanged.

## Browser checks

### The blank lens

The [opening image test](water/webkit-texture.json) found transparent black texture data on some WebKit loads, without a WebGL error. Six of twelve cold starts using an intermediate ImageBitmap had a dark crop, including two of six without instrumentation. A separate control uploaded the decoded image element directly and all six showed the glass. With that change applied, all 24 subsequent starts in fresh contexts showed the coated lens. Six of those also checked a rotation, reset, video seek and return.

A visitor can open the inspector before the stage has loaded. [The inspector](../src/examine.ts) now waits for setup, shows a still during a slow request and switches to the live assembly as soon as it is ready. Closing it cancels that transition. With WebGL disabled the photograph stays labeled. [The browser test](../tools/check-live.mjs) delayed the first decode by 805 ms and checked the interim image. It then sampled the beam in the open assembly and measured the color of the front glass on return. This passed on desktop, portrait and high-density touch layouts in [Chrome](water/inspect-chromium.json), [Playwright WebKit](water/inspect-webkit.json) and [Playwright Firefox](water/inspect-firefox.json). The latter two are desktop browser builds supplied by Playwright.

### Camera preparation

Profiling caught long tasks while the browser was assembling the later chapters behind the opening film. [The camera builder](../src/camera.ts) now shares the environment filter, prepares the barrel and dials in stages, and releases three light textures after conversion. The reflection calculations reuse the angular values for each column and the height values for each row. [All twelve screenshot pairs](water/chassis.json) were byte identical before and after the changes. This covered the iris, cutaway, profile and final camera at six positions in each orientation with interface text hidden. Timing still depends on shader compilation, the browser and the device.

### Site and offline edition

The same interaction route passed in the [built site](water/web.json) and [downloadable HTML](water/offline.json). The separate water study also ran with all HTTP requests blocked. Both studies switched renderers while holding a matched image. A touch simulation exercised a swipe, tap, vertical scroll, rotation of the screen, lens reset, opening and closing the inspector and returning to the hero.
