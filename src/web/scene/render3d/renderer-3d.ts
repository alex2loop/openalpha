import { Group, OrthographicCamera, Scene, Sprite, WebGLRenderer } from 'three'

import type { RendererStats, SceneRenderer } from '@/web/scene/renderer'
import type { SimView } from '@/web/scene/types'
import { indexDrop } from '@/web/scene/data/board'
import { type BinWaste3d, createBinWaste } from '@/web/scene/render3d/bin-waste'
import { syncSeeThrough } from '@/web/scene/render3d/building'
import {
  type CameraRig,
  type Placement,
  placeCamera,
  toScreen,
  toWorld,
} from '@/web/scene/render3d/camera'
import {
  type Cast,
  createCast,
  disposeCast,
  type Standing,
  syncCast,
} from '@/web/scene/render3d/characters'
import {
  createWetSign,
  disposeWetSign,
  syncWetSign,
  type WetSign3d,
} from '@/web/scene/render3d/crew-props'
import {
  createDeskItems,
  type DeskItems,
  disposeDeskItems,
  syncDeskItems,
} from '@/web/scene/render3d/desk-items'
import {
  createEffects,
  disposeEffects,
  type Effects,
  syncEffects,
} from '@/web/scene/render3d/effects'
import {
  createFixtures,
  disposeFixtures,
  type Fixtures,
  syncFixtures,
} from '@/web/scene/render3d/fixtures'
import { disposeFloor, type FloorScene, syncFloor } from '@/web/scene/render3d/floor'
import { faceMoodOf } from '@/web/scene/render3d/info-faces'
import { createShapes, type Shapes } from '@/web/scene/render3d/instancing'
import { createLamps, disposeLamps, type Lamps, syncLamps } from '@/web/scene/render3d/lamps'
import { createLift3d, disposeLift3d, type Lift3d, syncLift3d } from '@/web/scene/render3d/lift'
import { createLighting, type Lighting, syncLighting } from '@/web/scene/render3d/lights'
import { createPets, disposePets, type Pets, syncPets } from '@/web/scene/render3d/pets'
import {
  createScreenFaces,
  disposeScreenFaces,
  type ScreenFaces,
  syncScreenFaces,
} from '@/web/scene/render3d/screen-faces'
import { resize, syncStageColor } from '@/web/scene/render3d/stage-fit'
import {
  createStreetPlanes,
  disposeStreetPlanes,
  type StreetPlanes,
  syncStreetPlanes,
} from '@/web/scene/render3d/street-planes'
import {
  createTeamPieces,
  disposeTeamPieces,
  syncTeamPieces,
  type TeamPieces,
} from '@/web/scene/render3d/team'
import {
  createWeather3d,
  disposeWeather3d,
  syncWeather3d,
  type Weather3d,
} from '@/web/scene/render3d/weather'
import { createRenderRate, zeroCanvas } from '@/web/scene/renderer'
import { isActorWalking, isCharacterBusy, isCharacterMotionOn } from '@/web/scene/sim/actors/poses'
import { detailOf } from '@/web/scene/sim/life/animal-model'
import { type LightRow, lightOf } from '@/web/scene/sprites/daylight'
import { flashOf } from '@/web/scene/sprites/sky-glass'
import { selectedActor } from '@/web/state/focus'
import { reducedMotion } from '@/web/state/prefs'

const CANVAS_CLASS = 'scene-canvas'
const CAMERA_NEAR = 1
const CAMERA_FAR = 400
const MAX_FRAME_DT_MS = 100
const IDENTITY: Placement = Object.freeze({ scale: 1, originX: 0, originY: 0 })

// One mounted WebGL canvas and everything it owns.
interface Stage extends CameraRig {
  readonly canvas: HTMLCanvasElement
  readonly renderer: WebGLRenderer
  readonly scene: Scene
  readonly lighting: Lighting
  readonly shapes: Shapes
  readonly fixtures: Fixtures
  readonly effects: Effects
  readonly team: TeamPieces
  readonly cast: Cast
  readonly pets: Pets
  readonly lamps: Lamps
  readonly faces: ScreenFaces
  readonly desks: DeskItems
  readonly street: StreetPlanes
  readonly weather: Weather3d
  readonly lift: Lift3d
  readonly sign: WetSign3d
  readonly bins: BinWaste3d
  floor: FloorScene | undefined
  scheme: string
  lastAt: number | undefined
  drawCalls: number
}

/** The 3D renderer: a fixed oblique orthographic camera framing the same floor as 2D, the
 *  building and furniture merged per room, the people as toon figures with outlines, and a
 *  render only when the picture changed. */
export function createRenderer3d(): SceneRenderer {
  let stage: Stage | undefined
  let frameMs = 0
  const renderRate = createRenderRate()

  return {
    mount(host) {
      stage ??= createStage(host)
    },
    unmount() {
      releaseStage(stage)
      stage = undefined
    },
    draw(sim, now) {
      if (stage === undefined) {
        return false
      }

      const startedAt = performance.now()
      const frame = drawFrame(stage, sim, now)

      if (frame.isRendered) {
        frameMs = performance.now() - startedAt
        renderRate.note(now)
      }

      return frame.isAnimating
    },
    redraw(sim, now) {
      if (stage !== undefined && !drawFrame(stage, sim, now).isRendered && hasArea(stage)) {
        renderStage(stage)
      }
    },
    toScreen: (p) => toScreen(stage?.placement ?? IDENTITY, p),
    toWorld: (s) => toWorld(stage?.placement ?? IDENTITY, s),
    stats: (): RendererStats => ({
      view: '3d',
      frameMs,
      rendersPerSecond: renderRate.perSecond(performance.now()),
      drawCalls: stage?.drawCalls ?? 0,
    }),
  }
}

// The WebGL renderer is made on a canvas not yet in the page: without WebGL its constructor
// throws, and nothing is left behind for the composer's fallback to clean up. A throw after it
// releases the context before it goes on; the canvas joins the page only once all is built.
function createStage(host: HTMLElement): Stage {
  const canvas = document.createElement('canvas')
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })

  try {
    const stage = buildStage(canvas, renderer)

    canvas.className = CANVAS_CLASS
    canvas.tabIndex = 0
    host.append(canvas)

    return stage
  } catch (error) {
    renderer.dispose()
    renderer.forceContextLoss()

    throw error
  }
}

function buildStage(canvas: HTMLCanvasElement, renderer: WebGLRenderer): Stage {
  const scene = new Scene()
  const root = new Group()
  const lighting = createLighting(scene, renderer)
  const shapes = createShapes()
  const cast = createCast(lighting.materials.toon)
  const pets = createPets()

  scene.add(root, cast.root, pets.root)

  return {
    canvas,
    renderer,
    scene,
    camera: new OrthographicCamera(-1, 1, 1, -1, CAMERA_NEAR, CAMERA_FAR),
    lighting,
    shapes,
    fixtures: createFixtures(shapes, lighting.materials, root),
    effects: createEffects(shapes, lighting.materials, root),
    team: createTeamPieces(shapes, lighting.materials, root),
    cast,
    pets,
    lamps: createLamps(scene),
    faces: createScreenFaces(root, lighting),
    desks: createDeskItems(shapes, lighting.materials, root),
    street: createStreetPlanes(scene, renderer.capabilities.getMaxAnisotropy()),
    weather: createWeather3d(root, lighting.materials),
    lift: createLift3d(shapes, lighting.materials, root),
    sign: createWetSign(shapes, lighting.materials, root),
    bins: createBinWaste(shapes, lighting.materials, root),
    floor: undefined,
    shot: undefined,
    placement: { scale: 1, originX: 0, originY: 0 },
    scheme: '',
    lastAt: undefined,
    drawCalls: 0,
  }
}

// Every geometry, material, texture and the context go; three's shared sprite geometry would
// otherwise keep the old context alive.
function releaseStage(stage: Stage | undefined): void {
  if (stage === undefined) {
    return
  }

  if (stage.floor !== undefined) {
    disposeFloor(stage.floor, stage.lighting.materials)
  }

  disposeFixtures(stage.fixtures)
  disposeEffects(stage.effects)
  disposeTeamPieces(stage.team)
  disposeCast(stage.cast)
  disposePets(stage.pets)
  disposeLamps(stage.lamps)
  disposeScreenFaces(stage.faces)
  disposeDeskItems(stage.desks)
  disposeStreetPlanes(stage.street)
  disposeWeather3d(stage.weather)
  disposeLift3d(stage.lift)
  disposeWetSign(stage.sign)
  stage.bins.dispose()

  for (const one of [...stage.lighting.disposables, ...stage.shapes.disposables]) {
    one.dispose()
  }

  stage.scene.clear()
  stage.renderer.dispose()
  stage.renderer.forceContextLoss()
  // Every sprite shares one geometry: disposing a throwaway's frees the shared one.
  new Sprite().geometry.dispose()
  zeroCanvas(stage.canvas)
  stage.canvas.remove()
}

interface DrawnFrame {
  readonly isRendered: boolean
  readonly isAnimating: boolean
}

function drawFrame(stage: Stage, sim: SimView, now: number): DrawnFrame {
  if (!hasArea(stage)) {
    return { isRendered: false, isAnimating: false }
  }

  const pane = { w: stage.canvas.clientWidth, h: stage.canvas.clientHeight }

  const dtMs = Math.min(MAX_FRAME_DT_MS, now - (stage.lastAt ?? now))
  const isReduced = reducedMotion.value
  const isResized = resize(stage.renderer, pane)
  const camera = placeCamera(stage, { pane, dtMs, isReduced })
  const isNewFloor = syncFloor(stage, sim.floor)
  const scene = syncScene(stage, { sim, now, dtMs, isReduced })
  const street = syncStreetPlanes(stage.street, { frame: sim.street, now })
  // Read every frame: last in the chain below, a moving camera skipped it.
  const isRecoloured = syncStageColor(stage)

  stage.lastAt = now

  const isChanged =
    isResized || camera.isMoved || isNewFloor || scene.isChanged || street.isChanged || isRecoloured

  if (isChanged) {
    renderStage(stage)
  }

  return {
    isRendered: isChanged,
    isAnimating: camera.isGliding || scene.isAnimating || street.isPending,
  }
}

// A hidden or collapsed pane has nothing to draw into.
function hasArea(stage: Stage): boolean {
  return stage.canvas.clientWidth > 0 && stage.canvas.clientHeight > 0
}

function renderStage(stage: Stage): void {
  stage.renderer.render(stage.scene, stage.camera)
  stage.drawCalls = stage.renderer.info.render.calls
}

interface SceneJob {
  readonly sim: SimView
  readonly now: number
  readonly dtMs: number
  readonly isReduced: boolean
}

// Moves everything that changes with the snapshot; `isAnimating` while small motion still runs.
function syncScene(
  stage: Stage,
  job: SceneJob
): { readonly isChanged: boolean; readonly isAnimating: boolean } {
  const { sim, now, dtMs, isReduced } = job
  const row = lightOf(sim.light)
  const isMotionOn = isCharacterMotionOn(sim.actors, { floor: sim.floor, now })
  const { lit, lampGlow, isClosed } = sim.props
  const isLightEasing = syncLighting(stage.lighting, {
    floor: sim.floor,
    lit,
    lampGlow,
    isClosed,
    sun: sim.light.sun,
    cloud: sim.light.cloud,
    rain: sim.weather.rain,
    isQuiet: sim.life.isQuiet,
    flash: flashOf(sim.weather, now),
    dtMs,
    isReduced,
  })
  const people = syncCast(stage.cast, {
    actors: sim.actors,
    floor: sim.floor,
    alpha: sim.alpha,
    now,
    dtMs,
    scale: stage.placement.scale,
    isMotionOn,
    isReduced,
  })
  const isWallFading =
    stage.floor !== undefined &&
    syncSeeThrough(stage.floor.walls, { people: people.standing, dtMs, isReduced })
  const dressing = syncDressing(stage, { job, row, standing: people.standing })
  const isSmall = !isReduced && (isMotionOn || sim.life.animatedFloors.includes(sim.floor))
  const sky = syncWeather3d(stage.weather, sim, now)
  const isMoving = isLightEasing || people.isSettling || dressing.isMoving || isWallFading
  const isWalking = people.standing.some(({ actor }) => isActorWalking(actor))

  return {
    isChanged: isMoving || isSmall || dressing.isChanged || isWalking || sky.isChanged,
    isAnimating:
      isMoving || (!isReduced && isCharacterBusy(sim.actors, sim.floor)) || sky.isAnimating,
  }
}

// The fixtures, the office life's effects, the faces and lamps, and the pets, around the people
// just placed.
function syncDressing(
  stage: Stage,
  at: { readonly job: SceneJob; readonly row: LightRow; readonly standing: readonly Standing[] }
): { readonly isChanged: boolean; readonly isMoving: boolean } {
  const { sim, now, isReduced } = at.job
  const { scale } = stage.placement
  const level = detailOf(scale)
  const props = stage.floor?.props
  const isFixed =
    props !== undefined &&
    syncFixtures(stage.fixtures, {
      sim,
      props,
      standing: at.standing,
      row: at.row,
      selected: selectedActor.value,
      dropPct: indexDrop.value?.movePct,
      scale,
      now,
      isReduced,
    })
  const effectFrame = { sim, now, level, isReduced }
  const effects = syncEffects(stage.effects, effectFrame)
  const team = syncTeamPieces(stage.team, effectFrame)
  const isFaced = syncFacesAndLamps(stage, sim)
  const isShown = syncCrewPieces(stage, sim) || isFaced
  const isDesked = syncDeskItems(stage.desks, {
    floor: sim.floor,
    props,
    view: sim.life.deskItems,
    detail: level,
    calendar: sim.team.calendar,
  })

  const isPetMoved = syncPets(stage.pets, {
    ...effectFrame,
    material: stage.lighting.materials.lit,
  })

  return {
    isChanged: isFixed || effects.isChanged || team.isChanged || isPetMoved || isShown || isDesked,
    isMoving: effects.isMoving || team.isMoving,
  }
}

// The lift on the floor shown, the cleaner's wet-floor sign and the bins she empties.
function syncCrewPieces(stage: Stage, sim: SimView): boolean {
  const isLifted = syncLift3d(stage.lift, { floor: sim.floor, view: sim.lift })
  const isSigned = syncWetSign(stage.sign, sim)
  const isBinned = stage.bins.sync(sim)

  return isLifted || isSigned || isBinned
}

// The screen faces and cork boards, and the lamps' lights.
function syncFacesAndLamps(stage: Stage, sim: SimView): boolean {
  const isFaceChanged = syncScreenFaces(stage.faces, {
    floor: sim.floor,
    props: stage.floor?.props,
    scale: stage.placement.scale,
    walls: stage.floor?.walls ?? [],
    mood: faceMoodOf(sim),
  })
  const isLampChanged = syncLamps(stage.lamps, {
    props: stage.floor?.props,
    lit: sim.props.lit,
    lampGlow: sim.props.lampGlow,
  })

  return isFaceChanged || isLampChanged
}
