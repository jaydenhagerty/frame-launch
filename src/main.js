import './style.css'
import * as THREE from 'three'
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js'
import * as CANNON from 'cannon-es'

const app = document.querySelector('#app')

if (!app) {
  throw new Error('Missing #app root element')
}

app.innerHTML = `
  <div id="start-menu" class="overlay-menu">
    <button id="start-button" type="button">Begin</button>
    <button id="start-new-level-button" type="button">New Level</button>
  </div>
  <div id="pause-menu" class="overlay-menu hidden">
    <p id="pause-title">Paused</p>
    <button id="resume-button" type="button">Resume</button>
    <button id="new-level-button" type="button">New Level</button>
    <button id="share-button" type="button">Share This Level</button>
    <p id="share-status" class="menu-hint hidden" aria-live="polite"></p>
  </div>
  <div id="progress-hud" aria-label="Progress 0 percent">
    <div id="progress-track">
      <div id="progress-fill"></div>
    </div>
    <p id="progress-label">0%</p>
  </div>
  <div id="fps">FPS: -- | Elevation: -- m</div>
`

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9fc2d9)
scene.fog = new THREE.Fog(0x9fc2d9, 16, 62)

const levelParam = new URLSearchParams(window.location.search).get('level')
const hasCustomSeed = typeof levelParam === 'string' && levelParam.length > 0
const generatedSeed = String(1000 + window.crypto.getRandomValues(new Uint16Array(1))[0] % 9000)
const worldSeed = hasCustomSeed ? levelParam : generatedSeed

const hashSeedToUint32 = (seedText) => {
  let hash = 2166136261

  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }

  return hash >>> 0
}

const worldSeedNumber = hashSeedToUint32(worldSeed)

const levelUrl = new URL(window.location.href)
levelUrl.searchParams.set('level', String(worldSeed))
window.history.replaceState({}, '', levelUrl)

const createSeededRandom = (seed) => {
  let state = (seed >>> 0) || 1

  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const random = createSeededRandom(worldSeedNumber)

const world = new CANNON.World({
  gravity: new CANNON.Vec3(0, -22, 0),
})
world.solver.iterations = 12
world.solver.tolerance = 0.001

const playerMaterial = new CANNON.Material('player')
const levelMaterial = new CANNON.Material('level')

const playerLevelContact = new CANNON.ContactMaterial(playerMaterial, levelMaterial, {
  friction: 0,
  restitution: 0,
})

world.defaultContactMaterial.friction = 0
world.defaultContactMaterial.restitution = 0
world.addContactMaterial(playerLevelContact)

const baseFov = 75
const flyFov = 100
const flyFovLerpSpeed = 10
const camera = new THREE.PerspectiveCamera(baseFov, window.innerWidth / window.innerHeight, 0.1, 250)
camera.position.set(0, 2.1, 0)

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(window.devicePixelRatio)
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.domElement.tabIndex = 0
app.appendChild(renderer.domElement)

const controls = new PointerLockControls(camera, renderer.domElement)

const startMenu = document.querySelector('#start-menu')
const pauseMenu = document.querySelector('#pause-menu')
const startButton = document.querySelector('#start-button')
const startNewLevelButton = document.querySelector('#start-new-level-button')
const resumeButton = document.querySelector('#resume-button')
const newLevelButton = document.querySelector('#new-level-button')
const shareButton = document.querySelector('#share-button')
const shareStatus = document.querySelector('#share-status')
const progressHud = document.querySelector('#progress-hud')
const progressFill = document.querySelector('#progress-fill')
const progressLabel = document.querySelector('#progress-label')
const fpsDisplay = document.querySelector('#fps')
let hasEnteredGame = false
let flyActive = false
let progressPercent = 0
const flyDrainPerSecond = 14

if (
  !(startMenu instanceof HTMLDivElement) ||
  !(pauseMenu instanceof HTMLDivElement) ||
  !(startButton instanceof HTMLButtonElement) ||
  !(startNewLevelButton instanceof HTMLButtonElement) ||
  !(resumeButton instanceof HTMLButtonElement) ||
  !(newLevelButton instanceof HTMLButtonElement) ||
  !(shareButton instanceof HTMLButtonElement) ||
  !(shareStatus instanceof HTMLParagraphElement) ||
  !(progressHud instanceof HTMLDivElement) ||
  !(progressFill instanceof HTMLDivElement) ||
  !(progressLabel instanceof HTMLParagraphElement) ||
  !(fpsDisplay instanceof HTMLDivElement)
) {
  throw new Error('Failed to initialize HUD controls')
}

const updateProgressUi = () => {
  progressFill.style.width = `${progressPercent}%`
  progressLabel.textContent = `${Math.round(progressPercent)}%`
  progressHud.setAttribute('aria-label', `Progress ${Math.round(progressPercent)} percent`)
}

const collectGlowCube = () => {
  progressPercent = Math.min(100, progressPercent + 10)
  updateProgressUi()
}

updateProgressUi()

const setShareStatus = (message) => {
  shareStatus.textContent = message
  shareStatus.classList.toggle('hidden', message.length === 0)
}

const enterPointerLock = () => {
  renderer.domElement.focus()

  if (document.pointerLockElement !== renderer.domElement) {
    renderer.domElement.requestPointerLock()
  }

  controls.lock()
}

const startNewLevel = () => {
  const nextUrl = new URL(window.location.href)
  nextUrl.searchParams.delete('level')
  window.location.assign(nextUrl)
}

startButton.addEventListener('click', enterPointerLock)
startNewLevelButton.addEventListener('click', startNewLevel)
resumeButton.addEventListener('click', enterPointerLock)
newLevelButton.addEventListener('click', startNewLevel)
shareButton.addEventListener('click', async () => {
  const shareUrl = new URL(window.location.href)
  shareUrl.searchParams.set('level', String(worldSeed))

  try {
    await navigator.clipboard.writeText(shareUrl.toString())
    setShareStatus('Level link copied.')
  } catch {
    setShareStatus(`Copy failed. Share this URL: ${shareUrl.toString()}`)
  }
})

controls.addEventListener('lock', () => {
  hasEnteredGame = true
  flyActive = false
  startMenu.classList.add('hidden')
  pauseMenu.classList.add('hidden')
  setShareStatus('')
})

controls.addEventListener('unlock', () => {
  flyActive = false
  if (hasEnteredGame) {
    startMenu.classList.add('hidden')
    pauseMenu.classList.remove('hidden')
    return
  }

  startMenu.classList.remove('hidden')
  pauseMenu.classList.add('hidden')
})

document.addEventListener('pointerdown', (event) => {
  if (event.button === 0 && controls.isLocked && progressPercent > 0) {
    flyActive = true
  }
})

document.addEventListener('pointerup', (event) => {
  if (event.button === 0) {
    flyActive = false
  }
})

const skyLight = new THREE.HemisphereLight(0xe3f3ff, 0x8a9872, 1.7)
scene.add(skyLight)

const sun = new THREE.DirectionalLight(0xfff1cf, 1.9)
sun.position.set(18, 28, 10)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.camera.near = 1
sun.shadow.camera.far = 120
sun.shadow.camera.left = -42
sun.shadow.camera.right = 42
sun.shadow.camera.top = 42
sun.shadow.camera.bottom = -42
sun.shadow.bias = -0.00012
sun.shadow.normalBias = 0.025
scene.add(sun)

const bounceLight = new THREE.DirectionalLight(0xb8d2ff, 0.55)
bounceLight.position.set(-12, 8, -18)
scene.add(bounceLight)

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(60, 96),
  new THREE.MeshStandardMaterial({
    color: 0x718d5c,
    roughness: 0.96,
    metalness: 0.02,
  })
)
floor.rotation.x = -Math.PI / 2
floor.receiveShadow = true
scene.add(floor)

const floorBody = new CANNON.Body({
  mass: 0,
  material: levelMaterial,
  shape: new CANNON.Plane(),
})
floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0)
world.addBody(floorBody)

const eyeHeight = 0.8
const playerHalfExtents = new CANNON.Vec3(0.3, 1, 0.3)
const playerShape = new CANNON.Box(playerHalfExtents)
const playerBody = new CANNON.Body({
  mass: 1,
  material: playerMaterial,
  shape: playerShape,
  position: new CANNON.Vec3(0, 2, 0),
  linearDamping: 0.02,
})
playerBody.fixedRotation = true
playerBody.updateMassProperties()
world.addBody(playerBody)

const layerSpawnExclusionRadius = 4.5
const layerSpawnExclusionRadiusSq = layerSpawnExclusionRadius * layerSpawnExclusionRadius
const layerBoxSize = 1.5
const layerBoxSpacing = 0.04
const preventCubeIntersections = true
const cubeIntersectionShrinkFactor = 0.9
const minimumCubeHorizontalScale = 0.1
const initialChunkCount = 2
const chunkHeight = 3
const chunkAnchorRange = 15
const chunkSpawnLimit = 10
const chunkSpread = 4 // 4
const chunkSpreadDecrease = 1
const chunkSecondSiblingChance = 0
const playerChunkSpawnDistance = 24
const cubeDropStartOffsetY = 18
const cubeDropDuration = 1.25
const cubeDropMaxDelay = 0.35
const glowCubeSize = 0.35
const glowCubeHalfSize = glowCubeSize * 0.5
const glowCubeTriggerHorizontal = 1.15
const glowCubeTriggerVertical = 3
const glowCubeYOffset = 1.25 + glowCubeHalfSize + 0.06
const glowCubeRotateSpeed = 1.05
let worldTimeSeconds = 0

const activeCubeDrops = []
const glowCubeTriggers = []
const easeOutCubic = (t) => 1 - (1 - t) ** 3
const glowWorldPosition = new THREE.Vector3()
const activeChunks = []
const scheduledChunks = []
let renderedLayerIndex = 0
const maxRenderedSections = 3
const renderedSections = []
const clampChunkCoordinate = (coordinate) =>
  Math.max(-chunkSpawnLimit, Math.min(chunkSpawnLimit, coordinate))
const getSiblingPosition = (parentX, parentZ, grandparent) => {
  const minimumOffset = chunkSpread * 2
  const maximumOffset = chunkSpread * 3

  for (let attempt = 0; attempt < 32; attempt += 1) {
    const angle = random() * Math.PI * 2
    const offset = minimumOffset + random() * (maximumOffset - minimumOffset)
    const x = parentX + Math.cos(angle) * offset
    const z = parentZ + Math.sin(angle) * offset

    if (Math.abs(x) > chunkSpawnLimit || Math.abs(z) > chunkSpawnLimit) {
      continue
    }

    if (grandparent) {
      const grandparentDistance = Math.hypot(x - grandparent.x, z - grandparent.z)

      if (grandparentDistance < minimumOffset || grandparentDistance > maximumOffset) {
        continue
      }
    }

    return { x, z }
  }

  return null
}

const createStaticCubeBody = (x, y, z, horizontalScale) =>
  new CANNON.Body({
    mass: 0,
    material: levelMaterial,
    shape: new CANNON.Box(new CANNON.Vec3(0.75 * horizontalScale, 0.75, 0.75 * horizontalScale)),
    position: new CANNON.Vec3(x, y, z),
  })

const updateCubeDropAnimations = (nowSeconds) => {
  for (let i = activeCubeDrops.length - 1; i >= 0; i -= 1) {
    const drop = activeCubeDrops[i]

    if (nowSeconds < drop.startTime) {
      continue
    }

    const progress = Math.min(1, (nowSeconds - drop.startTime) / drop.duration)
    const eased = easeOutCubic(progress)
    drop.mesh.position.y = drop.startY + (drop.targetY - drop.startY) * eased

    if (progress >= 1) {
      drop.mesh.position.y = drop.targetY
      world.addBody(drop.body)
      activeCubeDrops.splice(i, 1)
    }
  }
}

const syncCameraToPlayer = () => {
  camera.position.set(
    playerBody.interpolatedPosition.x,
    playerBody.interpolatedPosition.y + eyeHeight,
    playerBody.interpolatedPosition.z
  )
}

const checkGlowCubeTriggers = () => {
  for (let i = glowCubeTriggers.length - 1; i >= 0; i -= 1) {
    const trigger = glowCubeTriggers[i]

    if (trigger.activated) {
      continue
    }

    trigger.mesh.getWorldPosition(glowWorldPosition)

    const withinX = Math.abs(playerBody.position.x - glowWorldPosition.x) <= glowCubeTriggerHorizontal
    const withinY = Math.abs(playerBody.position.y - glowWorldPosition.y) <= glowCubeTriggerVertical
    const withinZ = Math.abs(playerBody.position.z - glowWorldPosition.z) <= glowCubeTriggerHorizontal

    if (withinX && withinY && withinZ) {
      trigger.activated = true
      trigger.mesh.removeFromParent()
      glowCubeTriggers.splice(i, 1)
      collectGlowCube()
      console.log('Collected glowing cube.')
    }
  }
}

const updateGlowCubeRotation = (delta) => {
  for (const trigger of glowCubeTriggers) {
    if (trigger.activated) {
      continue
    }

    trigger.mesh.rotation.y += glowCubeRotateSpeed * delta
  }
}

function renderLayer(y, density, section) {
  const boxGeometry = new THREE.BoxGeometry(1.5, 1.5, 1.5)
  const centerX = playerBody.position.x
  const centerZ = playerBody.position.z
  const startChunk = (x, z, parent) => {
    const chunkX = clampChunkCoordinate(x)
    const chunkZ = clampChunkCoordinate(z)
    activeChunks.push({ x: chunkX, z: chunkZ, hue: random(), layersRemaining: chunkHeight })
    const possibleStartLayers = []

    for (let offset = 1; offset <= chunkHeight; offset += 1) {
      const startLayer = renderedLayerIndex + offset
      const batchStartLayer = Math.floor(startLayer / layersPerBatch) * layersPerBatch
      const batchEndLayer = batchStartLayer + layersPerBatch

      if (startLayer + chunkHeight <= batchEndLayer) {
        possibleStartLayers.push(startLayer)
      }
    }

    const siblingCount = random() < chunkSecondSiblingChance ? 2 : 1

    for (let index = 0; index < siblingCount; index += 1) {
      const siblingPosition = getSiblingPosition(chunkX, chunkZ, parent)

      if (!siblingPosition) {
        continue
      }

      scheduledChunks.push({
        startLayer: possibleStartLayers[Math.floor(random() * possibleStartLayers.length)],
        x: siblingPosition.x,
        z: siblingPosition.z,
        parent: { x: chunkX, z: chunkZ },
      })
    }
  }

  if (renderedLayerIndex === 0) {
    for (let index = 0; index < initialChunkCount; index += 1) {
      startChunk(
        centerX + (random() - 0.5) * chunkAnchorRange * 2,
        centerZ + (random() - 0.5) * chunkAnchorRange * 2
      )
    }

    const initialChunkCenterX = activeChunks.reduce((total, activeChunk) => total + activeChunk.x, 0) / activeChunks.length
    const initialChunkCenterZ = activeChunks.reduce((total, activeChunk) => total + activeChunk.z, 0) / activeChunks.length
    const spawnDirectionX = initialChunkCenterX === 0 && initialChunkCenterZ === 0 ? 0 : initialChunkCenterX
    const spawnDirectionZ = initialChunkCenterX === 0 && initialChunkCenterZ === 0 ? 1 : initialChunkCenterZ
    const spawnDirectionLength = Math.hypot(spawnDirectionX, spawnDirectionZ)
    const playerSpawnX = initialChunkCenterX + (spawnDirectionX / spawnDirectionLength) * playerChunkSpawnDistance
    const playerSpawnZ = initialChunkCenterZ + (spawnDirectionZ / spawnDirectionLength) * playerChunkSpawnDistance

    playerBody.position.set(playerSpawnX, playerBody.position.y, playerSpawnZ)
    playerBody.previousPosition.copy(playerBody.position)
    playerBody.interpolatedPosition.copy(playerBody.position)
    camera.position.set(playerSpawnX, playerBody.position.y + eyeHeight, playerSpawnZ)
    camera.lookAt(initialChunkCenterX, playerBody.position.y + eyeHeight, initialChunkCenterZ)
  }

  for (let index = scheduledChunks.length - 1; index >= 0; index -= 1) {
    const scheduledChunk = scheduledChunks[index]

    if (scheduledChunk.startLayer !== renderedLayerIndex) {
      continue
    }

    startChunk(scheduledChunk.x, scheduledChunk.z, scheduledChunk.parent)
    scheduledChunks.splice(index, 1)
  }

  const placedBoxes = []
  const maxAttempts = density * 25
  let placedCount = 0

  for (let attempt = 0; attempt < maxAttempts && placedCount < density; attempt += 1) {
    const anchor = activeChunks[Math.floor(random() * activeChunks.length)]
    const currentChunkSpread = anchor
      ? Math.max(0, chunkSpread - (chunkHeight - anchor.layersRemaining) * chunkSpreadDecrease)
      : 0
    const boxX = anchor
      ? anchor.x + (random() + random() - 1) * currentChunkSpread
      : centerX + (random() - 0.5) * chunkAnchorRange * 2
    const boxY = y + 0.75
    const boxZ = anchor
      ? anchor.z + (random() + random() - 1) * currentChunkSpread
      : centerZ + (random() - 0.5) * chunkAnchorRange * 2

    const dx = boxX - playerBody.position.x
    const dy = boxY - playerBody.position.y
    const dz = boxZ - playerBody.position.z

    if (dx * dx + dy * dy + dz * dz < layerSpawnExclusionRadiusSq) {
      continue
    }

    let horizontalScale = 1
    const intersectsLayerBox = () =>
      placedBoxes.some((placedBox) => {
        const xOverlap =
          Math.abs(boxX - placedBox.x) < (layerBoxSize * (horizontalScale + placedBox.horizontalScale)) / 2 + layerBoxSpacing
        const zOverlap =
          Math.abs(boxZ - placedBox.z) < (layerBoxSize * (horizontalScale + placedBox.horizontalScale)) / 2 + layerBoxSpacing
        return xOverlap && zOverlap && (preventCubeIntersections || placedBox.anchor !== anchor)
      })

    while (preventCubeIntersections && intersectsLayerBox()) {
      horizontalScale *= cubeIntersectionShrinkFactor

      if (horizontalScale < minimumCubeHorizontalScale) {
        break
      }
    }

    if (horizontalScale < minimumCubeHorizontalScale || intersectsLayerBox()) {
      continue
    }

    placedBoxes.push({ x: boxX, z: boxZ, anchor, horizontalScale })
    placedCount += 1

    const color = new THREE.Color().setHSL(anchor?.hue ?? random(), 0.45, 0.45)
    const box = new THREE.Mesh(
      boxGeometry,
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.72,
        metalness: 0.08,
      })
    )

    const startY = boxY + cubeDropStartOffsetY
    box.position.set(boxX, startY, boxZ)
  box.scale.set(horizontalScale, 1, horizontalScale)
    box.castShadow = true
    box.receiveShadow = true

    if (random() < 2 / density ** 2) {
      const glowCube = new THREE.Mesh(
        new THREE.BoxGeometry(glowCubeSize, glowCubeSize, glowCubeSize),
        new THREE.MeshStandardMaterial({
          color: 0x8efaff,
          emissive: 0x3de3ff,
          emissiveIntensity: 1.6,
          roughness: 0.25,
          metalness: 0.1,
          transparent: true,
          opacity: 0.95,
        })
      )

      glowCube.position.set(0, glowCubeYOffset, 0)
      glowCube.castShadow = false
      glowCube.receiveShadow = false
      box.add(glowCube)

      glowCubeTriggers.push({
        mesh: glowCube,
        activated: false,
        section,
      })
    }

    scene.add(box)
    section.meshes.push(box)

    const startDelay = random() * cubeDropMaxDelay
    const body = createStaticCubeBody(boxX, boxY, boxZ, horizontalScale)
    section.bodies.push(body)
    activeCubeDrops.push({
      mesh: box,
      body,
      section,
      startY,
      targetY: boxY,
      startTime: worldTimeSeconds + startDelay,
      duration: cubeDropDuration,
    })
  }

  for (let index = activeChunks.length - 1; index >= 0; index -= 1) {
    activeChunks[index].layersRemaining -= 1

    if (activeChunks[index].layersRemaining === 0) {
      activeChunks.splice(index, 1)
    }
  }

  renderedLayerIndex += 1
}

const layerStartY = 0
const layerStep = 1.5
const initialLayerDensity = 30 + Math.floor(random() * 11)
console.log(`World seed: ${worldSeed} (density: ${initialLayerDensity})`)
const layersPerBatch = Math.ceil(20 / layerStep)
const topSurfaceOffset = 1.5
const topLayerTriggerTolerance = 0.06
let nextLayerY = layerStartY
let topRenderedLayerY = Number.NEGATIVE_INFINITY
let nextBatchDensity = initialLayerDensity

const removeRenderedSection = (section) => {
  for (let index = activeCubeDrops.length - 1; index >= 0; index -= 1) {
    if (activeCubeDrops[index].section === section) {
      activeCubeDrops.splice(index, 1)
    }
  }

  for (let index = glowCubeTriggers.length - 1; index >= 0; index -= 1) {
    if (glowCubeTriggers[index].section === section) {
      glowCubeTriggers[index].mesh.removeFromParent()
      glowCubeTriggers.splice(index, 1)
    }
  }

  for (const mesh of section.meshes) {
    mesh.removeFromParent()
  }

  for (const body of section.bodies) {
    world.removeBody(body)
  }
}

const isPlayerAtTopLayerElevation = () => {
  const topSurfaceY = topRenderedLayerY + topSurfaceOffset - layerStep * 0
  const playerFeetY = playerBody.position.y - playerHalfExtents.y
  return playerFeetY >= topSurfaceY - topLayerTriggerTolerance
}

const renderNextLayerBatch = () => {
  const batchDensity = Math.max(0, nextBatchDensity)
  const section = { meshes: [], bodies: [] }
  renderedSections.push(section)

  for (let i = 0; i < layersPerBatch; i += 1) {
    renderLayer(nextLayerY, batchDensity, section)
    topRenderedLayerY = nextLayerY
    nextLayerY += layerStep
  }

  if (renderedSections.length > maxRenderedSections) {
    removeRenderedSection(renderedSections.shift())
  }

  nextBatchDensity -= 5
}

const ensureLayersForPlayerHeight = (delta) => {
  if (!Number.isFinite(topRenderedLayerY)) {
    renderNextLayerBatch()
    return
  }

  if (!isPlayerAtTopLayerElevation()) {
    return
  }

  renderNextLayerBatch()
}

renderNextLayerBatch()

const moveState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
}

const onKey = (event, isPressed) => {
  switch (event.code) {
    case 'KeyW':
    case 'ArrowUp':
      moveState.forward = isPressed
      break
    case 'KeyS':
    case 'ArrowDown':
      moveState.backward = isPressed
      break
    case 'KeyA':
    case 'ArrowLeft':
      moveState.left = isPressed
      break
    case 'KeyD':
    case 'ArrowRight':
      moveState.right = isPressed
      break
    default:
      break
  }
}

document.addEventListener('keydown', (event) => onKey(event, true))
document.addEventListener('keyup', (event) => onKey(event, false))

const moveSpeed = 9
const jumpVelocity = 10
const coyoteTime = 0.12
const jumpBufferTime = 0.12
const flySpeed = 14
const flyVelocityBlend = 0.12
const clock = new THREE.Clock()
let jumpBufferRemaining = 0
let timeSinceGrounded = 0
let fpsElapsed = 0
let fpsFrames = 0

document.addEventListener('keydown', (event) => {
  if (event.code === 'Space') {
    jumpBufferRemaining = jumpBufferTime
  }
})

const movementDirection = new THREE.Vector3()
const cameraForward = new THREE.Vector3()
const cameraRight = new THREE.Vector3()
const flyDirection = new THREE.Vector3()
const lastValidForward = new THREE.Vector3(0, 0, -1)
const wallNormal = new THREE.Vector3()
const wallProbeDirection = new THREE.Vector3()
const wallProbeNormal = new THREE.Vector3()
const wallProbeFrom = new CANNON.Vec3()
const wallProbeTo = new CANNON.Vec3()
const wallProbeHit = new CANNON.RaycastResult()
const wallProbeOffsets = [0, 0.65, -0.65]

const getPlayerContactState = () => {
  let grounded = false
  wallNormal.set(0, 0, 0)

  for (const contact of world.contacts) {
    let normalX = 0
    let normalY = 0
    let normalZ = 0

    if (contact.bi === playerBody) {
      normalX = -contact.ni.x
      normalY = -contact.ni.y
      normalZ = -contact.ni.z
    } else if (contact.bj === playerBody) {
      normalX = contact.ni.x
      normalY = contact.ni.y
      normalZ = contact.ni.z
    } else {
      continue
    }

    if (normalY > 0.5) {
      grounded = true
    } else if (Math.abs(normalY) < 0.35) {
      wallNormal.x += normalX
      wallNormal.z += normalZ
    }
  }

  if (wallNormal.lengthSq() > 0) {
    if (wallNormal.lengthSq() > 0) {
      wallNormal.normalize()
    }
  }

  return grounded
}

const getProbeWallNormal = (delta) => {
  wallProbeNormal.set(0, 0, 0)

  if (movementDirection.lengthSq() === 0) {
    return false
  }

  wallProbeDirection.copy(movementDirection)
  wallProbeDirection.y = 0

  if (wallProbeDirection.lengthSq() === 0) {
    return false
  }

  wallProbeDirection.normalize()

  const horizontalRadius = Math.max(playerHalfExtents.x, playerHalfExtents.z)
  const probeDistance = horizontalRadius + 0.2 + moveSpeed * delta
  const offsetScale = Math.max(0.2, playerHalfExtents.y)
  let didHitWall = false

  for (const offset of wallProbeOffsets) {
    const sampleY = playerBody.position.y + offset * offsetScale

    wallProbeFrom.set(playerBody.position.x, sampleY, playerBody.position.z)
    wallProbeTo.set(
      playerBody.position.x + wallProbeDirection.x * probeDistance,
      sampleY,
      playerBody.position.z + wallProbeDirection.z * probeDistance
    )

    wallProbeHit.reset()
    const hit = world.raycastClosest(
      wallProbeFrom,
      wallProbeTo,
      { skipBackfaces: true },
      wallProbeHit
    )

    if (!hit || !wallProbeHit.hasHit || wallProbeHit.body === playerBody) {
      continue
    }

    if (Math.abs(wallProbeHit.hitNormalWorld.y) > 0.35) {
      continue
    }

    wallProbeNormal.x += wallProbeHit.hitNormalWorld.x
    wallProbeNormal.z += wallProbeHit.hitNormalWorld.z
    didHitWall = true
  }

  if (!didHitWall) {
    return false
  }

  if (wallProbeNormal.lengthSq() === 0) {
    return false
  }

  wallProbeNormal.normalize()
  return true
}

const updateMovement = (delta) => {
  if (jumpBufferRemaining > 0) {
    jumpBufferRemaining = Math.max(0, jumpBufferRemaining - delta)
  }

  const grounded = getPlayerContactState()

  if (grounded) {
    timeSinceGrounded = 0
  } else {
    timeSinceGrounded += delta
  }

  const canUseCoyoteJump = timeSinceGrounded <= coyoteTime
  const moveForward = Number(moveState.forward) - Number(moveState.backward)
  const moveRight = Number(moveState.right) - Number(moveState.left)

  if (flyActive) {
    camera.getWorldDirection(flyDirection)
    flyDirection.normalize()

    const targetFlyVelocityX = flyDirection.x * flySpeed
    const targetFlyVelocityY = flyDirection.y * flySpeed
    const targetFlyVelocityZ = flyDirection.z * flySpeed

    playerBody.velocity.x += (targetFlyVelocityX - playerBody.velocity.x) * flyVelocityBlend
    playerBody.velocity.y += (targetFlyVelocityY - playerBody.velocity.y) * flyVelocityBlend
    playerBody.velocity.z += (targetFlyVelocityZ - playerBody.velocity.z) * flyVelocityBlend
  }

  camera.getWorldDirection(cameraForward)
  cameraForward.y = 0

  if (cameraForward.lengthSq() > 1e-6) {
    cameraForward.normalize()
    lastValidForward.copy(cameraForward)
  } else {
    cameraForward.copy(lastValidForward)
  }

  cameraRight.crossVectors(cameraForward, camera.up).normalize()

  movementDirection.set(0, 0, 0)
  movementDirection.addScaledVector(cameraForward, moveForward)
  movementDirection.addScaledVector(cameraRight, moveRight)

  let wallSlideFactor = 1

  if (movementDirection.lengthSq() > 0) {
    movementDirection.normalize()
  }

  if (wallNormal.lengthSq() === 0 && getProbeWallNormal(delta)) {
    wallNormal.copy(wallProbeNormal)
  }

  if (wallNormal.lengthSq() > 0 && movementDirection.lengthSq() > 0) {
    const intoWall = movementDirection.dot(wallNormal)

    if (intoWall < 0) {
      movementDirection.addScaledVector(wallNormal, -intoWall)

      const projectedLength = movementDirection.length()
      wallSlideFactor = projectedLength

      if (projectedLength > 0) {
        movementDirection.normalize()
      }
    }
  }

  // Keep the same top speed in the air, but make the player respond more slowly to steering inputs.
  const targetVelocityX = movementDirection.x * moveSpeed * wallSlideFactor
  const targetVelocityZ = movementDirection.z * moveSpeed * wallSlideFactor
  const velocityBlend = grounded ? 0.22 : 0.04

  playerBody.velocity.x += (targetVelocityX - playerBody.velocity.x) * velocityBlend
  playerBody.velocity.z += (targetVelocityZ - playerBody.velocity.z) * velocityBlend

  const horizontalSpeed = Math.hypot(playerBody.velocity.x, playerBody.velocity.z)
  if (horizontalSpeed > moveSpeed) {
    const speedScale = moveSpeed / horizontalSpeed
    playerBody.velocity.x *= speedScale
    playerBody.velocity.z *= speedScale
  }

  if (wallNormal.lengthSq() > 0) {
    const intoWallVelocity =
      playerBody.velocity.x * wallNormal.x + playerBody.velocity.z * wallNormal.z

    if (intoWallVelocity < 0) {
      playerBody.velocity.x -= wallNormal.x * intoWallVelocity
      playerBody.velocity.z -= wallNormal.z * intoWallVelocity
    }
  }

  if (jumpBufferRemaining > 0 && canUseCoyoteJump) {
    playerBody.velocity.y = jumpVelocity
    jumpBufferRemaining = 0
    timeSinceGrounded = coyoteTime + 1
  }

  world.step(1 / 60, delta, 3)

  syncCameraToPlayer()
}

const animate = () => {
  requestAnimationFrame(animate)

  const delta = clock.getDelta()

  if (controls.isLocked && flyActive) {
    progressPercent = Math.max(0, progressPercent - flyDrainPerSecond * delta)

    if (progressPercent === 0) {
      flyActive = false
    }

    updateProgressUi()
  }

  const targetFov = flyActive ? flyFov : baseFov
  camera.fov += (targetFov - camera.fov) * Math.min(1, flyFovLerpSpeed * delta)
  camera.updateProjectionMatrix()

  worldTimeSeconds += delta
  fpsElapsed += delta
  fpsFrames += 1

  if (fpsElapsed >= 0.5) {
    const fps = Math.round(fpsFrames / fpsElapsed)
    const playerFootElevation = playerBody.position.y - playerHalfExtents.y
    const displayedElevation = Math.abs(playerFootElevation) < 0.005 ? 0 : playerFootElevation
    fpsDisplay.textContent = `FPS: ${fps} | Elevation: ${displayedElevation.toFixed(2)} m`
    fpsElapsed = 0
    fpsFrames = 0
  }

  if (controls.isLocked) {
    updateMovement(delta)
  } else {
    world.step(1 / 60, delta, 3)
    syncCameraToPlayer()
  }

  ensureLayersForPlayerHeight(delta)
  updateCubeDropAnimations(worldTimeSeconds)
  updateGlowCubeRotation(delta)
  checkGlowCubeTriggers()

  renderer.render(scene, camera)
}

animate()

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})
