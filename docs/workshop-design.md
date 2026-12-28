# AirDeck workshop: design

**Goal:** a full-screen, blue-black 3D dashboard where you create objects with hand gestures,
pull them apart, and export them as files that can be made in real life.

**Not goals:** controlling the laptop; showing the hands or the webcam picture; voice (for now).

**Approach:** one web page: MediaPipe JS for hands, three.js for the scene, Manifold for solid
geometry. Rejected: Python tracking sent to a browser (two programs, more delay), and Blender
(not usable live with hands).

- Every item is a list of solid parts measured in millimetres. Sizes on screen are real sizes.
- Parts belong to groups. A group moves as one and can be pulled apart into its parts.
- A part can be marked as a hole; it is cut out of the others on export.
- STL export fuses everything into one solid for 3D printing. GLB keeps parts and colours.
- Mouse and keyboard can do everything hands can, through the same controller.
- Each hand is shown only as a small point of light for aiming. `H` hides it.
