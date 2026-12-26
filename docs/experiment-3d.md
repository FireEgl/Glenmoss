# Exploring the 3D village

This is an environment review on `experimental-3d`. It starts at the bridge on a winter evening. **Valley** pulls back to show the mill, cottages, waterfall, mine entrance and communal garden. **Cottages** brings the camera down to the western lane. **Falls** looks upstream from the plunge pool. Try the garden in summer and the mill by moonlight.

Download [Glenmoss-3D.html](../Glenmoss-3D.html) and open the file in a current browser with WebGL 2 enabled. Everything it loads is in that one file. A hardware-accelerated browser is recommended.

With a checkout and Node.js, `npm run preview:3d` serves the same study at [127.0.0.1:3103](http://127.0.0.1:3103/). Set `PORT` to use another port. It runs independently of the simulation server. Stop and restart the preview to pick up changes. `npm run build:3d` regenerates the download.

## Controls

| Action | Mouse, keyboard or touch |
| --- | --- |
| Pan | Drag, or use the arrow keys |
| Orbit and tilt | Right-drag, Shift-drag, or twist and move two fingers vertically |
| Zoom | Mouse wheel, pinch, + or − |
| Turn | Q or E |
| Automatic orbit | O or the orbit button |
| Return to the bridge | Home |
| Pause scene animation | Space or the pause button |
| Fullscreen | F, where supported |
| Hide and restore the controls | H, or tap the scene to restore |
| Measure rendered frames per second | P |
| Show controls help | ? |

The counter measures how many frames the viewer renders per second. Check it with a stationary camera and again while orbiting. A 60 Hz display gives each frame about 16.7 ms. Static views reuse the color and depth of the terrain and buildings. Camera movement requires rendering them again. For a lower load, keep the camera still and turn off automatic orbit. On slower devices the viewer reduces the resolution and uses simpler solid foliage during camera movement. Pausing animation with the camera still stops WebGL draws until the next interaction. Hidden tabs skip rendering. The counter measures frames, so it cannot tell you the power draw of your GPU. The environment alone cannot predict frame rate with the full population.

## Scope

The renderer stages a fresh, deterministic copy of the world. The four seasons and three lighting conditions are visual choices. It animates the stream, waterfall, mist, smoke, mill, lantern glows, winter flurries and summer fireflies. No actors are drawn or advanced. The six viewpoints are shortcuts for reviewing the scenery. Tracking villagers, following events, audio and a running simulation are outside this review. The mine is visible from the surface.

The garden arranges all 16 existing crop IDs in four rows on the west bank. Its beds are empty in winter. The preview does not move fields in existing saves. The 2D viewer, Node server and visitor tools still use their original locations.

## Working on the scene

- `village-3d.html` loads local assets and source files in order. `bundle3d.js` embeds them and the license notices. Edit the sources and run `npm run build:3d` before `npm test`.
- `src/3d/layout.js` stages buildings, garden beds and cameras. `mesh.js` builds triangle buffers. `land.js` places the terrain and forest. `plants.js` builds solid stems, leaves, boughs and crop heads. `falls.js` shapes the river and stepped rock shelves. The same launch velocity, gravity and landing height drive each cascade and locate its spray. `village.js` builds the architecture and crops. `details.js` adds props, lights and particles.
- `gpu.js` uses Three.js, a perspective camera, tiled geometry, instanced plants and mist, a sun depth map, textured surfaces and a contact shadow pass. `preview.js` handles the controls, animated meshes and rendering schedule.
- For comparable screenshots, add `?view=village&season=Autumn&light=Dusk&still&clean` to either URL. Other values for `view` are `valley`, `cottages`, `garden`, `falls` and `mill`. Lighting accepts `Day`, `Dusk` or `Moonlight`. The flags stop animation and hide the controls.
- The focused tests check both levels of plant detail for open edges and test how cascades reach the next shelf. They run with `node --test tests/village-3d.test.js`. Also inspect the offline HTML in Firefox and Chromium, orbit it, check portrait sizing and verify that close and wide views show the same buildings.

## Offline assets

The included [Three.js](https://threejs.org/) build uses the [MIT license](../assets/three-LICENSE.txt). To reproduce it from the repository root on Linux, run the following in a shell with npm available. The temporary project keeps the browser dependencies separate from the simulation server.

```sh
work=$(mktemp -d)
cp src/3d/three-entry.js "$work/"
npm install --prefix "$work" --no-audit --no-fund three@0.180.0 esbuild@0.25.10
"$work/node_modules/.bin/esbuild" "$work/three-entry.js" --bundle --minify --legal-comments=none --global-name=THREE --outfile=assets/three.min.js
sed -i 's/[[:blank:]]*$//' assets/three.min.js
npm run build:3d
```

[Poly Haven](https://polyhaven.com/) provides the CC0 materials. The [source list and credits](../assets/highlands-LICENSE.txt) follow the atlas in row order. The 4 × 3 atlas in `assets/highlands.webp` holds 12 opaque, 512-pixel-square surface textures. Vegetation gets its silhouette from geometry at every distance. The renderer unpacks the cells into individual mipmapped layers so they can tile without sampling their neighbors.
