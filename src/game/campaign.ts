import { GuardianId } from './characters';

export type WorldKey =
  | 'enchantedMeadow'
  | 'crystalCaverns'
  | 'ancientRuins'
  | 'mysticForest';

export interface WorldConfig {
  id: number;
  key: WorldKey;
  name: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
  startLevel: number;
  endLevel: number;
  levelIds: number[];
  guardianId: GuardianId;
  crystalName: string;
  description: string;
  palette: {
    skyTop: string;
    skyBottom: string;
    fog: string;
    snowTint: string;
    soilTint: string;
    cliffTint: string;
    waterTint: string;
    treePalette: 'cyan' | 'lavender' | 'mixed';
    accent: string;
    auroraOpacity: number;
    auroraA: string;
    auroraB: string;
    auroraC: string;
  };
}

export interface PlatformDef {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  surface: 'snow' | 'ice' | 'stone' | 'cracking' | 'moving' | 'disappearing';
  moveAxis?: 'x' | 'y' | 'z';
  moveRange?: number;
  moveSpeed?: number;
  phase?: number;
}

export interface SwitchDef {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'switch' | 'crystal-pillar' | 'rune-pillar' | 'mirror' | 'plant';
  order?: number; // If defined, expects ordered activation (softly guides player)
  label: string;
}

export interface PushBlockDef {
  id: string;
  x: number;
  y: number;
  z: number;
  goalX: number;
  goalZ: number;
}

export interface CollectibleDef {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'snowflake' | 'gem' | 'star' | 'fragment';
}

export interface SurpriseDef {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'snowman' | 'gift';
  rewardText: string;
}

export interface HazardDef {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'icicle' | 'mimic-snowball' | 'rune-wave';
  radius: number;
  interval: number;
  phase: number;
}

export interface CrushingWallDef {
  id: string;
  cx: number;
  cy: number;
  cz: number;
  axis: 'x' | 'z';
  wallWidth: number;
  wallHeight: number;
  wallThickness: number;
  maxGap: number; // full opening distance from center per wall
  speed: number;
  phase: number;
  erratic?: boolean; // unexpected speed bursts & sudden slams!
}

export interface TargetDef {
  id: string;
  x: number;
  y: number;
  z: number;
  bobSpeed?: number;
  moveRadius?: number;
  label: string;
}

export interface TurretDef {
  id: string;
  x: number;
  y: number;
  z: number;
  fireInterval: number;
  phase: number;
  hp: number;
}

export interface SpikeTrapDef {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  triggerMode: 'proximity' | 'erratic';
  phase: number;
}

export interface SafeZoneDef {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface TeamPlateDef {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  role: 'bridge' | 'door';
  label: string;
  linkedBridgeId?: string;
}

export interface TeamBridgeDef {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  controllerPlateId: string;
}

export interface SnowElevatorDef {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  bottomY: number;
  topY: number;
  speed: number;
  label: string;
}

export interface LevelConfig {
  id: number; // Strictly 1..20
  worldId: number;
  worldKey: WorldKey;
  name: string;
  objectiveSummary: string;
  narrative: string;
  spawn: [number, number, number];
  checkpoint: [number, number, number];
  exit: [number, number, number];
  safeZone?: SafeZoneDef;
  platforms: PlatformDef[];
  switches: SwitchDef[];
  pushBlocks: PushBlockDef[];
  collectibles: CollectibleDef[];
  surprises: SurpriseDef[];
  hazards: HazardDef[];
  crushingWalls?: CrushingWallDef[];
  targets?: TargetDef[];
  turrets?: TurretDef[];
  spikeTraps?: SpikeTrapDef[];
  teamPlates?: TeamPlateDef[];
  teamBridges?: TeamBridgeDef[];
  elevators?: SnowElevatorDef[];
  guardianId?: GuardianId;
  requiredSwitches: number;
  requiredFragments: number;
  requiredBlocks: number;
  requiredTargets?: number;
  snowstorm?: boolean;
  isFinalCampaignLevel?: boolean;
}

// Single Canonical Campaign Source of Truth: EXACTLY 4 Worlds x 5 Levels = 20 Playable Levels
export const CAMPAIGN_WORLDS: WorldConfig[] = [
  {
    id: 1,
    key: 'enchantedMeadow',
    name: 'Enchanted Meadow',
    difficulty: 'Beginner',
    startLevel: 1,
    endLevel: 5,
    levelIds: [1, 2, 3, 4, 5],
    guardianId: 'snow-golem',
    crystalName: 'Meadow Winter Crystal',
    description: 'Peaceful snow hills, frozen streams, and glowing winter blossoms.',
    palette: {
      skyTop: '#0d2240',
      skyBottom: '#295782',
      fog: '#18375c',
      snowTint: '#f4f9ff',
      soilTint: '#7a5842',
      cliffTint: '#6c7e99',
      waterTint: '#5ad8f5',
      treePalette: 'cyan',
      accent: '#7dd3fc',
      auroraOpacity: 0.3,
      auroraA: '#7ef3ff',
      auroraB: '#a6d8ff',
      auroraC: '#d6e9ff',
    },
  },
  {
    id: 2,
    key: 'crystalCaverns',
    name: 'Crystal Caverns',
    difficulty: 'Intermediate',
    startLevel: 6,
    endLevel: 10,
    levelIds: [6, 7, 8, 9, 10],
    guardianId: 'crystal-ice-dragon',
    crystalName: 'Crystal Cavern Winter Crystal',
    description: 'Subterranean sapphire vaults, slick ice mazes, and crystal bridges.',
    palette: {
      skyTop: '#040d21',
      skyBottom: '#0d2e56',
      fog: '#071b38',
      snowTint: '#d6efff',
      soilTint: '#2b3e59',
      cliffTint: '#2a567d',
      waterTint: '#22d3ee',
      treePalette: 'cyan',
      accent: '#38bdf8',
      auroraOpacity: 0.45,
      auroraA: '#22d3ee',
      auroraB: '#3b82f6',
      auroraC: '#818cf8',
    },
  },
  {
    id: 3,
    key: 'ancientRuins',
    name: 'Ancient Ruins',
    difficulty: 'Advanced',
    startLevel: 11,
    endLevel: 15,
    levelIds: [11, 12, 13, 14, 15],
    guardianId: 'ancient-rune-guardian',
    crystalName: 'Ancient Ruins Winter Crystal',
    description: 'Rune-etched stone temples, shifting terraces, and timed trap halls.',
    palette: {
      skyTop: '#0f1224',
      skyBottom: '#232b4f',
      fog: '#171d38',
      snowTint: '#dfe8f5',
      soilTint: '#48454f',
      cliffTint: '#556078',
      waterTint: '#38bdf8',
      treePalette: 'mixed',
      accent: '#67e8f9',
      auroraOpacity: 0.55,
      auroraA: '#4bf2ff',
      auroraB: '#818cf8',
      auroraC: '#a78bfa',
    },
  },
  {
    id: 4,
    key: 'mysticForest',
    name: 'Mystic Forest',
    difficulty: 'Expert',
    startLevel: 16,
    endLevel: 20,
    levelIds: [16, 17, 18, 19, 20],
    guardianId: 'eternal-frost-spirit',
    crystalName: 'Eternal Winter Crystal',
    description: 'Bioluminescent aurora groves, illusion trails, and the Winter Heart.',
    palette: {
      skyTop: '#050b19',
      skyBottom: '#0b1936',
      fog: '#070f24',
      snowTint: '#eef5ff',
      soilTint: '#6a4a35',
      cliffTint: '#4d5c78',
      waterTint: '#45d5f5',
      treePalette: 'lavender',
      accent: '#c084fc',
      auroraOpacity: 0.92,
      auroraA: '#2df5d6',
      auroraB: '#4ea1ff',
      auroraC: '#b97aff',
    },
  },
];

function ringCollectibles(
  prefix: string,
  count: number,
  radius: number,
  y: number,
  kind: 'snowflake' | 'gem' | 'star' | 'fragment' = 'snowflake',
  cx = 0,
  cz = 0
): CollectibleDef[] {
  const arr: CollectibleDef[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    arr.push({
      id: `${prefix}-${kind}-${i}`,
      x: cx + Math.cos(a) * radius,
      y,
      z: cz + Math.sin(a) * radius,
      kind,
    });
  }
  return arr;
}

// Handcrafted 20-level campaign matching every brief in the Snow Surprise scope PDF
export const CAMPAIGN_LEVELS: LevelConfig[] = [
  // ===================== WORLD 1: ENCHANTED MEADOW =====================
  {
    id: 1,
    worldId: 1,
    worldKey: 'enchantedMeadow',
    name: 'The First Snowfall',
    objectiveSummary: 'Activate 2 meadow switches and reach the glowing gate.',
    narrative: 'Learn movement, jumping, and snow lantern checkpoints in the quiet meadow.',
    spawn: [-3.6, 0.9, 3.4],
    checkpoint: [0.0, 0.9, 1.2],
    exit: [3.6, 1.3, -3.2],
    requiredSwitches: 2,
    requiredFragments: 0,
    requiredBlocks: 0,
    platforms: [
      { id: 'l1-p1', x: -3.2, y: 0.0, z: 3.0, w: 3.6, h: 1.4, d: 3.6, surface: 'snow' },
      { id: 'l1-p2', x: 0.0, y: 0.0, z: 1.2, w: 3.2, h: 1.4, d: 3.2, surface: 'snow' },
      { id: 'l1-p3', x: -1.6, y: 0.2, z: -1.8, w: 2.6, h: 1.4, d: 2.6, surface: 'ice' },
      { id: 'l1-p4', x: 2.2, y: 0.2, z: 0.4, w: 2.4, h: 1.4, d: 2.4, surface: 'snow' },
      { id: 'l1-p5', x: 3.2, y: 0.4, z: -2.8, w: 3.2, h: 1.4, d: 3.2, surface: 'snow' },
    ],
    switches: [
      { id: 'l1-s1', x: -1.6, y: 0.95, z: -1.8, kind: 'switch', label: 'West Blossom Switch' },
      { id: 'l1-s2', x: 2.2, y: 0.95, z: 0.4, kind: 'switch', label: 'East Lantern Switch' },
    ],
    pushBlocks: [],
    collectibles: [
      ...ringCollectibles('l1', 8, 2.2, 1.3, 'snowflake', 0, 0.2),
      { id: 'l1-star-1', x: -3.9, y: 1.35, z: 2.0, kind: 'star' },
      { id: 'l1-sf-9', x: 1.2, y: 1.45, z: -1.4, kind: 'snowflake' },
      { id: 'l1-sf-10', x: 2.9, y: 1.55, z: -2.2, kind: 'snowflake' },
    ],
    surprises: [
      { id: 'l1-sm', x: -2.4, y: 0.72, z: 3.8, kind: 'snowman', rewardText: 'Mystery Snowman revealed a bonus Snowflake!' },
    ],
    hazards: [],
  },
  {
    id: 2,
    worldId: 1,
    worldKey: 'enchantedMeadow',
    name: 'The Frozen River',
    objectiveSummary: 'Slide the ice block into its socket and trigger the bridge switch.',
    narrative: 'Navigate slick river ice and cracking floes to cross the bank.',
    spawn: [-3.8, 0.9, 2.4],
    checkpoint: [0.4, 0.9, 0.0],
    exit: [3.8, 1.1, -2.6],
    requiredSwitches: 1,
    requiredFragments: 0,
    requiredBlocks: 1,
    platforms: [
      { id: 'l2-bank1', x: -3.4, y: 0.0, z: 1.8, w: 3.2, h: 1.4, d: 4.8, surface: 'snow' },
      { id: 'l2-ice1', x: -0.6, y: -0.08, z: 1.4, w: 2.5, h: 1.2, d: 2.5, surface: 'ice' },
      { id: 'l2-crack', x: -0.6, y: -0.08, z: -1.2, w: 2.2, h: 1.2, d: 2.2, surface: 'cracking' },
      { id: 'l2-mid', x: 1.4, y: 0.0, z: 0.2, w: 2.6, h: 1.4, d: 3.8, surface: 'snow' },
      { id: 'l2-bank2', x: 3.6, y: 0.2, z: -2.2, w: 3.0, h: 1.4, d: 3.4, surface: 'snow' },
    ],
    switches: [
      { id: 'l2-s1', x: 3.1, y: 0.95, z: -0.9, kind: 'switch', label: 'Riverbank Gate Switch' },
    ],
    pushBlocks: [
      { id: 'l2-b1', x: -3.1, y: 1.05, z: 0.6, goalX: 1.2, goalZ: 0.6 },
    ],
    collectibles: [
      { id: 'l2-sf-1', x: -2.0, y: 1.25, z: 1.4, kind: 'snowflake' },
      { id: 'l2-sf-2', x: -0.6, y: 1.15, z: 1.4, kind: 'snowflake' },
      { id: 'l2-sf-3', x: -0.6, y: 1.15, z: -1.2, kind: 'snowflake' },
      { id: 'l2-sf-4', x: 1.6, y: 1.25, z: -0.8, kind: 'snowflake' },
      { id: 'l2-gem', x: 1.4, y: 1.35, z: 1.5, kind: 'gem' },
    ],
    surprises: [
      { id: 'l2-gift', x: 4.1, y: 0.92, z: -1.4, kind: 'gift', rewardText: 'Surprise Gift Box awarded a Winter Gem!' },
    ],
    hazards: [
      { id: 'l2-ic1', x: -0.6, y: 0.8, z: 0.2, kind: 'icicle', radius: 1.1, interval: 3.4, phase: 0.3 },
    ],
  },
  {
    id: 3,
    worldId: 1,
    worldKey: 'enchantedMeadow',
    name: 'The Snowflake Bridge',
    objectiveSummary: 'Gather 3 snow crystal fragments and activate all 3 switches.',
    narrative: 'Leap across suspended floating bridge decks to restore the crossing.',
    spawn: [-4.0, 0.9, 3.0],
    checkpoint: [0.0, 1.4, 0.0],
    exit: [4.0, 1.9, -3.0],
    requiredSwitches: 3,
    requiredFragments: 3,
    requiredBlocks: 0,
    platforms: [
      { id: 'l3-p1', x: -3.6, y: 0.0, z: 2.8, w: 3.0, h: 1.2, d: 3.0, surface: 'snow' },
      { id: 'l3-m1', x: -1.4, y: 0.25, z: 1.5, w: 2.1, h: 0.9, d: 2.1, surface: 'moving', moveAxis: 'z', moveRange: 1.2, moveSpeed: 1.2, phase: 0 },
      { id: 'l3-mid', x: 0.0, y: 0.5, z: 0.0, w: 3.0, h: 1.2, d: 3.0, surface: 'snow' },
      { id: 'l3-c1', x: -2.2, y: 0.6, z: -2.0, w: 2.2, h: 1.0, d: 2.2, surface: 'cracking' },
      { id: 'l3-c2', x: 2.2, y: 0.6, z: 2.0, w: 2.2, h: 1.0, d: 2.2, surface: 'snow' },
      { id: 'l3-m2', x: 2.0, y: 0.85, z: -1.4, w: 2.1, h: 0.9, d: 2.1, surface: 'moving', moveAxis: 'x', moveRange: 1.1, moveSpeed: 1.35, phase: 1.4 },
      { id: 'l3-end', x: 3.8, y: 1.0, z: -2.9, w: 2.8, h: 1.2, d: 2.8, surface: 'snow' },
    ],
    switches: [
      { id: 'l3-s1', x: -3.2, y: 0.65, z: 2.2, kind: 'switch', order: 1, label: 'First Bridge Switch' },
      { id: 'l3-s2', x: 0.0, y: 1.15, z: -0.6, kind: 'switch', order: 2, label: 'Center Bridge Switch' },
      { id: 'l3-s3', x: 2.2, y: 1.15, z: 2.0, kind: 'switch', order: 3, label: 'Far Bridge Switch' },
    ],
    pushBlocks: [],
    collectibles: [
      { id: 'l3-fr-1', x: -2.2, y: 1.55, z: -2.0, kind: 'fragment' },
      { id: 'l3-fr-2', x: 0.4, y: 1.55, z: 0.6, kind: 'fragment' },
      { id: 'l3-fr-3', x: 2.2, y: 1.65, z: 2.2, kind: 'fragment' },
      { id: 'l3-star', x: -2.9, y: 1.65, z: -2.4, kind: 'star' },
      { id: 'l3-sf-1', x: -1.4, y: 1.3, z: 1.5, kind: 'snowflake' },
      { id: 'l3-sf-2', x: 2.0, y: 1.9, z: -1.4, kind: 'snowflake' },
    ],
    surprises: [],
    hazards: [
      { id: 'l3-h1', x: 0.0, y: 1.15, z: 0.2, kind: 'mimic-snowball', radius: 0.9, interval: 4.0, phase: 0 },
    ],
  },
  {
    id: 4,
    worldId: 1,
    worldKey: 'enchantedMeadow',
    name: 'The Whispering Waterfall',
    objectiveSummary: 'Align 3 ice mirrors and slide the prism block to reveal the cave.',
    narrative: 'Reflect glowing aurora beams across the frozen waterfall ledges.',
    spawn: [-3.6, 0.9, 2.8],
    checkpoint: [0.0, 1.1, 1.2],
    exit: [0.0, 1.8, -3.6],
    requiredSwitches: 3,
    requiredFragments: 0,
    requiredBlocks: 1,
    platforms: [
      { id: 'l4-p1', x: 0.0, y: 0.0, z: 2.2, w: 8.6, h: 1.4, d: 3.2, surface: 'snow' },
      { id: 'l4-ice', x: 0.0, y: 0.15, z: -0.4, w: 5.4, h: 1.4, d: 2.8, surface: 'ice' },
      { id: 'l4-left', x: -3.6, y: 0.4, z: -1.2, w: 2.4, h: 1.4, d: 2.8, surface: 'snow' },
      { id: 'l4-right', x: 3.6, y: 0.4, z: -1.2, w: 2.4, h: 1.4, d: 2.8, surface: 'snow' },
      { id: 'l4-top', x: 0.0, y: 0.9, z: -3.4, w: 3.4, h: 1.4, d: 2.6, surface: 'stone' },
    ],
    switches: [
      { id: 'l4-m1', x: -3.6, y: 1.15, z: -1.2, kind: 'mirror', label: 'West Ice Mirror' },
      { id: 'l4-m2', x: 3.6, y: 1.15, z: -1.2, kind: 'mirror', label: 'East Ice Mirror' },
      { id: 'l4-m3', x: 0.0, y: 0.9, z: 1.8, kind: 'mirror', label: 'Center Ice Mirror' },
    ],
    pushBlocks: [
      { id: 'l4-b1', x: -1.4, y: 1.2, z: -0.4, goalX: 0.0, goalZ: -1.1 },
    ],
    collectibles: [
      ...ringCollectibles('l4', 6, 3.0, 1.4, 'snowflake', 0, 0.2),
      { id: 'l4-gem', x: 3.8, y: 1.5, z: -1.9, kind: 'gem' },
    ],
    surprises: [
      { id: 'l4-sm', x: -3.9, y: 0.72, z: 2.8, kind: 'snowman', rewardText: 'Waterfall spirit gifted a shimmering crystal!' },
    ],
    hazards: [
      { id: 'l4-ic1', x: -1.5, y: 0.9, z: -0.4, kind: 'icicle', radius: 1.1, interval: 3.0, phase: 0.1 },
      { id: 'l4-ic2', x: 1.5, y: 0.9, z: -0.4, kind: 'icicle', radius: 1.1, interval: 3.0, phase: 1.5 },
    ],
  },
  {
    id: 5,
    worldId: 1,
    worldKey: 'enchantedMeadow',
    name: 'Guardian of the Meadow',
    objectiveSummary: 'Activate all 3 arena switches to break the Snow Golem shield and strike!',
    narrative: 'Face the Snow Golem to recover the Meadow Winter Crystal.',
    spawn: [0.0, 0.9, 4.1],
    checkpoint: [0.0, 0.9, 4.1],
    exit: [0.0, 0.9, -4.1],
    requiredSwitches: 3,
    requiredFragments: 0,
    requiredBlocks: 0,
    guardianId: 'snow-golem',
    platforms: [
      { id: 'l5-arena', x: 0.0, y: 0.0, z: 0.0, w: 9.8, h: 1.5, d: 9.8, surface: 'snow' },
    ],
    switches: [
      { id: 'l5-s1', x: -3.4, y: 0.8, z: 1.2, kind: 'switch', label: 'West Meadow Switch' },
      { id: 'l5-s2', x: 3.4, y: 0.8, z: 1.2, kind: 'switch', label: 'East Meadow Switch' },
      { id: 'l5-s3', x: 0.0, y: 0.8, z: -3.2, kind: 'switch', label: 'North Meadow Switch' },
    ],
    pushBlocks: [],
    collectibles: ringCollectibles('l5', 6, 3.8, 1.35, 'snowflake'),
    surprises: [],
    hazards: [],
  },

  // ===================== WORLD 2: CRYSTAL CAVERNS =====================
  {
    id: 6,
    worldId: 2,
    worldKey: 'crystalCaverns',
    name: 'Entrance to the Caverns',
    objectiveSummary: 'Activate 3 glowing crystal nodes to illuminate the cavern gate.',
    narrative: 'Step beneath the meadow into shimmering blue ice passages.',
    spawn: [-3.8, 0.9, 3.0],
    checkpoint: [0.0, 0.9, 0.0],
    exit: [3.8, 1.3, -3.2],
    requiredSwitches: 3,
    requiredFragments: 0,
    requiredBlocks: 0,
    platforms: [
      { id: 'l6-p1', x: -3.2, y: 0.0, z: 2.6, w: 3.4, h: 1.4, d: 3.4, surface: 'stone' },
      { id: 'l6-p2', x: 0.0, y: 0.0, z: 0.4, w: 3.8, h: 1.4, d: 3.8, surface: 'ice' },
      { id: 'l6-p3', x: -2.6, y: 0.2, z: -2.0, w: 2.6, h: 1.4, d: 2.6, surface: 'stone' },
      { id: 'l6-p4', x: 2.8, y: 0.2, z: 2.0, w: 2.6, h: 1.4, d: 2.6, surface: 'ice' },
      { id: 'l6-p5', x: 3.2, y: 0.4, z: -2.8, w: 3.2, h: 1.4, d: 3.2, surface: 'stone' },
    ],
    switches: [
      { id: 'l6-c1', x: -2.6, y: 0.95, z: -2.0, kind: 'crystal-pillar', label: 'Sapphire Node' },
      { id: 'l6-c2', x: 2.8, y: 0.95, z: 2.0, kind: 'crystal-pillar', label: 'Glacier Node' },
      { id: 'l6-c3', x: 0.0, y: 0.75, z: 0.4, kind: 'crystal-pillar', label: 'Central Node' },
    ],
    pushBlocks: [],
    collectibles: ringCollectibles('l6', 8, 2.5, 1.3, 'snowflake'),
    surprises: [
      { id: 'l6-gift', x: -3.2, y: 0.72, z: 1.4, kind: 'gift', rewardText: 'Cavern cache uncovered!' },
    ],
    hazards: [
      { id: 'l6-ic1', x: 0.0, y: 0.75, z: 0.4, kind: 'icicle', radius: 1.25, interval: 2.9, phase: 0 },
      { id: 'l6-ic2', x: -2.4, y: 0.95, z: -1.8, kind: 'icicle', radius: 1.1, interval: 3.3, phase: 1.2 },
    ],
  },
  {
    id: 7,
    worldId: 2,
    worldKey: 'crystalCaverns',
    name: 'The Shattered Crystals',
    objectiveSummary: 'Recover all 4 missing crystal fragments across unstable bridges.',
    narrative: 'Rebuild the cavern chamber by gathering every lost shard.',
    spawn: [0.0, 0.9, 3.8],
    checkpoint: [0.0, 0.9, 0.0],
    exit: [0.0, 1.3, -4.0],
    requiredSwitches: 0,
    requiredFragments: 4,
    requiredBlocks: 0,
    platforms: [
      { id: 'l7-s', x: 0.0, y: 0.0, z: 3.2, w: 3.2, h: 1.3, d: 2.8, surface: 'stone' },
      { id: 'l7-c', x: 0.0, y: 0.0, z: 0.0, w: 3.2, h: 1.3, d: 3.2, surface: 'stone' },
      { id: 'l7-w', x: -3.4, y: 0.2, z: 0.0, w: 2.4, h: 1.2, d: 2.4, surface: 'cracking' },
      { id: 'l7-e', x: 3.4, y: 0.2, z: 0.0, w: 2.4, h: 1.2, d: 2.4, surface: 'cracking' },
      { id: 'l7-nw', x: -2.4, y: 0.4, z: -3.0, w: 2.2, h: 1.2, d: 2.2, surface: 'ice' },
      { id: 'l7-ne', x: 2.4, y: 0.4, z: -3.0, w: 2.2, h: 1.2, d: 2.2, surface: 'ice' },
      { id: 'l7-n', x: 0.0, y: 0.4, z: -3.6, w: 2.6, h: 1.3, d: 2.4, surface: 'stone' },
    ],
    switches: [],
    pushBlocks: [],
    collectibles: [
      { id: 'l7-fr-1', x: -3.4, y: 1.3, z: 0.0, kind: 'fragment' },
      { id: 'l7-fr-2', x: 3.4, y: 1.3, z: 0.0, kind: 'fragment' },
      { id: 'l7-fr-3', x: -2.4, y: 1.5, z: -3.0, kind: 'fragment' },
      { id: 'l7-fr-4', x: 2.4, y: 1.5, z: -3.0, kind: 'fragment' },
      { id: 'l7-gem', x: 0.0, y: 1.2, z: -0.9, kind: 'gem' },
      ...ringCollectibles('l7', 6, 1.4, 1.2, 'snowflake'),
    ],
    surprises: [],
    hazards: [
      { id: 'l7-ic1', x: -1.4, y: 0.7, z: 0.0, kind: 'icicle', radius: 1.0, interval: 2.8, phase: 0.4 },
      { id: 'l7-ic2', x: 1.4, y: 0.7, z: 0.0, kind: 'icicle', radius: 1.0, interval: 2.8, phase: 1.8 },
    ],
  },
  {
    id: 8,
    worldId: 2,
    worldKey: 'crystalCaverns',
    name: 'The Sliding Labyrinth',
    objectiveSummary: 'Slide 2 ice blocks onto their targets and hit the exit release.',
    narrative: 'Plan every push across slick crystalline maze floors.',
    spawn: [-3.8, 0.9, 3.6],
    checkpoint: [0.0, 0.9, 0.0],
    exit: [3.8, 0.9, -3.6],
    requiredSwitches: 1,
    requiredFragments: 0,
    requiredBlocks: 2,
    platforms: [
      { id: 'l8-floor', x: 0.0, y: 0.0, z: 0.0, w: 9.6, h: 1.4, d: 9.6, surface: 'ice' },
    ],
    switches: [
      { id: 'l8-s1', x: 3.4, y: 0.75, z: 2.8, kind: 'crystal-pillar', label: 'Maze Lock Pillar' },
    ],
    pushBlocks: [
      { id: 'l8-b1', x: -2.0, y: 1.05, z: 1.6, goalX: -2.0, goalZ: -2.4 },
      { id: 'l8-b2', x: 0.6, y: 1.05, z: 0.4, goalX: 2.4, goalZ: -0.6 },
    ],
    collectibles: [
      ...ringCollectibles('l8', 8, 3.2, 1.25, 'snowflake'),
      { id: 'l8-star', x: -3.6, y: 1.35, z: -3.6, kind: 'star' },
    ],
    surprises: [
      { id: 'l8-sm', x: -3.8, y: 0.72, z: -0.8, kind: 'snowman', rewardText: 'Hidden maze tip discovered!' },
    ],
    hazards: [
      { id: 'l8-h1', x: 0.0, y: 0.75, z: -1.8, kind: 'mimic-snowball', radius: 0.95, interval: 3.6, phase: 0.5 },
      { id: 'l8-h2', x: 1.4, y: 0.75, z: 1.8, kind: 'icicle', radius: 1.15, interval: 2.6, phase: 1.1 },
    ],
  },
  {
    id: 9,
    worldId: 2,
    worldKey: 'crystalCaverns',
    name: 'The Frozen Depths',
    objectiveSummary: 'Trigger 3 elevator switches across moving subterranean ledges.',
    narrative: 'Ride ancient suspended platforms deep toward the dragon lair.',
    spawn: [-3.8, 0.9, 3.2],
    checkpoint: [0.0, 1.2, 0.2],
    exit: [3.8, 2.0, -3.2],
    requiredSwitches: 3,
    requiredFragments: 0,
    requiredBlocks: 0,
    platforms: [
      { id: 'l9-p1', x: -3.4, y: 0.0, z: 2.8, w: 3.0, h: 1.3, d: 3.0, surface: 'stone' },
      { id: 'l9-m1', x: -1.4, y: 0.3, z: 1.8, w: 2.2, h: 0.9, d: 2.2, surface: 'moving', moveAxis: 'y', moveRange: 0.75, moveSpeed: 1.3, phase: 0 },
      { id: 'l9-mid', x: 0.2, y: 0.35, z: 0.0, w: 3.2, h: 1.3, d: 3.2, surface: 'ice' },
      { id: 'l9-s', x: 2.6, y: 0.6, z: 2.6, w: 2.4, h: 1.2, d: 2.4, surface: 'cracking' },
      { id: 'l9-w', x: -2.8, y: 0.7, z: -2.2, w: 2.4, h: 1.2, d: 2.4, surface: 'cracking' },
      { id: 'l9-m2', x: 1.8, y: 1.0, z: -1.8, w: 2.2, h: 0.9, d: 2.2, surface: 'moving', moveAxis: 'x', moveRange: 1.1, moveSpeed: 1.4, phase: 1.2 },
      { id: 'l9-end', x: 3.6, y: 1.2, z: -3.0, w: 2.8, h: 1.3, d: 2.8, surface: 'stone' },
    ],
    switches: [
      { id: 'l9-s1', x: -2.8, y: 1.35, z: -2.2, kind: 'crystal-pillar', label: 'West Lift Switch' },
      { id: 'l9-s2', x: 2.6, y: 1.25, z: 2.6, kind: 'crystal-pillar', label: 'South Lift Switch' },
      { id: 'l9-s3', x: 0.2, y: 1.05, z: 0.0, kind: 'crystal-pillar', label: 'Core Lift Switch' },
    ],
    pushBlocks: [],
    collectibles: [
      { id: 'l9-gem', x: -2.8, y: 1.65, z: -2.8, kind: 'gem' },
      ...ringCollectibles('l9', 6, 2.2, 1.5, 'snowflake'),
    ],
    surprises: [],
    hazards: [
      { id: 'l9-ic1', x: 0.2, y: 1.05, z: 0.2, kind: 'icicle', radius: 1.2, interval: 2.7, phase: 0.2 },
    ],
  },
  {
    id: 10,
    worldId: 2,
    worldKey: 'crystalCaverns',
    name: 'Guardian of the Caverns',
    objectiveSummary: 'Activate 3 crystal pillars to lower the Crystal Ice Dragon barrier!',
    narrative: 'Confront the winged dragon in the heart of the sapphire vault.',
    spawn: [0.0, 0.9, 4.1],
    checkpoint: [0.0, 0.9, 4.1],
    exit: [0.0, 0.9, -4.1],
    requiredSwitches: 3,
    requiredFragments: 0,
    requiredBlocks: 0,
    guardianId: 'crystal-ice-dragon',
    platforms: [
      { id: 'l10-arena', x: 0.0, y: 0.0, z: 0.0, w: 10.0, h: 1.5, d: 10.0, surface: 'ice' },
    ],
    switches: [
      { id: 'l10-p1', x: -3.5, y: 0.8, z: 1.4, kind: 'crystal-pillar', label: 'West Crystal Pillar' },
      { id: 'l10-p2', x: 3.5, y: 0.8, z: 1.4, kind: 'crystal-pillar', label: 'East Crystal Pillar' },
      { id: 'l10-p3', x: 0.0, y: 0.8, z: -3.4, kind: 'crystal-pillar', label: 'North Crystal Pillar' },
    ],
    pushBlocks: [],
    collectibles: ringCollectibles('l10', 6, 4.0, 1.35, 'snowflake'),
    surprises: [],
    hazards: [],
  },

  // ===================== WORLD 3: ANCIENT RUINS =====================
  {
    id: 11,
    worldId: 3,
    worldKey: 'ancientRuins',
    name: 'The Forgotten Temple',
    objectiveSummary: 'Awaken 3 ancient rune stones to unseal the temple chamber.',
    narrative: 'Walk among frost-dusted monoliths carved by the kingdom founders.',
    spawn: [-3.8, 0.9, 3.2],
    checkpoint: [0.0, 0.9, 0.6],
    exit: [3.6, 1.5, -3.2],
    requiredSwitches: 3,
    requiredFragments: 0,
    requiredBlocks: 0,
    platforms: [
      { id: 'l11-p1', x: -3.2, y: 0.0, z: 2.8, w: 3.2, h: 1.4, d: 3.2, surface: 'stone' },
      { id: 'l11-p2', x: 0.0, y: 0.1, z: 0.6, w: 4.0, h: 1.4, d: 3.6, surface: 'stone' },
      { id: 'l11-p3', x: -2.6, y: 0.3, z: -2.0, w: 2.8, h: 1.4, d: 2.8, surface: 'stone' },
      { id: 'l11-p4', x: 2.8, y: 0.3, z: 2.2, w: 2.6, h: 1.4, d: 2.6, surface: 'stone' },
      { id: 'l11-p5', x: 3.2, y: 0.7, z: -2.8, w: 3.0, h: 1.4, d: 3.0, surface: 'stone' },
    ],
    switches: [
      { id: 'l11-r1', x: -2.6, y: 1.05, z: -2.0, kind: 'rune-pillar', order: 1, label: 'First Rune Stone' },
      { id: 'l11-r2', x: 0.0, y: 0.85, z: 0.6, kind: 'rune-pillar', order: 2, label: 'Second Rune Stone' },
      { id: 'l11-r3', x: 2.8, y: 1.05, z: 2.2, kind: 'rune-pillar', order: 3, label: 'Third Rune Stone' },
    ],
    pushBlocks: [],
    collectibles: ringCollectibles('l11', 8, 2.8, 1.35, 'snowflake'),
    surprises: [
      { id: 'l11-gift', x: -3.2, y: 0.72, z: 1.6, kind: 'gift', rewardText: 'Ancient relic gift opened!' },
    ],
    hazards: [
      { id: 'l11-h1', x: 0.0, y: 0.85, z: 0.6, kind: 'rune-wave', radius: 1.6, interval: 3.5, phase: 0 },
    ],
  },
  {
    id: 12,
    worldId: 3,
    worldKey: 'ancientRuins',
    name: 'The Rune Chambers',
    objectiveSummary: 'Activate all 4 rune pillars and align the stone key block.',
    narrative: 'Interconnected sanctuary rooms demand careful sequencing.',
    spawn: [0.0, 0.9, 4.0],
    checkpoint: [0.0, 0.9, 0.0],
    exit: [0.0, 1.3, -4.0],
    requiredSwitches: 4,
    requiredFragments: 0,
    requiredBlocks: 1,
    platforms: [
      { id: 'l12-main', x: 0.0, y: 0.0, z: 0.0, w: 9.6, h: 1.4, d: 9.6, surface: 'stone' },
    ],
    switches: [
      { id: 'l12-r1', x: -3.4, y: 0.75, z: 2.4, kind: 'rune-pillar', order: 1, label: 'Rune I' },
      { id: 'l12-r2', x: 3.4, y: 0.75, z: 2.4, kind: 'rune-pillar', order: 2, label: 'Rune II' },
      { id: 'l12-r3', x: -3.4, y: 0.75, z: -2.4, kind: 'rune-pillar', order: 3, label: 'Rune III' },
      { id: 'l12-r4', x: 3.4, y: 0.75, z: -2.4, kind: 'rune-pillar', order: 4, label: 'Rune IV' },
    ],
    pushBlocks: [
      { id: 'l12-b1', x: 0.0, y: 1.05, z: 1.8, goalX: 0.0, goalZ: -0.6 },
    ],
    collectibles: [
      ...ringCollectibles('l12', 4, 2.2, 1.3, 'fragment'),
      { id: 'l12-gem', x: -3.8, y: 1.35, z: 0.0, kind: 'gem' },
    ],
    surprises: [],
    hazards: [
      { id: 'l12-h1', x: -2.0, y: 0.75, z: 0.0, kind: 'rune-wave', radius: 1.45, interval: 3.2, phase: 0 },
      { id: 'l12-h2', x: 2.0, y: 0.75, z: 0.0, kind: 'rune-wave', radius: 1.45, interval: 3.2, phase: 1.6 },
    ],
  },
  {
    id: 13,
    worldId: 3,
    worldKey: 'ancientRuins',
    name: 'The Shifting Temple',
    objectiveSummary: 'Cross the moving stone tiers and activate 3 summit switches.',
    narrative: 'Time your leaps as ancient balconies slide into alignment.',
    spawn: [-4.0, 0.9, 3.4],
    checkpoint: [0.0, 1.3, 0.0],
    exit: [4.0, 2.1, -3.2],
    requiredSwitches: 3,
    requiredFragments: 0,
    requiredBlocks: 0,
    platforms: [
      { id: 'l13-p1', x: -3.6, y: 0.0, z: 3.0, w: 2.8, h: 1.3, d: 2.8, surface: 'stone' },
      { id: 'l13-m1', x: -1.6, y: 0.35, z: 1.6, w: 2.2, h: 0.9, d: 2.2, surface: 'moving', moveAxis: 'x', moveRange: 1.2, moveSpeed: 1.45, phase: 0 },
      { id: 'l13-mid', x: 0.0, y: 0.6, z: 0.0, w: 3.0, h: 1.3, d: 3.0, surface: 'stone' },
      { id: 'l13-m2', x: 1.8, y: 0.95, z: -1.4, w: 2.2, h: 0.9, d: 2.2, surface: 'moving', moveAxis: 'z', moveRange: 1.2, moveSpeed: 1.5, phase: 1.0 },
      { id: 'l13-w', x: -2.8, y: 0.9, z: -2.4, w: 2.2, h: 1.2, d: 2.2, surface: 'disappearing', phase: 0.5 },
      { id: 'l13-e', x: 2.8, y: 0.9, z: 2.4, w: 2.2, h: 1.2, d: 2.2, surface: 'disappearing', phase: 2.5 },
      { id: 'l13-end', x: 3.8, y: 1.3, z: -3.0, w: 2.8, h: 1.3, d: 2.8, surface: 'stone' },
    ],
    switches: [
      { id: 'l13-r1', x: -2.8, y: 1.55, z: -2.4, kind: 'rune-pillar', label: 'West Balcony Rune' },
      { id: 'l13-r2', x: 2.8, y: 1.55, z: 2.4, kind: 'rune-pillar', label: 'East Balcony Rune' },
      { id: 'l13-r3', x: 0.0, y: 1.3, z: 0.0, kind: 'rune-pillar', label: 'Summit Core Rune' },
    ],
    pushBlocks: [],
    collectibles: ringCollectibles('l13', 6, 2.4, 1.8, 'snowflake'),
    surprises: [],
    hazards: [
      { id: 'l13-h1', x: 0.0, y: 1.3, z: 0.2, kind: 'rune-wave', radius: 1.4, interval: 3.4, phase: 0.6 },
    ],
  },
  {
    id: 14,
    worldId: 3,
    worldKey: 'ancientRuins',
    name: 'The Hall of Shadows',
    objectiveSummary: 'Light 3 shadow braziers to reveal the hidden guardian gate.',
    narrative: 'Read disappearing stone paths carefully amidst drifting temple mist.',
    spawn: [-3.8, 0.9, 3.4],
    checkpoint: [0.0, 1.0, 0.0],
    exit: [3.8, 1.3, -3.4],
    requiredSwitches: 3,
    requiredFragments: 0,
    requiredBlocks: 0,
    snowstorm: true,
    platforms: [
      { id: 'l14-s', x: -3.4, y: 0.0, z: 3.0, w: 3.0, h: 1.4, d: 3.0, surface: 'stone' },
      { id: 'l14-d1', x: -1.6, y: 0.1, z: 1.2, w: 2.3, h: 1.0, d: 2.3, surface: 'disappearing', phase: 0 },
      { id: 'l14-mid', x: 0.0, y: 0.2, z: 0.0, w: 3.0, h: 1.4, d: 3.0, surface: 'stone' },
      { id: 'l14-w', x: -2.8, y: 0.3, z: -2.6, w: 2.6, h: 1.4, d: 2.6, surface: 'stone' },
      { id: 'l14-e', x: 2.8, y: 0.3, z: 2.6, w: 2.6, h: 1.4, d: 2.6, surface: 'stone' },
      { id: 'l14-d2', x: 1.8, y: 0.35, z: -1.6, w: 2.3, h: 1.0, d: 2.3, surface: 'disappearing', phase: 2.2 },
      { id: 'l14-end', x: 3.4, y: 0.5, z: -3.0, w: 3.0, h: 1.4, d: 3.0, surface: 'stone' },
    ],
    switches: [
      { id: 'l14-m1', x: -2.8, y: 1.05, z: -2.6, kind: 'mirror', label: 'North Shadow Light' },
      { id: 'l14-m2', x: 2.8, y: 1.05, z: 2.6, kind: 'mirror', label: 'South Shadow Light' },
      { id: 'l14-m3', x: 0.0, y: 0.95, z: 0.0, kind: 'mirror', label: 'Sanctum Light' },
    ],
    pushBlocks: [],
    collectibles: [
      { id: 'l14-star', x: -2.8, y: 1.65, z: -3.3, kind: 'star' },
      { id: 'l14-gem', x: 2.8, y: 1.65, z: 3.3, kind: 'gem' },
      ...ringCollectibles('l14', 6, 2.2, 1.4, 'snowflake'),
    ],
    surprises: [
      { id: 'l14-gift', x: 0.0, y: 0.92, z: -0.9, kind: 'gift', rewardText: 'Shadow Gem discovered!' },
    ],
    hazards: [
      { id: 'l14-h1', x: 0.0, y: 0.95, z: 0.0, kind: 'rune-wave', radius: 1.55, interval: 3.1, phase: 0.2 },
    ],
  },
  {
    id: 15,
    worldId: 3,
    worldKey: 'ancientRuins',
    name: 'Guardian of the Ruins',
    objectiveSummary: 'Activate all 4 rune pillars to shatter the Rune Guardian shield!',
    narrative: 'Test sequencing and timing against the Ancient Rune Guardian.',
    spawn: [0.0, 0.9, 4.1],
    checkpoint: [0.0, 0.9, 4.1],
    exit: [0.0, 0.9, -4.1],
    requiredSwitches: 4,
    requiredFragments: 0,
    requiredBlocks: 0,
    guardianId: 'ancient-rune-guardian',
    platforms: [
      { id: 'l15-arena', x: 0.0, y: 0.0, z: 0.0, w: 10.2, h: 1.5, d: 10.2, surface: 'stone' },
    ],
    switches: [
      { id: 'l15-r1', x: -3.5, y: 0.8, z: 2.2, kind: 'rune-pillar', order: 1, label: 'Rune Pillar I' },
      { id: 'l15-r2', x: 3.5, y: 0.8, z: 2.2, kind: 'rune-pillar', order: 2, label: 'Rune Pillar II' },
      { id: 'l15-r3', x: -3.5, y: 0.8, z: -2.4, kind: 'rune-pillar', order: 3, label: 'Rune Pillar III' },
      { id: 'l15-r4', x: 3.5, y: 0.8, z: -2.4, kind: 'rune-pillar', order: 4, label: 'Rune Pillar IV' },
    ],
    pushBlocks: [],
    collectibles: ringCollectibles('l15', 8, 4.0, 1.35, 'snowflake'),
    surprises: [],
    hazards: [],
  },

  // ===================== WORLD 4: MYSTIC FOREST =====================
  {
    id: 16,
    worldId: 4,
    worldKey: 'mysticForest',
    name: 'The Enchanted Woods',
    objectiveSummary: 'Awaken 3 glowing forest plants beneath the shimmering aurora.',
    narrative: 'Enter the luminous grove where bioluminescent flora guide the hidden trail.',
    spawn: [-3.8, 0.9, 3.2],
    checkpoint: [0.0, 1.0, 0.6],
    exit: [3.8, 1.4, -3.2],
    requiredSwitches: 3,
    requiredFragments: 0,
    requiredBlocks: 0,
    platforms: [
      { id: 'l16-p1', x: -3.4, y: 0.0, z: 2.8, w: 3.4, h: 1.4, d: 3.4, surface: 'snow' },
      { id: 'l16-mid', x: 0.0, y: 0.2, z: 0.4, w: 3.8, h: 1.4, d: 3.8, surface: 'snow' },
      { id: 'l16-l', x: -2.8, y: 0.35, z: -2.2, w: 2.8, h: 1.4, d: 2.8, surface: 'ice' },
      { id: 'l16-r', x: 2.8, y: 0.35, z: 2.2, w: 2.6, h: 1.4, d: 2.6, surface: 'snow' },
      { id: 'l16-end', x: 3.4, y: 0.6, z: -2.8, w: 3.0, h: 1.4, d: 3.0, surface: 'snow' },
    ],
    switches: [
      { id: 'l16-pl1', x: -2.8, y: 1.1, z: -2.2, kind: 'plant', label: 'Aurora Fern' },
      { id: 'l16-pl2', x: 2.8, y: 1.1, z: 2.2, kind: 'plant', label: 'Starlight Lotus' },
      { id: 'l16-pl3', x: 0.0, y: 0.95, z: 0.4, kind: 'plant', label: 'Moon Blossom' },
    ],
    pushBlocks: [],
    collectibles: [
      ...ringCollectibles('l16', 8, 2.8, 1.45, 'snowflake'),
      { id: 'l16-gem', x: -3.6, y: 1.4, z: -2.8, kind: 'gem' },
    ],
    surprises: [
      { id: 'l16-sm', x: -3.9, y: 0.72, z: 1.6, kind: 'snowman', rewardText: 'Forest sprite revealed a secret Snow Star!' },
    ],
    hazards: [
      { id: 'l16-h1', x: 0.0, y: 0.95, z: 0.4, kind: 'mimic-snowball', radius: 1.0, interval: 3.5, phase: 0.3 },
    ],
  },
  {
    id: 17,
    worldId: 4,
    worldKey: 'mysticForest',
    name: 'The Hidden Pathways',
    objectiveSummary: 'Activate 3 light sources to bridge the disappearing tree canopy.',
    narrative: 'Leap between glowing treetop ledges hovering above misty chasms.',
    spawn: [-4.0, 0.9, 3.2],
    checkpoint: [0.0, 1.2, 0.0],
    exit: [4.0, 1.8, -3.2],
    requiredSwitches: 3,
    requiredFragments: 0,
    requiredBlocks: 0,
    platforms: [
      { id: 'l17-s', x: -3.6, y: 0.0, z: 3.0, w: 2.8, h: 1.3, d: 2.8, surface: 'snow' },
      { id: 'l17-d1', x: -1.6, y: 0.3, z: 1.6, w: 2.3, h: 0.9, d: 2.3, surface: 'disappearing', phase: 0 },
      { id: 'l17-mid', x: 0.0, y: 0.5, z: 0.0, w: 3.0, h: 1.3, d: 3.0, surface: 'snow' },
      { id: 'l17-m1', x: -2.2, y: 0.7, z: -2.2, w: 2.3, h: 0.9, d: 2.3, surface: 'moving', moveAxis: 'z', moveRange: 1.1, moveSpeed: 1.4, phase: 0.4 },
      { id: 'l17-c1', x: 2.4, y: 0.7, z: 2.2, w: 2.4, h: 1.1, d: 2.4, surface: 'cracking' },
      { id: 'l17-d2', x: 1.9, y: 0.9, z: -1.6, w: 2.3, h: 0.9, d: 2.3, surface: 'disappearing', phase: 1.8 },
      { id: 'l17-end', x: 3.8, y: 1.1, z: -3.0, w: 2.8, h: 1.3, d: 2.8, surface: 'snow' },
    ],
    switches: [
      { id: 'l17-pl1', x: -2.2, y: 1.25, z: -2.2, kind: 'plant', label: 'Canopy Lantern' },
      { id: 'l17-pl2', x: 2.4, y: 1.3, z: 2.2, kind: 'plant', label: 'Branch Beacon' },
      { id: 'l17-pl3', x: 0.0, y: 1.2, z: 0.0, kind: 'mirror', label: 'Grove Prism' },
    ],
    pushBlocks: [],
    collectibles: [
      { id: 'l17-star', x: 2.6, y: 1.75, z: 2.6, kind: 'star' },
      ...ringCollectibles('l17', 6, 2.2, 1.55, 'snowflake'),
    ],
    surprises: [],
    hazards: [
      { id: 'l17-ic1', x: 0.0, y: 1.2, z: 0.0, kind: 'icicle', radius: 1.2, interval: 2.7, phase: 0.8 },
    ],
  },
  {
    id: 18,
    worldId: 4,
    worldKey: 'mysticForest',
    name: 'The Illusion Maze',
    objectiveSummary: 'Find the 3 true forest symbols while sliding past shifting barriers.',
    narrative: 'Trust the luminous runes and ignore the frost illusions.',
    spawn: [-3.8, 0.9, 3.6],
    checkpoint: [0.0, 0.9, 0.0],
    exit: [3.8, 0.9, -3.6],
    requiredSwitches: 3,
    requiredFragments: 0,
    requiredBlocks: 1,
    platforms: [
      { id: 'l18-floor', x: 0.0, y: 0.0, z: 0.0, w: 9.8, h: 1.4, d: 9.8, surface: 'snow' },
    ],
    switches: [
      { id: 'l18-r1', x: -3.4, y: 0.75, z: -2.6, kind: 'rune-pillar', order: 1, label: 'Illusion Symbol I' },
      { id: 'l18-r2', x: 3.4, y: 0.75, z: 2.6, kind: 'rune-pillar', order: 2, label: 'Illusion Symbol II' },
      { id: 'l18-r3', x: 0.0, y: 0.75, z: -0.2, kind: 'rune-pillar', order: 3, label: 'Illusion Symbol III' },
    ],
    pushBlocks: [
      { id: 'l18-b1', x: -1.6, y: 1.05, z: 2.0, goalX: 2.0, goalZ: -1.8 },
    ],
    collectibles: [
      ...ringCollectibles('l18', 8, 3.4, 1.3, 'snowflake'),
      { id: 'l18-gem', x: -3.8, y: 1.4, z: -0.2, kind: 'gem' },
    ],
    surprises: [
      { id: 'l18-gift', x: 3.8, y: 0.72, z: -0.6, kind: 'gift', rewardText: 'Hidden sanctuary treasure claimed!' },
    ],
    hazards: [
      { id: 'l18-h1', x: -1.8, y: 0.75, z: -0.6, kind: 'rune-wave', radius: 1.5, interval: 2.9, phase: 0 },
      { id: 'l18-h2', x: 1.8, y: 0.75, z: 0.8, kind: 'mimic-snowball', radius: 1.0, interval: 3.2, phase: 1.4 },
    ],
  },
  {
    id: 19,
    worldId: 4,
    worldKey: 'mysticForest',
    name: 'The Heart of Winter',
    objectiveSummary: 'Restore 3 crystal fragments and activate all 3 harmony pillars.',
    narrative: 'Combine every skill learned across the kingdom before the final encounter.',
    spawn: [0.0, 0.9, 4.0],
    checkpoint: [0.0, 1.0, 0.0],
    exit: [0.0, 1.6, -4.0],
    requiredSwitches: 3,
    requiredFragments: 3,
    requiredBlocks: 0,
    snowstorm: true,
    platforms: [
      { id: 'l19-s', x: 0.0, y: 0.0, z: 3.4, w: 3.4, h: 1.4, d: 2.8, surface: 'snow' },
      { id: 'l19-mid', x: 0.0, y: 0.2, z: 0.0, w: 3.8, h: 1.4, d: 3.8, surface: 'ice' },
      { id: 'l19-w', x: -3.6, y: 0.4, z: 0.0, w: 2.6, h: 1.2, d: 2.6, surface: 'cracking' },
      { id: 'l19-e', x: 3.6, y: 0.4, z: 0.0, w: 2.6, h: 1.2, d: 2.6, surface: 'cracking' },
      { id: 'l19-m', x: 0.0, y: 0.65, z: -2.4, w: 2.4, h: 1.0, d: 2.0, surface: 'moving', moveAxis: 'x', moveRange: 1.5, moveSpeed: 1.45, phase: 0.5 },
      { id: 'l19-n', x: 0.0, y: 0.85, z: -3.8, w: 3.2, h: 1.4, d: 2.6, surface: 'stone' },
    ],
    switches: [
      { id: 'l19-p1', x: -3.6, y: 1.05, z: 0.0, kind: 'crystal-pillar', label: 'Cavern Harmony' },
      { id: 'l19-p2', x: 3.6, y: 1.05, z: 0.0, kind: 'rune-pillar', label: 'Ruins Harmony' },
      { id: 'l19-p3', x: 0.0, y: 0.95, z: 0.0, kind: 'plant', label: 'Forest Harmony' },
    ],
    pushBlocks: [],
    collectibles: [
      { id: 'l19-fr-1', x: -3.6, y: 1.65, z: -0.6, kind: 'fragment' },
      { id: 'l19-fr-2', x: 3.6, y: 1.65, z: -0.6, kind: 'fragment' },
      { id: 'l19-fr-3', x: 0.0, y: 1.7, z: -2.4, kind: 'fragment' },
      { id: 'l19-star', x: -1.4, y: 1.5, z: 3.4, kind: 'star' },
    ],
    surprises: [],
    hazards: [
      { id: 'l19-ic1', x: 0.0, y: 0.95, z: 0.2, kind: 'icicle', radius: 1.25, interval: 2.5, phase: 0 },
      { id: 'l19-h2', x: 0.0, y: 0.95, z: 0.2, kind: 'rune-wave', radius: 1.55, interval: 3.8, phase: 1.2 },
    ],
  },
  {
    id: 20,
    worldId: 4,
    worldKey: 'mysticForest',
    name: 'The Final Winter Guardian',
    objectiveSummary: 'Activate all 4 crystal pillars to expose and restore the Winter Heart!',
    narrative: 'Final Campaign Level. Defeat the Eternal Frost Spirit to restore the four crystals.',
    spawn: [0.0, 0.9, 4.2],
    checkpoint: [0.0, 0.9, 4.2],
    exit: [0.0, 0.9, -4.2],
    requiredSwitches: 4,
    requiredFragments: 0,
    requiredBlocks: 0,
    guardianId: 'eternal-frost-spirit',
    isFinalCampaignLevel: true,
    platforms: [
      { id: 'l20-arena', x: 0.0, y: 0.0, z: 0.0, w: 10.6, h: 1.5, d: 10.6, surface: 'snow' },
    ],
    switches: [
      { id: 'l20-p1', x: -3.7, y: 0.8, z: 2.4, kind: 'crystal-pillar', label: 'Meadow Pillar' },
      { id: 'l20-p2', x: 3.7, y: 0.8, z: 2.4, kind: 'crystal-pillar', label: 'Cavern Pillar' },
      { id: 'l20-p3', x: -3.7, y: 0.8, z: -2.4, kind: 'rune-pillar', label: 'Ruins Pillar' },
      { id: 'l20-p4', x: 3.7, y: 0.8, z: -2.4, kind: 'plant', label: 'Forest Pillar' },
    ],
    pushBlocks: [],
    collectibles: ringCollectibles('l20', 8, 4.2, 1.4, 'snowflake'),
    surprises: [],
    hazards: [],
  },
];

// Transform EVERY level into a large, spacious multi-zone adventure course (~28 x 24 units)
// with a guaranteed TRAP-FREE Safe Starting Sanctuary, team bridge/door hold mechanics,
// generous running distance between tasks, and at least 2-3 clear objectives per level!
const COURSE_SCALE = 2.1;

for (const lvl of CAMPAIGN_LEVELS) {
  const tier = lvl.worldId; // 1..4
  const isBoss = Boolean(lvl.guardianId);
  const s = isBoss ? 1.55 : COURSE_SCALE;

  // Scale handcrafted platforms cleanly so original puzzle layouts become expansive & breathable
  for (const p of lvl.platforms) {
    p.x *= s;
    p.z *= s;
    p.w = Math.max(p.w * (isBoss ? 1.55 : 1.78), 3.6);
    p.d = Math.max(p.d * (isBoss ? 1.55 : 1.78), 3.6);
    if (p.moveRange) p.moveRange *= 1.5;
  }

  for (const sw of lvl.switches) {
    sw.x *= s;
    sw.z *= s;
  }
  for (const blk of lvl.pushBlocks) {
    blk.x *= s;
    blk.z *= s;
    blk.goalX *= s;
    blk.goalZ *= s;
  }
  for (const col of lvl.collectibles) {
    col.x *= s;
    col.z *= s;
  }
  for (const sp of lvl.surprises) {
    sp.x *= s;
    sp.z *= s;
  }
  for (const hz of lvl.hazards) {
    hz.x *= s;
    hz.z *= s;
    hz.radius = Math.min(hz.radius * 1.15, 1.95);
  }

  // Dedicated Safe Starting Sanctuary (south edge — completely clear of traps, walls & turret range!)
  const startX = -10.5;
  const startY = 0.0;
  const startZ = 10.5;
  const safeTopY = startY + 0.7;

  lvl.safeZone = {
    x: startX,
    y: safeTopY,
    z: startZ,
    radius: 3.3,
  };
  lvl.spawn = [startX, safeTopY + 0.12, startZ + 0.6];

  // Safe starting deck + sturdy entry walkway connecting smoothly into the main arena!
  lvl.platforms.unshift(
    {
      id: `l${lvl.id}-safe-pad`,
      x: startX,
      y: startY,
      z: startZ,
      w: 6.4,
      h: 1.4,
      d: 6.4,
      surface: 'snow',
    },
    {
      id: `l${lvl.id}-entry-walk`,
      x: startX * 0.52,
      y: 0.0,
      z: startZ * 0.58,
      w: 3.6,
      h: 1.3,
      d: 5.8,
      surface: 'stone',
    },
    {
      // Central gathering plaza so every course connects reliably without impossible gaps
      id: `l${lvl.id}-hub-plaza`,
      x: 0.0,
      y: 0.0,
      z: 0.0,
      w: 7.4,
      h: 1.4,
      d: 7.4,
      surface: isBoss ? 'snow' : 'stone',
    }
  );

  // Place checkpoint lantern right at the central hub plaza
  lvl.checkpoint = [0.0, 0.78, 1.6];

  // Place Exit Gate Sanctuary far across the course to the north-east so players run & earn the finish!
  const exitX = 11.2;
  const exitY = 0.25;
  const exitZ = -10.8;
  const exitTopY = exitY + 0.7;
  lvl.exit = [exitX, exitTopY, exitZ];

  // Team Cooperation Wing (flanking east/west side of exit corridor):
  //   - Bridge Plate on west flank extends the glowing Team Energy Bridge so teammate can reach the Door Wing!
  //   - Door Hold Plate on the upper landing opens the Exit Gate as long as a teammate (or helper block!) holds it!
  const bridgePlateX = -5.6;
  const bridgePlateZ = -4.2;
  const doorPlateX = 5.4;
  const doorPlateZ = -7.6;
  const bridgeId = `l${lvl.id}-team-bridge`;
  const bridgePlateId = `l${lvl.id}-plate-bridge`;
  const doorPlateId = `l${lvl.id}-plate-door`;

  lvl.platforms.push(
    // West flank landing for Player 1 / Bridge Hold Plate
    {
      id: `l${lvl.id}-west-wing`,
      x: bridgePlateX,
      y: 0.0,
      z: bridgePlateZ,
      w: 4.8,
      h: 1.4,
      d: 4.8,
      surface: 'stone',
    },
    // Connector from central hub to west wing
    {
      id: `l${lvl.id}-hub-west`,
      x: -3.2,
      y: 0.0,
      z: -2.0,
      w: 3.8,
      h: 1.3,
      d: 2.6,
      surface: 'snow',
    },
    // North Door-Button sanctuary landing (reached across the extending Team Bridge!)
    {
      id: `l${lvl.id}-door-wing`,
      x: doorPlateX,
      y: 0.2,
      z: doorPlateZ,
      w: 5.0,
      h: 1.4,
      d: 4.6,
      surface: 'stone',
    },
    // Final Exit Gate Sanctuary (far north-east corner)
    {
      id: `l${lvl.id}-exit-pad`,
      x: exitX,
      y: exitY,
      z: exitZ,
      w: 5.8,
      h: 1.4,
      d: 5.8,
      surface: 'snow',
    },
    // Walkway from Door Wing to Exit Gate
    {
      id: `l${lvl.id}-exit-walk`,
      x: 8.3,
      y: 0.22,
      z: -9.2,
      w: 3.8,
      h: 1.3,
      d: 2.8,
      surface: 'ice',
    },
    // Connector from Central Hub Plaza east toward the Snow Elevator
    {
      id: `l${lvl.id}-hub-east`,
      x: 4.9,
      y: 0.0,
      z: 2.2,
      w: 3.6,
      h: 1.3,
      d: 3.2,
      surface: 'snow',
    },
    // Upper Snow Task Deck reached via the Snow Elevator (separate high-altitude task!)
    {
      id: `l${lvl.id}-upper-deck`,
      x: 11.8,
      y: 3.7,
      z: 2.6,
      w: 5.4,
      h: 1.3,
      d: 5.6,
      surface: 'snow',
    }
  );

  // Interactive Snow Elevator carrying a player up to the Upper Snow Task Deck
  lvl.elevators = [
    {
      id: `l${lvl.id}-snow-elevator`,
      x: 7.9,
      z: 2.6,
      w: 2.6,
      d: 2.6,
      bottomY: 0.56,
      topY: 4.2,
      speed: 2.35,
      label: 'Snow Elevator',
    },
  ];

  // Team Energy Bridge spans the gap between the hub/west side and the Door Wing!
  lvl.teamBridges = [
    {
      id: bridgeId,
      x: 2.4,
      y: 0.2,
      z: -4.6,
      w: 2.8,
      h: 0.5,
      d: 5.2,
      controllerPlateId: bridgePlateId,
    },
  ];

  // Two distinct cooperative team plates on EVERY level
  lvl.teamPlates = [
    {
      id: bridgePlateId,
      x: bridgePlateX,
      y: 0.72,
      z: bridgePlateZ,
      radius: 0.95,
      role: 'bridge',
      label: 'Bridge Hold Plate',
      linkedBridgeId: bridgeId,
    },
    {
      id: doorPlateId,
      x: doorPlateX,
      y: 0.92,
      z: doorPlateZ,
      radius: 0.95,
      role: 'door',
      label: 'Door Hold Button',
    },
  ];

  // Place weighted companion helper blocks near the plates (NOT required count) so solo players
  // can push them onto plates if playing alone, while co-op teams hold plates for each other!
  lvl.pushBlocks.push(
    {
      id: `l${lvl.id}-helper-b1`,
      x: bridgePlateX - 1.35,
      y: 1.12,
      z: bridgePlateZ + 1.25,
      goalX: bridgePlateX,
      goalZ: bridgePlateZ,
    },
    {
      id: `l${lvl.id}-helper-b2`,
      x: doorPlateX - 1.45,
      y: 1.32,
      z: doorPlateZ + 1.1,
      goalX: doorPlateX,
      goalZ: doorPlateZ,
    }
  );

  // Helper to verify no trap spawns anywhere near the Safe Starting Sanctuary!
  const isSafeSpot = (x: number, z: number, pad = 5.4) =>
    Math.hypot(x - startX, z - startZ) < pad;

  // Keep existing hazards strictly outside the Safe Start Sanctuary
  lvl.hazards = lvl.hazards.filter((h) => !isSafeSpot(h.x, h.z, 5.8));

  // Add trail snowflakes guiding players naturally from Safe Start -> Hub -> Wings -> Exit!
  lvl.collectibles.push(
    { id: `l${lvl.id}-guide-1`, x: -6.8, y: 1.25, z: 7.4, kind: 'snowflake' },
    { id: `l${lvl.id}-guide-2`, x: -4.2, y: 1.25, z: 4.8, kind: 'snowflake' },
    { id: `l${lvl.id}-guide-3`, x: bridgePlateX, y: 1.35, z: bridgePlateZ + 1.0, kind: 'snowflake' },
    { id: `l${lvl.id}-guide-4`, x: 2.4, y: 1.3, z: -4.6, kind: 'snowflake' },
    { id: `l${lvl.id}-guide-5`, x: 8.3, y: 1.4, z: -9.2, kind: 'snowflake' },
    // Upper Snow Task Deck rewards (ride the Snow Elevator!)
    { id: `l${lvl.id}-sky-sf1`, x: 10.6, y: 5.05, z: 1.8, kind: 'snowflake' },
    { id: `l${lvl.id}-sky-sf2`, x: 12.6, y: 5.05, z: 3.6, kind: 'snowflake' },
    { id: `l${lvl.id}-sky-gem`, x: 12.9, y: 5.15, z: 1.4, kind: 'gem' }
  );

  // 1. Moving Crushing Walls — placed along the mid-course & exit gauntlet, FAR from safe start!
  const walls: CrushingWallDef[] = [
    {
      id: `l${lvl.id}-cw-1`,
      cx: 0.0,
      cy: 1.55,
      cz: -1.6,
      axis: lvl.id % 2 === 0 ? 'x' : 'z',
      wallWidth: 3.0,
      wallHeight: 2.1,
      wallThickness: 0.65,
      maxGap: 2.35,
      speed: 0.95 + tier * 0.22 + (lvl.id % 5) * 0.07,
      phase: lvl.id * 0.7,
      erratic: lvl.id >= 2,
    },
    {
      id: `l${lvl.id}-cw-2`,
      cx: 8.3,
      cy: 1.65,
      cz: -9.2,
      axis: 'z',
      wallWidth: 2.8,
      wallHeight: 2.0,
      wallThickness: 0.62,
      maxGap: 2.1,
      speed: 1.15 + tier * 0.24,
      phase: lvl.id * 1.15 + 1.4,
      erratic: true,
    },
  ];
  if (lvl.id >= 6) {
    walls.push({
      id: `l${lvl.id}-cw-3`,
      cx: -3.2,
      cy: 1.5,
      cz: -2.0,
      axis: 'z',
      wallWidth: 2.4,
      wallHeight: 1.95,
      wallThickness: 0.6,
      maxGap: 2.05,
      speed: 1.25 + (lvl.id - 6) * 0.06,
      phase: 2.1,
      erratic: true,
    });
  }
  lvl.crushingWalls = walls.filter((w) => !isSafeSpot(w.cx, w.cz, 6.2));

  // 2. Shootable Crystal Targets — spread generously across the large map!
  const targetCount = isBoss ? 3 : Math.min(5, 2 + Math.floor((lvl.id - 1) / 5));
  const targetSpots: Array<[number, number, number]> = [
    [-5.8, 2.2, 1.4],
    [4.6, 2.1, -0.8],
    [doorPlateX + 1.6, 2.35, doorPlateZ - 1.2],
    [exitX - 1.4, 2.55, exitZ + 2.6],
    [-2.4, 2.25, -5.6],
  ];
  const targets: TargetDef[] = [];
  for (let i = 0; i < targetCount; i++) {
    const [tx, ty, tz] = targetSpots[i % targetSpots.length];
    targets.push({
      id: `l${lvl.id}-tg-${i + 1}`,
      x: tx,
      y: ty,
      z: tz,
      bobSpeed: 1.7 + i * 0.35 + tier * 0.2,
      moveRadius: lvl.id >= 3 ? 0.55 + tier * 0.14 : 0.25,
      label: `Crystal Target ${i + 1}`,
    });
  }
  // Add dedicated high-altitude Crystal Target on the Upper Snow Task Deck (reached via Snow Elevator!)
  targets.push({
    id: `l${lvl.id}-tg-sky`,
    x: 11.8,
    y: 5.75,
    z: 2.6,
    bobSpeed: 2.0,
    moveRadius: lvl.id >= 4 ? 0.55 : 0.22,
    label: 'Upper Deck Crystal Target',
  });
  lvl.targets = targets;
  lvl.requiredTargets = targets.length;

  // 3. Frost Sentinel Turrets — positioned deep inside the arena, never aiming into the safe start!
  const turretCount = lvl.id <= 2 ? 1 : Math.min(3, 1 + Math.floor((tier + 1) / 2));
  const turretAnchors: Array<[number, number]> = [
    [2.6, -1.6],
    [doorPlateX + 1.2, doorPlateZ + 1.2],
    [-4.8, -5.4],
  ];
  const turrets: TurretDef[] = [];
  for (let i = 0; i < turretCount; i++) {
    const [tx, tz] = turretAnchors[i];
    if (isSafeSpot(tx, tz, 7.0)) continue;
    turrets.push({
      id: `l${lvl.id}-tur-${i + 1}`,
      x: tx,
      y: 0.72,
      z: tz,
      fireInterval: Math.max(1.85, 3.6 - tier * 0.32 - (lvl.id % 5) * 0.05),
      phase: i * 1.4 + lvl.id * 0.45,
      hp: tier >= 3 ? 2 : 1,
    });
  }
  lvl.turrets = turrets;

  // 4. Hidden Ambush Spike Plates — strictly in the mid-arena & exit paths, NEVER near spawn!
  const spikeSpots: Array<[number, number]> = [
    [-1.4, 1.8],
    [1.8, -0.4],
    [-3.0, -3.2],
    [8.2, -9.2],
    [4.4, -6.4],
  ];
  const spikeCount = Math.min(5, 2 + Math.floor(lvl.id / 5));
  const spikeTraps: SpikeTrapDef[] = [];
  for (let i = 0; i < spikeCount; i++) {
    const [sx, sz] = spikeSpots[i % spikeSpots.length];
    if (isSafeSpot(sx, sz, 6.2)) continue;
    spikeTraps.push({
      id: `l${lvl.id}-sp-${i + 1}`,
      x: sx,
      y: 0.68,
      z: sz,
      radius: 0.78,
      triggerMode: i % 2 === 0 ? 'proximity' : 'erratic',
      phase: lvl.id * 0.5 + i * 1.4,
    });
  }
  lvl.spikeTraps = spikeTraps;

  // Clear multi-task objective summary guaranteed >= 2 tasks (Switches/Shards + Shooting + Snow Elevator Deck + Team Bridge/Door Hold!)
  lvl.objectiveSummary = `${lvl.objectiveSummary} Ride the Snow Elevator to the Upper Deck, shoot ${targets.length} targets, extend the Team Bridge, and hold the Door Button.`;
}

// Canonical Campaign Configuration Invariants (Strictly 4 worlds x 5 levels = 20 levels, zero Level 21+)
export const CAMPAIGN_CONFIG = {
  campaignId: 'snow-surprise',
  schemaVersion: 2,
  totalWorlds: 4,
  totalLevels: 20,
  levelsPerWorld: 5,
  worlds: CAMPAIGN_WORLDS,
} as const;

export function getWorldById(id: number): WorldConfig {
  return CAMPAIGN_WORLDS.find((w) => w.id === id) ?? CAMPAIGN_WORLDS[0];
}

export function getLevelById(id: number): LevelConfig | null {
  if (id < 1 || id > CAMPAIGN_CONFIG.totalLevels) return null;
  return CAMPAIGN_LEVELS.find((l) => l.id === id) ?? null;
}
