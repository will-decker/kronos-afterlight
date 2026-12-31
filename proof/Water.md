# How the lake works

[Inspect the lens](https://kronos-afterlight.dubtek.chatgpt.site/?inspect) · [Open the lake](https://kronos-afterlight.dubtek.chatgpt.site/?lake) · [Open the water study](https://kronos-afterlight.dubtek.chatgpt.site/?lab=lake) · [Measurements](QA.md)

These links open the public site. For a local preview, run `npm ci`, `npm run build` and `npm run preview` from the project directory.

## Try this first

1. In **Final**, follow the edge of the brass ring against a peak while moving from left to right. Stop and watch the reflections. The dolly eases to rest while the wind continues.
2. In **Slopes**, press **Make ripples**. The colors show which way the water tilts. A single circular wave crosses the ripples already on the lake.
3. In **Reflection**, make another drop. The wave changes which part of the valley each pixel picks up. Return to **Final** for the water color, foam and sun glints.
4. In **Compare**, slide the divider across the rim of the ring. The left side is the last Bloodshot exposure. The right side is the same camera pose drawn by the browser. Press play and watch the reflections break on the right. The two sides have slightly different glow, grain and sampling.
5. Return to **Final**. Change **Samples** from 1× to 4×. Watch the highlights near the ring and the frame rate. Then switch the renderer while keeping the sample count fixed. Press **H** to hide the controls or bring them back. **Space** pauses the water when the page has focus.

| Wave slopes | Reflected light |
| --- | --- |
| ![Each crest faces the camera in gold and tips away in blue](water/slopes.webp) | ![The same waves pick up reflections from the valley](water/reflection.webp) |

[See the finished water](water/final.webp) · [See the split screen](water/compare.webp) · [Inspect the glass](water/lens.webp) · [Look through the iris](water/iris.webp)

## Three jobs

| Part | Job in this project | Where to look |
| --- | --- | --- |
| [Bloodshot](https://github.com/anomalyco/bloodshot) | On the production Mac, render the film and export the lens, camera tracks and reference exposures. | [Film sources](../film/) and [the Metal landscape](../film/sea.metal) |
| [Blood](https://github.com/anomalyco/blood) | Compile the camera and pointer calculations to a small WebAssembly module. The browser calls it once per pose or water hit. | [Two exported functions](../tools/shore-camera/live.blood) and [the TypeScript host](../src/shore/camera.ts) |
| [WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) and [WGSL](https://www.w3.org/TR/WGSL/) | Run the many independent calculations needed to fill a frame on a visitor's GPU. WebGL 2 and GLSL provide a second implementation. | [WebGPU](../src/shore/gpu.ts), [WebGL 2](../src/shore/gl.ts) and [common rendering logic](../tools/shore.mjs) |

Bloodshot's native rendering tools can use WGSL on some platforms. Our native shot uses Metal. Shipping that shot to a browser required a host that creates a device, loads textures, supplies a camera and handles input, resizing and errors. [The pinned Bloodshot setup](https://github.com/anomalyco/bloodshot/blob/99a90b43d3615a7c3502bd553970fe701d9d5d73/docs/setup.md) describes its native targets. The browser runs a small portion of our Blood code via [the WebAssembly interface](https://github.com/anomalyco/blood/blob/dev/docs/guide/ffi.md). That gives us a way to reuse work. We have not established a speed advantage for Blood over JavaScript for two small functions.

## The change that bought us time

We asked whether changing where we keep **704 bytes** could affect a 1,296,000-pixel image. Each pixel on the lake looks up many of the same 22 wave descriptions. The first WGSL version put a local array inside the calculation. The new one reads a uniform buffer that we fill just once. A uniform buffer is a small block of data shared by many shader invocations.

On this Mac, a 1,440 × 900 draw at 4× took a median **24.08 ms** with the local array and **8.57 ms** with the buffer. The buffer won all ten pairs. We checked three frames from both versions, and every RGB value matched. The experiment isolates one change within WebGPU. It tells us nothing about the relative speed of WebGPU and WebGL 2 on a different machine.

You can [read the paired test](../tools/measure-bands.mjs) or repeat it with `npm run measure:bands` after a build. It times batches of offscreen draws with the same camera and wave sequence. [These timings](water/bands.json) include submitting work and waiting for it to finish. They exclude presentation. The next test is to look at [the running scene](https://kronos-afterlight.dubtek.chatgpt.site/?lab=lake) and check its frame delivery.

## A frame from the visitor's perspective

**Keep the shot continuous.** The film advances with scroll. During manual travel the browser prepares the lake just after the spectrum. Between exposures 828 and 912 the live view takes over as it becomes ready. The same camera curve, lens framing, brass profile, wind and valley anchor both images. During the pullback the iris still blocks the light where its blades overlap. The guided tour keeps the recorded timing. Pause it at the water to take over.

**Move the eye.** [The camera](../tools/shore-camera/live.blood) stops about 35 metres from the ring. In landscape it can move up to 1.82 metres either side and 35 cm vertically. Portrait uses a shorter travel to keep the ring in frame. The focus point follows part of the move. The [ImageGen artwork](../art/Valley.png) sits on receding surfaces behind the ring. Different distances produce different motion on screen. A large orbit would expose unseen parts of the valley. The lens can rotate freely because it has geometry on every side.

**Place the drop.** Trace a ray through the pointer into the scene. If the eye is at height `h` and the ray points down with vertical component `dy`, it reaches the flat reference plane after `t = -h / dy`. Store the horizontal coordinates there. Each frame a ring expands from that spot, even when the camera moves. The code skips rays above the horizon and distant hits.

**Bend the light.** Add up to 22 waves. Each contributes a height and two slopes. Very short waves fade as the projected footprint of a pixel grows. The browser takes up to four steps to find the surface seen along a ray. The slopes give the surface normal, which redirects the ray toward the sky, rock or brass. At shallow angles water reflects more. The [tap response](../src/shore/surface.glsl) perturbs the same surface and makes a small highlight on the leading crest. This is a procedural wave model. It does not simulate the entire lake as a fluid.

**Make the print.** On the main site, **Take a picture** uses the current camera, wave clock and drops. A separate 8× exposure draws only the 6×7 crop. The result is a 1,400 × 1,200 or 1,200 × 1,400 image before the [paper border](../src/print.ts). We can spend more time on one photograph than on every moving frame. Open a real browser print in [landscape](water/Afterlight.jpg) or [portrait](water/Afterlight%20-%20Portrait.jpg).

## What buys performance

- At 60 Hz a frame arrives every 16.7 ms. Input, JavaScript, GPU work and compositing all have to keep up. A pass time of 8 ms leaves some headroom. It does not predict 125 visible frames per second.
- The sky needs fewer samples than the glinting surface. [The sampler](../src/shore/develop.glsl) sends more rays to the water and the machined rim. The Auto setting varies both resolution and sample count over a window of frames. The manual choices use a fixed pixel budget for comparisons.
- [The shader generator](../tools/shore.mjs) separates the wind settings from the 128 bytes that change each frame. The smaller block holds the camera, time, view settings and at most three live drops.
- The distant art gets progressively smaller texture levels for reflections. A single full-screen triangle drives the render. No frame-sized image travels from the GPU to JavaScript during ordinary playback.
- The [controller](../src/shore/controller.ts) stops requesting water frames offscreen, when paused or behind a dialog. It tries WebGPU, then WebGL 2, then the authored image. The main camera and inspector remain on Three.js and WebGL 2. A web server should use HTTPS or localhost for WebGPU.
- Run `npm run measure:water` after building. Keep other heavy GPU work idle. The script records browser frame intervals and, where supported, sampled GPU time. It also compares stills at the same pose. A close match to an 8× render helps quantify sampling changes. It cannot tell you which image feels better.

## What you can see

On the M1 Max used here, the 4× WebGPU and WebGL 2 images differed on average by **0.07 of one color step out of 255** at 1,440 × 900. Both kept up with the browser's 60 Hz clock in this test. The more visible difference came from sample count. Watch the reflection below the sun as you change it. Against the 8× reference, going from 1× to 4× more than halved the average color error near the bottom of the desktop image.

The camera barely moved the timing needle. In a warmed loop, the Blood call took about 0.18 microseconds per pose including the browser interface. JavaScript took about 0.13. A millisecond contains a thousand microseconds. For this shot, the work worth optimizing was on the GPU. [See the timing method, caveats and results](QA.md#real-time-water).

## When Blender still earns a place

Bloodshot fits a machined object particularly well. It is easy to vary the barrel profile once, regenerate the assembly, and repeat the exact same camera move in two aspect ratios. This project extracts the physical lens from the animated GLB, then rebuilds the turned parts in the browser from about 72 KB of profile and label data.

I opened the [animated lens](../masters/KRONOS%20-%20Mechanism.glb) in a separate Blender process. The [import check](QA.md#bloodshot-to-blender) found the full mechanical animation, the 13 materials and the enamel label. The largest position difference across 961 poses was about 0.00002 mm. Try playing frames 0–960 at 60 fps. Look at the seven pieces of glass moving apart, then compare them with the [live inspector](https://kronos-afterlight.dubtek.chatgpt.site/?inspect). The beam you see in the browser is drawn by the site.

For hand-shaped forms, [sculpting](https://docs.blender.org/manual/en/dev/sculpt_paint/sculpting/index.html) and [direct mesh editing](https://docs.blender.org/manual/en/4.1/modeling/meshes/introduction.html), Blender remains useful. For a future commission, choose the authoring tool that fits the object and the collaborators. Test one material, one animation and one camera at the handoff before committing to a full film. Custom shaders and the treatment of glass still need attention in each renderer.
