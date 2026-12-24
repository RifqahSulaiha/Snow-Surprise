export type AtmosphereId = 'aurora' | 'moonlit' | 'twilight';

export type LandmarkId =
  | 'overview'
  | 'summit'
  | 'portal'
  | 'bridge'
  | 'runes'
  | 'waterfall';

export interface CameraPreset {
  id: LandmarkId;
  label: string;
  title: string;
  description: string;
  position: [number, number, number];
  target: [number, number, number];
}

export interface AtmospherePreset {
  id: AtmosphereId;
  label: string;
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  fogDensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  fillColor: string;
  fillIntensity: number;
  rimColor: string;
  rimIntensity: number;
  exposure: number;
  auroraOpacity: number;
  auroraColorA: string;
  auroraColorB: string;
  auroraColorC: string;
  portalColor: string;
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'overview',
    label: 'Overview',
    title: 'Aurora Sanctuary',
    description:
      'A snow-blanketed floating glen carved by glacial streams, rising from layered earth cliffs to an ancient summit canopy.',
    position: [14.2, 11.4, 14.2],
    target: [-0.2, 1.9, -0.2],
  },
  {
    id: 'summit',
    label: 'Summit',
    title: 'Great Frost Tree',
    description:
      'Twisted cedar roots anchor the highest crag, draped in lavender and glacier-blue foliage crowned with pillowy snow.',
    position: [4.6, 8.2, 4.4],
    target: [-2.3, 5.2, -2.5],
  },
  {
    id: 'portal',
    label: 'Portal',
    title: 'Whispering Arch',
    description:
      'An ancient carved archway on the western ledge hums with pale cyan mist, bordered by bioluminescent spores.',
    position: [1.6, 4.4, 6.2],
    target: [-3.1, 2.7, 1.5],
  },
  {
    id: 'bridge',
    label: 'Bridge',
    title: 'Icicle Crossing',
    description:
      'A curved stone-and-timber footbridge spans the frozen channel, trimmed with gleaming icicles and guarded by a lantern post.',
    position: [6.8, 3.6, 6.2],
    target: [1.6, 1.1, 1.3],
  },
  {
    id: 'runes',
    label: 'Runes',
    title: 'Circle of Runes',
    description:
      'Weathered monoliths etched with luminous Nordic glyphs stand sentinel beneath a weeping lilac tree on the eastern ridge.',
    position: [8.4, 4.9, 3.6],
    target: [3.2, 2.5, -2.0],
  },
  {
    id: 'waterfall',
    label: 'Waterfall',
    title: 'Glacial Cascade',
    description:
      'Meltwater gathers beneath the stone stairs and drops over the cliff rim into a sheer, crystalline wall of cyan ice.',
    position: [10.4, 3.4, 7.6],
    target: [4.2, 0.2, 2.2],
  },
];

export const ATMOSPHERE_PRESETS: Record<AtmosphereId, AtmospherePreset> = {
  aurora: {
    id: 'aurora',
    label: 'Aurora Night',
    skyTop: '#050b19',
    skyBottom: '#0b1936',
    fogColor: '#070f24',
    fogDensity: 0.015,
    hemiSky: '#7ab8ff',
    hemiGround: '#3d2c22',
    hemiIntensity: 0.95,
    keyColor: '#d9eeff',
    keyIntensity: 1.55,
    fillColor: '#76e4f7',
    fillIntensity: 0.72,
    rimColor: '#b794f4',
    rimIntensity: 1.05,
    exposure: 1.12,
    auroraOpacity: 0.92,
    auroraColorA: '#2df5d6',
    auroraColorB: '#4ea1ff',
    auroraColorC: '#b97aff',
    portalColor: '#4bf2ff',
  },
  moonlit: {
    id: 'moonlit',
    label: 'Moonlit Frost',
    skyTop: '#0a1628',
    skyBottom: '#1c3556',
    fogColor: '#11223c',
    fogDensity: 0.014,
    hemiSky: '#c5e2ff',
    hemiGround: '#334055',
    hemiIntensity: 1.15,
    keyColor: '#eef6ff',
    keyIntensity: 1.85,
    fillColor: '#90cdf4',
    fillIntensity: 0.75,
    rimColor: '#a3bffa',
    rimIntensity: 0.85,
    exposure: 1.16,
    auroraOpacity: 0.35,
    auroraColorA: '#7de8ff',
    auroraColorB: '#a3d1ff',
    auroraColorC: '#dbeafe',
    portalColor: '#7eeeff',
  },
  twilight: {
    id: 'twilight',
    label: 'Twilight Mist',
    skyTop: '#16112d',
    skyBottom: '#2d1e4a',
    fogColor: '#1e1639',
    fogDensity: 0.016,
    hemiSky: '#f0b8ff',
    hemiGround: '#4a3028',
    hemiIntensity: 1.0,
    keyColor: '#ffe4cf',
    keyIntensity: 1.5,
    fillColor: '#c084fc',
    fillIntensity: 0.8,
    rimColor: '#38bdf8',
    rimIntensity: 0.95,
    exposure: 1.1,
    auroraOpacity: 0.78,
    auroraColorA: '#ff8ad6',
    auroraColorB: '#9f7aea',
    auroraColorC: '#38f2d8',
    portalColor: '#d094ff',
  },
};
