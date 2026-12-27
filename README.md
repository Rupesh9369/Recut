<p align="center"><img src="public/logo.svg" width="96" alt="Recut logo"></p>
<h1 align="center">Recut</h1>
<p align="center">A free, open source video editor for Windows, with an AI agent built in.<br>An alternative to paid editors. No subscription, no account, no watermark.</p>
<p align="center"><a href="../../releases/latest"><b>Download for Windows</b></a></p>

<p align="center"><img src="docs/intro.gif" width="480" alt="Recut start-up intro"></p>

![Editor](docs/screenshots/editor.png)

## What it does

- **Timeline editing**: layers, cut, trim, ripple, roll, slip, slide, nest and un-nest.
- **Keyframes**: position X/Y/Z, scale, rotation, 3D tilt, opacity, volume, with a graph editor.
- **Speed ramps**, stabilization, motion blur, frame interpolation, masks, cutout, object tracking, basic eye contact correction.
- **Captions** made on your own computer with Whisper, with many caption styles.
- **Color**: basic grading, wheels, curves and LUTs.
- **Library**: motion graphics, templates, transitions, effects, music and sound effects.
- **AI agent**: ask it to edit. It uses your own Claude Code, Codex, Antigravity, OpenCode, OpenRouter or Ollama.
- **MCP server**: drive the editor from your own agent.
- **Studio, Edit and Storyboard** views. Light and dark themes.

## Screenshots

| Studio | Storyboard |
|---|---|
| ![Studio](docs/screenshots/studio.png) | ![Storyboard](docs/screenshots/storyboard.png) |

| Motion graphics | Caption styles |
|---|---|
| ![Motion graphics](docs/screenshots/motion.png) | ![Captions](docs/screenshots/captions.png) |

| Color | Home |
|---|---|
| ![Color](docs/screenshots/color.png) | ![Home](docs/screenshots/home.png) |

Videos: [intro](docs/intro.mp4), [a sample export](docs/export-sample.mp4).

## Install

1. Download `Recut.Setup.1.0.0.exe` from [Releases](../../releases/latest).
2. The installer is not code signed yet, so Windows SmartScreen may say "Unknown publisher". Choose **More info**, then **Run anyway**.
3. The installer can also fetch a Whisper voice model and AI command line tools. Both are optional.

**On a Mac** (Apple Silicon): open the DMG and drag Recut to Applications. It is not notarized, so the first time macOS will block it: open **System Settings > Privacy & Security** and click **Open Anyway**.

## How it works

1. Start a project and drop in your video.
2. Edit on the timeline, or type what you want into the AI panel.
3. Export.

Editing and captions run on your computer. What goes online: model downloads (Hugging Face), the update check (recut.pro), and whatever cloud service you choose to use (your AI agent, Deepgram, AI33, ElevenLabs, stock search).

The AI agent needs your own account or a local model, and those services may charge you. Stock photo, video, GIF and Freesound search need your own free API keys in a `.env` file (see `.env.example`), which currently works when you run from source.

## Run from source

Needs Node.js 24 or newer.

```
npm ci
npm start
npm test
```

Build the installer: `npx vite build && npx electron-builder --win`

## Status

This is version 1.0.0 and it is young. Windows, and Macs with Apple Silicon. Intel Macs are not supported. Some things are basic (eye contact correction, planar tracking), and Speed direction and audio pitch are not done yet. Please [open an issue](../../issues) when something breaks.

## Contributing

Help is welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[GNU AGPL v3](LICENSE). You may use, change, share and even sell Recut, **but you must give full credit**: keep "Based on Recut - https://github.com/Rupesh9369/Recut (recut.pro)" where your users can see it (see [NOTICE](NOTICE)). If you share a changed version, or run one as a service for others, you must publish its full source under the same license. The Recut name and logo are not covered: see [TRADEMARKS.md](TRADEMARKS.md). Third-party parts keep their own licenses: see [THIRD_PARTY.md](THIRD_PARTY.md).
