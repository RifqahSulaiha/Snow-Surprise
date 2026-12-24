import { CAMPAIGN_CONFIG, CAMPAIGN_WORLDS, WorldKey } from './campaign';
import { HeroId } from './characters';

const SAVE_KEY = 'snow_surprise_campaign_save_v2';
const LEGACY_BACKUP_KEY = 'snow_surprise_legacy_backup';

export interface WorldProgressState {
  levelIds: number[];
  guardianDefeated: boolean;
  crystalCollected: boolean;
}

export interface CampaignSaveData {
  campaign: {
    campaignId: 'snow-surprise';
    schemaVersion: 2;
    totalWorlds: 4;
    totalLevels: 20;
    completedLevels: number[];
    unlockedLevels: number[];
    currentLevel: number;
    campaignCompleted: boolean;
    completedAt?: string;
  };
  worlds: Record<WorldKey, WorldProgressState>;
  collectibles: {
    snowflakes: string[];
    gems: string[];
    stars: string[];
    surprises: string[];
  };
  player: {
    selectedHero: HeroId;
    coopHero: HeroId;
    coopEnabled: boolean;
    soundEnabled: boolean;
  };
}

export function createFreshSave(): CampaignSaveData {
  return {
    campaign: {
      campaignId: 'snow-surprise',
      schemaVersion: 2,
      totalWorlds: 4,
      totalLevels: 20,
      completedLevels: [],
      unlockedLevels: [1],
      currentLevel: 1,
      campaignCompleted: false,
    },
    worlds: {
      enchantedMeadow: {
        levelIds: [1, 2, 3, 4, 5],
        guardianDefeated: false,
        crystalCollected: false,
      },
      crystalCaverns: {
        levelIds: [6, 7, 8, 9, 10],
        guardianDefeated: false,
        crystalCollected: false,
      },
      ancientRuins: {
        levelIds: [11, 12, 13, 14, 15],
        guardianDefeated: false,
        crystalCollected: false,
      },
      mysticForest: {
        levelIds: [16, 17, 18, 19, 20],
        guardianDefeated: false,
        crystalCollected: false,
      },
    },
    collectibles: {
      snowflakes: [],
      gems: [],
      stars: [],
      surprises: [],
    },
    player: {
      selectedHero: 'lyra',
      coopHero: 'kael',
      coopEnabled: false,
      soundEnabled: true,
    },
  };
}

function migrateHeroId(val: unknown, fallback: HeroId): HeroId {
  if (val === 'lyra' || val === 'kael' || val === 'vex' || val === 'torin') return val;
  if (val === 'pip') return 'lyra';
  if (val === 'bram') return 'torin';
  if (val === 'luma') return 'kael';
  return fallback;
}

// Safely validates & migrates any legacy 50-level or malformed save to schemaVersion 2
function normalizeAndMigrateSave(raw: unknown): CampaignSaveData {
  const base = createFreshSave();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  const rawCampaign = (obj.campaign ?? obj) as Record<string, unknown>;
  const rawCompleted = Array.isArray(rawCampaign.completedLevels)
    ? rawCampaign.completedLevels
    : [];

  // Strip obsolete IDs 21..50 and ensure unique valid IDs 1..20
  const validCompleted = Array.from(
    new Set(
      rawCompleted
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= CAMPAIGN_CONFIG.totalLevels)
    )
  ).sort((a, b) => a - b);

  // Derive sequential unlocks canonically from completed levels (never trust stale UI unlock flags)
  const unlockedSet = new Set<number>([1]);
  for (const id of validCompleted) {
    unlockedSet.add(id);
    if (id < CAMPAIGN_CONFIG.totalLevels) {
      unlockedSet.add(id + 1);
    }
  }

  // Safely derive world guardian / crystal state from completed boss levels
  const worlds = { ...base.worlds };
  const worldMap: Array<{ key: WorldKey; bossId: number }> = [
    { key: 'enchantedMeadow', bossId: 5 },
    { key: 'crystalCaverns', bossId: 10 },
    { key: 'ancientRuins', bossId: 15 },
    { key: 'mysticForest', bossId: 20 },
  ];
  for (const w of worldMap) {
    const defeated = validCompleted.includes(w.bossId);
    worlds[w.key] = {
      levelIds: [...base.worlds[w.key].levelIds],
      guardianDefeated: defeated,
      crystalCollected: defeated,
    };
  }

  // Preserve compatible player profile settings
  const rawPlayer = (obj.player ?? {}) as Record<string, unknown>;
  const selectedHero = migrateHeroId(rawPlayer.selectedHero, 'lyra');
  const coopHero = migrateHeroId(rawPlayer.coopHero, 'kael');

  // Preserve valid permanent collectibles
  const rawCol = (obj.collectibles ?? {}) as Record<string, unknown>;
  const toStrArray = (v: unknown) =>
    Array.isArray(v)
      ? Array.from(new Set(v.filter((x): x is string => typeof x === 'string')))
      : [];

  // Never falsely infer completion from an old 50-level flag unless level 20 is genuinely completed
  const campaignCompleted = validCompleted.includes(20);
  const rawCurr = Number(rawCampaign.currentLevel);
  const currentLevel =
    Number.isInteger(rawCurr) && rawCurr >= 1 && rawCurr <= 20 && unlockedSet.has(rawCurr)
      ? rawCurr
      : Math.max(...Array.from(unlockedSet));

  return {
    campaign: {
      campaignId: 'snow-surprise',
      schemaVersion: 2,
      totalWorlds: 4,
      totalLevels: 20,
      completedLevels: validCompleted,
      unlockedLevels: Array.from(unlockedSet).sort((a, b) => a - b),
      currentLevel,
      campaignCompleted,
      completedAt:
        campaignCompleted && typeof rawCampaign.completedAt === 'string'
          ? rawCampaign.completedAt
          : undefined,
    },
    worlds,
    collectibles: {
      snowflakes: toStrArray(rawCol.snowflakes),
      gems: toStrArray(rawCol.gems),
      stars: toStrArray(rawCol.stars),
      surprises: toStrArray(rawCol.surprises),
    },
    player: {
      selectedHero,
      coopHero,
      coopEnabled: Boolean(rawPlayer.coopEnabled),
      soundEnabled:
        typeof rawPlayer.soundEnabled === 'boolean'
          ? rawPlayer.soundEnabled
          : true,
    },
  };
}

export function loadCampaignSave(): CampaignSaveData {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return createFreshSave();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const ver = (parsed.campaign as Record<string, unknown> | undefined)?.schemaVersion;
    if (ver !== 2) {
      // Back up legacy save before migrating
      window.localStorage.setItem(LEGACY_BACKUP_KEY, raw);
    }
    const migrated = normalizeAndMigrateSave(parsed);
    saveCampaignData(migrated);
    return migrated;
  } catch {
    return createFreshSave();
  }
}

export function saveCampaignData(data: CampaignSaveData): void {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors gracefully in restricted sandboxes
  }
}

export function recordLevelCompletion(
  current: CampaignSaveData,
  levelId: number
): CampaignSaveData {
  if (levelId < 1 || levelId > CAMPAIGN_CONFIG.totalLevels) return current;
  const completedSet = new Set(current.campaign.completedLevels);
  completedSet.add(levelId);

  const unlockedSet = new Set(current.campaign.unlockedLevels);
  unlockedSet.add(levelId);
  if (levelId < CAMPAIGN_CONFIG.totalLevels) {
    unlockedSet.add(levelId + 1);
  }

  const nextCompleted = Array.from(completedSet).sort((a, b) => a - b);
  const nextUnlocked = Array.from(unlockedSet).sort((a, b) => a - b);
  const campaignCompleted = completedSet.has(20);

  const nextWorlds = { ...current.worlds };
  for (const w of CAMPAIGN_WORLDS) {
    if (levelId === w.endLevel) {
      nextWorlds[w.key] = {
        ...nextWorlds[w.key],
        guardianDefeated: true,
        crystalCollected: true,
      };
    }
  }

  const updated: CampaignSaveData = {
    ...current,
    campaign: {
      ...current.campaign,
      completedLevels: nextCompleted,
      unlockedLevels: nextUnlocked,
      currentLevel: Math.min(20, levelId + 1),
      campaignCompleted,
      completedAt: campaignCompleted
        ? current.campaign.completedAt ?? new Date().toISOString()
        : undefined,
    },
    worlds: nextWorlds,
  };
  saveCampaignData(updated);
  return updated;
}

export function getCampaignProgressPercent(save: CampaignSaveData): number {
  return Math.round(
    (save.campaign.completedLevels.length / CAMPAIGN_CONFIG.totalLevels) * 100
  );
}

export function getWorldCompletedCount(
  save: CampaignSaveData,
  worldKey: WorldKey
): number {
  const worldIds = save.worlds[worldKey].levelIds;
  return worldIds.filter((id) => save.campaign.completedLevels.includes(id))
    .length;
}

export function getWorldProgressPercent(
  save: CampaignSaveData,
  worldKey: WorldKey
): number {
  return Math.round(
    (getWorldCompletedCount(save, worldKey) / CAMPAIGN_CONFIG.levelsPerWorld) *
      100
  );
}
