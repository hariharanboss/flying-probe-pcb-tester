# Low-Cost Dual-Arm Flying Probe PCB Tester

[Open the live simulation](https://flying-probe-pcb-tester.vercel.app/)

Explore the tester in 3D and watch two rigid probes check continuity across a PCB trace. The model includes 39 selectable parts and assemblies, from the camera mount to the crank under the tray.

## Try the simulation

1. Drag to rotate, scroll or pinch to zoom, and Shift-drag to pan. Press **R** to reset the view.
2. Click a component or use **Explore parts**. Choose **Isolate part** to see it alone or use its watch button to replay the relevant step.
3. Select **Follow action** for automatic close-ups. The cycle covers homing, camera alignment, XY positioning, the 3.08 cm lift and the OLED reading.
4. Switch **PCB trace** between **Intact** and **Broken** to compare PASS and OPEN.

This is an illustrative simulation. Timing and results are simulated, and the page does not connect to hardware.

## Run locally

Open [public/index.html](public/index.html) in a browser with its sibling files present. No build, external service or package installation is required. To serve the site locally, run `python -m http.server 8000 --directory public` from the repository root and visit [localhost](http://localhost:8000).

## Project files

- **public/index.html** contains the viewer, controls and hardware specifications.
- **public/style.css** defines the responsive layout and blueprint theme.
- **public/tester.js** builds the machine, simulates motion and handles selection, camera controls and test results.
- **public/software-renderer.js** handles 3D rendering when WebGL is unavailable.
- **public/vendor/** contains Three.js r160 and its [MIT license](public/vendor/THREE-LICENSE.txt).
- **vercel.json** tells Vercel to serve the static files in `public/`.

## Deploy to Vercel

Sign in to the Vercel CLI with project access. Run `vercel link --project flying-probe-pcb-tester` in the repository root, then run `vercel --prod` to publish the current files.
