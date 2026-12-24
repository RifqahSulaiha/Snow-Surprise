export type HeroId = 'lyra' | 'kael' | 'vex' | 'torin';

export type GuardianId =
  | 'snow-golem'
  | 'crystal-ice-dragon'
  | 'ancient-rune-guardian'
  | 'eternal-frost-spirit';

export interface HeroDefinition {
  id: HeroId;
  name: string;
  title: string;
  role: string;
  accent: string;
  coatColor: string;
  scarfColor: string;
  turnaroundUrl: string;
  description: string;
  abilityName: string;
  abilitySummary: string;
  speedMult: number;
  jumpMult: number;
  pushPower: number;
  interactRadius: number;
  doubleJump: boolean;
  iceGrip: number;
}

export interface GuardianDefinition {
  id: GuardianId;
  worldId: number;
  levelId: 5 | 10 | 15 | 20;
  name: string;
  title: string;
  crystalReward: string;
  accent: string;
  description: string;
  signatureMechanic: string;
  phases: number;
  pillarsRequired: number;
  hitsToDefeat: number;
  attackInterval: number;
}

export const HERO_ROSTER: HeroDefinition[] = [
  {
    id: 'lyra',
    name: 'Lyra',
    title: 'Frost Lantern Protagonist',
    role: 'Lead Explorer',
    accent: '#4bf2ff',
    coatColor: '#2c5da3',
    scarfColor: '#7ebad9',
    turnaroundUrl: '/assets/aistudio/3d_protagonist_turnaround_81e5bb4e.jpeg',
    description:
      'Clad in a fur-trimmed royal blue cloak with silver frost embroidery, braided dark hair, leather satchel pack, and an ornate glowing snowflake lantern.',
    abilityName: 'Lantern Pulse & Agile Leap',
    abilitySummary:
      'Illuminates hidden paths and stars with wider lantern reach and graceful double-jumps.',
    speedMult: 1.06,
    jumpMult: 1.08,
    pushPower: 1.0,
    interactRadius: 1.85,
    doubleJump: true,
    iceGrip: 0.85,
  },
  {
    id: 'kael',
    name: 'Kael',
    title: 'Winter Trailblazer',
    role: 'Co-op Companion',
    accent: '#67e8f9',
    coatColor: '#4c598f',
    scarfColor: '#a78bfa',
    turnaroundUrl: '/assets/aistudio/3d_co_op_male_character_turnaround_63ca9a72.jpeg',
    description:
      'Wears a fur-lined trapper hat, indigo-lavender embroidered winter coat, plaid scarf, thick leather mittens, backpack bedroll, and a glowing crystal compass.',
    abilityName: 'Crystal Compass & Swift Stride',
    abilitySummary:
      'Excels in fast traversal and senses crystal fragments and hidden treasures from afar.',
    speedMult: 1.09,
    jumpMult: 1.06,
    pushPower: 1.05,
    interactRadius: 1.9,
    doubleJump: true,
    iceGrip: 0.82,
  },
  {
    id: 'vex',
    name: 'Vex',
    title: 'Rune Axe Ranger',
    role: 'Vanguard Fighter',
    accent: '#38f6ff',
    coatColor: '#3e5e68',
    scarfColor: '#b53a4d',
    turnaroundUrl: '/assets/aistudio/3d_rough_woman_turnaround_8313fff0.jpeg',
    description:
      'Sports spiked crimson hair, brass goggles, a diamond-quilted padded jacket with riveted leather pauldrons and knee guards, and a glowing rune-etched frost axe.',
    abilityName: 'Rune Cleave & Sure Footing',
    abilitySummary:
      'Balanced speed with strong ice grip and commanding reach against armored World Guardians.',
    speedMult: 1.04,
    jumpMult: 1.04,
    pushPower: 1.25,
    interactRadius: 1.75,
    doubleJump: true,
    iceGrip: 1.15,
  },
  {
    id: 'torin',
    name: 'Torin',
    title: 'Ice Mountaineer',
    role: 'Heavy Guide',
    accent: '#5eead4',
    coatColor: '#384b5c',
    scarfColor: '#8d6e52',
    turnaroundUrl: '/assets/aistudio/3d_rough_man_turnaround_4621128d.jpeg',
    description:
      'A seasoned bearded climber in a dark fur-lined longcoat, coiled hemp rope, steel carabiners, strapped backpack with an ice pickaxe, and a frost lantern.',
    abilityName: 'Glacier Grip & Heavy Push',
    abilitySummary:
      'Holds steady on slick frozen lakes and pushes heavy ice blocks with unmatched force.',
    speedMult: 0.96,
    jumpMult: 1.0,
    pushPower: 1.55,
    interactRadius: 1.75,
    doubleJump: true,
    iceGrip: 1.4,
  },
];

export const GUARDIAN_ROSTER: GuardianDefinition[] = [
  {
    id: 'snow-golem',
    worldId: 1,
    levelId: 5,
    name: 'Snow Golem',
    title: 'Guardian of the Meadow',
    crystalReward: 'Meadow Winter Crystal',
    accent: '#7dd3fc',
    description:
      'A towering sentinel of packed snow and weathered timber guarding the first crystal beneath an icy crown.',
    signatureMechanic:
      'Telegraphs ground-stomp shockwaves. Activate 3 meadow switches to crack its frost armor and strike.',
    phases: 2,
    pillarsRequired: 3,
    hitsToDefeat: 3,
    attackInterval: 3.4,
  },
  {
    id: 'crystal-ice-dragon',
    worldId: 2,
    levelId: 10,
    name: 'Crystal Ice Dragon',
    title: 'Guardian of the Caverns',
    crystalReward: 'Crystal Cavern Winter Crystal',
    accent: '#38bdf8',
    description:
      'A winged sapphire drake sculpted from living glacier shards circling the luminous underground vault.',
    signatureMechanic:
      'Sweeps freezing breath zones and falling ice shards. Trigger the crystal pillars to ground its shield.',
    phases: 2,
    pillarsRequired: 3,
    hitsToDefeat: 3,
    attackInterval: 3.0,
  },
  {
    id: 'ancient-rune-guardian',
    worldId: 3,
    levelId: 15,
    name: 'Ancient Rune Guardian',
    title: 'Guardian of the Ruins',
    crystalReward: 'Ancient Ruins Winter Crystal',
    accent: '#67e8f9',
    description:
      'An ancient hovering monolith construct bound in glowing Nordic glyphs and rotating slate armor plates.',
    signatureMechanic:
      'Emits timed radial rune waves. Activate all 4 rune pillars in sequence to break its protective barrier.',
    phases: 3,
    pillarsRequired: 4,
    hitsToDefeat: 3,
    attackInterval: 2.7,
  },
  {
    id: 'eternal-frost-spirit',
    worldId: 4,
    levelId: 20,
    name: 'Eternal Frost Spirit',
    title: 'Final Winter Guardian',
    crystalReward: 'Eternal Winter Crystal',
    accent: '#c084fc',
    description:
      'The radiant heart of the winter storm, draped in aurora ribbons and crowned by four orbiting crystal shards.',
    signatureMechanic:
      'Multi-phase finale combining ice waves, four sanctuary pillars, and exposing the Winter Heart core.',
    phases: 4,
    pillarsRequired: 4,
    hitsToDefeat: 4,
    attackInterval: 2.4,
  },
];

export function getHeroById(id: HeroId): HeroDefinition {
  return HERO_ROSTER.find((h) => h.id === id) ?? HERO_ROSTER[0];
}

export function getGuardianById(id: GuardianId): GuardianDefinition {
  return GUARDIAN_ROSTER.find((g) => g.id === id) ?? GUARDIAN_ROSTER[0];
}
