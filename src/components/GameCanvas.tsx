import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createDioramaTextures } from '../diorama/textures';
import { createIslandTerrain } from '../diorama/terrain';
import {
  buildDioramaProps,
  createCrystalCluster,
  createMaterialBank,
  createMysticTree,
  createSnowPine,
} from '../diorama/builders';
import { createAuroraRig } from '../diorama/aurora';
import { createParticleRig } from '../diorama/particles';
import {
  AnimatedRig,
  CharacterAnimState,
  createGuardianModel,
  createHeroModel,
} from '../diorama/characterModels';
import { LevelConfig, getWorldById } from '../game/campaign';
import {
  GuardianId,
  HeroId,
  getGuardianById,
  getHeroById,
} from '../game/characters';
import {
  RemotePlayerSnapshot,
  RemoteShotEvent,
  WorldEventMessage,
} from '../game/multiplayer';
import { GameSfx } from '../diorama/audio';

export type EngineMode = 'menu' | 'showcase' | 'play';

export interface ShowcaseSelection {
  kind: 'hero' | 'guardian';
  id: HeroId | GuardianId;
  anim: CharacterAnimState;
}

export interface DeathBannerState {
  cause: string;
  victimName: string;
  deathKind: 'death-crush' | 'death-blast' | 'death-fall';
}

export interface GameplayHudSnapshot {
  levelId: number;
  switchesDone: number;
  switchesTotal: number;
  fragmentsDone: number;
  fragmentsTotal: number;
  blocksDone: number;
  blocksTotal: number;
  targetsDone: number;
  targetsTotal: number;
  turretsAlive: number;
  snowflakesCollected: number;
  gemsCollected: number;
  starsCollected: number;
  exitUnlocked: boolean;
  bridgeOpen: boolean;
  doorOpen: boolean;
  hasTeamBridge: boolean;
  hasDoorButton: boolean;
  inSafeZone: boolean;
  checkpointReached: boolean;
  promptText: string | null;
  bannerText: string | null;
  deathState: DeathBannerState | null;
  elapsedSec: number;
  deaths: number;
  ability?: {
    name: string;
    cooldown: number;
    maxCooldown: number;
    ready: boolean;
  };
  boss?: {
    name: string;
    hp: number;
    maxHp: number;
    shieldUp: boolean;
    stateLabel: string;
  };
  collectedIds: {
    snowflakes: string[];
    gems: string[];
    stars: string[];
    surprises: string[];
  };
}

export interface EngineExternalBridge {
  pushRemoteShot: (evt: RemoteShotEvent) => void;
  pushWorldEvent: (evt: WorldEventMessage) => void;
  triggerExternalDeath: (victimName: string, cause: string, deathKind: string) => void;
  prepareRespawnKeepProgress: () => void;
  clearLevelProgress: () => void;
  updateRemotePlayer: (id: string, name: string, state: NonNullable<RemotePlayerSnapshot['state']>) => void;
  removeRemotePlayer: (id: string) => void;
  clearRemotePlayers: () => void;
  setVirtualInput: (x: number, y: number, sprint?: boolean) => void;
  triggerVirtualAction: (action: 'jump' | 'shoot' | 'interact' | 'ability') => void;
  triggerShowcaseReaction: () => string | null;
}

interface GameCanvasProps {
  mode: EngineMode;
  selectedHero: HeroId;
  coopHero: HeroId;
  coopEnabled: boolean;
  playerName: string;
  inRoom: boolean;
  localSpeaking: boolean;
  showcase: ShowcaseSelection;
  activeLevel: LevelConfig | null;
  paused: boolean;
  renderPaused?: boolean;
  graphicsQuality?: 'high' | 'medium' | 'low';
  autoFollowCamera?: boolean;
  levelRunId: number;
  bridgeRef: React.MutableRefObject<EngineExternalBridge | null>;
  onHudUpdate: (snapshot: GameplayHudSnapshot) => void;
  onLevelComplete: (
    collected: GameplayHudSnapshot['collectedIds'],
    runStats: { elapsedMs: number; deaths: number }
  ) => void;
  onPlayerDied: (cause: string, deathKind: 'death-crush' | 'death-blast' | 'death-fall') => void;
  onLocalState: (state: NonNullable<RemotePlayerSnapshot['state']>) => void;
  onLocalShoot: (shot: Omit<RemoteShotEvent, 'playerId'>) => void;
  onLocalWorldEvent: (kind: WorldEventMessage['kind'], id: string, value?: number) => void;
  onSfx: (kind: GameSfx) => void;
  onShowcaseReaction?: (expression: string) => void;
}

interface RuntimePlatform {
  def: LevelConfig['platforms'][number];
  mesh: THREE.Mesh;
  curX: number;
  curY: number;
  curZ: number;
  crackTimer: number;
  droppedTimer: number;
}

interface RuntimeSwitch {
  def: LevelConfig['switches'][number];
  group: THREE.Group;
  gemMesh: THREE.Mesh;
  active: boolean;
}

interface RuntimeBlock {
  def: LevelConfig['pushBlocks'][number];
  mesh: THREE.Mesh;
  goalRing: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  locked: boolean;
}

interface RuntimeCollectible {
  def: LevelConfig['collectibles'][number];
  mesh: THREE.Object3D;
  collected: boolean;
}

interface RuntimeSurprise {
  def: LevelConfig['surprises'][number];
  group: THREE.Group;
  opened: boolean;
}

interface RuntimeHazard {
  def: LevelConfig['hazards'][number];
  ring: THREE.Mesh;
  body: THREE.Mesh;
  active: boolean;
}

interface RuntimeCrushingWall {
  def: NonNullable<LevelConfig['crushingWalls']>[number];
  wallA: THREE.Mesh;
  wallB: THREE.Mesh;
  dangerLine: THREE.Mesh;
  curGap: number;
  prevGap: number;
  slammedCooldown: number;
}

interface RuntimeTarget {
  def: NonNullable<LevelConfig['targets']>[number];
  group: THREE.Group;
  orb: THREE.Mesh;
  ring: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  destroyed: boolean;
}

interface RuntimeTurret {
  def: NonNullable<LevelConfig['turrets']>[number];
  group: THREE.Group;
  head: THREE.Group;
  laser: THREE.Mesh;
  hp: number;
  destroyed: boolean;
  fireTimer: number;
  warned: boolean;
}

interface RuntimeSpikeTrap {
  def: NonNullable<LevelConfig['spikeTraps']>[number];
  group: THREE.Group;
  spikes: THREE.Group;
  warnMat: THREE.MeshBasicMaterial;
  armedTimer: number;
  extendedTimer: number;
  cooldown: number;
}

interface RuntimeTeamBridge {
  def: NonNullable<LevelConfig['teamBridges']>[number];
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  border: THREE.Mesh;
  borderMat: THREE.MeshBasicMaterial;
  timerBar: THREE.Mesh;
  timerBarMat: THREE.MeshBasicMaterial;
  open: boolean;
  holdTimer: number;
  holdDuration: number;
  synced: boolean;
}

interface RuntimeTeamPlate {
  def: NonNullable<LevelConfig['teamPlates']>[number];
  group: THREE.Group;
  pad: THREE.Mesh;
  padMat: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  tetherMat: THREE.LineBasicMaterial;
  held: boolean;
}

interface RuntimeCoopPad {
  x: number;
  y: number;
  z: number;
  radius: number;
  idleHex: string;
  group: THREE.Group;
  pad: THREE.Mesh;
  padMat: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  cableMat: THREE.MeshStandardMaterial;
  pillar: THREE.Mesh;
  pillarMat: THREE.MeshBasicMaterial;
  ghost: THREE.Group;
  ghostMat: THREE.MeshBasicMaterial;
  lockRing: THREE.Mesh;
  lockMat: THREE.MeshStandardMaterial;
  held: boolean;
}

interface RuntimeCoopSeal {
  pads: [RuntimeCoopPad, RuntimeCoopPad];
  barrier: THREE.Mesh;
  barrierMat: THREE.MeshStandardMaterial;
  unlocked: boolean;
  charge: number;
  flashTimer: number;
}

interface RuntimeElevator {
  def: NonNullable<LevelConfig['elevators']>[number];
  cab: THREE.Group;
  curY: number;
  prevY: number;
  dir: 1 | -1;
  holdTimer: number;
  moving: boolean;
  beaconMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
}

interface RuntimeProjectile {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fromEnemy: boolean;
  life: number;
}

interface RuntimeBurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface PlayerState {
  rig: AnimatedRig;
  heroId: HeroId;
  name: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  grounded: boolean;
  jumpsLeft: number;
  onIce: boolean;
  actionTimer: number;
  shootTimer: number;
  shootCooldown: number;
  abilityCooldown: number;
  abilityMaxCooldown: number;
  invulnTimer: number;
  dead: boolean;
  deathAnim: 'death-crush' | 'death-blast' | 'death-fall';
  voiceRing: THREE.Mesh;
}

interface RemotePeerRuntime {
  id: string;
  name: string;
  heroId: HeroId;
  rig: AnimatedRig;
  voiceRing: THREE.Mesh;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  anim: CharacterAnimState;
  speaking: boolean;
  speed: number;
}

export function GameCanvas({
  mode,
  selectedHero,
  coopHero,
  coopEnabled,
  playerName,
  inRoom,
  localSpeaking,
  showcase,
  activeLevel,
  paused,
  renderPaused = false,
  graphicsQuality = 'high',
  autoFollowCamera = true,
  levelRunId,
  bridgeRef,
  onHudUpdate,
  onLevelComplete,
  onPlayerDied,
  onLocalState,
  onLocalShoot,
  onLocalWorldEvent,
  onSfx,
  onShowcaseReaction,
}: GameCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const propsRef = useRef({
    mode,
    selectedHero,
    coopHero,
    coopEnabled,
    playerName,
    inRoom,
    localSpeaking,
    showcase,
    activeLevel,
    paused,
    renderPaused,
    graphicsQuality,
    autoFollowCamera,
    levelRunId,
    onHudUpdate,
    onLevelComplete,
    onPlayerDied,
    onLocalState,
    onLocalShoot,
    onLocalWorldEvent,
    onSfx,
    onShowcaseReaction,
  });
  propsRef.current = {
    mode,
    selectedHero,
    coopHero,
    coopEnabled,
    playerName,
    inRoom,
    localSpeaking,
    showcase,
    activeLevel,
    paused,
    renderPaused,
    graphicsQuality,
    autoFollowCamera,
    levelRunId,
    onHudUpdate,
    onLevelComplete,
    onPlayerDied,
    onLocalState,
    onLocalShoot,
    onLocalWorldEvent,
    onSfx,
    onShowcaseReaction,
  };

  const rebuildSignalRef = useRef<(() => void) | null>(null);
  const qualitySignalRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    qualitySignalRef.current?.();
  }, [graphicsQuality]);

  useEffect(() => {
    rebuildSignalRef.current?.();
  }, [mode, selectedHero, coopHero, coopEnabled, showcase.kind, showcase.id, activeLevel?.id, levelRunId, inRoom]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const isMobilePerf =
      window.matchMedia('(pointer: coarse)').matches ||
      Math.min(window.innerWidth, window.innerHeight) <= 720;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && !isMobilePerf,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    const maxDpr = isSoftwareGl ? 1 : isMobilePerf ? 1.35 : 1.75;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050b19');
    scene.fog = new THREE.FogExp2('#070f24', 0.0082);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      38,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.2,
      200
    );
    camera.position.set(14.0, 11.0, 14.0);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(-0.2, 1.8, -0.2);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.2;
    controls.maxDistance = 48;
    // Strictly lock camera above the snow ground so players can NEVER look underneath!
    controls.maxPolarAngle = Math.PI * 0.445;
    controls.minPolarAngle = Math.PI * 0.14;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.update();

    let manualOrbitActive = false;
    let lastManualOrbitMs = 0;
    const onOrbitStart = () => {
      manualOrbitActive = true;
      lastManualOrbitMs = performance.now();
    };
    const onOrbitEnd = () => {
      manualOrbitActive = false;
      lastManualOrbitMs = performance.now();
    };
    controls.addEventListener('start', onOrbitStart);
    controls.addEventListener('end', onOrbitEnd);

    // Lighting rig
    const hemiLight = new THREE.HemisphereLight('#85c1ff', '#3d2c22', 1.0);
    hemiLight.position.set(0, 18, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#e3f2ff', 1.6);
    keyLight.position.set(14, 22, 16);
    keyLight.castShadow = !isSoftwareGl;
    const shadowRes = isMobilePerf ? 1024 : 1536;
    keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    const sd = 22;
    keyLight.shadow.camera.left = -sd;
    keyLight.shadow.camera.right = sd;
    keyLight.shadow.camera.top = sd;
    keyLight.shadow.camera.bottom = -sd;
    keyLight.shadow.camera.far = 68;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#76e4f7', 0.72);
    fillLight.position.set(-12, 8, 9);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#b794f4', 1.05);
    rimLight.position.set(-10, 11, -12);
    scene.add(rimLight);

    // Sky backdrop dome
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 32;
    skyCanvas.height = 256;
    const sCtx = skyCanvas.getContext('2d')!;
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const paintSky = (topHex: string, botHex: string) => {
      const g = sCtx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0.0, topHex);
      g.addColorStop(0.55, botHex);
      g.addColorStop(1.0, topHex);
      sCtx.fillStyle = g;
      sCtx.fillRect(0, 0, 32, 256);
      skyTex.needsUpdate = true;
    };
    paintSky('#050b19', '#0b1936');
    const skyDomeGeo = new THREE.SphereGeometry(98, 20, 14);
    const skyDomeMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    scene.add(new THREE.Mesh(skyDomeGeo, skyDomeMat));

    const textures = createDioramaTextures(renderer);
    const matBank = createMaterialBank(textures);
    const aurora = createAuroraRig({ compact: isMobilePerf || isSoftwareGl });
    scene.add(aurora.group);
    const particles = createParticleRig(textures, { compact: isMobilePerf || isSoftwareGl });
    scene.add(particles.group);

    const applyGraphicsQuality = () => {
      const q = propsRef.current.graphicsQuality;
      if (q === 'low') {
        renderer.setPixelRatio(1);
        renderer.shadowMap.enabled = false;
        keyLight.castShadow = false;
        aurora.group.visible = false;
        particles.group.visible = false;
      } else if (q === 'medium') {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 1.35));
        renderer.shadowMap.enabled = !isSoftwareGl;
        keyLight.castShadow = !isSoftwareGl;
        aurora.group.visible = true;
        particles.group.visible = true;
      } else {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : isMobilePerf ? 1.5 : 2.0));
        renderer.shadowMap.enabled = !isSoftwareGl;
        keyLight.castShadow = !isSoftwareGl;
        aurora.group.visible = true;
        particles.group.visible = true;
      }
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    qualitySignalRef.current = applyGraphicsQuality;
    applyGraphicsQuality();

    // Active mode container groups
    const menuGroup = new THREE.Group();
    const menuTerrain = createIslandTerrain(textures);
    const menuProps = buildDioramaProps(matBank);
    let menuHeroId: HeroId = propsRef.current.selectedHero;
    let menuHero = createHeroModel(menuHeroId);
    menuHero.group.position.set(1.25, 0.62, 3.05);
    menuHero.group.rotation.y = Math.PI * 0.25;
    menuHero.group.scale.setScalar(0.82);
    menuGroup.add(menuTerrain.group, menuProps.group, menuHero.group);
    scene.add(menuGroup);

    const showcaseGroup = new THREE.Group();
    let showcaseRig: AnimatedRig | null = null;
    const pedBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.35, 0.45, 24),
      matBank.stone
    );
    pedBase.position.y = -0.22;
    pedBase.receiveShadow = true;
    showcaseGroup.add(pedBase);
    const pedSnow = new THREE.Mesh(
      new THREE.CylinderGeometry(2.02, 2.08, 0.14, 24),
      matBank.snow
    );
    pedSnow.position.y = 0.04;
    pedSnow.receiveShadow = true;
    showcaseGroup.add(pedSnow);
    const pedRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.98, 0.045, 8, 40).rotateX(Math.PI / 2),
      matBank.crystalCyan
    );
    pedRing.position.y = 0.12;
    showcaseGroup.add(pedRing);
    // Dedicated soft studio lighting so hero faces & guardian details read clearly against the aurora sky
    const showcaseKeyLight = new THREE.PointLight('#fff6eb', 2.4, 14, 1.1);
    showcaseKeyLight.position.set(1.6, 3.2, 4.2);
    showcaseGroup.add(showcaseKeyLight);
    const showcaseFillLight = new THREE.PointLight('#7dd3fc', 1.4, 12, 1.2);
    showcaseFillLight.position.set(-2.2, 2.4, 2.6);
    showcaseGroup.add(showcaseFillLight);
    scene.add(showcaseGroup);

    const frameShowcaseCamera = (isGuardian: boolean) => {
      const aspect = Math.max(0.35, camera.aspect || 1);
      const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      const centerY = isGuardian ? 1.92 : 1.35;
      const heightNeeded = isGuardian ? 4.3 : 2.65;
      const widthNeeded = isGuardian ? 4.5 : 2.65;
      const verticalDist = heightNeeded / 0.52 / 2 / tanHalfV;
      const horizontalDist = widthNeeded / 2 / (tanHalfV * aspect);
      const dist = Math.max(isGuardian ? 7.8 : 5.4, verticalDist, horizontalDist);
      const visibleHeight = 2 * dist * tanHalfV;
      // Lower target slightly so the entire character & pedestal sit cleanly above the bottom panel
      const targetY = centerY - visibleHeight * 0.135;
      const yaw = 0.22;
      controls.target.set(0, targetY, 0);
      camera.position.set(
        Math.sin(yaw) * dist,
        targetY + dist * 0.18,
        Math.cos(yaw) * dist
      );
      const prevDamp = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = prevDamp;
    };

    const playGroup = new THREE.Group();
    scene.add(playGroup);
    const remoteGroup = new THREE.Group();
    playGroup.add(remoteGroup);

    // Shared projectile & burst geometries
    const playerBoltGeo = new THREE.SphereGeometry(0.14, 10, 8);
    const enemyBoltGeo = new THREE.OctahedronGeometry(0.17, 0);
    const shardGeo = new THREE.OctahedronGeometry(0.1, 0);

    // Mutable runtime gameplay state
    let runtimePlatforms: RuntimePlatform[] = [];
    let runtimeSwitches: RuntimeSwitch[] = [];
    let runtimeBlocks: RuntimeBlock[] = [];
    let runtimeCollectibles: RuntimeCollectible[] = [];
    let runtimeSurprises: RuntimeSurprise[] = [];
    let runtimeHazards: RuntimeHazard[] = [];
    let runtimeWalls: RuntimeCrushingWall[] = [];
    let runtimeTargets: RuntimeTarget[] = [];
    let runtimeTurrets: RuntimeTurret[] = [];
    let runtimeSpikes: RuntimeSpikeTrap[] = [];
    let runtimeTeamBridges: RuntimeTeamBridge[] = [];
    let runtimeTeamPlates: RuntimeTeamPlate[] = [];
    let runtimeElevators: RuntimeElevator[] = [];
    let projectiles: RuntimeProjectile[] = [];
    let burstParticles: RuntimeBurstParticle[] = [];
    let players: PlayerState[] = [];
    const remotePeers = new Map<string, RemotePeerRuntime>();

    let checkpointPos: [number, number, number] = [0, 1, 0];
    let checkpointActivated = false;
    let checkpointLanternMat: THREE.MeshStandardMaterial | null = null;
    let safeZoneRing: THREE.Mesh | null = null;
    let exitVortex: THREE.Mesh | null = null;
    let exitDoorBarrier: THREE.Mesh | null = null;
    let exitPortalPos: [number, number, number] = [0, 1, 0];
    let exitUnlocked = false;
    let teamBridgeOpen = false;
    let exitDoorOpen = false;
    let coopSeal: RuntimeCoopSeal | null = null;
    const prevCamTarget = new THREE.Vector3();
    const tmpCamOff = new THREE.Vector3();
    let levelFinished = false;
    let wipeActive = false;
    let wipeTimer = 0;
    let deathState: DeathBannerState | null = null;
    let screenShake = 0;
    let bannerText: string | null = null;
    let bannerTimer = 0;
    let lastHudEmit = 0;
    let lastNetEmit = 0;
    let levelElapsedSec = 0;
    let levelDeaths = 0;
    let virtualMoveX = 0;
    let virtualMoveY = 0;
    let virtualSprint = false;
    let virtualJumpQueued = false;
    let virtualInteractQueued = false;
    let virtualShootQueued = false;
    let virtualAbilityQueued = false;
    let collectedIds: GameplayHudSnapshot['collectedIds'] = {
      snowflakes: [],
      gems: [],
      stars: [],
      surprises: [],
    };
    let fragmentsDone = 0;
    let nextSwitchOrder = 1;

    // Preserved task progress across death respawns inside the same level
    interface LevelTaskProgress {
      levelId: number;
      switches: Set<string>;
      nextSwitchOrder: number;
      targets: Set<string>;
      turrets: Set<string>;
      blocks: Set<string>;
      collectibles: Set<string>;
      surprises: Set<string>;
      checkpointActivated: boolean;
      bossDefeated: boolean;
      bossHp: number | null;
      exitUnlocked: boolean;
    }
    let savedProgress: LevelTaskProgress | null = null;
    let pendingKeepProgress = false;

    // Boss runtime state (Levels 5, 10, 15, 20)
    let bossRig: AnimatedRig | null = null;
    let bossDef: ReturnType<typeof getGuardianById> | null = null;
    let bossHp = 0;
    let bossShieldUp = true;
    let bossState: 'patrol' | 'telegraph' | 'attack' | 'vulnerable' | 'defeat' = 'patrol';
    let bossTimer = 2.0;
    let bossRing: THREE.Mesh | null = null;
    let bossDefeated = false;

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.0);
    const aimPoint = new THREE.Vector3();

    const makeVoiceRing = () => {
      const m = new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.58, 24).rotateX(-Math.PI / 2),
        m
      );
      mesh.position.y = 0.05;
      mesh.userData.ownsMat = m;
      return mesh;
    };

    const spawnBurst = (
      x: number,
      y: number,
      z: number,
      colorHex: string,
      count = 14,
      speed = 4.6
    ) => {
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 1,
        });
        const mesh = new THREE.Mesh(shardGeo, mat);
        mesh.position.set(x, y, z);
        const a = Math.random() * Math.PI * 2;
        const up = Math.random() * 1.1 + 0.3;
        const sp = speed * (0.45 + Math.random() * 0.75);
        playGroup.add(mesh);
        burstParticles.push({
          mesh,
          vx: Math.cos(a) * sp,
          vy: up * sp,
          vz: Math.sin(a) * sp,
          life: 0.55 + Math.random() * 0.35,
          maxLife: 0.9,
        });
      }
    };

    const spawnProjectile = (
      x: number,
      y: number,
      z: number,
      dx: number,
      dy: number,
      dz: number,
      fromEnemy: boolean,
      colorHex?: string
    ) => {
      const len = Math.hypot(dx, dy, dz) || 1;
      const spd = fromEnemy ? 6.4 : 11.8;
      const col = colorHex ?? (fromEnemy ? '#fb7185' : '#58f7ff');
      const mat = new THREE.MeshBasicMaterial({ color: col });
      const mesh = new THREE.Mesh(fromEnemy ? enemyBoltGeo : playerBoltGeo, mat);
      mesh.position.set(x, y, z);
      mesh.userData.ownsMat = mat;
      playGroup.add(mesh);
      projectiles.push({
        mesh,
        x,
        y,
        z,
        vx: (dx / len) * spd,
        vy: (dy / len) * spd,
        vz: (dz / len) * spd,
        fromEnemy,
        life: fromEnemy ? 2.1 : 2.5,
      });
    };

    const clearRemotePeers = () => {
      remotePeers.forEach((p) => {
        p.rig.dispose();
        remoteGroup.remove(p.rig.group);
      });
      remotePeers.clear();
    };

    const clearPlayScene = () => {
      for (const p of players) p.rig.dispose();
      players = [];
      clearRemotePeers();
      if (bossRig) {
        bossRig.dispose();
        bossRig = null;
      }
      playGroup.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          if (
            child.geometry !== playerBoltGeo &&
            child.geometry !== enemyBoltGeo &&
            child.geometry !== shardGeo
          ) {
            child.geometry.dispose();
          }
          if (child.userData.ownsMat) {
            (child.userData.ownsMat as THREE.Material).dispose();
          }
        } else if (child instanceof THREE.Line) {
          child.geometry.dispose();
          if (child.material instanceof THREE.Material) {
            child.material.dispose();
          }
        }
      });
      playGroup.clear();
      playGroup.add(remoteGroup);
      runtimePlatforms = [];
      runtimeSwitches = [];
      runtimeBlocks = [];
      runtimeCollectibles = [];
      runtimeSurprises = [];
      runtimeHazards = [];
      runtimeWalls = [];
      runtimeTargets = [];
      runtimeTurrets = [];
      runtimeSpikes = [];
      runtimeTeamBridges = [];
      runtimeTeamPlates = [];
      runtimeElevators = [];
      projectiles = [];
      burstParticles = [];
      bossRing = null;
      safeZoneRing = null;
      exitVortex = null;
      exitDoorBarrier = null;
      coopSeal = null;
      checkpointLanternMat = null;
      teamBridgeOpen = false;
      exitDoorOpen = false;
    };

    const setBanner = (msg: string, duration = 2.8) => {
      bannerText = msg;
      bannerTimer = duration;
    };

    const emitHud = (force = false, promptText: string | null = null) => {
      const now = performance.now();
      if (!force && now - lastHudEmit < 140) return;
      lastHudEmit = now;
      const lvl = propsRef.current.activeLevel;
      if (!lvl) return;
      const switchesDone = runtimeSwitches.filter((s) => s.active).length;
      const blocksDone = runtimeBlocks.filter((b) => b.locked).length;
      const targetsDone = runtimeTargets.filter((t) => t.destroyed).length;
      const turretsAlive = runtimeTurrets.filter((t) => !t.destroyed).length;
      const hasTeamBridge = runtimeTeamBridges.length > 0;
      const hasDoorButton = runtimeTeamPlates.some((p) => p.def.role === 'door');
      const sz = lvl.safeZone;
      const p0 = players[0];
      const inSafeZone =
        !!sz && !!p0 && !p0.dead && Math.hypot(p0.x - sz.x, p0.z - sz.z) <= sz.radius + 0.1;
      propsRef.current.onHudUpdate({
        levelId: lvl.id,
        switchesDone,
        switchesTotal: lvl.requiredSwitches,
        fragmentsDone,
        fragmentsTotal: lvl.requiredFragments,
        blocksDone,
        blocksTotal: lvl.requiredBlocks,
        targetsDone,
        targetsTotal: lvl.requiredTargets ?? runtimeTargets.length,
        turretsAlive,
        snowflakesCollected: collectedIds.snowflakes.length,
        gemsCollected: collectedIds.gems.length,
        starsCollected: collectedIds.stars.length,
        exitUnlocked,
        bridgeOpen: teamBridgeOpen,
        doorOpen: hasDoorButton ? exitDoorOpen : true,
        hasTeamBridge,
        hasDoorButton,
        inSafeZone,
        checkpointReached: checkpointActivated,
        promptText,
        bannerText,
        deathState,
        elapsedSec: levelElapsedSec,
        deaths: levelDeaths,
        ability: p0
          ? {
              name:
                p0.heroId === 'lyra'
                  ? 'Lantern Pulse'
                  : p0.heroId === 'kael'
                    ? 'Frost Dash'
                    : p0.heroId === 'vex'
                      ? 'Rune Volley'
                      : 'Seismic Slam',
              cooldown: Math.max(0, p0.abilityCooldown),
              maxCooldown: p0.abilityMaxCooldown,
              ready: p0.abilityCooldown <= 0.01,
            }
          : undefined,
        boss: bossDef
          ? {
              name: bossDef.name,
              hp: Math.max(0, bossHp),
              maxHp: bossDef.hitsToDefeat,
              shieldUp: bossShieldUp,
              stateLabel:
                bossState === 'defeat'
                  ? 'Defeated'
                  : bossState === 'vulnerable'
                    ? 'Shield Broken — Shoot or Press E!'
                    : bossState === 'telegraph'
                      ? 'Charging Attack'
                      : bossState === 'attack'
                        ? 'Shockwave'
                        : 'Shield Active',
            }
          : undefined,
        collectedIds: {
          snowflakes: [...collectedIds.snowflakes],
          gems: [...collectedIds.gems],
          stars: [...collectedIds.stars],
          surprises: [...collectedIds.surprises],
        },
      });
    };

    const applyRemoteWorldEvent = (evt: WorldEventMessage) => {
      if (evt.kind === 'switch') {
        const sw = runtimeSwitches.find((s) => s.def.id === evt.id);
        if (sw && !sw.active) {
          sw.active = true;
          const m = sw.gemMesh.material as THREE.MeshStandardMaterial;
          m.color.set('#38f2d8');
          m.emissive.set('#22d3ee');
          m.emissiveIntensity = 1.65;
          propsRef.current.onSfx('switch');
        }
      } else if (evt.kind === 'target') {
        const tg = runtimeTargets.find((t) => t.def.id === evt.id);
        if (tg && !tg.destroyed) {
          tg.destroyed = true;
          tg.group.visible = false;
          spawnBurst(tg.x, tg.y, tg.z, '#f472b6', 16, 5.2);
          propsRef.current.onSfx('targetHit');
        }
      } else if (evt.kind === 'turret') {
        const tur = runtimeTurrets.find((t) => t.def.id === evt.id);
        if (tur && !tur.destroyed) {
          tur.hp = 0;
          tur.destroyed = true;
          tur.laser.visible = false;
          tur.group.scale.setScalar(0.4);
          spawnBurst(tur.def.x, tur.def.y + 0.6, tur.def.z, '#fb7185', 18, 5.8);
          propsRef.current.onSfx('guardianHit');
        }
      } else if (evt.kind === 'collectible') {
        const col = runtimeCollectibles.find((c) => c.def.id === evt.id);
        if (col && !col.collected) {
          col.collected = true;
          col.mesh.visible = false;
          if (col.def.kind === 'fragment') fragmentsDone += 1;
          else if (col.def.kind === 'snowflake') collectedIds.snowflakes.push(col.def.id);
          else if (col.def.kind === 'gem') collectedIds.gems.push(col.def.id);
          else if (col.def.kind === 'star') collectedIds.stars.push(col.def.id);
        }
      } else if (evt.kind === 'surprise') {
        const sp = runtimeSurprises.find((s) => s.def.id === evt.id);
        if (sp && !sp.opened) {
          sp.opened = true;
          sp.group.scale.setScalar(0.65);
          collectedIds.surprises.push(sp.def.id);
        }
      } else if (evt.kind === 'block') {
        const blk = runtimeBlocks.find((b) => b.def.id === evt.id);
        if (blk && !blk.locked) {
          blk.locked = true;
          blk.x = blk.def.goalX;
          blk.z = blk.def.goalZ;
          blk.mesh.position.set(blk.x, blk.y, blk.z);
          (blk.goalRing.material as THREE.MeshBasicMaterial).color.set('#fde047');
        }
      } else if (evt.kind === 'bossHit' && bossDef && !bossDefeated) {
        bossHp = Math.max(0, bossHp - 1);
        if (bossHp <= 0) {
          bossDefeated = true;
          bossState = 'defeat';
          bossShieldUp = false;
          propsRef.current.onSfx('guardianDefeat');
        }
      } else if (evt.kind === 'coopUnlock' && coopSeal && !coopSeal.unlocked) {
        coopSeal.unlocked = true;
        coopSeal.charge = 1;
        coopSeal.barrier.visible = false;
        for (const pad of coopSeal.pads) {
          pad.ghost.visible = false;
          pad.lockRing.visible = false;
          pad.padMat.color.set('#34d399');
          pad.padMat.emissive.set('#10b981');
          pad.ringMat.color.set('#34d399');
          pad.cableMat.color.set('#34d399');
          pad.cableMat.emissive.set('#10b981');
          pad.cableMat.emissiveIntensity = 1.65;
          spawnBurst(pad.x, pad.y + 0.5, pad.z, '#34d399', 16, 4.6);
        }
        spawnBurst(exitPortalPos[0], exitPortalPos[1] + 0.65, exitPortalPos[2], '#fde047', 26, 6.0);
        propsRef.current.onSfx('worldUnlock');
      } else if (evt.kind === 'coopBridge') {
        const dur = Math.max(4.5, Math.min(15, Number(evt.value ?? 10)));
        for (const tb of runtimeTeamBridges) {
          if (tb.def.id === evt.id || evt.id === 'all') {
            tb.holdDuration = dur;
            tb.holdTimer = Math.max(tb.holdTimer, dur);
            tb.synced = true;
            tb.open = true;
            spawnBurst(tb.def.x, tb.def.y + 0.35, tb.def.z, '#34d399', 14, 4.2);
          }
        }
        propsRef.current.onSfx('worldUnlock');
      }
    };

    const snapshotLevelProgress = (lvlId: number) => {
      const switches = new Set<string>();
      for (const sw of runtimeSwitches) if (sw.active) switches.add(sw.def.id);
      const targets = new Set<string>();
      for (const tg of runtimeTargets) if (tg.destroyed) targets.add(tg.def.id);
      const turrets = new Set<string>();
      for (const tur of runtimeTurrets) if (tur.destroyed) turrets.add(tur.def.id);
      const blocks = new Set<string>();
      for (const b of runtimeBlocks) if (b.locked) blocks.add(b.def.id);
      const collectibles = new Set<string>();
      for (const c of runtimeCollectibles) if (c.collected) collectibles.add(c.def.id);
      const surprises = new Set<string>();
      for (const sp of runtimeSurprises) if (sp.opened) surprises.add(sp.def.id);

      savedProgress = {
        levelId: lvlId,
        switches,
        nextSwitchOrder,
        targets,
        turrets,
        blocks,
        collectibles,
        surprises,
        checkpointActivated,
        bossDefeated,
        bossHp: bossDef ? bossHp : null,
        exitUnlocked,
      };
    };

    const triggerTeamWipe = (
      victim: PlayerState | null,
      victimName: string,
      cause: string,
      deathKind: 'death-crush' | 'death-blast' | 'death-fall',
      fromNetwork = false
    ) => {
      if (wipeActive || levelFinished) return;
      levelDeaths += 1;
      const activeLvl = propsRef.current.activeLevel;
      if (activeLvl) {
        snapshotLevelProgress(activeLvl.id);
      }
      wipeActive = true;
      wipeTimer = 1.85;
      screenShake = deathKind === 'death-crush' ? 0.65 : 0.48;
      deathState = { cause, victimName, deathKind };

      if (victim) {
        victim.dead = true;
        victim.deathAnim = deathKind;
        spawnBurst(
          victim.x,
          victim.y + 0.6,
          victim.z,
          deathKind === 'death-crush' ? '#ef4444' : '#38bdf8',
          26,
          6.8
        );
      }

      if (deathKind === 'death-crush') propsRef.current.onSfx('deathCrush');
      else if (deathKind === 'death-blast') propsRef.current.onSfx('deathBlast');
      else propsRef.current.onSfx('deathFall');

      window.setTimeout(() => {
        if (!disposed) propsRef.current.onSfx('teamWipe');
      }, 280);

      emitHud(true);

      if (!fromNetwork) {
        propsRef.current.onPlayerDied(cause, deathKind);
      }
    };

    const buildLevel = (lvl: LevelConfig, preserveProgress = false) => {
      const restore =
        preserveProgress && savedProgress && savedProgress.levelId === lvl.id
          ? savedProgress
          : null;
      if (!restore) {
        savedProgress = null;
        levelElapsedSec = 0;
        levelDeaths = 0;
      }
      clearPlayScene();
      const world = getWorldById(lvl.worldId);
      const pal = world.palette;

      scene.background = new THREE.Color(pal.skyTop);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.set(pal.fog);
        scene.fog.density = lvl.snowstorm ? 0.015 : 0.0082;
      }
      paintSky(pal.skyTop, pal.skyBottom);
      aurora.setStyle(pal.auroraA, pal.auroraB, pal.auroraC, pal.auroraOpacity);

      checkpointPos = [...lvl.checkpoint];
      checkpointActivated = false;
      exitPortalPos = [...lvl.exit];
      exitUnlocked = false;
      levelFinished = false;
      wipeActive = false;
      wipeTimer = 0;
      deathState = null;
      screenShake = 0;
      fragmentsDone = 0;
      nextSwitchOrder = 1;
      collectedIds = { snowflakes: [], gems: [], stars: [], surprises: [] };
      bannerText = null;
      bannerTimer = 0;

      // 0. Clean flat continuous snow-covered winter ground (no snow drift mounds or void below)
      const snowFieldGeo = new THREE.CircleGeometry(96, 48).rotateX(-Math.PI / 2);
      const snowFieldMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(pal.snowTint),
        roughness: 0.78,
        metalness: 0.02,
      });
      const snowField = new THREE.Mesh(snowFieldGeo, snowFieldMat);
      snowField.position.y = -0.82;
      snowField.receiveShadow = true;
      snowField.userData.ownsMat = snowFieldMat;
      playGroup.add(snowField);

      // Scenic winter pines framing the outer snowfield edge
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2 + lvl.id * 0.23;
        const dist = 20.5 + (i % 3) * 3.8;
        const mx = Math.cos(angle) * dist;
        const mz = Math.sin(angle) * dist;
        const pTree = createSnowPine(matBank, 1.05 + (i % 3) * 0.28);
        pTree.position.set(mx, -0.82, mz);
        playGroup.add(pTree);
      }

      // 1. Platforms
      for (const p of lvl.platforms) {
        let color = pal.snowTint;
        let roughness = 0.56;
        let metalness = 0.04;
        if (p.surface === 'ice') {
          color = '#8ce3ff';
          roughness = 0.14;
          metalness = 0.12;
        } else if (p.surface === 'stone') {
          color = pal.cliffTint;
          roughness = 0.8;
        } else if (p.surface === 'cracking') {
          color = '#b8e8ff';
          roughness = 0.28;
        } else if (p.surface === 'moving') {
          color = '#c7d8ff';
          roughness = 0.45;
        } else if (p.surface === 'disappearing') {
          color = '#d2b4ff';
          roughness = 0.35;
        }

        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(color),
          roughness,
          metalness,
          transparent: p.surface === 'disappearing',
          opacity: 1,
        });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d), mat);
        mesh.position.set(p.x, p.y, p.z);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        mesh.userData.ownsMat = mat;
        playGroup.add(mesh);

        if (p.surface === 'snow' || p.surface === 'stone') {
          if (p.y > 2.0) {
            // Support pillars anchoring elevated snow decks cleanly into the snow valley below!
            const pillarH = p.y - p.h * 0.5 + 0.9;
            const pillarGeo = new THREE.CylinderGeometry(0.28, 0.38, pillarH, 10);
            const pxOff = p.w * 0.38;
            const pzOff = p.d * 0.38;
            const corners: Array<[number, number]> = [
              [-pxOff, -pzOff],
              [pxOff, -pzOff],
              [-pxOff, pzOff],
              [pxOff, pzOff],
            ];
            for (const [cx, cz] of corners) {
              const col = new THREE.Mesh(pillarGeo, matBank.stone);
              col.position.set(p.x + cx, p.y - p.h * 0.5 - pillarH * 0.5, p.z + cz);
              col.castShadow = true;
              col.receiveShadow = true;
              playGroup.add(col);
            }
          } else {
            const skirtMat = new THREE.MeshStandardMaterial({
              color: new THREE.Color(pal.soilTint),
              roughness: 0.94,
            });
            const skirt = new THREE.Mesh(
              new THREE.BoxGeometry(p.w * 0.98, 1.05, p.d * 0.98),
              skirtMat
            );
            skirt.position.set(p.x, p.y - p.h * 0.5 - 0.5, p.z);
            skirt.userData.ownsMat = skirtMat;
            playGroup.add(skirt);
          }
        }

        runtimePlatforms.push({
          def: p,
          mesh,
          curX: p.x,
          curY: p.y,
          curZ: p.z,
          crackTimer: 0,
          droppedTimer: 0,
        });
      }

      // Outer scenic decor anchored around the large multi-zone arena perimeter
      const decorSpots: Array<[number, number]> = [
        [-13.8, 12.2],
        [-11.8, -10.5],
        [13.4, -12.8],
        [11.6, 8.8],
      ];
      decorSpots.forEach(([dx, dz], idx) => {
        const dec =
          lvl.worldId === 2
            ? createCrystalCluster(matBank.crystalCyan, 2.1)
            : idx % 2 === 0
              ? createMysticTree(matBank, {
                  height: 2.6,
                  spread: 1.15,
                  trunkRadius: 0.16,
                  palette: pal.treePalette,
                  seed: lvl.id + idx * 2.1,
                })
              : createSnowPine(matBank, 1.1);
        dec.position.set(dx, 0.25, dz);
        playGroup.add(dec);
      });

      // 2. Switches
      for (const s of lvl.switches) {
        const sg = new THREE.Group();
        sg.position.set(s.x, s.y, s.z);
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(0.36, 0.44, 0.32, 8),
          matBank.stone
        );
        base.castShadow = true;
        sg.add(base);

        const gemMat = new THREE.MeshStandardMaterial({
          color: '#f59e0b',
          emissive: '#d97706',
          emissiveIntensity: 0.95,
          roughness: 0.25,
        });
        const gemGeo =
          s.kind === 'switch'
            ? new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12)
            : s.kind === 'mirror'
              ? new THREE.BoxGeometry(0.45, 0.65, 0.1)
              : new THREE.OctahedronGeometry(0.28, 0);
        const gemMesh = new THREE.Mesh(gemGeo, gemMat);
        gemMesh.position.y = s.kind === 'switch' ? 0.22 : 0.68;
        gemMesh.userData.ownsMat = gemMat;
        sg.add(gemMesh);

        if (s.kind === 'rune-pillar' || s.kind === 'crystal-pillar' || s.kind === 'plant') {
          const shaft = new THREE.Mesh(
            new THREE.BoxGeometry(0.32, 0.65, 0.32),
            s.kind === 'plant' ? matBank.pineNeedles : matBank.stone
          );
          shaft.position.y = 0.28;
          sg.add(shaft);
        }

        playGroup.add(sg);
        runtimeSwitches.push({ def: s, group: sg, gemMesh, active: false });
      }

      // 3. Pushable Ice Blocks
      for (const b of lvl.pushBlocks) {
        const blockMat = new THREE.MeshPhysicalMaterial({
          color: '#7ce9ff',
          emissive: '#0e7490',
          emissiveIntensity: 0.35,
          roughness: 0.15,
          clearcoat: 1.0,
        });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.78, 0.86), blockMat);
        mesh.position.set(b.x, b.y, b.z);
        mesh.castShadow = true;
        mesh.userData.ownsMat = blockMat;
        playGroup.add(mesh);

        const goalMat = new THREE.MeshBasicMaterial({
          color: '#38f2d8',
          transparent: true,
          opacity: 0.75,
        });
        const goalRing = new THREE.Mesh(
          new THREE.RingGeometry(0.42, 0.56, 20).rotateX(-Math.PI / 2),
          goalMat
        );
        goalRing.position.set(b.goalX, b.y - 0.32, b.goalZ);
        goalRing.userData.ownsMat = goalMat;
        playGroup.add(goalRing);

        runtimeBlocks.push({
          def: b,
          mesh,
          goalRing,
          x: b.x,
          y: b.y,
          z: b.z,
          vx: 0,
          vz: 0,
          locked: false,
        });
      }

      // 4. Collectibles
      for (const c of lvl.collectibles) {
        const colColor =
          c.kind === 'star'
            ? '#fde047'
            : c.kind === 'gem'
              ? '#e879f9'
              : c.kind === 'fragment'
                ? '#38f2d8'
                : '#8eeeff';
        const cMat = new THREE.MeshStandardMaterial({
          color: colColor,
          emissive: colColor,
          emissiveIntensity: 1.05,
          roughness: 0.18,
          metalness: 0.25,
        });
        const cGeo =
          c.kind === 'snowflake'
            ? new THREE.OctahedronGeometry(0.22, 0)
            : c.kind === 'fragment'
              ? new THREE.ConeGeometry(0.22, 0.52, 5)
              : new THREE.OctahedronGeometry(0.3, 0);
        const mesh = new THREE.Mesh(cGeo, cMat);
        mesh.position.set(c.x, c.y, c.z);
        mesh.userData.ownsMat = cMat;
        playGroup.add(mesh);
        runtimeCollectibles.push({ def: c, mesh, collected: false });
      }

      // 5. Surprise Snowmen & Gifts
      for (const sp of lvl.surprises) {
        const g = new THREE.Group();
        g.position.set(sp.x, sp.y, sp.z);
        if (sp.kind === 'snowman') {
          const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), matBank.snow);
          b1.position.y = 0.24;
          const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), matBank.snow);
          b2.position.y = 0.58;
          const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.2, 8), matBank.darkWood);
          hat.position.y = 0.8;
          g.add(b1, b2, hat);
        } else {
          const boxMat = new THREE.MeshStandardMaterial({ color: '#ec4899', roughness: 0.45 });
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.46, 0.5), boxMat);
          box.position.y = 0.23;
          box.userData.ownsMat = boxMat;
          const ribbonMat = new THREE.MeshStandardMaterial({ color: '#fde047', roughness: 0.3 });
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 0.54), ribbonMat);
          rib.position.y = 0.25;
          rib.userData.ownsMat = ribbonMat;
          g.add(box, rib);
        }
        playGroup.add(g);
        runtimeSurprises.push({ def: sp, group: g, opened: false });
      }

      // 6. Standard Hazards (icicles, mimic snowballs, rune waves)
      for (const h of lvl.hazards) {
        const ringMat = new THREE.MeshBasicMaterial({
          color: '#fb7185',
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(h.radius * 0.68, h.radius, 24).rotateX(-Math.PI / 2),
          ringMat
        );
        ring.position.set(h.x, h.y + 0.04, h.z);
        ring.userData.ownsMat = ringMat;
        playGroup.add(ring);

        const bodyMat = new THREE.MeshStandardMaterial({
          color: h.kind === 'rune-wave' ? '#f43f5e' : '#a5f3fc',
          emissive: h.kind === 'rune-wave' ? '#e11d48' : '#06b6d4',
          emissiveIntensity: 0.85,
          roughness: 0.2,
        });
        const bodyGeo =
          h.kind === 'icicle'
            ? new THREE.ConeGeometry(0.28, 1.0, 6).rotateX(Math.PI)
            : new THREE.SphereGeometry(0.35, 10, 8);
        const body = new THREE.Mesh(bodyGeo, bodyMat);
        body.position.set(h.x, h.y + 3.0, h.z);
        body.userData.ownsMat = bodyMat;
        playGroup.add(body);
        runtimeHazards.push({ def: h, ring, body, active: false });
      }

      // 7. MOVING CRUSHING WALLS (squishes players dead if caught inside!)
      for (const cw of lvl.crushingWalls ?? []) {
        const wallMat = new THREE.MeshStandardMaterial({
          color: '#2d3748',
          roughness: 0.58,
          metalness: 0.48,
        });
        const spikeMat = new THREE.MeshStandardMaterial({
          color: '#ef4444',
          emissive: '#991b1b',
          emissiveIntensity: 0.65,
          roughness: 0.25,
          metalness: 0.6,
        });
        const wGeo =
          cw.axis === 'x'
            ? new THREE.BoxGeometry(cw.wallThickness, cw.wallHeight, cw.wallWidth)
            : new THREE.BoxGeometry(cw.wallWidth, cw.wallHeight, cw.wallThickness);

        const buildWall = (sign: number) => {
          const m = new THREE.Mesh(wGeo.clone(), wallMat);
          m.castShadow = true;
          m.receiveShadow = true;
          m.userData.ownsMat = wallMat;
          // Threatening steel/crimson crushing spikes facing inward
          for (let s = -1; s <= 1; s++) {
            const spike = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.45, 4), spikeMat);
            if (cw.axis === 'x') {
              spike.rotation.z = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
              spike.position.set(-sign * (cw.wallThickness * 0.5 + 0.14), 0.1, s * (cw.wallWidth * 0.3));
            } else {
              spike.rotation.x = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
              spike.position.set(s * (cw.wallWidth * 0.3), 0.1, -sign * (cw.wallThickness * 0.5 + 0.14));
            }
            m.add(spike);
          }
          playGroup.add(m);
          return m;
        };

        const wallA = buildWall(-1);
        const wallB = buildWall(1);

        const dangerMat = new THREE.MeshBasicMaterial({
          color: '#ef4444',
          transparent: true,
          opacity: 0.35,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const dangerGeo =
          cw.axis === 'x'
            ? new THREE.PlaneGeometry(cw.maxGap * 2, cw.wallWidth).rotateX(-Math.PI / 2)
            : new THREE.PlaneGeometry(cw.wallWidth, cw.maxGap * 2).rotateX(-Math.PI / 2);
        const dangerLine = new THREE.Mesh(dangerGeo, dangerMat);
        dangerLine.position.set(cw.cx, cw.cy - cw.wallHeight * 0.48, cw.cz);
        dangerLine.userData.ownsMat = dangerMat;
        playGroup.add(dangerLine);

        runtimeWalls.push({
          def: cw,
          wallA,
          wallB,
          dangerLine,
          curGap: cw.maxGap,
          prevGap: cw.maxGap,
          slammedCooldown: 0,
        });
      }

      // 8. SHOOTABLE CRYSTAL TARGETS
      for (const tg of lvl.targets ?? []) {
        const g = new THREE.Group();
        g.position.set(tg.x, tg.y, tg.z);
        const orbMat = new THREE.MeshStandardMaterial({
          color: '#f472b6',
          emissive: '#ec4899',
          emissiveIntensity: 1.5,
          roughness: 0.12,
        });
        const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), orbMat);
        orb.userData.ownsMat = orbMat;
        g.add(orb);

        const ringMat = new THREE.MeshBasicMaterial({
          color: '#fde047',
          transparent: true,
          opacity: 0.85,
        });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 6, 20), ringMat);
        ring.userData.ownsMat = ringMat;
        g.add(ring);

        playGroup.add(g);
        runtimeTargets.push({ def: tg, group: g, orb, ring, x: tg.x, y: tg.y, z: tg.z, destroyed: false });
      }

      // 9. FROST SENTINEL TURRETS (track players, laser lock-on, shoot lethal bolts!)
      for (const tur of lvl.turrets ?? []) {
        const g = new THREE.Group();
        g.position.set(tur.x, tur.y, tur.z);
        const pedestal = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32, 0.44, 0.56, 8),
          matBank.stone
        );
        pedestal.position.y = 0.28;
        pedestal.castShadow = true;
        g.add(pedestal);

        const head = new THREE.Group();
        head.position.y = 0.72;
        const headMat = new THREE.MeshStandardMaterial({
          color: '#1e293b',
          roughness: 0.35,
          metalness: 0.75,
        });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.38, 0.52), headMat);
        body.userData.ownsMat = headMat;
        head.add(body);
        const barrel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.11, 0.52, 8).rotateX(Math.PI / 2),
          headMat
        );
        barrel.position.set(0, 0, 0.38);
        head.add(barrel);

        const eyeMat = new THREE.MeshBasicMaterial({ color: '#ff2e63' });
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), eyeMat);
        eye.position.set(0, 0.04, 0.24);
        eye.userData.ownsMat = eyeMat;
        head.add(eye);

        // Telegraph laser beam
        const laserMat = new THREE.MeshBasicMaterial({
          color: '#ff2e63',
          transparent: true,
          opacity: 0.72,
        });
        const laser = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 7.5), laserMat);
        laser.position.set(0, 0, 4.1);
        laser.visible = false;
        laser.userData.ownsMat = laserMat;
        head.add(laser);

        g.add(head);
        playGroup.add(g);

        runtimeTurrets.push({
          def: tur,
          group: g,
          head,
          laser,
          hp: tur.hp,
          destroyed: false,
          fireTimer: tur.fireInterval + tur.phase * 0.4,
          warned: false,
        });
      }

      // 10. HIDDEN AMBUSH SPIKE PLATES
      for (const sp of lvl.spikeTraps ?? []) {
        const g = new THREE.Group();
        g.position.set(sp.x, sp.y, sp.z);
        const plateMat = new THREE.MeshStandardMaterial({
          color: '#334155',
          roughness: 0.7,
          metalness: 0.5,
        });
        const plate = new THREE.Mesh(
          new THREE.CylinderGeometry(sp.radius, sp.radius * 1.04, 0.08, 16),
          plateMat
        );
        plate.userData.ownsMat = plateMat;
        g.add(plate);

        const warnMat = new THREE.MeshBasicMaterial({
          color: '#ef4444',
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const warnRing = new THREE.Mesh(
          new THREE.RingGeometry(sp.radius * 0.72, sp.radius, 20).rotateX(-Math.PI / 2),
          warnMat
        );
        warnRing.position.y = 0.06;
        warnRing.userData.ownsMat = warnMat;
        g.add(warnRing);

        const spikes = new THREE.Group();
        const spikeMat = new THREE.MeshStandardMaterial({
          color: '#e2e8f0',
          emissive: '#991b1b',
          emissiveIntensity: 0.35,
          metalness: 0.85,
          roughness: 0.2,
        });
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const dist = i === 0 ? 0 : sp.radius * 0.46;
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.92, 5), spikeMat);
          cone.position.set(Math.cos(a) * dist, -0.35, Math.sin(a) * dist);
          cone.userData.ownsMat = spikeMat;
          spikes.add(cone);
        }
        g.add(spikes);
        playGroup.add(g);

        runtimeSpikes.push({
          def: sp,
          group: g,
          spikes,
          warnMat,
          armedTimer: 0,
          extendedTimer: 0,
          cooldown: 0,
        });
      }

      // Checkpoint Lantern (visual marker)
      const cpGroup = new THREE.Group();
      cpGroup.position.set(lvl.checkpoint[0], lvl.checkpoint[1], lvl.checkpoint[2]);
      const cpPost = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 1.0, 6),
        matBank.darkWood
      );
      cpPost.position.y = 0.45;
      cpGroup.add(cpPost);
      checkpointLanternMat = new THREE.MeshStandardMaterial({
        color: '#94a3b8',
        emissive: '#475569',
        emissiveIntensity: 0.6,
      });
      const cpBulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), checkpointLanternMat);
      cpBulb.position.y = 1.05;
      cpBulb.userData.ownsMat = checkpointLanternMat;
      cpGroup.add(cpBulb);
      playGroup.add(cpGroup);

      // 11. Safe Start Sanctuary Zone (guaranteed trap-free!)
      if (lvl.safeZone) {
        const sz = lvl.safeZone;
        const ringMat = new THREE.MeshBasicMaterial({
          color: '#34d399',
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        safeZoneRing = new THREE.Mesh(
          new THREE.RingGeometry(sz.radius - 0.16, sz.radius, 40).rotateX(-Math.PI / 2),
          ringMat
        );
        safeZoneRing.position.set(sz.x, sz.y + 0.08, sz.z);
        safeZoneRing.userData.ownsMat = ringMat;
        playGroup.add(safeZoneRing);

        const fillMat = new THREE.MeshBasicMaterial({
          color: '#10b981',
          transparent: true,
          opacity: 0.11,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const szFill = new THREE.Mesh(
          new THREE.CircleGeometry(sz.radius - 0.16, 40).rotateX(-Math.PI / 2),
          fillMat
        );
        szFill.position.set(sz.x, sz.y + 0.06, sz.z);
        szFill.userData.ownsMat = fillMat;
        playGroup.add(szFill);
      }

      // 12. Team Energy Bridges (solid walkable ONLY while linked plate is held!)
      for (const tb of lvl.teamBridges ?? []) {
        const mat = new THREE.MeshStandardMaterial({
          color: '#22d3ee',
          emissive: '#0891b2',
          emissiveIntensity: 0.45,
          transparent: true,
          opacity: 0.16,
          roughness: 0.2,
          metalness: 0.25,
        });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(tb.w, tb.h, tb.d), mat);
        mesh.position.set(tb.x, tb.y, tb.z);
        mesh.receiveShadow = true;
        mesh.userData.ownsMat = mat;
        playGroup.add(mesh);

        const borderMat = new THREE.MeshBasicMaterial({
          color: '#fbbf24',
          transparent: true,
          opacity: 0.45,
          wireframe: true,
        });
        const border = new THREE.Mesh(new THREE.BoxGeometry(tb.w + 0.08, tb.h + 0.08, tb.d + 0.08), borderMat);
        border.position.set(tb.x, tb.y, tb.z);
        border.userData.ownsMat = borderMat;
        playGroup.add(border);

        const timerBarMat = new THREE.MeshBasicMaterial({
          color: '#34d399',
          transparent: true,
          opacity: 0.0,
        });
        const barAxisX = tb.w >= tb.d;
        const barLen = barAxisX ? tb.w : tb.d;
        const timerBar = new THREE.Mesh(
          new THREE.BoxGeometry(barAxisX ? barLen : 0.14, 0.1, barAxisX ? 0.14 : barLen),
          timerBarMat
        );
        timerBar.position.set(tb.x, tb.y + tb.h * 0.5 + 0.09, tb.z);
        timerBar.userData.ownsMat = timerBarMat;
        playGroup.add(timerBar);

        runtimeTeamBridges.push({
          def: tb,
          mesh,
          mat,
          border,
          borderMat,
          timerBar,
          timerBarMat,
          open: false,
          holdTimer: 0,
          holdDuration: 4.5,
          synced: false,
        });
      }

      // 13. Team Pressure Plates (Bridge Hold & Exit Door Hold) with glowing tether lines
      for (const tp of lvl.teamPlates ?? []) {
        const g = new THREE.Group();
        g.position.set(tp.x, tp.y, tp.z);

        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(tp.radius + 0.18, tp.radius + 0.28, 0.14, 24),
          matBank.stone
        );
        base.receiveShadow = true;
        g.add(base);

        const baseColor = tp.role === 'door' ? '#f59e0b' : '#38bdf8';
        const padMat = new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: baseColor,
          emissiveIntensity: 0.55,
          roughness: 0.35,
        });
        const pad = new THREE.Mesh(
          new THREE.CylinderGeometry(tp.radius * 0.85, tp.radius * 0.88, 0.1, 24),
          padMat
        );
        pad.position.y = 0.08;
        pad.userData.ownsMat = padMat;
        g.add(pad);

        const ringMat = new THREE.MeshBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(tp.radius + 0.06, tp.radius + 0.26, 28).rotateX(-Math.PI / 2),
          ringMat
        );
        ring.position.y = 0.09;
        ring.userData.ownsMat = ringMat;
        g.add(ring);
        playGroup.add(g);

        // Glowing tether cable linking plate -> controlled bridge or exit door
        let destX = lvl.exit[0];
        let destY = lvl.exit[1] + 0.2;
        let destZ = lvl.exit[2];
        if (tp.role === 'bridge' && tp.linkedBridgeId) {
          const br = (lvl.teamBridges ?? []).find((b) => b.id === tp.linkedBridgeId);
          if (br) {
            destX = br.x;
            destY = br.y + 0.35;
            destZ = br.z;
          }
        }
        const tetherMat = new THREE.LineBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: 0.55,
        });
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(tp.x, tp.y + 0.22, tp.z),
          new THREE.Vector3((tp.x + destX) * 0.5, Math.max(tp.y, destY) + 0.65, (tp.z + destZ) * 0.5),
          new THREE.Vector3(destX, destY, destZ),
        ]);
        const line = new THREE.Line(lineGeo, tetherMat);
        playGroup.add(line);

        runtimeTeamPlates.push({
          def: tp,
          group: g,
          pad,
          padMat,
          ring,
          ringMat,
          tetherMat,
          held: false,
        });
      }

      // 14. Interactive Snow Elevators (carries players to the elevated Upper Snow Task Deck!)
      for (const el of lvl.elevators ?? []) {
        const shaftH = el.topY - -0.9 + 1.6;
        const railGeo = new THREE.CylinderGeometry(0.08, 0.1, shaftH, 8);
        const rxOff = el.w * 0.5 + 0.08;
        const rzOff = el.d * 0.5 + 0.08;
        for (const [rx, rz] of [
          [-rxOff, -rzOff],
          [rxOff, -rzOff],
          [-rxOff, rzOff],
          [rxOff, rzOff],
        ] as Array<[number, number]>) {
          const rail = new THREE.Mesh(railGeo, matBank.darkWood);
          rail.position.set(el.x + rx, -0.9 + shaftH * 0.5, el.z + rz);
          rail.castShadow = true;
          playGroup.add(rail);
        }

        // Crossbeams at top of elevator shaft
        const beamGeo = new THREE.BoxGeometry(el.w + 0.36, 0.16, 0.16);
        const beamTopA = new THREE.Mesh(beamGeo, matBank.stone);
        beamTopA.position.set(el.x, el.topY + 1.45, el.z - rzOff);
        const beamTopB = new THREE.Mesh(beamGeo, matBank.stone);
        beamTopB.position.set(el.x, el.topY + 1.45, el.z + rzOff);
        playGroup.add(beamTopA, beamTopB);

        // Moving Snow-Capped Elevator Platform Cab
        const cab = new THREE.Group();
        cab.position.set(el.x, el.bottomY, el.z);

        const deck = new THREE.Mesh(
          new THREE.BoxGeometry(el.w, 0.24, el.d),
          matBank.darkWood
        );
        deck.castShadow = true;
        deck.receiveShadow = true;
        cab.add(deck);

        const snowCapMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(pal.snowTint),
          roughness: 0.58,
        });
        const snowCap = new THREE.Mesh(
          new THREE.BoxGeometry(el.w - 0.08, 0.12, el.d - 0.08),
          snowCapMat
        );
        snowCap.position.y = 0.14;
        snowCap.receiveShadow = true;
        snowCap.userData.ownsMat = snowCapMat;
        cab.add(snowCap);

        const beaconMat = new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          emissive: '#0ea5e9',
          emissiveIntensity: 0.9,
        });
        const ringMat = new THREE.MeshBasicMaterial({
          color: '#67e8f9',
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const indicator = new THREE.Mesh(
          new THREE.RingGeometry(0.58, 0.78, 24).rotateX(-Math.PI / 2),
          ringMat
        );
        indicator.position.y = 0.22;
        indicator.userData.ownsMat = ringMat;
        cab.add(indicator);

        for (const [cx, cz] of [
          [-el.w * 0.44, -el.d * 0.44],
          [el.w * 0.44, -el.d * 0.44],
          [-el.w * 0.44, el.d * 0.44],
          [el.w * 0.44, el.d * 0.44],
        ] as Array<[number, number]>) {
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.055, 0.065, 0.55, 6),
            beaconMat
          );
          post.position.set(cx, 0.36, cz);
          post.userData.ownsMat = beaconMat;
          cab.add(post);
        }

        playGroup.add(cab);
        runtimeElevators.push({
          def: el,
          cab,
          curY: el.bottomY,
          prevY: el.bottomY,
          dir: 1,
          holdTimer: 1.0,
          moving: false,
          beaconMat,
          ringMat,
        });
      }

      // Exit Portal
      const exitGroup = new THREE.Group();
      exitGroup.position.set(lvl.exit[0], lvl.exit[1] - 0.15, lvl.exit[2]);
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(0.92, 0.18, 10, 22, Math.PI),
        matBank.stone
      );
      arch.position.y = 0.5;
      exitGroup.add(arch);
      const vortexMat = new THREE.MeshBasicMaterial({
        color: '#4bf2ff',
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
      });
      exitVortex = new THREE.Mesh(new THREE.CircleGeometry(0.84, 20), vortexMat);
      exitVortex.position.y = 0.55;
      exitVortex.userData.ownsMat = vortexMat;
      exitGroup.add(exitVortex);

      // Physical glowing door barrier across exit until Door Hold Button is held
      const hasDoorPlate = (lvl.teamPlates ?? []).some((tp) => tp.role === 'door');
      if (hasDoorPlate) {
        const doorMat = new THREE.MeshStandardMaterial({
          color: '#f59e0b',
          emissive: '#d97706',
          emissiveIntensity: 0.85,
          transparent: true,
          opacity: 0.58,
          side: THREE.DoubleSide,
        });
        exitDoorBarrier = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.5, 0.14), doorMat);
        exitDoorBarrier.position.y = 0.72;
        exitDoorBarrier.userData.ownsMat = doorMat;
        exitGroup.add(exitDoorBarrier);
      }

      // Multiplayer-only diegetic Twin Co-op Exit Seal (zero text instructions; 1P Solo stays untouched)
      if (propsRef.current.inRoom) {
        const ex = lvl.exit[0];
        const ey = lvl.exit[1] - 0.15;
        const ez = lvl.exit[2];

        const makeGhostSilhouette = (mat: THREE.MeshBasicMaterial) => {
          const g = new THREE.Group();
          const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.34, 4, 8), mat);
          body.position.y = 0.56;
          body.userData.ownsMat = mat;
          g.add(body);
          const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), mat);
          head.position.y = 0.98;
          head.userData.ownsMat = mat;
          g.add(head);
          const halo = new THREE.Mesh(
            new THREE.RingGeometry(0.24, 0.32, 18).rotateX(-Math.PI / 2),
            mat
          );
          halo.position.y = 0.08;
          halo.userData.ownsMat = mat;
          g.add(halo);
          return g;
        };

        // Compute 2 spacious, well-separated pad positions on the exit platform
        const sortedPlats = [...lvl.platforms].sort((a, b) => {
          const da = Math.hypot(a.x - ex, a.z - ez) + Math.abs(a.y + a.h * 0.5 - ey) * 1.6;
          const db = Math.hypot(b.x - ex, b.z - ez) + Math.abs(b.y + b.h * 0.5 - ey) * 1.6;
          return da - db;
        });
        const ep = sortedPlats[0];
        const computePads = (): Array<[number, number, number]> => {
          if (!ep) {
            return [
              [ex - 1.25, ey, ez + 1.1],
              [ex + 1.25, ey, ez + 1.1],
            ];
          }
          const topY = ep.y + ep.h * 0.5;
          const margin = 0.5;
          const xMin = ep.x - ep.w * 0.5 + margin;
          const xMax = ep.x + ep.w * 0.5 - margin;
          const zMin = ep.z - ep.d * 0.5 + margin;
          const zMax = ep.z + ep.d * 0.5 - margin;
          const clampX = (v: number) => Math.max(xMin, Math.min(xMax, v));
          const clampZ = (v: number) => Math.max(zMin, Math.min(zMax, v));

          let inX = lvl.spawn[0] - ex;
          let inZ = lvl.spawn[2] - ez;
          const inLen = Math.hypot(inX, inZ) || 1;
          inX /= inLen;
          inZ /= inLen;
          const perpX = -inZ;
          const perpZ = inX;

          const fwd = Math.min(1.25, Math.max(0.75, Math.min(ep.w, ep.d) * 0.3));
          const spread = Math.min(1.38, Math.max(0.95, Math.min(ep.w, ep.d) * 0.38));

          let ax = clampX(ex + inX * fwd + perpX * spread);
          let az = clampZ(ez + inZ * fwd + perpZ * spread);
          let bx = clampX(ex + inX * fwd - perpX * spread);
          let bz = clampZ(ez + inZ * fwd - perpZ * spread);

          if (Math.hypot(ax - bx, az - bz) < 1.35) {
            if (ep.w >= ep.d) {
              ax = xMin;
              bx = xMax;
              az = clampZ(ez + inZ * 0.65);
              bz = az;
            } else {
              ax = clampX(ex + inX * 0.65);
              bx = ax;
              az = zMin;
              bz = zMax;
            }
          }

          if (Math.hypot(ax - bx, az - bz) < 1.25 && sortedPlats[1]) {
            const ep2 = sortedPlats[1];
            return [
              [clampX(ex), topY, clampZ(ez + 0.5)],
              [ep2.x, ep2.y + ep2.h * 0.5, ep2.z],
            ];
          }
          return [
            [ax, topY, az],
            [bx, topY, bz],
          ];
        };

        const padPositions = computePads();
        const padDefs: Array<{ pos: [number, number, number]; hex: string; lockOffsetX: number }> = [
          { pos: padPositions[0], hex: '#f59e0b', lockOffsetX: -0.36 },
          { pos: padPositions[1], hex: '#38bdf8', lockOffsetX: 0.36 },
        ];

        const builtPads: RuntimeCoopPad[] = [];
        for (const pd of padDefs) {
          const [px, py, pz] = pd.pos;
          const pGroup = new THREE.Group();
          pGroup.position.set(px, py, pz);

          const base = new THREE.Mesh(
            new THREE.CylinderGeometry(0.68, 0.78, 0.14, 20),
            matBank.stone
          );
          base.position.y = 0.04;
          base.receiveShadow = true;
          pGroup.add(base);

          const padMat = new THREE.MeshStandardMaterial({
            color: pd.hex,
            emissive: pd.hex,
            emissiveIntensity: 0.9,
            roughness: 0.32,
          });
          const pad = new THREE.Mesh(
            new THREE.CylinderGeometry(0.56, 0.6, 0.14, 20),
            padMat
          );
          pad.position.y = 0.1;
          pad.userData.ownsMat = padMat;
          pGroup.add(pad);

          const ringMat = new THREE.MeshBasicMaterial({
            color: pd.hex,
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.68, 0.86, 28).rotateX(-Math.PI / 2),
            ringMat
          );
          ring.position.y = 0.06;
          ring.userData.ownsMat = ringMat;
          pGroup.add(ring);

          const pillarMat = new THREE.MeshBasicMaterial({
            color: pd.hex,
            transparent: true,
            opacity: 0.08,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const pillar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.52, 0.62, 2.2, 16, 1, true),
            pillarMat
          );
          pillar.position.y = 1.16;
          pillar.userData.ownsMat = pillarMat;
          pGroup.add(pillar);

          const ghostMat = new THREE.MeshBasicMaterial({
            color: pd.hex,
            transparent: true,
            opacity: 0.42,
            depthWrite: false,
          });
          const ghost = makeGhostSilhouette(ghostMat);
          ghost.position.y = 0.12;
          pGroup.add(ghost);

          playGroup.add(pGroup);

          // Glowing 3D conduit cable linking this pad directly to its matching Lock Ring on the Exit Gate
          const startV = new THREE.Vector3(px, py + 0.12, pz);
          const endV = new THREE.Vector3(ex + pd.lockOffsetX, ey + 0.72, ez);
          const midV = startV.clone().lerp(endV, 0.5);
          midV.y = Math.max(py, ey) + 0.18;
          const curve = new THREE.QuadraticBezierCurve3(startV, midV, endV);
          const cableGeo = new THREE.TubeGeometry(curve, 18, 0.055, 6, false);
          const cableMat = new THREE.MeshStandardMaterial({
            color: pd.hex,
            emissive: pd.hex,
            emissiveIntensity: 0.65,
            transparent: true,
            opacity: 0.78,
          });
          const cable = new THREE.Mesh(cableGeo, cableMat);
          cable.userData.ownsMat = cableMat;
          playGroup.add(cable);

          // Interlocking glowing Lock Ring hovering directly across the Exit Gate archway
          const lockMat = new THREE.MeshStandardMaterial({
            color: pd.hex,
            emissive: pd.hex,
            emissiveIntensity: 1.15,
            roughness: 0.25,
            metalness: 0.35,
          });
          const lockRing = new THREE.Mesh(
            new THREE.TorusGeometry(0.28, 0.075, 10, 22),
            lockMat
          );
          lockRing.position.set(pd.lockOffsetX, 0.72, 0.16);
          lockRing.userData.ownsMat = lockMat;
          exitGroup.add(lockRing);

          builtPads.push({
            x: px,
            y: py,
            z: pz,
            radius: 0.64,
            idleHex: pd.hex,
            group: pGroup,
            pad,
            padMat,
            ring,
            ringMat,
            cableMat,
            pillar,
            pillarMat,
            ghost,
            ghostMat,
            lockRing,
            lockMat,
            held: false,
          });
        }

        const barrierMat = new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          emissive: '#f59e0b',
          emissiveIntensity: 0.55,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
        });
        const barrier = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.56, 0.12), barrierMat);
        barrier.position.set(0, 0.72, 0.02);
        barrier.userData.ownsMat = barrierMat;
        exitGroup.add(barrier);

        coopSeal = {
          pads: [builtPads[0], builtPads[1]],
          barrier,
          barrierMat,
          unlocked: false,
          charge: 0,
          flashTimer: 0,
        };
      }
      playGroup.add(exitGroup);

      // Guardian Boss
      bossDef = lvl.guardianId ? getGuardianById(lvl.guardianId) : null;
      bossDefeated = false;
      if (bossDef) {
        bossRig = createGuardianModel(bossDef.id);
        bossRig.group.position.set(0, 0.78, -0.4);
        playGroup.add(bossRig.group);
        bossHp = bossDef.hitsToDefeat;
        bossShieldUp = true;
        bossState = 'patrol';
        bossTimer = bossDef.attackInterval;

        const rMat = new THREE.MeshBasicMaterial({
          color: '#fb7185',
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        bossRing = new THREE.Mesh(
          new THREE.RingGeometry(0.8, 1.0, 32).rotateX(-Math.PI / 2),
          rMat
        );
        bossRing.position.set(0, 0.82, -0.4);
        bossRing.userData.ownsMat = rMat;
        playGroup.add(bossRing);
        propsRef.current.onSfx('guardianIntro');
        setBanner(`${bossDef.name} awakened! Break its shield, shoot targets, and watch the crushing walls!`);
      } else {
        bossHp = 0;
        bossShieldUp = false;
      }

      // Restore all completed tasks when respawning after a death in the same level
      if (restore) {
        let keptCount = 0;
        for (const sw of runtimeSwitches) {
          if (restore.switches.has(sw.def.id)) {
            sw.active = true;
            const m = sw.gemMesh.material as THREE.MeshStandardMaterial;
            m.color.set('#38f2d8');
            m.emissive.set('#22d3ee');
            m.emissiveIntensity = 1.65;
            keptCount += 1;
          }
        }
        nextSwitchOrder = restore.nextSwitchOrder;

        for (const tg of runtimeTargets) {
          if (restore.targets.has(tg.def.id)) {
            tg.destroyed = true;
            tg.group.visible = false;
            keptCount += 1;
          }
        }

        for (const tur of runtimeTurrets) {
          if (restore.turrets.has(tur.def.id)) {
            tur.hp = 0;
            tur.destroyed = true;
            tur.laser.visible = false;
            tur.group.scale.setScalar(0.4);
            keptCount += 1;
          }
        }

        for (const blk of runtimeBlocks) {
          if (restore.blocks.has(blk.def.id)) {
            blk.locked = true;
            blk.x = blk.def.goalX;
            blk.z = blk.def.goalZ;
            blk.mesh.position.set(blk.x, blk.y, blk.z);
            (blk.goalRing.material as THREE.MeshBasicMaterial).color.set('#fde047');
            keptCount += 1;
          }
        }

        for (const col of runtimeCollectibles) {
          if (restore.collectibles.has(col.def.id)) {
            col.collected = true;
            col.mesh.visible = false;
            if (col.def.kind === 'fragment') {
              fragmentsDone += 1;
              keptCount += 1;
            } else if (col.def.kind === 'snowflake') {
              collectedIds.snowflakes.push(col.def.id);
            } else if (col.def.kind === 'gem') {
              collectedIds.gems.push(col.def.id);
            } else if (col.def.kind === 'star') {
              collectedIds.stars.push(col.def.id);
            }
          }
        }

        for (const sp of runtimeSurprises) {
          if (restore.surprises.has(sp.def.id)) {
            sp.opened = true;
            sp.group.scale.setScalar(0.65);
            collectedIds.surprises.push(sp.def.id);
            keptCount += 1;
          }
        }

        if (restore.checkpointActivated) {
          checkpointActivated = true;
          if (checkpointLanternMat) {
            checkpointLanternMat.color.set('#58f7ff');
            checkpointLanternMat.emissive.set('#22d3ee');
            checkpointLanternMat.emissiveIntensity = 1.8;
          }
        }

        if (bossDef && restore.bossHp !== null) {
          bossHp = restore.bossHp;
          if (restore.bossDefeated || bossHp <= 0) {
            bossDefeated = true;
            bossState = 'defeat';
            bossShieldUp = false;
            keptCount += 1;
          } else if (bossHp < bossDef.hitsToDefeat) {
            keptCount += 1;
          }
        }

        if (restore.exitUnlocked) {
          exitUnlocked = true;
          if (exitVortex) {
            (exitVortex.material as THREE.MeshBasicMaterial).opacity = 0.88;
          }
        }

        if (keptCount > 0) {
          setBanner('Back at Safe Start — your completed tasks stayed saved!', 3.2);
        }
      }

      // Spawn Player 1 (and optional Player 2 local co-op when not in online room)
      const p1Rig = createHeroModel(propsRef.current.selectedHero);
      p1Rig.group.position.set(...lvl.spawn);
      p1Rig.group.scale.setScalar(0.82);
      const p1Ring = makeVoiceRing();
      p1Rig.group.add(p1Ring);
      playGroup.add(p1Rig.group);
      players.push({
        rig: p1Rig,
        heroId: propsRef.current.selectedHero,
        name: propsRef.current.playerName || 'Player 1',
        x: lvl.spawn[0],
        y: lvl.spawn[1],
        z: lvl.spawn[2],
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: 0,
        grounded: true,
        jumpsLeft: 2,
        onIce: false,
        actionTimer: 0,
        shootTimer: 0,
        shootCooldown: 0,
        abilityCooldown: 0,
        abilityMaxCooldown:
          propsRef.current.selectedHero === 'kael'
            ? 5
            : propsRef.current.selectedHero === 'vex'
              ? 6
              : propsRef.current.selectedHero === 'torin'
                ? 7
                : 8,
        invulnTimer: 0.25,
        dead: false,
        deathAnim: 'death-crush',
        voiceRing: p1Ring,
      });

      // Strictly 1P Solo outside online rooms (local 2P disabled)
      if (false && propsRef.current.coopEnabled && !propsRef.current.inRoom) {
        const p2Rig = createHeroModel(propsRef.current.coopHero);
        p2Rig.group.position.set(lvl.spawn[0] + 0.9, lvl.spawn[1], lvl.spawn[2] + 0.4);
        p2Rig.group.scale.setScalar(0.82);
        const p2Ring = makeVoiceRing();
        p2Rig.group.add(p2Ring);
        playGroup.add(p2Rig.group);
        players.push({
          rig: p2Rig,
          heroId: propsRef.current.coopHero,
          name: 'Player 2',
          x: lvl.spawn[0] + 0.9,
          y: lvl.spawn[1],
          z: lvl.spawn[2] + 0.4,
          vx: 0,
          vy: 0,
          vz: 0,
          yaw: 0,
          grounded: true,
          jumpsLeft: 2,
          onIce: false,
          actionTimer: 0,
          shootTimer: 0,
          shootCooldown: 0,
          abilityCooldown: 0,
          abilityMaxCooldown: 6,
          invulnTimer: 0.25,
          dead: false,
          deathAnim: 'death-crush',
          voiceRing: p2Ring,
        });
      }

      // Frame camera directly on the Safe Start Sanctuary looking toward the Hub
      const initTx = lvl.spawn[0] + 1.4;
      const initTy = 0.9;
      const initTz = lvl.spawn[2] - 1.4;
      controls.target.set(initTx, initTy, initTz);
      camera.position.set(initTx + 10.5, 11.4, initTz + 11.2);
      prevCamTarget.copy(controls.target);
      controls.update();
      emitHud(true);
    };

    const firePlayerBolt = (pl: PlayerState, dirX: number, dirZ: number) => {
      if (pl.dead || pl.shootCooldown > 0 || wipeActive || levelFinished) return;
      const len = Math.hypot(dirX, dirZ) || 1;
      const nx = dirX / len;
      const nz = dirZ / len;
      pl.yaw = Math.atan2(nx, nz);
      pl.shootTimer = 0.25;
      pl.shootCooldown = 0.26;
      const hDef = getHeroById(pl.heroId);
      const bx = pl.x + nx * 0.55;
      const by = pl.y + 0.95;
      const bz = pl.z + nz * 0.55;
      spawnProjectile(bx, by, bz, nx, 0, nz, false, hDef.accent);
      spawnBurst(bx, by, bz, hDef.accent, 6, 2.8);
      propsRef.current.onSfx('shoot');
      if (pl === players[0]) {
        propsRef.current.onLocalShoot({
          heroId: pl.heroId,
          x: bx,
          y: by,
          z: bz,
          dx: nx,
          dy: 0,
          dz: nz,
        });
      }
    };

    const activateHeroAbility = (pl: PlayerState) => {
      if (pl.dead || pl.abilityCooldown > 0 || wipeActive || levelFinished) return;
      const hDef = getHeroById(pl.heroId);
      pl.abilityCooldown = pl.abilityMaxCooldown;
      pl.actionTimer = 0.35;
      propsRef.current.onSfx('ability');

      if (pl.heroId === 'lyra') {
        pl.invulnTimer = Math.max(pl.invulnTimer, 2.5);
        spawnBurst(pl.x, pl.y + 0.85, pl.z, '#4bf2ff', 22, 5.2);
        setBanner('Lantern Pulse — Frost Shield active!', 1.8);
        for (const s of runtimeSwitches) {
          if (!s.active && Math.hypot(pl.x - s.def.x, pl.z - s.def.z) <= 3.6) {
            s.active = true;
            const m = s.gemMesh.material as THREE.MeshStandardMaterial;
            m.color.set('#34d399');
            m.emissive.set('#10b981');
            spawnBurst(s.def.x, s.def.y + 0.9, s.def.z, '#34d399', 14, 3.8);
            propsRef.current.onSfx('switch');
            propsRef.current.onLocalWorldEvent('switch', s.def.id);
          }
        }
      } else if (pl.heroId === 'kael') {
        const fx = Math.sin(pl.yaw);
        const fz = Math.cos(pl.yaw);
        pl.vx = fx * 14.5;
        pl.vz = fz * 14.5;
        pl.invulnTimer = Math.max(pl.invulnTimer, 0.7);
        spawnBurst(pl.x, pl.y + 0.55, pl.z, '#67e8f9', 18, 4.5);
        setBanner('Frost Dash!', 1.2);
      } else if (pl.heroId === 'vex') {
        const baseAngle = pl.yaw;
        for (const offset of [-0.31, 0, 0.31]) {
          const ang = baseAngle + offset;
          const nx = Math.sin(ang);
          const nz = Math.cos(ang);
          const bx = pl.x + nx * 0.58;
          const by = pl.y + 0.95;
          const bz = pl.z + nz * 0.58;
          spawnProjectile(bx, by, bz, nx, 0, nz, false, hDef.accent);
          if (pl === players[0]) {
            propsRef.current.onLocalShoot({
              heroId: pl.heroId,
              x: bx,
              y: by,
              z: bz,
              dx: nx,
              dy: 0,
              dz: nz,
            });
          }
        }
        pl.shootTimer = 0.28;
        spawnBurst(pl.x, pl.y + 0.95, pl.z, '#38f6ff', 14, 3.8);
        setBanner('Rune Volley!', 1.4);
      } else {
        screenShake = Math.max(screenShake, 0.42);
        spawnBurst(pl.x, pl.y + 0.35, pl.z, '#fbbf24', 26, 6.2);
        setBanner('Seismic Slam!', 1.5);
        for (const t of runtimeTargets) {
          if (!t.destroyed && Math.hypot(pl.x - t.x, pl.z - t.z) <= 4.5) {
            t.destroyed = true;
            t.group.visible = false;
            spawnBurst(t.x, t.y, t.z, '#f472b6', 14, 4.5);
            propsRef.current.onSfx('targetHit');
            propsRef.current.onLocalWorldEvent('target', t.def.id);
          }
        }
        for (const tur of runtimeTurrets) {
          if (!tur.destroyed && Math.hypot(pl.x - tur.def.x, pl.z - tur.def.z) <= 4.5) {
            tur.destroyed = true;
            tur.group.visible = false;
            spawnBurst(tur.def.x, tur.def.y + 0.6, tur.def.z, '#fb923c', 16, 4.8);
            propsRef.current.onSfx('targetHit');
            propsRef.current.onLocalWorldEvent('turret', tur.def.id);
          }
        }
        if (bossDef && bossRig && !bossDefeated && bossState === 'vulnerable') {
          const bp = bossRig.group.position;
          if (Math.hypot(pl.x - bp.x, pl.z - bp.z) <= 4.8) {
            bossHp -= 1;
            propsRef.current.onSfx('guardianHit');
            propsRef.current.onLocalWorldEvent('bossHit', bossDef.id, 1);
            if (bossHp <= 0) {
              bossDefeated = true;
              bossState = 'defeat';
              bossShieldUp = false;
              propsRef.current.onSfx('guardianDefeat');
              setBanner(`${bossDef.name} defeated! Enter the glowing gate!`);
            }
          }
        }
      }
      emitHud(true);
    };

    // Bridge for real-time WebSocket multiplayer events
    bridgeRef.current = {
      pushRemoteShot: (evt) => {
        const hDef = getHeroById(evt.heroId);
        spawnProjectile(evt.x, evt.y, evt.z, evt.dx, evt.dy, evt.dz, false, hDef.accent);
        propsRef.current.onSfx('shoot');
      },
      pushWorldEvent: (evt) => {
        applyRemoteWorldEvent(evt);
      },
      triggerExternalDeath: (victimName, cause, deathKind) => {
        const k = (
          deathKind === 'death-blast' || deathKind === 'death-fall' ? deathKind : 'death-crush'
        ) as 'death-crush' | 'death-blast' | 'death-fall';
        triggerTeamWipe(players[0] ?? null, victimName, cause, k, true);
      },
      prepareRespawnKeepProgress: () => {
        pendingKeepProgress = true;
      },
      triggerShowcaseReaction: () => {
        const expr = showcaseRig?.triggerReaction?.() ?? null;
        if (expr) propsRef.current.onShowcaseReaction?.(expr);
        return expr;
      },
      clearLevelProgress: () => {
        savedProgress = null;
        pendingKeepProgress = false;
      },
      updateRemotePlayer: (id, name, state) => {
        let peer = remotePeers.get(id);
        if (!peer || peer.heroId !== state.heroId) {
          if (peer) {
            peer.rig.dispose();
            remoteGroup.remove(peer.rig.group);
          }
          const rig = createHeroModel(state.heroId);
          rig.group.scale.setScalar(0.82);
          rig.group.position.set(state.x, state.y, state.z);
          const vRing = makeVoiceRing();
          rig.group.add(vRing);
          remoteGroup.add(rig.group);
          peer = {
            id,
            name,
            heroId: state.heroId,
            rig,
            voiceRing: vRing,
            targetX: state.x,
            targetY: state.y,
            targetZ: state.z,
            targetYaw: state.yaw,
            anim: (state.anim as CharacterAnimState) || 'idle',
            speaking: Boolean(state.speaking),
            speed: Math.hypot(state.vx, state.vz),
          };
          remotePeers.set(id, peer);
        }
        peer.targetX = state.x;
        peer.targetY = state.y;
        peer.targetZ = state.z;
        peer.targetYaw = state.yaw;
        peer.anim = (state.anim as CharacterAnimState) || 'idle';
        peer.speaking = Boolean(state.speaking);
        peer.speed = Math.hypot(state.vx, state.vz);
      },
      removeRemotePlayer: (id) => {
        const peer = remotePeers.get(id);
        if (peer) {
          peer.rig.dispose();
          remoteGroup.remove(peer.rig.group);
          remotePeers.delete(id);
        }
      },
      clearRemotePlayers: clearRemotePeers,
      setVirtualInput: (x, y, sprint = false) => {
        virtualMoveX = Math.max(-1, Math.min(1, x));
        virtualMoveY = Math.max(-1, Math.min(1, y));
        virtualSprint = Boolean(sprint);
      },
      triggerVirtualAction: (action) => {
        if (action === 'jump') virtualJumpQueued = true;
        else if (action === 'interact') virtualInteractQueued = true;
        else if (action === 'shoot') virtualShootQueued = true;
        else if (action === 'ability') virtualAbilityQueued = true;
      },
    };

    const syncModeScene = () => {
      const p = propsRef.current;
      menuGroup.visible = p.mode === 'menu';
      showcaseGroup.visible = p.mode === 'showcase';
      playGroup.visible = p.mode === 'play';

      if (p.mode === 'menu') {
        if (menuHeroId !== p.selectedHero) {
          menuGroup.remove(menuHero.group);
          menuHero.dispose();
          menuHeroId = p.selectedHero;
          menuHero = createHeroModel(menuHeroId);
          menuHero.group.position.set(1.25, 0.62, 3.05);
          menuHero.group.rotation.y = Math.PI * 0.25;
          menuHero.group.scale.setScalar(0.82);
          menuGroup.add(menuHero.group);
        }
        scene.background = new THREE.Color('#050b19');
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.set('#070f24');
          scene.fog.density = 0.015;
        }
        paintSky('#050b19', '#0b1936');
        aurora.setStyle('#2df5d6', '#4ea1ff', '#b97aff', 0.92);
        controls.minDistance = 4.2;
        controls.maxPolarAngle = Math.PI * 0.445;
        controls.minPolarAngle = Math.PI * 0.14;
        camera.position.set(14.0, 11.0, 14.0);
        controls.target.set(-0.2, 1.8, -0.2);
        controls.enableRotate = true;
        controls.autoRotate = !isSoftwareGl;
        controls.autoRotateSpeed = 0.25;
        controls.update();
      } else if (p.mode === 'showcase') {
        if (showcaseRig) {
          showcaseGroup.remove(showcaseRig.group);
          showcaseRig.dispose();
          showcaseRig = null;
        }
        scene.background = new THREE.Color('#060f24');
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.set('#07122a');
          scene.fog.density = 0.012;
        }
        paintSky('#08142e', '#17305c');
        aurora.setStyle('#2df5d6', '#4ea1ff', '#c084fc', 0.72);
        const isGuardian = p.showcase.kind === 'guardian';
        showcaseRig = isGuardian
          ? createGuardianModel(p.showcase.id as GuardianId)
          : createHeroModel(p.showcase.id as HeroId);
        showcaseRig.setShieldVisible?.(false);
        showcaseRig.group.position.set(0, 0.12, 0);
        showcaseRig.group.rotation.y = 0;
        showcaseRig.group.scale.setScalar(isGuardian ? 0.95 : 1.35);
        showcaseGroup.add(showcaseRig.group);

        controls.minDistance = 2.4;
        controls.maxPolarAngle = Math.PI * 0.54;
        controls.minPolarAngle = Math.PI * 0.12;
        controls.enableRotate = true;
        controls.autoRotate = false;
        frameShowcaseCamera(isGuardian);
      } else if (p.mode === 'play' && p.activeLevel) {
        controls.minDistance = 4.2;
        controls.maxPolarAngle = Math.PI * 0.445;
        controls.minPolarAngle = Math.PI * 0.14;
        controls.autoRotate = false;
        controls.enableRotate = true;
        const keep = pendingKeepProgress && savedProgress?.levelId === p.activeLevel.id;
        pendingKeepProgress = false;
        buildLevel(p.activeLevel, keep);
      }
    };

    rebuildSignalRef.current = syncModeScene;
    syncModeScene();

    // Keyboard & Pointer shooting inputs
    const keys = new Set<string>();
    const justPressed = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        if (propsRef.current.mode === 'play') e.preventDefault();
      }
      if (!keys.has(e.code)) justPressed.add(e.code);
      keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };
    let touchDownPos: { x: number; y: number; t: number; id: number } | null = null;
    const fireBoltAtClient = (clientX: number, clientY: number) => {
      if (propsRef.current.mode !== 'play' || propsRef.current.paused || wipeActive) return;
      const p0 = players[0];
      if (!p0) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      aimPlane.constant = -(p0.y + 0.9);
      raycaster.setFromCamera(pointerNdc, camera);
      if (raycaster.ray.intersectPlane(aimPlane, aimPoint)) {
        firePlayerBolt(p0, aimPoint.x - p0.x, aimPoint.z - p0.z);
      }
    };
    let showcaseDownPos: { x: number; y: number; t: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (propsRef.current.mode === 'showcase') {
        showcaseDownPos = { x: e.clientX, y: e.clientY, t: performance.now() };
        return;
      }
      if (propsRef.current.mode !== 'play' || propsRef.current.paused || wipeActive) {
        return;
      }
      if (e.pointerType === 'touch') {
        touchDownPos = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
        return;
      }
      if (e.button !== 0) return;
      fireBoltAtClient(e.clientX, e.clientY);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (propsRef.current.mode === 'showcase' && showcaseDownPos) {
        const dist = Math.hypot(e.clientX - showcaseDownPos.x, e.clientY - showcaseDownPos.y);
        const elapsedMs = performance.now() - showcaseDownPos.t;
        showcaseDownPos = null;
        const maxDist = e.pointerType === 'touch' ? 22 : 14;
        const maxElapsed = e.pointerType === 'touch' ? 500 : 400;
        if (dist < maxDist && elapsedMs < maxElapsed) {
          const expr = showcaseRig?.triggerReaction?.();
          if (expr) propsRef.current.onShowcaseReaction?.(expr);
        }
        return;
      }
      if (e.pointerType !== 'touch' || !touchDownPos || touchDownPos.id !== e.pointerId) return;
      const dist = Math.hypot(e.clientX - touchDownPos.x, e.clientY - touchDownPos.y);
      const elapsedMs = performance.now() - touchDownPos.t;
      touchDownPos = null;
      // Only shoot on a quick tap; dragging orbits the camera cleanly without accidental shots
      if (dist < 12 && elapsedMs < 260) {
        fireBoltAtClient(e.clientX, e.clientY);
      }
    };
    const onPointerCancel = () => {
      touchDownPos = null;
      showcaseDownPos = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      camera.aspect = Math.max(1, entry.contentRect.width) / Math.max(1, entry.contentRect.height);
      camera.updateProjectionMatrix();
      renderer.setSize(entry.contentRect.width, entry.contentRect.height);
      if (propsRef.current.mode === 'showcase') {
        frameShowcaseCamera(propsRef.current.showcase.kind === 'guardian');
      }
    });
    resizeObserver.observe(container);

    let disposed = false;
    let frameId = 0;
    const clock = new THREE.Clock();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const stepGameplay = (dt: number, elapsed: number) => {
      const lvl = propsRef.current.activeLevel;
      if (!lvl || propsRef.current.paused || levelFinished) return;

      if (screenShake > 0) {
        screenShake = Math.max(0, screenShake - dt * 1.4);
      }

      if (bannerTimer > 0) {
        bannerTimer -= dt;
        if (bannerTimer <= 0) bannerText = null;
      }

      // If someone died, hold dramatic death sequence then FULL RESTART FROM START FOR EVERYONE!
      if (wipeActive) {
        wipeTimer -= dt;
        players.forEach((pl) => {
          pl.rig.update(elapsed, pl.dead ? pl.deathAnim : 'idle', 1);
        });
        // Update shatter particles
        for (let i = burstParticles.length - 1; i >= 0; i--) {
          const bp = burstParticles[i];
          bp.life -= dt;
          bp.vy -= 14 * dt;
          bp.mesh.position.x += bp.vx * dt;
          bp.mesh.position.y += bp.vy * dt;
          bp.mesh.position.z += bp.vz * dt;
          bp.mesh.rotation.x += 6 * dt;
          (bp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, bp.life / bp.maxLife);
          if (bp.life <= 0) {
            playGroup.remove(bp.mesh);
            (bp.mesh.material as THREE.Material).dispose();
            burstParticles.splice(i, 1);
          }
        }
        if (wipeTimer <= 0) {
          buildLevel(lvl, true);
        }
        emitHud(false, null);
        return;
      }

      levelElapsedSec += dt;

      // 1. Platforms
      for (const rp of runtimePlatforms) {
        const d = rp.def;
        if (d.surface === 'moving') {
          const offset =
            Math.sin(elapsed * (d.moveSpeed ?? 1.2) + (d.phase ?? 0)) *
            (d.moveRange ?? 1.2);
          rp.curX = d.x + (d.moveAxis === 'x' ? offset : 0);
          rp.curY = d.y + (d.moveAxis === 'y' ? offset : 0);
          rp.curZ = d.z + (d.moveAxis === 'z' ? offset : 0);
          rp.mesh.position.set(rp.curX, rp.curY, rp.curZ);
        } else if (d.surface === 'disappearing') {
          const wave = Math.sin(elapsed * 1.15 + (d.phase ?? 0));
          const solid = wave > -0.25;
          rp.mesh.visible = wave > -0.55;
          (rp.mesh.material as THREE.MeshStandardMaterial).opacity = solid ? 0.96 : 0.25;
        } else if (d.surface === 'cracking') {
          if (rp.droppedTimer > 0) {
            rp.droppedTimer -= dt;
            rp.mesh.visible = false;
            if (rp.droppedTimer <= 0) {
              rp.mesh.visible = true;
              rp.mesh.position.set(d.x, d.y, d.z);
            }
          } else if (rp.crackTimer > 0) {
            rp.crackTimer -= dt;
            rp.mesh.position.x = d.x + Math.sin(elapsed * 42) * 0.05;
            if (rp.crackTimer <= 0) {
              rp.droppedTimer = 2.6;
            }
          }
        }
      }

      // 2. Crushing Walls (erratic sudden speed surges + slam shake + SQUISH KILL!)
      for (const cw of runtimeWalls) {
        const d = cw.def;
        const baseWave = Math.sin(elapsed * d.speed + d.phase);
        const unexpectedSurge = d.erratic ? Math.sin(elapsed * (d.speed * 2.65) + d.phase * 1.7) * 0.42 : 0;
        const raw = THREE.MathUtils.clamp(baseWave + unexpectedSurge, -1, 1);
        const gapFrac = 0.5 + raw * 0.5; // 0 = slammed shut, 1 = wide open
        cw.prevGap = cw.curGap;
        cw.curGap = 0.04 + Math.pow(gapFrac, 1.35) * d.maxGap;

        if (d.axis === 'x') {
          cw.wallA.position.set(d.cx - cw.curGap - d.wallThickness * 0.5, d.cy, d.cz);
          cw.wallB.position.set(d.cx + cw.curGap + d.wallThickness * 0.5, d.cy, d.cz);
        } else {
          cw.wallA.position.set(d.cx, d.cy, d.cz - cw.curGap - d.wallThickness * 0.5);
          cw.wallB.position.set(d.cx, d.cy, d.cz + cw.curGap + d.wallThickness * 0.5);
        }

        const dangerMat = cw.dangerLine.material as THREE.MeshBasicMaterial;
        dangerMat.opacity = cw.curGap < 0.85 ? 0.65 : 0.22;

        if (cw.slammedCooldown > 0) cw.slammedCooldown -= dt;
        if (cw.curGap < 0.14 && cw.prevGap >= 0.14 && cw.slammedCooldown <= 0) {
          cw.slammedCooldown = 0.45;
          screenShake = Math.max(screenShake, 0.22);
          propsRef.current.onSfx('wallSlam');
          spawnBurst(d.cx, d.cy - 0.35, d.cz, '#cbd5e1', 8, 3.2);
        }

        // Check SQUISH DEATH on players caught between closing walls or struck by a slamming wall face!
        const wallClosing = cw.curGap < cw.prevGap;
        for (const pl of players) {
          if (pl.invulnTimer > 0 || pl.dead) continue;
          const relAlong = d.axis === 'x' ? Math.abs(pl.x - d.cx) : Math.abs(pl.z - d.cz);
          const relAcross = d.axis === 'x' ? Math.abs(pl.z - d.cz) : Math.abs(pl.x - d.cx);
          const relY = Math.abs(pl.y + 0.55 - d.cy);
          if (relAcross < d.wallWidth * 0.5 + 0.2 && relY < d.wallHeight * 0.62) {
            const pinched = relAlong < cw.curGap + 0.32 && cw.curGap < 0.65;
            const slammedByWall =
              wallClosing &&
              relAlong >= cw.curGap - 0.12 &&
              relAlong <= cw.curGap + d.wallThickness + 0.24;
            if (pinched || slammedByWall) {
              triggerTeamWipe(pl, pl.name, 'SQUISHED BETWEEN MOVING WALLS', 'death-crush');
              return;
            }
          }
        }
      }

      // 3. Shootable Crystal Targets
      for (const tg of runtimeTargets) {
        if (tg.destroyed) continue;
        const speed = tg.def.bobSpeed ?? 2.0;
        const r = tg.def.moveRadius ?? 0;
        tg.x = tg.def.x + Math.cos(elapsed * speed * 0.65) * r;
        tg.y = tg.def.y + Math.sin(elapsed * speed) * 0.22;
        tg.z = tg.def.z + Math.sin(elapsed * speed * 0.65) * r;
        tg.group.position.set(tg.x, tg.y, tg.z);
        tg.orb.rotation.y = elapsed * 2.6;
        tg.ring.rotation.y = -elapsed * 1.9;
        tg.ring.rotation.x = Math.sin(elapsed * 1.5) * 0.5;
      }

      // Helper: Safe Start Sanctuary check (zero traps / turret fire inside!)
      const sz = lvl.safeZone;
      const inSafe = (x: number, z: number) =>
        !!sz && Math.hypot(x - sz.x, z - sz.z) <= sz.radius + 0.15;

      // 4. Frost Sentinel Turrets (track nearest NON-SAFE player, red laser warning, shoot!)
      for (const tur of runtimeTurrets) {
        if (tur.destroyed) continue;
        let target: PlayerState | null = null;
        let bestDist = Infinity;
        for (const pl of players) {
          if (pl.dead || inSafe(pl.x, pl.z)) continue;
          const dist = Math.hypot(pl.x - tur.def.x, pl.z - tur.def.z);
          if (dist < bestDist) {
            bestDist = dist;
            target = pl;
          }
        }
        if (!target || bestDist > 16.5) {
          tur.laser.visible = false;
          tur.warned = false;
          tur.fireTimer = Math.max(tur.fireTimer, 1.1);
          continue;
        }
        const dx = target.x - tur.def.x;
        const dz = target.z - tur.def.z;
        tur.head.rotation.y = Math.atan2(dx, dz);

        tur.fireTimer -= dt;
        if (tur.fireTimer < 0.72 && tur.fireTimer > 0) {
          tur.laser.visible = true;
          if (!tur.warned) {
            tur.warned = true;
            propsRef.current.onSfx('turretWarn');
          }
        } else if (tur.fireTimer <= 0) {
          tur.laser.visible = false;
          tur.warned = false;
          tur.fireTimer = tur.def.fireInterval * (0.85 + Math.random() * 0.3);
          const dy = THREE.MathUtils.clamp((target.y + 0.72) - (tur.def.y + 0.75), -4.5, 4.5);
          const len = Math.hypot(dx, dy, dz) || 1;
          spawnProjectile(
            tur.def.x + (dx / len) * 0.65,
            tur.def.y + 0.75,
            tur.def.z + (dz / len) * 0.65,
            dx / len,
            dy / len,
            dz / len,
            true,
            '#ff2e63'
          );
        } else {
          tur.laser.visible = false;
        }
      }

      // 5. Hidden Ambush Spike Plates
      for (const sp of runtimeSpikes) {
        const d = sp.def;
        if (sp.cooldown > 0) sp.cooldown -= dt;

        if (sp.extendedTimer > 0) {
          sp.extendedTimer -= dt;
          sp.spikes.position.y = THREE.MathUtils.lerp(sp.spikes.position.y, 0.52, 18 * dt);
          sp.warnMat.opacity = 0.85;
          for (const pl of players) {
            if (
              pl.invulnTimer <= 0 &&
              !pl.dead &&
              !inSafe(pl.x, pl.z) &&
              Math.hypot(pl.x - d.x, pl.z - d.z) < d.radius * 0.98 &&
              Math.abs(pl.y - d.y) < 1.25
            ) {
              triggerTeamWipe(pl, pl.name, 'IMPALED BY AMBUSH SPIKES', 'death-crush');
              return;
            }
          }
        } else if (sp.armedTimer > 0) {
          sp.armedTimer -= dt;
          sp.warnMat.opacity = 0.65;
          sp.spikes.position.y = THREE.MathUtils.lerp(sp.spikes.position.y, -0.05, 10 * dt);
          if (sp.armedTimer <= 0) {
            sp.extendedTimer = 0.95;
            sp.cooldown = 1.9;
            screenShake = Math.max(screenShake, 0.14);
            propsRef.current.onSfx('guardianWarn');
          }
        } else {
          sp.spikes.position.y = THREE.MathUtils.lerp(sp.spikes.position.y, -0.45, 8 * dt);
          sp.warnMat.opacity = 0.12;
          if (sp.cooldown <= 0) {
            if (d.triggerMode === 'proximity') {
              for (const pl of players) {
                if (
                  !inSafe(pl.x, pl.z) &&
                  Math.hypot(pl.x - d.x, pl.z - d.z) < d.radius * 1.15 &&
                  Math.abs(pl.y - d.y) < 1.0
                ) {
                  sp.armedTimer = 0.36;
                  break;
                }
              }
            } else {
              const wave = Math.sin(elapsed * 2.1 + d.phase) * Math.sin(elapsed * 0.9 + d.phase);
              if (wave > 0.72) {
                sp.armedTimer = 0.38;
              }
            }
          }
        }
      }

      // 6. Projectiles (Player Frost Bolts & Enemy Turret Bolts)
      for (let i = projectiles.length - 1; i >= 0; i--) {
        const pr = projectiles[i];
        pr.life -= dt;
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.z += pr.vz * dt;
        pr.mesh.position.set(pr.x, pr.y, pr.z);

        let remove = pr.life <= 0;

        if (!remove && pr.fromEnemy) {
          for (const pl of players) {
            if (
              pl.invulnTimer <= 0 &&
              !pl.dead &&
              !inSafe(pl.x, pl.z) &&
              Math.hypot(pr.x - pl.x, pr.z - pl.z) < 0.68 &&
              Math.abs(pr.y - (pl.y + 0.75)) < 1.15
            ) {
              remove = true;
              triggerTeamWipe(pl, pl.name, 'OBLITERATED BY TURRET FIRE', 'death-blast');
              return;
            }
          }
        } else if (!remove && !pr.fromEnemy) {
          // Hit Shootable Crystal Targets!
          for (const tg of runtimeTargets) {
            if (tg.destroyed) continue;
            if (Math.hypot(pr.x - tg.x, pr.z - tg.z) < 0.78 && Math.abs(pr.y - tg.y) < 0.95) {
              tg.destroyed = true;
              tg.group.visible = false;
              remove = true;
              spawnBurst(tg.x, tg.y, tg.z, '#f472b6', 18, 5.4);
              propsRef.current.onSfx('targetHit');
              setBanner(`Crystal target shattered! (${runtimeTargets.filter((t) => t.destroyed).length}/${runtimeTargets.length})`);
              propsRef.current.onLocalWorldEvent('target', tg.def.id);
              break;
            }
          }
          // Hit Turrets!
          if (!remove) {
            for (const tur of runtimeTurrets) {
              if (tur.destroyed) continue;
              if (Math.hypot(pr.x - tur.def.x, pr.z - tur.def.z) < 0.75) {
                remove = true;
                tur.hp -= 1;
                spawnBurst(tur.def.x, tur.def.y + 0.7, tur.def.z, '#fb7185', 12, 4.4);
                if (tur.hp <= 0) {
                  tur.destroyed = true;
                  tur.laser.visible = false;
                  tur.group.scale.setScalar(0.4);
                  propsRef.current.onSfx('guardianHit');
                  setBanner('Frost Turret destroyed!');
                  propsRef.current.onLocalWorldEvent('turret', tur.def.id);
                } else {
                  propsRef.current.onSfx('targetHit');
                }
                break;
              }
            }
          }
          // Hit Vulnerable Guardian!
          if (!remove && bossDef && bossRig && !bossDefeated && bossState === 'vulnerable') {
            if (Math.hypot(pr.x - bossRig.group.position.x, pr.z - bossRig.group.position.z) < 1.35) {
              remove = true;
              bossHp -= 1;
              screenShake = Math.max(screenShake, 0.28);
              spawnBurst(bossRig.group.position.x, 1.8, bossRig.group.position.z, '#38bdf8', 20, 6);
              propsRef.current.onSfx('guardianHit');
              propsRef.current.onLocalWorldEvent('bossHit', bossDef.id, 1);
              if (bossHp <= 0) {
                bossDefeated = true;
                bossState = 'defeat';
                bossShieldUp = false;
                propsRef.current.onSfx('guardianDefeat');
                setBanner(`${bossDef.name} defeated! Enter the exit gate!`);
              } else {
                bossState = 'patrol';
                bossShieldUp = true;
                bossTimer = bossDef.attackInterval;
                nextSwitchOrder = 1;
                for (const s of runtimeSwitches) {
                  s.active = false;
                  const m = s.gemMesh.material as THREE.MeshStandardMaterial;
                  m.color.set('#f59e0b');
                  m.emissive.set('#d97706');
                }
                setBanner(`Direct hit on ${bossDef.name}! (${bossHp} left) Reactivate pillars!`);
              }
            }
          }
        }

        if (remove) {
          playGroup.remove(pr.mesh);
          (pr.mesh.material as THREE.Material).dispose();
          projectiles.splice(i, 1);
        }
      }

      // 6b. Team Cooperation Pressure Plates & Energy Bridges
      // Automatically checks local players, online remote peers, AND pushed helper blocks!
      if (safeZoneRing) {
        (safeZoneRing.material as THREE.MeshBasicMaterial).opacity =
          0.55 + Math.sin(elapsed * 2.2) * 0.18;
      }
      let nextBridgeOpen = false;
      let nextDoorOpen = false;
      for (const tp of runtimeTeamPlates) {
        const d = tp.def;
        let isHeld = false;
        const holdR = d.radius + 0.35;
        for (const pl of players) {
          if (!pl.dead && Math.hypot(pl.x - d.x, pl.z - d.z) < holdR && Math.abs(pl.y - d.y) < 1.1) {
            isHeld = true;
            break;
          }
        }
        if (!isHeld) {
          remotePeers.forEach((peer) => {
            if (Math.hypot(peer.targetX - d.x, peer.targetZ - d.z) < holdR) {
              isHeld = true;
            }
          });
        }
        if (!isHeld) {
          for (const b of runtimeBlocks) {
            if (Math.hypot(b.x - d.x, b.z - d.z) < holdR) {
              isHeld = true;
              break;
            }
          }
        }
        if (isHeld !== tp.held) {
          tp.held = isHeld;
          propsRef.current.onSfx('switch');
          if (isHeld) {
            setBanner(
              tp.def.role === 'bridge'
                ? 'Team Bridge extended! Cross to the Door Wing!'
                : 'Door Button held! Teammate can exit now!'
            );
          }
        }
        const activeHex = '#34d399';
        const idleHex = d.role === 'door' ? '#f59e0b' : '#38bdf8';
        tp.padMat.color.set(tp.held ? activeHex : idleHex);
        tp.padMat.emissive.set(tp.held ? activeHex : idleHex);
        tp.pad.position.y = tp.held ? 0.03 : 0.09;
        tp.ringMat.color.set(tp.held ? activeHex : idleHex);
        tp.ringMat.opacity = tp.held ? 0.96 : 0.65 + Math.sin(elapsed * 3.0) * 0.18;
        tp.tetherMat.color.set(tp.held ? activeHex : idleHex);
        tp.tetherMat.opacity = tp.held ? 0.95 : 0.4;

        if (d.role === 'bridge' && tp.held) nextBridgeOpen = true;
        if (d.role === 'door' && tp.held) nextDoorOpen = true;
      }
      teamBridgeOpen = nextBridgeOpen;
      exitDoorOpen = nextDoorOpen;

      // Count distinct active actors holding plates for Dual-Plate Timed Bridge Sync (multiplayer teamwork)
      const activePlateActors = new Set<string>();
      for (const tp of runtimeTeamPlates) {
        if (!tp.held) continue;
        const d = tp.def;
        const holdR = d.radius + 0.35;
        players.forEach((pl, i) => {
          if (!pl.dead && Math.hypot(pl.x - d.x, pl.z - d.z) < holdR && Math.abs(pl.y - d.y) < 1.1) {
            activePlateActors.add(`local-${i}`);
          }
        });
        remotePeers.forEach((peer, peerId) => {
          if (Math.hypot(peer.targetX - d.x, peer.targetZ - d.z) < holdR) {
            activePlateActors.add(peerId);
          }
        });
      }
      const dualPlateSynced =
        propsRef.current.inRoom &&
        runtimeTeamPlates.filter((p) => p.held).length >= 2 &&
        activePlateActors.size >= 2;

      let anyBridgeOpen = false;
      for (const tb of runtimeTeamBridges) {
        const controller = runtimeTeamPlates.find((p) => p.def.id === tb.def.controllerPlateId);
        const controllerHeld = controller ? controller.held : false;

        if (dualPlateSynced) {
          if (!tb.synced || tb.holdTimer < 6.0) {
            tb.synced = true;
            tb.holdDuration = 10.0;
            tb.holdTimer = 10.0;
            spawnBurst(tb.def.x, tb.def.y + 0.4, tb.def.z, '#34d399', 16, 4.5);
            propsRef.current.onSfx('worldUnlock');
            propsRef.current.onLocalWorldEvent('coopBridge', tb.def.id, 10.0);
          } else {
            tb.holdTimer = Math.max(tb.holdTimer, 10.0);
          }
        } else if (controllerHeld) {
          const minHold = propsRef.current.inRoom ? 4.5 : 4.5;
          if (!tb.synced) {
            tb.holdDuration = Math.max(tb.holdDuration, minHold);
          }
          tb.holdTimer = Math.max(tb.holdTimer, minHold);
        } else if (tb.holdTimer > 0) {
          tb.holdTimer = Math.max(0, tb.holdTimer - dt);
          if (tb.holdTimer === 0) {
            tb.synced = false;
            tb.holdDuration = 4.5;
          }
        }

        tb.open = controllerHeld || tb.holdTimer > 0;
        if (tb.open) anyBridgeOpen = true;

        const timeFrac =
          tb.holdDuration > 0 ? THREE.MathUtils.clamp(tb.holdTimer / tb.holdDuration, 0, 1) : 0;
        const expiringSoon = !controllerHeld && tb.holdTimer > 0 && tb.holdTimer < 2.2;
        const pulse = expiringSoon ? (Math.sin(elapsed * 18) > 0 ? 0.92 : 0.35) : 0.88;
        tb.mat.opacity = THREE.MathUtils.damp(tb.mat.opacity, tb.open ? pulse : 0.14, 10, dt);
        tb.mat.emissive.set(tb.synced ? '#10b981' : expiringSoon ? '#f43f5e' : '#0891b2');
        tb.mat.emissiveIntensity = tb.open ? (tb.synced ? 1.05 : 0.82) : 0.22;
        tb.borderMat.color.set(tb.synced ? '#34d399' : expiringSoon ? '#fb7185' : tb.open ? '#34d399' : '#fbbf24');
        tb.borderMat.opacity = tb.open ? 0.28 : 0.55;

        // Physical glowing countdown bar (zero text required!)
        const showBar = tb.open && !controllerHeld && tb.holdTimer > 0;
        tb.timerBarMat.opacity = showBar ? 0.92 : tb.synced && tb.open ? 0.65 : 0.0;
        tb.timerBarMat.color.set(expiringSoon ? '#fb7185' : tb.synced ? '#34d399' : '#38bdf8');
        if (tb.def.w >= tb.def.d) {
          tb.timerBar.scale.set(Math.max(0.02, timeFrac), 1, 1);
        } else {
          tb.timerBar.scale.set(1, 1, Math.max(0.02, timeFrac));
        }
      }
      teamBridgeOpen = nextBridgeOpen || anyBridgeOpen;

      // 6b2. Multiplayer Twin Co-op Exit Seal (requires 2 DISTINCT players holding both pads simultaneously; zero text hints)
      if (coopSeal && !coopSeal.unlocked) {
        if (coopSeal.flashTimer > 0) coopSeal.flashTimer = Math.max(0, coopSeal.flashTimer - dt);
        const actors: Array<{ id: string; x: number; y: number; z: number }> = [];
        for (let i = 0; i < players.length; i++) {
          const pl = players[i];
          if (!pl.dead) actors.push({ id: `local-${i}`, x: pl.x, y: pl.y, z: pl.z });
        }
        remotePeers.forEach((peer, peerId) => {
          if (!peer.anim.startsWith('death-')) {
            actors.push({ id: peerId, x: peer.targetX, y: peer.targetY, z: peer.targetZ });
          }
        });

        const idsOnA = new Set<string>();
        const idsOnB = new Set<string>();
        const padA = coopSeal.pads[0];
        const padB = coopSeal.pads[1];
        for (const a of actors) {
          if (Math.hypot(a.x - padA.x, a.z - padA.z) <= padA.radius + 0.34 && Math.abs(a.y - padA.y) < 1.35) {
            idsOnA.add(a.id);
          }
          if (Math.hypot(a.x - padB.x, a.z - padB.z) <= padB.radius + 0.34 && Math.abs(a.y - padB.y) < 1.35) {
            idsOnB.add(a.id);
          }
        }
        const heldA = idsOnA.size > 0;
        const heldB = idsOnB.size > 0;

        let distinctPair = false;
        if (heldA && heldB) {
          for (const aId of idsOnA) {
            for (const bId of idsOnB) {
              if (aId !== bId) {
                distinctPair = true;
                break;
              }
            }
            if (distinctPair) break;
          }
        }

        const states: boolean[] = [heldA, heldB];
        for (let i = 0; i < 2; i++) {
          const p = coopSeal.pads[i];
          const otherHeld = states[1 - i];
          const isHeld = states[i];
          if (isHeld !== p.held) {
            p.held = isHeld;
            propsRef.current.onSfx('switch');
            if (isHeld) spawnBurst(p.x, p.y + 0.35, p.z, '#34d399', 10, 3.2);
          }
          const hex = isHeld ? '#34d399' : p.idleHex;
          p.padMat.color.set(hex);
          p.padMat.emissive.set(hex);
          p.padMat.emissiveIntensity = isHeld ? 1.55 : 0.72 + Math.sin(elapsed * 3.2 + i) * 0.25;
          p.pad.position.y = isHeld ? 0.035 : 0.1;

          const invitePulse = !isHeld && (otherHeld || coopSeal.flashTimer > 0 || exitUnlocked);
          p.ringMat.color.set(hex);
          p.ringMat.opacity = isHeld ? 0.96 : invitePulse ? 0.88 : 0.52 + Math.sin(elapsed * 2.8 + i) * 0.18;
          const rScale = isHeld ? 1.04 : invitePulse ? 1.06 + Math.sin(elapsed * 7.5) * 0.14 : 1 + Math.sin(elapsed * 2.6 + i) * 0.05;
          p.ring.scale.setScalar(rScale);

          p.cableMat.color.set(hex);
          p.cableMat.emissive.set(hex);
          p.cableMat.emissiveIntensity = isHeld ? 1.65 : invitePulse ? 0.95 + Math.sin(elapsed * 6.5) * 0.3 : 0.4;
          p.cableMat.opacity = isHeld ? 0.98 : invitePulse ? 0.86 : 0.46;

          p.pillarMat.color.set(hex);
          p.pillarMat.opacity = isHeld ? 0.28 + coopSeal.charge * 0.22 : invitePulse ? 0.14 + Math.sin(elapsed * 5.2) * 0.07 : 0.04;

          p.ghost.visible = !isHeld;
          p.ghost.position.y = 0.12 + Math.sin(elapsed * (otherHeld ? 5.2 : 2.5) + i * 1.4) * (otherHeld ? 0.14 : 0.07);
          p.ghostMat.opacity = otherHeld || coopSeal.flashTimer > 0 ? 0.68 + Math.sin(elapsed * 7) * 0.22 : exitUnlocked ? 0.46 : 0.24;

          p.lockMat.color.set(hex);
          p.lockMat.emissive.set(hex);
          p.lockMat.emissiveIntensity = isHeld ? 1.85 : coopSeal.flashTimer > 0 ? 2.1 : 1.05;
          p.lockRing.position.y = 0.72 + (isHeld ? 0.22 : 0);
          p.lockRing.rotation.z =
            coopSeal.flashTimer > 0 && !isHeld
              ? Math.sin(elapsed * 42) * 0.24
              : isHeld
                ? Math.sin(elapsed * 4) * 0.1
                : 0;
        }

        coopSeal.barrier.visible = true;
        coopSeal.barrierMat.opacity =
          coopSeal.flashTimer > 0
            ? 0.68 + Math.sin(elapsed * 30) * 0.15
            : 0.32 + Math.sin(elapsed * 2.8) * 0.09;

        if (distinctPair) {
          coopSeal.charge = Math.min(1, coopSeal.charge + dt / 0.18);
          if (coopSeal.charge >= 1) {
            coopSeal.unlocked = true;
            coopSeal.barrier.visible = false;
            for (const pad of coopSeal.pads) {
              pad.ghost.visible = false;
              pad.lockRing.visible = false;
              pad.padMat.color.set('#34d399');
              pad.padMat.emissive.set('#10b981');
              pad.ringMat.color.set('#34d399');
              pad.cableMat.color.set('#34d399');
              pad.cableMat.emissive.set('#10b981');
              pad.cableMat.emissiveIntensity = 1.65;
              pad.pillarMat.opacity = 0.08;
              spawnBurst(pad.x, pad.y + 0.5, pad.z, '#34d399', 18, 4.8);
            }
            spawnBurst(exitPortalPos[0], exitPortalPos[1] + 0.65, exitPortalPos[2], '#fde047', 28, 6.2);
            screenShake = Math.max(screenShake, 0.22);
            propsRef.current.onSfx('worldUnlock');
            propsRef.current.onLocalWorldEvent('coopUnlock', String(lvl.id), 1);
          }
        } else {
          coopSeal.charge = Math.max(0, coopSeal.charge - dt * 2.2);
        }
      }

      // 6c. Snow Elevators (automatic ride with players on board; cycles smoothly top <-> bottom)
      for (const elev of runtimeElevators) {
        const d = elev.def;
        elev.prevY = elev.curY;
        const someoneOnBoard = players.some(
          (pl) =>
            !pl.dead &&
            Math.abs(pl.x - d.x) <= d.w * 0.5 + 0.18 &&
            Math.abs(pl.z - d.z) <= d.d * 0.5 + 0.18 &&
            Math.abs(pl.y - (elev.curY + 0.2)) < 0.72
        );
        if (elev.holdTimer > 0) {
          elev.holdTimer -= dt;
          elev.moving = false;
          // Depart promptly if a player boards during pause!
          if (someoneOnBoard && elev.holdTimer < 1.1) {
            elev.holdTimer = 0;
          }
        } else {
          elev.moving = true;
          elev.curY += elev.dir * d.speed * dt;
          if (elev.curY >= d.topY) {
            elev.curY = d.topY;
            elev.dir = -1;
            elev.holdTimer = 2.6;
            elev.moving = false;
          } else if (elev.curY <= d.bottomY) {
            elev.curY = d.bottomY;
            elev.dir = 1;
            elev.holdTimer = 2.6;
            elev.moving = false;
          }
        }
        elev.cab.position.y = elev.curY;
        const pulse = elev.moving ? 0.95 : 0.55 + Math.sin(elapsed * 3.2) * 0.22;
        elev.beaconMat.color.set(elev.moving ? '#34d399' : '#38bdf8');
        elev.beaconMat.emissive.set(elev.moving ? '#10b981' : '#0284c7');
        elev.beaconMat.emissiveIntensity = pulse;
        elev.ringMat.opacity = pulse * 0.85;
      }

      // 7. Step Each Active Local Player
      let activePrompt: string | null = null;
      players.forEach((pl, idx) => {
        const hDef = getHeroById(pl.heroId);
        if (pl.invulnTimer > 0) pl.invulnTimer -= dt;
        if (pl.actionTimer > 0) pl.actionTimer -= dt;
        if (pl.shootTimer > 0) pl.shootTimer -= dt;
        if (pl.shootCooldown > 0) pl.shootCooldown -= dt;
        if (pl.abilityCooldown > 0) pl.abilityCooldown = Math.max(0, pl.abilityCooldown - dt);

        let ix = 0;
        let iz = 0;
        let jumpTrig = false;
        let interactTrig = false;
        let shootTrig = false;
        let abilityTrig = false;

        if (idx === 0) {
          if (keys.has('KeyW') || keys.has('ArrowUp')) iz -= 1;
          if (keys.has('KeyS') || keys.has('ArrowDown')) iz += 1;
          if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
          if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
          if (Math.abs(virtualMoveX) > 0.01) ix += virtualMoveX;
          if (Math.abs(virtualMoveY) > 0.01) iz += virtualMoveY;
          jumpTrig = justPressed.has('Space') || virtualJumpQueued;
          interactTrig = justPressed.has('KeyE') || virtualInteractQueued;
          shootTrig = justPressed.has('KeyF') || virtualShootQueued;
          abilityTrig = justPressed.has('KeyQ') || virtualAbilityQueued;
          virtualJumpQueued = false;
          virtualInteractQueued = false;
          virtualShootQueued = false;
          virtualAbilityQueued = false;
        } else {
          if (keys.has('KeyI')) iz -= 1;
          if (keys.has('KeyK')) iz += 1;
          if (keys.has('KeyJ')) ix -= 1;
          if (keys.has('KeyL')) ix += 1;
          jumpTrig = justPressed.has('KeyU');
          interactTrig = justPressed.has('KeyO');
          shootTrig = justPressed.has('KeyP');
        }

        // Rotate input 45° to match isometric camera
        const rx = ix * 0.707 + iz * 0.707;
        const rz = -ix * 0.707 + iz * 0.707;
        const inputLen = Math.hypot(rx, rz);
        const sprinting =
          idx === 0 && (keys.has('ShiftLeft') || keys.has('ShiftRight') || virtualSprint);
        const maxSpeed = (sprinting ? 6.2 : 4.9) * hDef.speedMult;
        const accel = pl.onIce ? 8.5 * hDef.iceGrip : 30;
        const friction = pl.onIce ? 2.1 * hDef.iceGrip : 16;

        if (inputLen > 0.01) {
          const dirX = rx / inputLen;
          const dirZ = rz / inputLen;
          pl.vx += dirX * accel * dt;
          pl.vz += dirZ * accel * dt;
          const spd = Math.hypot(pl.vx, pl.vz);
          if (spd > maxSpeed) {
            pl.vx = (pl.vx / spd) * maxSpeed;
            pl.vz = (pl.vz / spd) * maxSpeed;
          }
          pl.yaw = Math.atan2(dirX, dirZ);
        } else {
          const drop = Math.exp(-friction * dt);
          pl.vx *= drop;
          pl.vz *= drop;
        }

        if (shootTrig) {
          firePlayerBolt(pl, Math.sin(pl.yaw), Math.cos(pl.yaw));
        }

        if (abilityTrig) {
          activateHeroAbility(pl);
        }

        if (jumpTrig && (pl.grounded || pl.jumpsLeft > 0)) {
          pl.vy = 7.45 * hDef.jumpMult;
          pl.grounded = false;
          pl.jumpsLeft = Math.max(0, pl.jumpsLeft - 1);
          propsRef.current.onSfx('jump');
        }

        const grav = pl.heroId === 'lyra' && pl.vy < 0 ? 13.5 : 19.5;
        pl.vy -= grav * dt;

        pl.x += pl.vx * dt;
        pl.z += pl.vz * dt;
        pl.y += pl.vy * dt;

        // Platform landing
        pl.grounded = false;
        pl.onIce = false;
        for (const rp of runtimePlatforms) {
          if (rp.droppedTimer > 0) continue;
          if (rp.def.surface === 'disappearing' && !rp.mesh.visible) continue;
          const halfW = rp.def.w * 0.5 + 0.25;
          const halfD = rp.def.d * 0.5 + 0.25;
          const topY = rp.curY + rp.def.h * 0.5;
          if (
            Math.abs(pl.x - rp.curX) <= halfW &&
            Math.abs(pl.z - rp.curZ) <= halfD &&
            pl.y >= topY - 0.55 &&
            pl.y <= topY + 0.35 &&
            pl.vy <= 0.1
          ) {
            pl.y = topY;
            pl.vy = 0;
            pl.grounded = true;
            pl.jumpsLeft = hDef.doubleJump ? 2 : 1;
            if (rp.def.surface === 'ice') pl.onIce = true;
            if (rp.def.surface === 'cracking' && rp.crackTimer <= 0) {
              rp.crackTimer = 0.72;
            }
            break;
          }
        }

        // Also allow standing on open Team Energy Bridges!
        if (!pl.grounded) {
          for (const tb of runtimeTeamBridges) {
            if (!tb.open) continue;
            const halfW = tb.def.w * 0.5 + 0.22;
            const halfD = tb.def.d * 0.5 + 0.22;
            const topY = tb.def.y + tb.def.h * 0.5;
            if (
              Math.abs(pl.x - tb.def.x) <= halfW &&
              Math.abs(pl.z - tb.def.z) <= halfD &&
              pl.y >= topY - 0.55 &&
              pl.y <= topY + 0.35 &&
              pl.vy <= 0.1
            ) {
              pl.y = topY;
              pl.vy = 0;
              pl.grounded = true;
              pl.jumpsLeft = hDef.doubleJump ? 2 : 1;
              break;
            }
          }
        }

        // Allow standing on & riding Snow Elevators smoothly up to the Upper Snow Task Deck!
        if (!pl.grounded) {
          for (const elev of runtimeElevators) {
            const d = elev.def;
            const halfW = d.w * 0.5 + 0.22;
            const halfD = d.d * 0.5 + 0.22;
            const topY = elev.curY + 0.2;
            if (
              Math.abs(pl.x - d.x) <= halfW &&
              Math.abs(pl.z - d.z) <= halfD &&
              pl.y >= Math.min(elev.prevY, elev.curY) - 0.55 &&
              pl.y <= Math.max(elev.prevY, elev.curY) + 0.55 &&
              pl.vy <= 0.6
            ) {
              pl.y = topY;
              pl.vy = 0;
              pl.grounded = true;
              pl.jumpsLeft = hDef.doubleJump ? 2 : 1;
              if (idx === 0) {
                activePrompt =
                  elev.curY < (d.bottomY + d.topY) * 0.5
                    ? 'Snow Elevator riding up to the Upper Deck task!'
                    : 'Snow Elevator — step off onto the Upper Snow Deck!';
              }
              break;
            }
          }
        }

        // Falling off the platforms lands safely on the flat snowfield so players can move freely.
        const SNOW_GROUND_Y = -0.82;
        if (pl.y <= SNOW_GROUND_Y && pl.vy <= 0) {
          pl.y = SNOW_GROUND_Y;
          pl.vy = 0;
          pl.grounded = true;
          pl.jumpsLeft = hDef.doubleJump ? 2 : 1;
        }
        const roamDist = Math.hypot(pl.x, pl.z);
        if (roamDist > 26) {
          const clampScale = 26 / roamDist;
          pl.x *= clampScale;
          pl.z *= clampScale;
        }

        // Pushable Ice Blocks
        for (const b of runtimeBlocks) {
          if (b.locked) continue;
          const dx = b.x - pl.x;
          const dz = b.z - pl.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.78 && Math.abs(pl.y - (b.y - 0.36)) < 0.75) {
            const pushDirX = dx / Math.max(0.01, dist);
            const pushDirZ = dz / Math.max(0.01, dist);
            b.vx += pushDirX * 5.2 * hDef.pushPower * dt;
            b.vz += pushDirZ * 5.2 * hDef.pushPower * dt;
          }
          b.x += b.vx * dt;
          b.z += b.vz * dt;
          b.vx *= Math.exp(-3.8 * dt);
          b.vz *= Math.exp(-3.8 * dt);
          b.x = THREE.MathUtils.clamp(b.x, -15.5, 15.5);
          b.z = THREE.MathUtils.clamp(b.z, -15.5, 15.5);
          b.mesh.position.set(b.x, b.y, b.z);

          if (Math.hypot(b.x - b.def.goalX, b.z - b.def.goalZ) < 0.68) {
            b.locked = true;
            b.x = b.def.goalX;
            b.z = b.def.goalZ;
            b.mesh.position.set(b.x, b.y, b.z);
            (b.goalRing.material as THREE.MeshBasicMaterial).color.set('#fde047');
            propsRef.current.onSfx('switch');
            propsRef.current.onLocalWorldEvent('block', b.def.id);
            setBanner('Ice block locked into place!');
          }
        }

        // Collectibles
        for (const c of runtimeCollectibles) {
          if (c.collected) continue;
          const dist = Math.hypot(pl.x - c.def.x, pl.z - c.def.z);
          if (dist < 0.92 && Math.abs(pl.y + 0.45 - c.def.y) < 1.15) {
            c.collected = true;
            c.mesh.visible = false;
            propsRef.current.onLocalWorldEvent('collectible', c.def.id);
            if (c.def.kind === 'snowflake') {
              collectedIds.snowflakes.push(c.def.id);
              propsRef.current.onSfx('snowflake');
            } else if (c.def.kind === 'gem') {
              collectedIds.gems.push(c.def.id);
              propsRef.current.onSfx('treasure');
              setBanner('Winter Gem collected!');
            } else if (c.def.kind === 'star') {
              collectedIds.stars.push(c.def.id);
              propsRef.current.onSfx('treasure');
              setBanner('Hidden Snow Star discovered!');
            } else if (c.def.kind === 'fragment') {
              fragmentsDone += 1;
              propsRef.current.onSfx('checkpoint');
              setBanner(`Crystal Fragment recovered (${fragmentsDone}/${lvl.requiredFragments})`);
            }
          }
        }

        // Switches / Pillars
        for (const s of runtimeSwitches) {
          if (s.active) continue;
          const dist = Math.hypot(pl.x - s.def.x, pl.z - s.def.z);
          if (dist < hDef.interactRadius && Math.abs(pl.y - (s.def.y - 0.6)) < 1.25) {
            activePrompt = `Press E — ${s.def.label}`;
            if (interactTrig) {
              if (s.def.order && s.def.order > nextSwitchOrder) {
                setBanner(`Activate Rune #${nextSwitchOrder} first!`, 1.8);
              } else {
                s.active = true;
                if (s.def.order) nextSwitchOrder += 1;
                const m = s.gemMesh.material as THREE.MeshStandardMaterial;
                m.color.set('#38f2d8');
                m.emissive.set('#22d3ee');
                m.emissiveIntensity = 1.65;
                pl.actionTimer = 0.35;
                propsRef.current.onSfx('switch');
                propsRef.current.onLocalWorldEvent('switch', s.def.id);
                setBanner(`${s.def.label} activated!`);
              }
            }
          }
        }

        // Surprises
        for (const sp of runtimeSurprises) {
          if (sp.opened) continue;
          if (Math.hypot(pl.x - sp.def.x, pl.z - sp.def.z) < hDef.interactRadius) {
            activePrompt = `Press E — Inspect ${sp.def.kind === 'snowman' ? 'Mystery Snowman' : 'Gift Box'}`;
            if (interactTrig) {
              sp.opened = true;
              collectedIds.surprises.push(sp.def.id);
              sp.group.scale.setScalar(0.65);
              pl.actionTimer = 0.35;
              propsRef.current.onSfx('treasure');
              propsRef.current.onLocalWorldEvent('surprise', sp.def.id);
              setBanner(sp.def.rewardText);
            }
          }
        }

        // Visual Checkpoint marker
        if (!checkpointActivated && Math.hypot(pl.x - checkpointPos[0], pl.z - checkpointPos[2]) < 1.15) {
          checkpointActivated = true;
          if (checkpointLanternMat) {
            checkpointLanternMat.color.set('#66f6ff');
            checkpointLanternMat.emissive.set('#22d3ee');
            checkpointLanternMat.emissiveIntensity = 1.8;
          }
          propsRef.current.onSfx('checkpoint');
          setBanner('Lantern lit! Completed tasks stay saved if anyone falls.', 2.6);
        }

        // Boss close strike option
        if (bossDef && bossRig && !bossDefeated && bossState === 'vulnerable') {
          if (Math.hypot(pl.x - bossRig.group.position.x, pl.z - bossRig.group.position.z) < 2.65) {
            activePrompt = `Press E or Shoot — Strike ${bossDef.name}!`;
            if (interactTrig) {
              bossHp -= 1;
              pl.actionTimer = 0.4;
              screenShake = Math.max(screenShake, 0.25);
              propsRef.current.onSfx('guardianHit');
              propsRef.current.onLocalWorldEvent('bossHit', bossDef.id, 1);
              if (bossHp <= 0) {
                bossDefeated = true;
                bossState = 'defeat';
                bossShieldUp = false;
                propsRef.current.onSfx('guardianDefeat');
                setBanner(`${bossDef.name} defeated! Enter the glowing gate!`);
              } else {
                bossState = 'patrol';
                bossShieldUp = true;
                bossTimer = bossDef.attackInterval;
                nextSwitchOrder = 1;
                for (const s of runtimeSwitches) {
                  s.active = false;
                  const m = s.gemMesh.material as THREE.MeshStandardMaterial;
                  m.color.set('#f59e0b');
                  m.emissive.set('#d97706');
                }
              }
            }
          }
        }

        // Exit Portal Completion (requires Door Hold Button when present + Twin Co-op Seal in multiplayer!)
        const needsDoorPlate = runtimeTeamPlates.some((tp) => tp.def.role === 'door');
        const doorReady = !needsDoorPlate || exitDoorOpen;
        const coopReady = !coopSeal || coopSeal.unlocked;
        const distToExit = Math.hypot(pl.x - exitPortalPos[0], pl.z - exitPortalPos[2]);
        if (distToExit < 1.5 && exitUnlocked && !doorReady && idx === 0 && coopReady) {
          activePrompt = 'Have a teammate (or push a block) hold the Door Button!';
        }
        // Physical ripple bounce-back when a player tries entering the locked multiplayer co-op gate (zero text!)
        if (coopSeal && !coopSeal.unlocked && distToExit < 1.38 && Math.abs(pl.y - exitPortalPos[1]) < 1.6) {
          coopSeal.flashTimer = 0.65;
          const bx = pl.x - exitPortalPos[0];
          const bz = pl.z - exitPortalPos[2];
          const blen = Math.hypot(bx, bz) || 1;
          pl.x = exitPortalPos[0] + (bx / blen) * 1.48;
          pl.z = exitPortalPos[2] + (bz / blen) * 1.48;
          pl.vx = (bx / blen) * 2.6;
          pl.vz = (bz / blen) * 2.6;
          spawnBurst(exitPortalPos[0], exitPortalPos[1] + 0.65, exitPortalPos[2], '#f59e0b', 8, 2.8);
          propsRef.current.onSfx('switch');
        }
        if (exitUnlocked && doorReady && coopReady && !levelFinished && distToExit < 1.35) {
          levelFinished = true;
          propsRef.current.onLevelComplete(
            {
              snowflakes: [...collectedIds.snowflakes],
              gems: [...collectedIds.gems],
              stars: [...collectedIds.stars],
              surprises: [...collectedIds.surprises],
            },
            {
              elapsedMs: Math.round(levelElapsedSec * 1000),
              deaths: levelDeaths,
            }
          );
        }

        // Visual transform & expressive animation state
        pl.rig.group.position.set(pl.x, pl.y, pl.z);
        pl.rig.group.rotation.y = pl.yaw;
        pl.rig.group.visible = true;
        const speed = Math.hypot(pl.vx, pl.vz);
        const anim: CharacterAnimState = pl.dead
          ? pl.deathAnim
          : pl.shootTimer > 0
            ? 'shoot'
            : pl.actionTimer > 0
              ? 'action'
              : !pl.grounded
                ? 'jump'
                : speed > 4.6
                  ? 'run'
                  : speed > 0.35
                    ? 'walk'
                    : 'idle';
        pl.rig.update(elapsed, anim, speed / 4.2);

        const vm = pl.voiceRing.material as THREE.MeshBasicMaterial;
        const isTalk = idx === 0 && propsRef.current.localSpeaking;
        vm.opacity = isTalk ? 0.65 + Math.sin(elapsed * 16) * 0.25 : 0;

        // Broadcast Player 1 live state to online room peers (~8Hz free-tier rate)
        if (idx === 0 && propsRef.current.inRoom) {
          const now = performance.now();
          if (now - lastNetEmit >= 125) {
            lastNetEmit = now;
            propsRef.current.onLocalState({
              x: pl.x,
              y: pl.y,
              z: pl.z,
              vx: pl.vx,
              vy: pl.vy,
              vz: pl.vz,
              yaw: pl.yaw,
              anim,
              speaking: propsRef.current.localSpeaking,
              heroId: pl.heroId,
            });
          }
        }
      });

      // 8. Smoothly interpolate Remote Online Teammates
      remotePeers.forEach((peer) => {
        peer.rig.group.position.x = THREE.MathUtils.lerp(peer.rig.group.position.x, peer.targetX, 1 - Math.exp(-16 * dt));
        peer.rig.group.position.y = THREE.MathUtils.lerp(peer.rig.group.position.y, peer.targetY, 1 - Math.exp(-16 * dt));
        peer.rig.group.position.z = THREE.MathUtils.lerp(peer.rig.group.position.z, peer.targetZ, 1 - Math.exp(-16 * dt));
        peer.rig.group.rotation.y = peer.targetYaw;
        peer.rig.update(elapsed, peer.anim, peer.speed / 4.2);
        const vm = peer.voiceRing.material as THREE.MeshBasicMaterial;
        vm.opacity = peer.speaking ? 0.72 + Math.sin(elapsed * 16) * 0.22 : 0;
      });

      // 9. Spin Collectibles & update Burst Particles
      for (const c of runtimeCollectibles) {
        if (!c.collected) {
          c.mesh.rotation.y = elapsed * 2.2;
          c.mesh.position.y = c.def.y + Math.sin(elapsed * 2.8 + c.def.x) * 0.14;
        }
      }
      for (let i = burstParticles.length - 1; i >= 0; i--) {
        const bp = burstParticles[i];
        bp.life -= dt;
        bp.vy -= 14 * dt;
        bp.mesh.position.x += bp.vx * dt;
        bp.mesh.position.y += bp.vy * dt;
        bp.mesh.position.z += bp.vz * dt;
        bp.mesh.rotation.x += 6 * dt;
        (bp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, bp.life / bp.maxLife);
        if (bp.life <= 0) {
          playGroup.remove(bp.mesh);
          (bp.mesh.material as THREE.Material).dispose();
          burstParticles.splice(i, 1);
        }
      }

      // 10. Falling Icicles / Rune Waves (fatal -> full level restart!)
      for (const h of runtimeHazards) {
        const cycle = (elapsed + h.def.phase) % h.def.interval;
        const t = cycle / h.def.interval;
        const ringMat = h.ring.material as THREE.MeshBasicMaterial;
        if (t > 0.5 && t < 0.78) {
          ringMat.opacity = 0.78;
          h.body.position.y = h.def.y + (1 - (t - 0.5) / 0.28) * 2.8;
        } else if (t >= 0.74 && t < 0.93) {
          ringMat.opacity = 0.96;
          h.body.position.y = h.def.y + 0.3;
          for (const pl of players) {
            if (
              pl.invulnTimer <= 0 &&
              !pl.dead &&
              !inSafe(pl.x, pl.z) &&
              Math.hypot(pl.x - h.def.x, pl.z - h.def.z) < h.def.radius * 0.98 &&
              Math.abs(pl.y - h.def.y) < 1.45
            ) {
              const cause =
                h.def.kind === 'icicle'
                  ? 'SKEWERED BY FALLING ICE'
                  : h.def.kind === 'rune-wave'
                    ? 'SHATTERED BY RUNE WAVE'
                    : 'CRUSHED BY MIMIC SNOWBALL';
              triggerTeamWipe(pl, pl.name, cause, h.def.kind === 'rune-wave' ? 'death-blast' : 'death-crush');
              return;
            }
          }
        } else {
          ringMat.opacity = 0.16;
          h.body.position.y = h.def.y + 3.4;
        }
      }

      // 11. Guardian Boss State Machine
      if (bossDef && bossRig && !bossDefeated) {
        const allSwitchesActive =
          runtimeSwitches.length > 0 && runtimeSwitches.every((s) => s.active);
        if (allSwitchesActive && bossShieldUp) {
          bossShieldUp = false;
          bossState = 'vulnerable';
          bossTimer = 9.0;
          setBanner(`${bossDef.name} shield broken! Shoot it or press E!`);
        }

        bossRig.setShieldVisible?.(bossShieldUp);
        if (bossState === 'patrol') {
          bossTimer -= dt;
          if (bossTimer <= 0) {
            bossState = 'telegraph';
            bossTimer = 1.2;
            propsRef.current.onSfx('guardianWarn');
          }
        } else if (bossState === 'telegraph') {
          bossTimer -= dt;
          if (bossRing) {
            const rm = bossRing.material as THREE.MeshBasicMaterial;
            rm.opacity = 0.62;
            bossRing.scale.setScalar(1.5 + (1 - bossTimer / 1.2) * 2.5);
          }
          if (bossTimer <= 0) {
            bossState = 'attack';
            bossTimer = 0.65;
            screenShake = Math.max(screenShake, 0.25);
          }
        } else if (bossState === 'attack') {
          bossTimer -= dt;
          if (bossRing) {
            const rad = 1.8 + (1 - bossTimer / 0.65) * 3.2;
            bossRing.scale.setScalar(rad);
            (bossRing.material as THREE.MeshBasicMaterial).opacity = 0.9;
            for (const pl of players) {
              const dist = Math.hypot(pl.x - bossRig.group.position.x, pl.z - bossRig.group.position.z);
              if (pl.invulnTimer <= 0 && !pl.dead && pl.grounded && Math.abs(dist - rad) < 0.72) {
                triggerTeamWipe(pl, pl.name, `SHATTERED BY ${bossDef.name.toUpperCase()}`, 'death-blast');
                return;
              }
            }
          }
          if (bossTimer <= 0) {
            bossState = 'patrol';
            bossTimer = bossDef.attackInterval;
            if (bossRing) (bossRing.material as THREE.MeshBasicMaterial).opacity = 0;
          }
        } else if (bossState === 'vulnerable') {
          if (bossRing) (bossRing.material as THREE.MeshBasicMaterial).opacity = 0;
          bossTimer -= dt;
          if (bossTimer <= 0) {
            bossState = 'patrol';
            bossShieldUp = true;
            bossTimer = bossDef.attackInterval;
          }
        }
        bossRig.update(elapsed, bossState === 'patrol' ? 'idle' : bossState);
      } else if (bossRig && bossDefeated) {
        bossRig.update(elapsed, 'defeat');
        bossRig.setShieldVisible?.(false);
      }

      // 12. Check Exit Unlock Condition (including ALL shootable targets!)
      const switchesDone = runtimeSwitches.filter((s) => s.active).length;
      const blocksDone = runtimeBlocks.filter((b) => b.locked).length;
      const targetsDone = runtimeTargets.filter((t) => t.destroyed).length;
      const reqTargets = lvl.requiredTargets ?? runtimeTargets.length;
      const reqMet =
        switchesDone >= lvl.requiredSwitches &&
        fragmentsDone >= lvl.requiredFragments &&
        blocksDone >= lvl.requiredBlocks &&
        targetsDone >= reqTargets &&
        (!bossDef || bossDefeated);

      const hasDoorPlate = runtimeTeamPlates.some((tp) => tp.def.role === 'door');
      const coopReadyNow = !coopSeal || coopSeal.unlocked;
      const gateOpenNow = exitUnlocked && (!hasDoorPlate || exitDoorOpen) && coopReadyNow;
      if (exitVortex) {
        (exitVortex.material as THREE.MeshBasicMaterial).opacity = gateOpenNow
          ? 0.9
          : exitUnlocked
            ? 0.36
            : 0.12;
      }
      if (exitDoorBarrier) {
        exitDoorBarrier.visible = !gateOpenNow && (!coopSeal || coopSeal.unlocked);
      }

      if (reqMet && !exitUnlocked) {
        exitUnlocked = true;
        propsRef.current.onSfx('worldUnlock');
        if (!coopSeal || coopSeal.unlocked) {
          setBanner(
            hasDoorPlate
              ? 'Tasks done! Hold the Door Button so a teammate can enter the Exit Gate!'
              : 'Exit portal unlocked! Reach the glowing archway alive!'
          );
        }
      }

      // Automatic Player-Tracking & Auto-Zoom Camera (tracks local + remote teammates!)
      const trackPoints: Array<{ x: number; y: number; z: number }> = [];
      for (const pl of players) {
        trackPoints.push({ x: pl.x, y: pl.y, z: pl.z });
      }
      remotePeers.forEach((peer) => {
        trackPoints.push({ x: peer.targetX, y: peer.targetY, z: peer.targetZ });
      });

      if (trackPoints.length > 0) {
        let sumX = 0;
        let sumY = 0;
        let sumZ = 0;
        for (const tp of trackPoints) {
          sumX += tp.x;
          sumY += tp.y;
          sumZ += tp.z;
        }
        let goalX = sumX / trackPoints.length;
        const goalY = Math.max(0.5, sumY / trackPoints.length + 0.55);
        let goalZ = sumZ / trackPoints.length;

        // Subtle velocity look-ahead when solo so upcoming hazards stay readable
        if (trackPoints.length === 1 && players[0]) {
          goalX += THREE.MathUtils.clamp(players[0].vx * 0.28, -2.0, 2.0);
          goalZ += THREE.MathUtils.clamp(players[0].vz * 0.28, -2.0, 2.0);
        }

        const sx = screenShake > 0 ? (Math.random() - 0.5) * screenShake : 0;
        const sy = screenShake > 0 ? (Math.random() - 0.5) * screenShake : 0;

        prevCamTarget.copy(controls.target);
        const nextTx = THREE.MathUtils.damp(controls.target.x, goalX + sx, 4.2, dt);
        const nextTy = THREE.MathUtils.damp(controls.target.y, goalY + sy, 4.2, dt);
        const nextTz = THREE.MathUtils.damp(controls.target.z, goalZ, 4.2, dt);

        const moveDx = nextTx - prevCamTarget.x;
        const moveDy = nextTy - prevCamTarget.y;
        const moveDz = nextTz - prevCamTarget.z;
        controls.target.set(nextTx, nextTy, nextTz);
        camera.position.x += moveDx;
        camera.position.y += moveDy;
        camera.position.z += moveDz;

        // Gentle auto-zoom based on max spread between teammates (keeps team in frame!)
        let maxSpread = 0;
        for (const tp of trackPoints) {
          const d = Math.hypot(tp.x - goalX, tp.z - goalZ);
          if (d > maxSpread) maxSpread = d;
        }
        const desiredDist = THREE.MathUtils.clamp(16.5 + maxSpread * 1.45, 16.5, 32);
        tmpCamOff.copy(camera.position).sub(controls.target);
        const curDist = tmpCamOff.length();
        if (curDist > 0.5 && trackPoints.length > 1) {
          const nextDist = THREE.MathUtils.damp(curDist, desiredDist, 2.2, dt);
          tmpCamOff.multiplyScalar(nextDist / curDist);
          camera.position.copy(controls.target).add(tmpCamOff);
        } else if (
          propsRef.current.autoFollowCamera &&
          !manualOrbitActive &&
          performance.now() - lastManualOrbitMs > 1800 &&
          curDist > 0.5 &&
          players[0] &&
          !players[0].dead
        ) {
          // Gentle smart follow: softly align camera behind movement direction without fighting manual drag
          const speedSq = players[0].vx * players[0].vx + players[0].vz * players[0].vz;
          if (speedSq > 2.2) {
            const desiredAngle = Math.atan2(-players[0].vx, -players[0].vz);
            const curAngle = Math.atan2(tmpCamOff.x, tmpCamOff.z);
            let diff = desiredAngle - curAngle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const step = diff * (1 - Math.exp(-0.55 * dt));
            const cosS = Math.cos(step);
            const sinS = Math.sin(step);
            const rx = tmpCamOff.x * cosS + tmpCamOff.z * sinS;
            const rz = -tmpCamOff.x * sinS + tmpCamOff.z * cosS;
            camera.position.set(
              controls.target.x + rx,
              controls.target.y + tmpCamOff.y,
              controls.target.z + rz
            );
          }
        }
      }

      justPressed.clear();
      emitHud(false, activePrompt);
    };

    let lastPausedRender = 0;
    const tick = () => {
      if (disposed) return;
      const p = propsRef.current;

      // Suspend GPU/CPU rendering while tab is hidden or a full modal (e.g. RoomPanel with 3D hero preview) covers the canvas
      if (document.hidden || p.renderPaused) {
        clock.getDelta();
        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
        return;
      }

      const delta = Math.min(clock.getDelta(), 0.08);
      const elapsed = clock.elapsedTime;

      // When paused in gameplay, drop background animation churn and keep light ~10fps idle refresh
      if (p.mode === 'play' && p.paused) {
        const now = performance.now();
        if (now - lastPausedRender >= 100) {
          lastPausedRender = now;
          controls.update();
          if (camera.position.y < 1.85) {
            camera.position.y = 1.85;
          }
          renderer.render(scene, camera);
        }
        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
        return;
      }

      aurora.update(elapsed);
      particles.update(elapsed, delta);

      if (p.mode === 'menu') {
        menuGroup.position.y = Math.sin(elapsed * 0.65) * 0.07;
        menuTerrain.update(elapsed);
        menuProps.update(elapsed);
        menuHero.update(elapsed, 'idle', 1);
      } else if (p.mode === 'showcase' && showcaseRig) {
        showcaseRig.update(elapsed, p.showcase.anim, 1);
      } else if (p.mode === 'play') {
        stepGameplay(delta, elapsed);
      }

      controls.update();
      // Keep camera above ground during menu/play while allowing eye-level face framing in showcase
      const minCamY = p.mode === 'showcase' ? 0.45 : 1.85;
      if (camera.position.y < minCamY) {
        camera.position.y = minCamY;
      }
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      disposed = true;
      bridgeRef.current = null;
      qualitySignalRef.current = null;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onOrbitStart);
      controls.removeEventListener('end', onOrbitEnd);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      clearPlayScene();
      playerBoltGeo.dispose();
      enemyBoltGeo.dispose();
      shardGeo.dispose();
      if (showcaseRig) showcaseRig.dispose();
      menuTerrain.dispose();
      menuProps.dispose();
      menuHero.dispose();
      matBank.dispose();
      aurora.dispose();
      particles.dispose();
      textures.disposeAll();
      envTarget.dispose();
      skyDomeGeo.dispose();
      skyDomeMat.dispose();
      skyTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative h-full w-full">
      <div
        ref={mountRef}
        className={`h-full w-full ${mode === 'play' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
      />
      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060c1d]/95 p-6 text-center">
          <p className="text-sm text-slate-300">
            WebGL display context was interrupted. Refresh the page to resume Pepelo-Snowy Adventure.
          </p>
        </div>
      )}
    </div>
  );
}
