import wasmUrl from 'manifold-3d/manifold.wasm?url'
import { Quaternion, Vector3 } from 'three'
import { HandCamera, explainCameraError } from './camera.js'
import { Controller } from './controller.js'
import { overlap, toGLB, toSTL } from './exporter.js'
import { SHELF, findItem } from './library.js'
import { Menus } from './menus.js'
import { Project } from './project.js'
import { View } from './scene.js'
import { loadSolids } from './shapes.js'

const $ = (id) => document.getElementById(id)
const STORE = 'airdeck-project'

let messageTimer
function say(text, ms = 4500) {
  $('message').textContent = text
  $('message').hidden = false
  clearTimeout(messageTimer)
  messageTimer = setTimeout(() => ($('message').hidden = true), ms)
}

for (const [title, items] of Object.entries(SHELF)) {
  const heading = document.createElement('h2')
  heading.textContent = title
  const grid = document.createElement('div')
  grid.className = 'items'
  for (const [key, item] of Object.entries(items)) {
    const button = document.createElement('button')
    button.dataset.shelf = key
    button.textContent = item.label
    grid.append(button)
  }
  $('shelf').append(heading, grid)
}

await loadSolids({ locateFile: () => wasmUrl })

const project = new Project()
try {
  const saved = localStorage.getItem(STORE)
  if (saved) project.load(saved)
} catch {
  say('Your last project could not be reopened, so this one starts empty.')
}
const view = new View($('stage'), project)
view.frame()

const ui = {
  hit(x, y) {
    const element = document.elementFromPoint(x, y)
    const shelf = element?.closest('[data-shelf]')
    if (shelf) return { shelf: findItem(shelf.dataset.shelf), onShelf: true, element: shelf }
    const button = element?.closest('button')
    if (button) return { press: () => button.click(), element: button }
    if (element?.closest('#shelf')) return { onShelf: true }
    return element?.closest('.panel, dialog') ? {} : null
  },
  showDelete: (on) => $('shelf').classList.toggle('deleting', on),
}
const controller = new Controller({ project, view, ui, notify: say, overlap })
const camera = new HandCamera()
const menus = new Menus()
const selected = () => controller.selected

// ---------- Actions: buttons and keys share these ----------

function download(data, name, type) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([data], { type }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

/** Export the selected items, or everything if nothing is selected. */
const toExport = () => (selected().length ? project.get(selected()) : project.parts)

const change = (work) => () => {
  if (!selected().length) return
  project.checkpoint()
  work(selected())
}

const actions = {
  undo: () => project.undo() || say('Nothing to undo.'),
  redo: () => project.redo() || say('Nothing to redo.'),
  frame: () => view.frame(),
  delete: change((ids) => {
    project.remove(ids)
    controller.select([])
  }),
  duplicate: change((ids) => controller.select(project.duplicate(ids))),
  bigger: change((ids) => project.scale(ids, 1.1) || say('A part has reached the 1000 mm limit.')),
  smaller: change((ids) => project.scale(ids, 1 / 1.1) || say('A part has reached the 1 mm limit.')),
  hole: change((ids) => project.toggleHole(ids)),
  join: change((ids) => {
    const before = project.groupOf(ids[0]).length
    const joined = project.join(ids)
    controller.select(joined)
    say(joined.length > before ? `Joined ${joined.length} parts.` : 'Nothing is touching this item.')
  }),
  split: change((ids) => {
    project.split(ids)
    controller.select(ids.slice(0, 1))
    say('Separated. Each part now moves on its own.')
  }),
  apart() {
    if (!selected().length) return
    const group = project.groupOf(selected()[0])
    if (group.length < 2) return say('This is a single part, so there is nothing to take apart.')
    view.explode(group, view.explodedBy(group[0]) > 0.5 ? 0 : 1)
    controller.select(group)
  },
  save: () => download(project.save(), 'airdeck-project.json', 'application/json'),
  open: () => $('file').click(),
  async stl() {
    const { data, size, pieces } = await toSTL(toExport())
    download(data, 'airdeck-model.stl', 'model/stl')
    const loose = pieces > 1 ? ` It is ${pieces} separate pieces, so they will not hold together.` : ''
    say(`Saved airdeck-model.stl, ${size.map((v) => v.toFixed(1)).join(' x ')} mm.${loose}`, 9000)
  },
  async glb() {
    download(await toGLB(toExport()), 'airdeck-model.glb', 'model/gltf-binary')
    say('Saved airdeck-model.glb, with separate coloured parts.')
  },
  async camera() {
    if (camera.on) {
      camera.stop()
      point([])
      showMenus(true)
      return
    }
    say('Starting hand tracking...', 30_000)
    try {
      await camera.start()
      say('Hold a hand up in front of the camera.')
    } catch (error) {
      say(explainCameraError(error), 9000)
    }
  },
  help: () => $('start').showModal(),
}

async function run(name) {
  try {
    await actions[name]()
  } catch (error) {
    say(error.message, 9000)
  }
}

document.addEventListener('click', (e) => {
  const name = e.target.closest('[data-action]')?.dataset.action
  if (!name) return
  if (e.detail > 0) document.activeElement?.blur() // clicked, not keyed: leave Space free for the stage
  run(name)
})

$('file').addEventListener('change', async (e) => {
  const [file] = e.target.files
  e.target.value = ''
  if (!file) return
  const before = project.save()
  try {
    project.load(await file.text())
    project.done.push(before)
    project.undone = []
    controller.select([])
    view.frame()
  } catch (error) {
    say(error instanceof SyntaxError ? 'This is not an AirDeck project file.' : error.message)
  }
})

;[0, 1, 2].forEach((axis) =>
  $(`size-${axis}`).addEventListener('change', (e) => {
    const mm = e.target.valueAsNumber
    if (selected().length !== 1 || !Number.isFinite(mm)) return
    project.checkpoint()
    project.setSize(selected()[0], axis, mm)
  }),
)

$('start-hands').addEventListener('click', () => {
  $('start').close()
  document.documentElement.requestFullscreen?.().catch(() => {})
  if (!camera.on) run('camera')
})
$('start-mouse').addEventListener('click', () => $('start').close())

// ---------- Mouse and keyboard ----------

let mouse = null
// Dragging from the shelf must not leave the keyboard focus on it.
document.addEventListener('mousedown', (e) => e.target.closest('[data-shelf]') && e.preventDefault())
const feedMouse = (e, pose) => controller.update([{ id: 'mouse', x: e.clientX, y: e.clientY, pose }])

document.addEventListener('pointerdown', (e) => {
  const onShelf = e.target.closest('[data-shelf]')
  if (mouse || (e.target !== $('stage') && !onShelf) || (e.button !== 0 && e.button !== 2)) return
  document.activeElement?.blur()
  mouse = e.button === 2 ? 'fist' : 'pinch'
  feedMouse(e, mouse)
})
document.addEventListener('pointermove', (e) => {
  if (mouse) feedMouse(e, mouse)
  else if (!camera.on) feedMouse(e, 'open')
})
const release = (e) => {
  if (!mouse) return
  mouse = null
  feedMouse(e, 'open')
}
document.addEventListener('pointerup', release)
document.addEventListener('pointercancel', release)
document.addEventListener('contextmenu', (e) => e.preventDefault())

let lastResize = 0
$('stage').addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    const amount = e.deltaY || e.deltaX // some systems turn Shift + wheel sideways
    if (!e.shiftKey) return view.zoom(Math.exp(amount * 0.001))
    if (!selected().length) return
    if (e.timeStamp - lastResize > 600) project.checkpoint() // one undo step per spin
    lastResize = e.timeStamp
    project.scale(selected(), Math.exp(-amount * 0.0006))
  },
  { passive: false },
)

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input') || $('start').open) return
  if (e.target.matches('button')) {
    if (e.key === 'Enter' && e.target.dataset.shelf) {
      project.checkpoint()
      controller.select(controller.placeInMiddle(findItem(e.target.dataset.shelf).specs()))
    }
    if (e.key === 'Enter' || e.key === ' ') return
  }
  const key = e.key.toLowerCase()
  const turns = { arrowleft: [0, 1, 0, -1], arrowright: [0, 1, 0, 1], arrowup: [1, 0, 0, -1], arrowdown: [1, 0, 0, 1] }
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z') run(e.shiftKey ? 'redo' : 'undo')
    else if (key === 'y') run('redo')
    else if (key === 'd') run('duplicate')
    else return
  } else if (key === 'delete' || key === 'backspace') run('delete')
  else if (key === ' ') run('apart')
  else if (key === 'h') $('pointers').classList.toggle('off')
  else if (turns[key]) {
    const [x, y, z, way] = turns[key]
    change((ids) => project.rotate(ids, new Quaternion().setFromAxisAngle(new Vector3(x, y, z), (way * Math.PI) / 12)))()
  } else return
  e.preventDefault()
})

// ---------- Hands ----------

/** Show where each hand is aiming, as a point of light, and pass it on. */
function point(pointers) {
  const placed = pointers.map((p) => ({ ...p, x: p.x * view.width, y: p.y * view.height }))
  const lights = $('pointers')
  while (lights.children.length > placed.length) lights.lastChild.remove()
  while (lights.children.length < placed.length) lights.append(document.createElement('b'))
  for (const b of document.querySelectorAll('.aimed')) b.classList.remove('aimed')
  placed.forEach((p, i) => {
    lights.children[i].className = p.pose
    lights.children[i].style.transform = `translate(${p.x}px, ${p.y}px)`
    ui.hit(p.x, p.y)?.element?.classList.add('aimed')
  })
  const now = performance.now()
  controller.update(placed, now)
  showMenus(!menus.update(pointers, controller.working, now))
}

function showMenus(show) {
  if (document.body.classList.contains('stage-only') !== show) return
  document.body.classList.toggle('stage-only', !show)
  for (const menu of document.querySelectorAll('header, .panel')) menu.inert = !show
}

// ---------- Screen ----------

let shown = ''
let savedVersion = project.version
function describe() {
  const parts = project.get(selected())
  if (parts.length !== selected().length) controller.select(parts.map((p) => p.id))
  const apart = parts.length > 0 && view.explodedBy(parts[0].id) > 0.5
  const state = `${project.version}|${selected()}|${apart}|${camera.on}`
  if (state === shown || document.activeElement?.id.startsWith('size-')) return
  shown = state

  for (const b of $('item-buttons').children) b.disabled = !parts.length
  document.querySelector('[data-action=camera]').textContent = camera.on ? 'Hands off' : 'Hands on'
  document.querySelector('[data-action=apart]').textContent = apart ? 'Put together' : 'Take apart'
  document.querySelector('[data-action=hole]').textContent =
    parts.length && parts.every((p) => p.hole) ? 'Make solid' : 'Make hole'
  $('sizes').hidden = parts.length !== 1
  if (!parts.length) {
    $('name').textContent = 'Nothing selected'
    $('about').textContent = project.parts.length ? `${project.parts.length} parts in this project.` : 'Pull an item from the shelf.'
  } else if (parts.length === 1) {
    $('name').textContent = parts[0].name
    $('about').textContent = parts[0].hole ? 'Hole: cut out when exported.' : 'Solid part.'
    parts[0].size.forEach((mm, i) => ($(`size-${i}`).value = Math.round(mm * 10) / 10))
  } else {
    const size = project.bounds(selected()).getSize(new Vector3()).toArray()
    $('name').textContent = `${parts.length} parts`
    $('about').textContent = `${size.map((v) => v.toFixed(0)).join(' x ')} mm`
  }
}

setInterval(() => {
  if (project.version === savedVersion) return
  savedVersion = project.version
  try {
    localStorage.setItem(STORE, project.save())
  } catch {
    say('This browser could not autosave. Use Save project.')
  }
}, 1000)

window.addEventListener('resize', () => view.resize())

let last = performance.now()
view.renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
  last = now
  const pointers = camera.read(now)
  if (pointers && !mouse) {
    point(pointers)
    $('hands').textContent = ['No hands seen', '1 hand', '2 hands'][pointers.length] ?? '2 hands'
  } else if (!camera.on) $('hands').textContent = 'Mouse'
  describe()
  view.render(dt, selected(), controller.hovered)
})

$('start').showModal()
if (import.meta.env.DEV) window.airdeck = { project, view, controller, camera, point }
