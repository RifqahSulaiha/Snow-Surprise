import { CAMPAIGN_CONFIG, CAMPAIGN_WORLDS, WorldKey } from './campaign';
import { HeroId } from './characters';

const SAVE_KEY = 'snow_surprise_campaign_save_v2';
const LEGACY_BACKUP_KEY = 'snow_surprise_legacy_backup';

export interface WorldProgressState {
  levelIds: number[];
  guardianDefeated: boolean;
  crystalCollected: boolean;
}

export type GraphicsQuality = 'high' | 'medium' | 'low';

export interface LevelBestStats {
  bestTimeMs: number;
  bestStars: 1 | 2 | 3;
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
  levelStats?: Record<string, LevelBestStats>;
  player: {
    selectedHero: HeroId;
    coopHero: HeroId;
    coopEnabled: boolean;
    soundEnabled: boolean;
    musicVolume?: number;
    sfxVolume?: number;
    graphicsQuality?: GraphicsQuality;
    autoFollowCamera?: boolean;
    playerName?: string;
    deviceId?: string;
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
    levelStats: {},
    player: {
      selectedHero: 'lyra',
      coopHero: 'kael',
      coopEnabled: false,
      soundEnabled: true,
      musicVolume: 0.7,
      sfxVolume: 0.9,
      graphicsQuality: 'high',
      autoFollowCamera: true,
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

  const rawStats = (obj.levelStats ?? {}) as Record<string, unknown>;
  const levelStats: Record<string, LevelBestStats> = {};
  for (const [key, val] of Object.entries(rawStats)) {
    const numId = Number(key);
    if (!Number.isInteger(numId) || numId < 1 || numId > CAMPAIGN_CONFIG.totalLevels) continue;
    if (!val || typeof val !== 'object') continue;
    const rec = val as Record<string, unknown>;
    const ms = Number(rec.bestTimeMs);
    const st = Number(rec.bestStars);
    if (Number.isFinite(ms) && ms > 0) {
      levelStats[String(numId)] = {
        bestTimeMs: Math.round(ms),
        bestStars: st >= 3 ? 3 : st >= 2 ? 2 : 1,
      };
    }
  }

  const rawMusic = Number(rawPlayer.musicVolume);
  const rawSfx = Number(rawPlayer.sfxVolume);
  const rawQuality = rawPlayer.graphicsQuality;
  const graphicsQuality: GraphicsQuality =
    rawQuality === 'low' || rawQuality === 'medium' || rawQuality === 'high'
      ? rawQuality
      : 'high';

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
    levelStats,
    player: {
      selectedHero,
      coopHero,
      coopEnabled: Boolean(rawPlayer.coopEnabled),
      soundEnabled:
        typeof rawPlayer.soundEnabled === 'boolean'
          ? rawPlayer.soundEnabled
          : true,
      musicVolume: Number.isFinite(rawMusic) ? Math.max(0, Math.min(1, rawMusic)) : 0.7,
      sfxVolume: Number.isFinite(rawSfx) ? Math.max(0, Math.min(1, rawSfx)) : 0.9,
      graphicsQuality,
      autoFollowCamera:
        typeof rawPlayer.autoFollowCamera === 'boolean' ? rawPlayer.autoFollowCamera : true,
      playerName:
        typeof rawPlayer.playerName === 'string' && rawPlayer.playerName.trim().length >= 2
          ? rawPlayer.playerName
              .replace(/[\u0000-\u001F\u007F<>]/g, '')
              .replace(/[^a-zA-Z0-9 _'-]/g, '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 20)
          : undefined,
      deviceId:
        typeof rawPlayer.deviceId === 'string' && rawPlayer.deviceId.trim().length >= 8
          ? rawPlayer.deviceId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
          : undefined,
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

export function computeLevelStars(
  elapsedSec: number,
  isBossLevel: boolean,
  deaths: number,
  collectiblesCount: number
): 1 | 2 | 3 {
  const parSec = isBossLevel ? 180 : 120;
  const underPar = elapsedSec <= parSec;
  const zeroDeaths = deaths === 0;
  if (zeroDeaths && (underPar || collectiblesCount >= 3)) return 3;
  if (zeroDeaths || underPar) return 2;
  return 1;
}

export function recordLevelStats(
  current: CampaignSaveData,
  levelId: number,
  elapsedMs: number,
  stars: 1 | 2 | 3
): { next: CampaignSaveData; isNewBestTime: boolean } {
  const safeMs = Math.max(1000, Math.round(elapsedMs));
  const key = String(levelId);
  const existing = current.levelStats?.[key];
  const isNewBestTime = !existing || safeMs < existing.bestTimeMs;
  const nextStats: Record<string, LevelBestStats> = {
    ...(current.levelStats ?? {}),
    [key]: {
      bestTimeMs: existing ? Math.min(existing.bestTimeMs, safeMs) : safeMs,
      bestStars: existing ? (Math.max(existing.bestStars, stars) as 1 | 2 | 3) : stars,
    },
  };
  return {
    next: {
      ...current,
      levelStats: nextStats,
    },
    isNewBestTime,
  };
}

export function formatRunTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function generateDeviceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `dev-${crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return `dev-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

