# AirDeck

A full-screen 3D workshop you control with your hands: pull out parts, turn and resize them,
join them into objects, take them apart, and export files you can make in real life.

It runs in the browser. The webcam picture is only used to follow your hands; it is never
shown, saved or sent.

## Set up

You need [Node.js](https://nodejs.org) 22 or newer. Run these once, in PowerShell:

```powershell
mkdir models -Force
curl.exe -L -o models/gesture_recognizer.task https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/latest/gesture_recognizer.task
npm --prefix web install
```

## Run

```powershell
npm --prefix web run dev
```

Then open http://localhost:5173 in Chrome or Edge.

## Controls

| To | Hands | Mouse and keyboard |
|---|---|---|
| Take out an item | Pinch it on the shelf and pull | Drag from the shelf |
| Turn it | Pinch and move | Drag, or arrow keys |
| Move it | Make a fist and move | Right-drag |
| Resize it | Pinch with both hands, pull apart | Shift + wheel, or type sizes in mm |
| Take it apart | Two fists, pull apart | `Space` |
| Look around | Pinch empty space and move | Drag empty space; wheel zooms |
| Delete it | Fist, drop it on the shelf | `Delete` |
| Press a button | Pinch it | Click |

`Ctrl+Z` undoes, `Ctrl+D` duplicates, and `H` hides the points of light that show where you are aiming.

**Building:** parts dropped close together click onto each other. **Join touching** makes them move
as one. **Make hole** turns a part into a cut-out.

## Files

| Button | File | For |
|---|---|---|
| Export for 3D print | `.stl` | Slicers such as Cura, PrusaSlicer or Bambu Studio. One solid, in millimetres. |
| Export GLB | `.glb` | Blender, Windows 3D Viewer and the web. Keeps parts and colours. |
| Save project | `.json` | Opening again in AirDeck to keep editing. |

Exports contain the selected items, or everything if nothing is selected.

## Tests

```powershell
npm --prefix web test
```

## Earlier Python demo

`airdeck/` holds the first, watch-only gesture demo. The workshop does not need it. To run it:

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m airdeck.demo
```
