---
name: airdeck-gestures
description: Use when changing AirDeck's 3D workshop, including hand tracking, pinch or fist gestures, grabbing, rotating, resizing or exploding objects, shelf items and models, holes and joining, or STL and GLB export, or when hands feel jittery, swapped, mirrored wrongly or trigger by accident.
---

# AirDeck Workshop

A full-screen, blue-black browser workshop (`web/`): hands build 3D objects that export as real files.

**User decisions, do not reverse:** no laptop control; never draw hands or the webcam picture;
results must be makeable in real life; a realistic hologram look, never flat colours or toy-like shapes;
the gestures under "Controls"; menus slide away while hands work and return when the hands leave.

## Where things are

| File in `web/src` | Job | Never |
|---|---|---|
| `camera.js` | Webcam and MediaPipe -> landmarks | Show or store the picture |
| `gestures.js` | Landmarks -> steady `{ id, x, y, pose, gap }` | Know about 3D |
| `controller.js` | Pointers -> actions on the project | Touch three.js or the page directly |
| `zoom.js` | One-hand zoom from the thumb-finger gap | |
| `menus.js` | When the menus hide and return | |
| `project.js` | Parts, groups, undo, snapping, save files | Draw |
| `shapes.js`, `library.js` | Solid shapes; shelf items and models | |
| `scene.js` | Draw the project; picking and exploding | Change parts |
| `hologram.js` | The glass, glow and scan-line look | |
| `exporter.js` | STL and GLB | |

The mouse sends the same pointers as a hand, so every feature needs only one implementation.

## Controls

- One hand: opening the pinch zooms in, closing it zooms out. This moves the camera, never part sizes.
- Pinch a shelf item to hold it; opening drops it at once. Pinch and move turns; whole-hand grab moves.
- Both hands, any grip or open: pulling apart opens an item into its parts.
- Two held items brought together join (`project.dock` checks that they really overlap).
- Closing a hand to grab also looks like zooming out, so `PinchZoom.takeBack` undoes it.
- Only hands hide the menus; the mouse never does.

## Rules

- **Units are millimetres, Y up.** STL is converted to Z up on the print bed; GLB to metres.
- **Every shape is a closed solid** filling a 1 x 1 x 1 box, built with Manifold in `shapes.js`.
- **Model parts must overlap by about 0.2 mm.** Parts that only touch may print as loose pieces.
  The export test checks that every model is one watertight piece.
- **Exploding is only a view.** Never write exploded offsets into part positions.
- **Call `project.checkpoint()` once per user action**, before the first change.
- Free Manifold objects with `delete()`, except the cached ones from `unitSolid`.
- Tracking files are copied to `web/public/mediapipe` by `npm run setup`; nothing loads from a CDN.

## Hand tracking facts

- Use `@mediapipe/tasks-vision` (`GestureRecognizer`, `VIDEO` mode). `@mediapipe/hands` is obsolete.
- Aim with the knuckles (landmarks 5 and 9). Fingertips move while pinching, so aim would jump.
- Measure a pinch relative to palm size, with separate start (0.25) and end (0.40) limits.
- Pose `fist` means any whole-hand grab: a fist, or all fingertips together.
- Check for a fist before a pinch: a fist also closes the thumb onto the index finger.
- A pose changes only after two frames agree; a lost hand is kept for 200 ms.
- After a two-hand action, ignore grabs until both hands are open.
- Do not mirror the picture. Mirror x once, in `HandTracker.update`.

## Adding a model

Add a function to `library.js` that returns parts (name, shape, size, position, color), list it under
`SHELF.Models`, and run the tests. Name parts for what they are; the names appear on screen and in GLB files.
Use original designs, not copies of film props.
Build detail from the engineered shapes (`casing`, `flange`, `ribbed`, `turbine`, `bell`, `dome`, `nose`, `adapter`);
plain boxes and cylinders alone look like toys. Check the result by eye, whole and taken apart.

## Testing

`npm --prefix web test` covers everything except drawing and the camera. For drawing, run the page and
use `window.airdeck.point([{ id, x, y, pose, gap }])` (x and y from 0 to 1) to simulate hands without a webcam.
Do not turn on the user's webcam; ask them to try real hands, and say what was not tested.
