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
| Zoom | One hand: open the pinch to zoom in, close it to zoom out | Wheel |
| Take out an item | Pinch it on the shelf, open to drop it | Drag from the shelf |
| Turn it | Pinch and move | Drag, or arrow keys |
| Move it, put it aside | Grab with the whole hand and move | Right-drag |
| Open it into parts | Both hands: pull apart, any grip | `Space` |
| Join two items | Pinch one in each hand, bring together | Drop close, then **Join touching** |
| Resize it | Pinch **Bigger** or **Smaller** | Shift + wheel, or type sizes in mm |
| Look around | Pinch empty space and move | Drag empty space |
| Delete it | Grab, hold at the left edge until the shelf returns, drop it there | `Delete` |
| Press a button | Pinch it | Click |

Zooming only changes the view, never the size that is printed. The menus slide away while your hands
work; lower your hands, or hold one at the left or right edge, to bring them back.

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
