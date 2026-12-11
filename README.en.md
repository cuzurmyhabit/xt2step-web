<p align="center"><img src="src/assets/logo/logo.svg" width="96" alt="xt2step logo"></p>

<h1 align="center">xt2step</h1>

<p align="center"><a href="README.md">한국어</a> · <b>English</b></p>

<p align="center"><b><a href="https://cuzurmyhabit.github.io/xt2step-web/">Open the app →</a></b></p>

**A web app that converts x_t files to STEP.** Just drop a file into your browser.

- **Nothing to install.** You don't need CAD software or Python.
- **Your drawings stay with you.** Conversion runs entirely in your own browser. There is no server that receives your files.
- **Check the result right away.** See the 3D shape before and after conversion, side by side.

x_t is the 3D format used by Parasolid-based CAD tools such as SolidWorks and NX. STEP is the common format that almost every CAD tool can open. We built this for people who receive an x_t file they can't open, so they don't have to ask someone with a CAD license or upload a drawing to a third-party site.

## Screens

The interface is in Korean for now.

### 1. Drop your files

Drop x_t files anywhere on the page. You can add several at once.

![Start screen with a 3D gear set in the middle and a prompt to drop files](docs/images/start.png)

### 2. Wait

Files are converted one at a time. You can see the current step (read, build and check, write) and the elapsed time, and cancel whenever you like.

![Converting screen: particles form the gears, with the file list and progress below](docs/images/converting.png)

### 3. Compare and save

The left side is the x_t. The right side is the saved STEP file, opened again and drawn. Drag to rotate and scroll to zoom; both sides move together.

![Finished screen: the same part as x_t and as STEP, side by side, with save buttons](docs/images/result.png)

<sub>The parts shown come from the public [NIST Engineering Design Model Repository](https://github.com/usnistgov/engineering-design-models) and from this repository's samples.</sub>

## How it works

```mermaid
flowchart TD
    host[("Static hosting<br/>files only")]
    subgraph browser["Your browser"]
        drop["Drop x_t files"] --> queue["Queue<br/>one by one"]
        subgraph worker["Web Worker"]
            read["1. Read<br/>parse the x_t"] --> build["2. Build, check<br/>3D shape"]
            build --> write["3. Write<br/>make the STEP"]
            write --> glb["4. Preview<br/>make 3D models"]
        end
        queue --> worker
        write --> save["Save STEP"]
        glb --> view["Compare<br/>x_t and STEP"]
    end
    host -->|"only the page and the engine are downloaded"| browser
```

1. Opening the page downloads the conversion engine (about 35 MB). After that it comes from the browser cache.
2. Once the engine is ready, the Web Worker that does the conversion turns off its own network access, so a drawing can't be sent out even by mistake.
3. A Python converter reads the x_t and uses a CAD engine to rebuild its points, edges, faces and solids. It checks the shape, then writes the STEP file. Part names, colors and positions are carried over.
4. You can save the STEP file immediately. Meanwhile, the app reads that STEP file back to make the preview.
5. Each finished file gets a fresh worker, which frees memory before the next one.

## Built with

| Purpose | Technology |
|---|---|
| Interface | React 19, TypeScript, CSS |
| 3D scene and previews | three.js |
| Python in the browser | [Pyodide](https://pyodide.org) (WebAssembly) |
| CAD engine | [OCP.wasm](https://github.com/yeicor/OCP.wasm), a browser build of [Open CASCADE](https://dev.opencascade.org) |
| Reading x_t | Our own Python parser, based on the public "Parasolid XT Format Reference" |
| Keeping the page responsive | Web Worker |
| Build and lint | Vite 8, Yarn 1, oxlint |

## What it supports

- Text files (`.x_t`, `.xmt_txt`) from Parasolid V9 to V38. Binary files (`.x_b`) are not supported.
- We tested 130 x_t files published on the internet, and 125 passed the shape check.
- Files with certain special surfaces are not converted, and the app tells you why. See [converter notes and limits](docs/CONVERTER.md) (Korean).
- **Please open the STEP file once in your CAD tool to check it.** We have not yet tested the results in commercial CAD software.
- Conversion uses a lot of memory, so a PC works better than a phone.

## Run it locally

You need Node.js 20.19 or later (or 22.12 or later) and Yarn 1.x.

```bash
yarn install
yarn dev
```

When the page opens, try the files in [`samples/`](samples).

## Documentation

The documents are in Korean.

- [Development guide](docs/DEVELOPMENT.md): commands, folders, samples, deployment
- [Working together](docs/COLLABORATION.md)
- [Service requirements](docs/SERVICE.md)
- [Frontend guide](docs/FRONTEND.md)
- [Converter notes and limits](docs/CONVERTER.md)
- [Converting from the terminal](docs/CLI.md)

> **Never commit real drawings.** This repository is public. Keep the files, screenshots and part names of real drawings out of commits and issues.

## License

This repository does not have a license yet. The open-source software it uses keeps its own licenses: Pyodide (MPL-2.0), OCP.wasm (MIT), Open CASCADE Technology (LGPL-2.1 with an exception). See the [open-source notices](public/licenses.txt) for the full list.
