# KRONOS 6×7 · Through the Iris

[Explore the site](https://kronos-afterlight.dubtek.chatgpt.site/) · [Pull the lens apart](https://kronos-afterlight.dubtek.chatgpt.site/?inspect) · [Try the water study](https://kronos-afterlight.dubtek.chatgpt.site/?lab=lake)

Turn a 90 mm lens, separate the glass and scroll through it to an alpine lake. Take a picture, then pull back through the iris until the whole camera comes into view.

An interactive camera study by Will Decker, made with [Blood](https://github.com/anomalyco/blood), [Bloodshot](https://github.com/anomalyco/bloodshot), Three.js and WebGPU.

[MIT-licensed code](LICENSE) · [Model, media and branding terms](ASSETS.md) · [Third-party notices](public/credits.txt)

[![Exploded view of the lens drawn from its actual profiles. The 26.3 MB master becomes 72 KB of web lens data.](proof/lens.png)](proof/Lens.md)

## How the lens fits in 72 KB

Most of the barrel is round. A cross-section tells the browser how to build an entire ring. The browser can also repeat a single grip ridge 192 times around the focus collar.

The [extractor](tools/bench.mjs) reads a **26,273,120-byte animated GLB** from Bloodshot. It saves 55 profiles, 11 part templates and 21 animation tracks in a 44,153-byte file. Add the 28,152-byte bezel texture and the interactive lens needs **72,305 bytes of model and label data**. [Three.js rebuilds the geometry](src/profile.ts) as the page runs. The renderer, site code, film and sound load separately.

[Walk through the conversion](proof/Lens.md) · [Read the Blood lens code](film/optics.blood) · [Check the measurements](proof/QA.md)

Verify the two assets with Node.js alone, before installing dependencies.

```sh
node tools/bench.mjs --check
```

## Run locally

The web build uses Node.js, TypeScript, Vite, Three.js and fflate. The complete set of browser assets lives in `public/media`. Confirmed with Node 22.22.3.

```sh
npm ci
npm run check
npm run dev
```

Open [the development site](http://127.0.0.1:5268/). For a production preview, run `npm run build` and `npm run preview`, then visit [port 5267](http://127.0.0.1:5267/).

The browser assets are included. Bloodshot is only needed to render new film or regenerate the lens master. Use `npm run offline` for standalone HTML copies of the site and water study, or `npm run release` to verify the media and create both HTML files and two ZIP archives under `output/`. The website archive leaves out the original GLB. The source archive includes it.

## Explore the camera

| Movement | What to do |
| --- | --- |
| The Lens | Drag the opening lens to orbit in either direction. Pull vertically with a mouse for elevation. On touch screens a horizontal swipe turns it and a vertical swipe scrolls the page. Tap to turn a step. Choose **Reset view** or double-click to return. Scrolling returns smoothly to the film. |
| Inspect lens | Separate the two sleeves and seven optical elements, drag the assembly around, then put it together. **Back to film** restores the angle you left. A labeled photograph takes over when the 3D viewer is unavailable. |
| The Spectrum | Drag across the glass or use the width slider to spread and recombine the beam. |
| Afterlight | Move across the lake for parallax. Tap or drag on the water, or use **Make ripples**. Press its arrow keys to move the camera. Pause the water to hold a reflection. **Take a picture** exposes the current waves and camera at 8× sampling and saves a framed 6×7 JPEG. Without live graphics, the shutter uses the film or a full-resolution still. |
| The Iris | Work the aperture from f/4 to f/22. Nine curved leaves pivot about individual pins. |
| The Glass | Rack the carriage and turn on **Show light paths**. The rays meet the moving curved surfaces. |
| The Camera | Drag the body or press **Rotate view**. **Behind the study** lets you put one of your own photographs or short clips behind the iris. Scrubbing the page advances or reverses the clip. The file stays in the browser. |

**Play tour** gives a 36-second guided run using the original film cadence. Pause at Afterlight for live water, or go straight there from **Index**. Use **Index** to jump between the six chapters. Left and right arrows change chapters when focus is on the page. Focus **Drag to orbit** to turn the lens with the arrow keys. Home or Escape returns the lens to its initial view. Sound starts off. Turning it on enables the original field effects, mechanical catches, lens handling, water and shutter.

## From Bloodshot to the browser

- [framing.blood](film/framing.blood) composes two cameras for the same performance. The phone camera banks into the glass. Each exports the physical eye, forward and right axes, focal length, rim and contact positions. [finder.ts](src/finder.ts) uses that basis for the first fraction of a turn. It solves the specular direction on the original curved crown, then lets the live studio lighting take over.
- [bench.mjs](tools/bench.mjs) reads the animated Bloodshot GLB and extracts 55 turned profiles, 11 repeatable parts, 21 motion tracks and the enamel label. The compressed description and label total 72,305 bytes. [profile.ts](src/profile.ts) turns the profiles back into meshes and instances the grip detail. The hero and exploded view share this model, its glass and one WebGL context. The seven glass elements sample the same opaque render.
- [tour.ts](src/tour.ts) ties physical scroll progress and real time together. The 1,140 native exposures span 19 seconds at 60 Hz. The tour holds at frame 524 for two seconds while the spectrum spreads. A measured area of 21 additional Bloodshot exposures supplies the continuously adjustable beam. The last lake exposure sits behind the nine moving leaves. A change from screen coordinates to the carriage coordinates keeps the opening registered through the pullback.
- [packets.ts](src/packets.ts) reads byte ranges from four fast-start H.264 files per orientation. The first frame and orbit work before any movie is required. [decode.ts](src/decode.ts) keeps two decoded groups plus an incoming group and closes evicted frames. A host that ignores ranges can serve full files. [native.ts](src/native.ts) can use ordinary HTML video if WebCodecs is unavailable. Ordinary video uses its own clock. See the [measured differences during playback](proof/QA.md#guided-playback-and-seeking).
- [camera.ts](src/camera.ts) stages the original mechanical model while the film runs. Rigid surfaces sharing materials are combined, the inner viewfinders refract into local optical chambers, and material variants are prepared behind the current frame. The cutaway, ray traces and dispersion are visual studies. They are unsuitable for optical design or exposure calculations.

### The lens in Blender

Open the [animated GLB](masters/KRONOS%20-%20Mechanism.glb) with Blender’s glTF 2.0 importer. To line up with the original frames, set the scene to 60 fps before importing. Play frames 0–960 to see the 16-second mechanical cycle. Material Preview supplies reflections. The seven elements, nine blades and two mount assemblies can be examined separately. The final lighting, beam and alpine environment belong to the film and the site.

To check the import in the background on macOS, run the command below from the project directory. The script compares local transforms and material values and writes `.studio/qa/blender.json`. It never saves a Blender file.

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python tools/check-blender.py
```

### The lake

[ImageGen lighting reference](art/Alpine%20light%20-%20reference.png) · [Clean valley source](art/Valley.png) · [Before and after](proof/landscape/before-and-after.png)

The mountain detail and sky come from the generated valley plate. [sea.metal](film/sea.metal) projects the valley onto receding walls and a distant sky, with independent intersections for reflected rays. The camera, setting sun, partially submerged machined ring, spray and water are rendered by Bloodshot. Gravity waves and capillary ripples supply both height and slope. The camera can descend and the reflections can break over the moving surface. The interactive version takes over during manual scroll and continues past the moment the film settles. A short sideways and vertical camera move changes the view. Free orbit is confined to the lens, inspection and final camera views.

Choose **Index → Behind the study → Explore the water study**. Switch from the final image to surface slopes, reflected light or a split-screen comparison. The film side holds the final still. The live side uses a matched camera. Hide the controls with H. The [field guide](proof/Water.md) explains the procedure and the tradeoffs.

The web build includes generated GLSL and WGSL and a 9,111-byte WebAssembly camera. Use `npm run shaders` to regenerate both programs after editing the shared Metal or browser GLSL. The adapter in [shore.mjs](tools/shore.mjs) uses Naga at build time. `npm run check` checks for drift and compares Blood against the TypeScript fallback. The film and the browser share a landscape description. Bloodshot itself runs on the production machine.

Recompiling [the Blood camera](tools/shore-camera/live.blood) is optional. The recorded build used the Blood 0.0.23 toolchain pinned by the native runner and the `wasm-ld` executable from [WASI SDK 35](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-35). Point `BLOOD_BIN` and `BLOOD_WASM_LD` to the executables if they are outside the default paths in [build-camera.sh](tools/build-camera.sh), then run `npm run camera`. The script validates a temporary build before installing it.

After `npm run build`, run `npm run check:live` for the desktop, mobile and fallback paths in an isolated local Chrome. Use `npm run measure:water` with the GPU otherwise idle. Add `-- --portrait` for a phone-shaped viewport. Use `npm run measure:tour` to measure the guided sequence and add `-- --native` to use the HTML video fallback. Use `npm run measure:bands` to compare two ways of storing the same 22 waves in WGSL, including a pixel check. These commands share a temporary server on 127.0.0.1 port 5271, so run them sequentially. After `npm run offline`, run `npm run check:live -- --offline` to exercise the embedded copy.

### Fallbacks

- Reduced motion gives each chapter a fixed starting view and retains deliberate controls. A browser with no WebGL 2 gets photographic chapter views.
- Fast seeks can briefly show a small contact-sheet frame. A sharp frame replaces it when decoding catches up. Data Saver and `?lite` use the contact sheet and high-resolution stops without fetching the MP4s. The 3D lens still loads on demand. Data Saver and lite mode also skip the live water.
- WebGPU and WGSL handle the lake when available. WebGL 2 and GLSL take over if WebGPU is missing or fails. The film or a still is the last fallback. Use `?lake&water=webgl`, `?lake&water=film` or `?lab=lake&js-camera` for direct comparisons.
- For diagnostics use `?stats` to expose the current frame and render mode on the canvas. `?native` selects HTML video. Test parameters also work together.
- Prefer the hosted build on phones. The standalone file includes both orientations and must be read in full before it can become interactive.

## Rebuild the native media on Apple Silicon

Site edits and existing film playback require no native toolchain. New film exposures require the macOS Metal runtime, Xcode command line tools, Git, FFmpeg with libx264, ffprobe, cwebp and jq. Recording the live site and extracting its fallback stills also use local Chrome through Playwright.

The runner pins [Bloodshot 99a90b43](https://github.com/anomalyco/bloodshot/tree/99a90b43d3615a7c3502bd553970fe701d9d5d73), its Blood compiler and the local denoiser under `.studio`. Setup is the only native step that needs network access. If the source archive is unavailable, `bash studio.sh setup-git` uses the same commit through Git.

```sh
bash studio.sh setup
bash studio.sh verify
bash studio.sh test --only flagship/kronos
bash studio.sh run --web-tracks
bash studio.sh object
node tools/bench.mjs 'masters/KRONOS - Mechanism.glb'
node tools/encode.mjs sound
bash tools/plates.sh posters strip
bash tools/fan.sh
npm run shoot
npm run posters
npm run check
npm run offline
```

The Metal and Blood sources are in [film](film/). Verify copies the Blood files to the pinned engine, builds them and bounces a 48 kHz stereo effects mix. [sound.blood](film/sound.blood) combines the original Sound-generated field effects in `film/field.wav` with timed transients and the seven glass contacts. The browser adds interactive foley using Web Audio. There is no music.

Run one native render at a time. On the production Mac each film uses four independent ProRes 4444 rolls at 60 Hz, starting at frames 0, 216, 396 and 648. Their dimensions are 1600 × 1000 and 720 × 1350. The optical pass requests 14 samples and up to 16 bounces with high-quality Open Image Denoise. The final landscape uses a dedicated Metal shader. [shoot.sh](tools/shoot.sh) checks each roll and reuses finished files. Move affected renders to a version folder before re-exposing changed artwork or geometry. `node tools/encode.mjs film force` re-encodes all finished rolls. `node tools/check.mjs --draft` allows an incomplete proof.

```sh
bash tools/finish.sh
node tools/check-arc.mjs
node tools/check-web-video.mjs  # requires FFmpeg with libvmaf
bash tools/check-film.sh wide
bash tools/check-film.sh tall
node tools/walkthrough.mjs --orbit
node tools/walkthrough.mjs --orbit --portrait
node tools/walkthrough.mjs
node tools/walkthrough.mjs --portrait
node tools/walkthrough.mjs --live
node tools/walkthrough.mjs --live --portrait
node tools/walkthrough.mjs --journey
node tools/walkthrough.mjs --journey --portrait
npm run check:capture
```

For a quick review run `npm run record -- --journey --proof`. The named frames include all three water taps, the shutter, the print dismissal and the final turn. After rendering both orientations, `npm run check:capture -- --journey` checks picture and audio for the two 30-second files alone.

The film checks decode the actual MP4s into temporary folders under `.studio/qa` and measure picture, sound and frame identity. The native scanner flags dark, slow sections in these cuts. Its original failure status is preserved. Read the [review and separate motion measurements](proof/QA.md#film-checks). With libvmaf available, `node tools/check-web-video.mjs` also compares the web files against their ProRes sources. Allow several GB per check. The walkthrough recorder steps the live site at exactly 60 Hz and waits for the requested exposure. It renders the matching audio events through an offline audio context. `--proof` renders selected stills. Recording does not measure a visitor's real-time frame rate.

## Licensing and credits

You can use the original software under the [MIT License](LICENSE), including the lens extractor and real-time shaders. The KRONOS model, art, film, audio and visual identity have [separate terms](ASSETS.md). Replace those assets or obtain permission before publishing your own edition.

The project includes [third-party notices](public/credits.txt) for Three.js, fflate, Manrope, Bloodshot and the Blood runtime. The alpine artwork was generated with ImageGen. The web build uses a custom reconstruction of the lens and a procedural model of the camera body.
