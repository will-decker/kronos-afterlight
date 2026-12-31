# From a 26.3 MB Bloodshot lens to 72 KB of web assets

[Inspect the lens](https://kronos-afterlight.dubtek.chatgpt.site/?inspect) · [Source model](../masters/KRONOS%20-%20Mechanism.glb) · [Extractor](../tools/bench.mjs) · [Browser geometry](../src/profile.ts)

![The lens barrel, seven glass elements and diaphragm separated along their optical axis](lens.png)

The [Blood code](../film/optics.blood) describes the radius and curvature of seven pieces of glass. It also defines a blade that the [assembly](../film/main.blood) uses nine times, with a separate pivot for each blade. Bloodshot exports these parts as an animated GLB. The file contains 859,040 triangles counting all instances and a 16-second animation.

For the browser, the useful question was how much of that geometry a visitor actually has to download.

## What travels over the network

| Asset | Bytes on disk | Purpose |
| --- | ---: | --- |
| [Animated GLB](../masters/KRONOS%20-%20Mechanism.glb) | 26,273,120 | Build input, kept outside the public web directory |
| [lathe.bin](../public/media/lathe.bin) | 44,153 | Gzipped profiles, repeated parts, scene hierarchy and motion |
| [bezel.png](../public/media/bezel.png) | 28,152 | The enamel lettering wrapped around the rim |
| **Two browser assets** | **72,305** | **Geometry, motion and label for the interactive lens** |

Sizes use decimal units. The site also uses JavaScript, shaders, textures, audio and video. See the [web delivery measurements](QA.md#web-delivery) for that larger budget.

## How the reconstruction works

1. **Trace a section.** The extractor reads one line of vertices on each turned surface. Each point contains a radius, a depth and two normal components. Along the curved glass it keeps more detail near the bevels.
2. **Turn it into a ring.** The browser rotates each section around the optical axis and joins neighboring rows. It uses 136 segments for the barrel and 112 for the glass. The normals keep the highlights moving smoothly as the visitor turns the lens.
3. **Repeat the hardware.** Grip ridges, scale ticks and small fittings follow regular angles. The browser places copies of the same mesh using Three.js instancing. The iris uses a shared blade mesh with nine animated transforms.
4. **Keep the motion the interaction needs.** The inspector takes a seven-second interval from the master at 20 samples per second. It interpolates positions and rotations as you move the assembly slider in either direction.
5. **Wrap the label.** Fine lettering stays in a separate image. Drag across the assembled lens to see the type follow the edge.

The browser builds a new mesh and uses its own glass materials. The smaller files do not preserve every source triangle or the full animation. The extractor expects this particular GLB layout and checks its node, track and triangle counts.

## Reproduce the result

From the repository root, run the check with Node.js 22. It uses only Node built-ins and leaves the two browser files untouched.

```sh
node tools/bench.mjs --check
```

The check extracts the profiles from the GLB, compares their decompressed contents with the checked-in data, and verifies the PNG byte for byte. Gzip output size can vary by runtime.

To regenerate both browser assets and inspect the result locally, run the following commands.

```sh
npm ci
node tools/bench.mjs "masters/KRONOS - Mechanism.glb"
npm run check
npm run dev
```

Choose **Inspect lens**, then drag **Separate**. In the browser network panel look for `lathe.bin` and `bezel.png`. The GLB stays in the repository.

## About the illustration

[The drawing script](../tools/lens-plate.mjs) reads the shipped profiles and the last sampled position of each animated part. It draws selected rings, ribs and blade outlines in an orthographic projection. Run `node tools/lens-plate.mjs` with the npm dependencies and Google Chrome installed to regenerate it.
