import { WeaponCategory } from '../../types/game';

export interface WeaponExteriorSpec {
  id: string;
  name: string;
  category: WeaponCategory;
  /** Publicly documented overall length in meters (stock extended where applicable) */
  overallLengthM: number;
  /** Publicly documented barrel length in meters */
  barrelLengthM: number;
  /** Exterior receiver/frame width in meters */
  receiverWidthM: number;
  /** Exterior receiver/frame height in meters */
  receiverHeightM: number;
  /** Receiver body length in meters */
  receiverLengthM: number;
  /** Handguard/forend length in meters (0 for handguns) */
  handguardLengthM: number;
  /** Buttstock length in meters (0 for handguns) */
  stockLengthM: number;
  /** Local right-hand grip anchor [x, y, z] in weapon frame (+Z forward, +Y up) */
  gripAnchor: [number, number, number];
  /** Local left-hand support/foregrip anchor [x, y, z] in weapon frame */
  foregripAnchor: [number, number, number];
  /** Verification status of overall/barrel public dimensions */
  dimensionsVerified: boolean;
  /** Concise public specification source label */
  publicSource: string;
}

/**
 * Exterior-only dimensional proportion table for all 15 weapons in OmniVerse: FRONTLINE.
 * Overall and barrel lengths follow publicly published manufacturer/military exterior specs;
 * fine ergonomic radii and rail/grip visual styling proportions are modeled estimates.
 */
export const WEAPON_EXTERIOR_SPECS: Record<string, WeaponExteriorSpec> = {
  sig_m17: {
    id: 'sig_m17',
    name: 'SIG M17',
    category: 'handgun',
    overallLengthM: 0.203,
    barrelLengthM: 0.119,
    receiverWidthM: 0.033,
    receiverHeightM: 0.042,
    receiverLengthM: 0.195,
    handguardLengthM: 0,
    stockLengthM: 0,
    gripAnchor: [0, -0.056, -0.042],
    foregripAnchor: [0.014, -0.052, -0.022],
    dimensionsVerified: true,
    publicSource: 'SIG Sauer M17 / US Army MHS public exterior spec (8.0 in OAL, 4.7 in barrel)',
  },
  glock_19: {
    id: 'glock_19',
    name: 'Glock 19',
    category: 'handgun',
    overallLengthM: 0.185,
    barrelLengthM: 0.102,
    receiverWidthM: 0.032,
    receiverHeightM: 0.040,
    receiverLengthM: 0.178,
    handguardLengthM: 0,
    stockLengthM: 0,
    gripAnchor: [0, -0.054, -0.038],
    foregripAnchor: [0.014, -0.050, -0.020],
    dimensionsVerified: true,
    publicSource: 'Glock 19 Gen5 public exterior spec (185 mm OAL, 102 mm barrel)',
  },
  beretta_m9: {
    id: 'beretta_m9',
    name: 'Beretta M9',
    category: 'handgun',
    overallLengthM: 0.217,
    barrelLengthM: 0.125,
    receiverWidthM: 0.036,
    receiverHeightM: 0.044,
    receiverLengthM: 0.205,
    handguardLengthM: 0,
    stockLengthM: 0,
    gripAnchor: [0, -0.058, -0.046],
    foregripAnchor: [0.015, -0.054, -0.024],
    dimensionsVerified: true,
    publicSource: 'Beretta M9 / US Military public exterior spec (217 mm OAL, 125 mm barrel)',
  },
  hk_mp5a3: {
    id: 'hk_mp5a3',
    name: 'HK MP5A3',
    category: 'smg',
    overallLengthM: 0.680,
    barrelLengthM: 0.225,
    receiverWidthM: 0.042,
    receiverHeightM: 0.068,
    receiverLengthM: 0.275,
    handguardLengthM: 0.155,
    stockLengthM: 0.205,
    gripAnchor: [0, -0.058, -0.055],
    foregripAnchor: [0, 0.008, 0.215],
    dimensionsVerified: true,
    publicSource: 'Heckler & Koch MP5A3 public exterior spec (680 mm OAL extended, 225 mm barrel)',
  },
  hk_mp7a2: {
    id: 'hk_mp7a2',
    name: 'HK MP7A2',
    category: 'smg',
    overallLengthM: 0.638,
    barrelLengthM: 0.180,
    receiverWidthM: 0.044,
    receiverHeightM: 0.072,
    receiverLengthM: 0.285,
    handguardLengthM: 0.105,
    stockLengthM: 0.210,
    gripAnchor: [0, -0.064, -0.020],
    foregripAnchor: [0, -0.032, 0.140],
    dimensionsVerified: true,
    publicSource: 'Heckler & Koch MP7A2 public exterior spec (638 mm OAL extended, 180 mm barrel)',
  },
  ump45: {
    id: 'ump45',
    name: 'UMP45',
    category: 'smg',
    overallLengthM: 0.690,
    barrelLengthM: 0.200,
    receiverWidthM: 0.046,
    receiverHeightM: 0.078,
    receiverLengthM: 0.280,
    handguardLengthM: 0.145,
    stockLengthM: 0.225,
    gripAnchor: [0, -0.060, -0.052],
    foregripAnchor: [0, 0.006, 0.210],
    dimensionsVerified: true,
    publicSource: 'Heckler & Koch UMP45 public exterior spec (690 mm OAL extended, 200 mm barrel)',
  },
  m4a1: {
    id: 'm4a1',
    name: 'M4A1',
    category: 'rifle',
    overallLengthM: 0.838,
    barrelLengthM: 0.368,
    receiverWidthM: 0.036,
    receiverHeightM: 0.088,
    receiverLengthM: 0.197,
    handguardLengthM: 0.159,
    stockLengthM: 0.244,
    gripAnchor: [0, -0.056, -0.072],
    foregripAnchor: [0, -0.025, 0.210],
    dimensionsVerified: true,
    publicSource: 'US Army TM 9-1005-319-10 / Colt M4A1 public spec (838 mm OAL, 368 mm barrel)',
  },
  hk416a5: {
    id: 'hk416a5',
    name: 'HK416A5',
    category: 'rifle',
    overallLengthM: 0.850,
    barrelLengthM: 0.368,
    receiverWidthM: 0.038,
    receiverHeightM: 0.094,
    receiverLengthM: 0.202,
    handguardLengthM: 0.228,
    stockLengthM: 0.245,
    gripAnchor: [0, -0.056, -0.072],
    foregripAnchor: [0, 0.012, 0.245],
    dimensionsVerified: true,
    publicSource: 'Heckler & Koch HK416 A5 14.5" public spec (850 mm OAL extended, 368 mm barrel)',
  },
  ak12: {
    id: 'ak12',
    name: 'AK-12',
    category: 'rifle',
    overallLengthM: 0.940,
    barrelLengthM: 0.415,
    receiverWidthM: 0.038,
    receiverHeightM: 0.080,
    receiverLengthM: 0.248,
    handguardLengthM: 0.195,
    stockLengthM: 0.245,
    gripAnchor: [0, -0.058, -0.068],
    foregripAnchor: [0, 0.010, 0.255],
    dimensionsVerified: true,
    publicSource: 'Kalashnikov AK-12 public exterior spec (940 mm OAL extended, 415 mm barrel)',
  },
  fn_scar_h: {
    id: 'fn_scar_h',
    name: 'FN SCAR-H',
    category: 'rifle',
    overallLengthM: 0.965,
    barrelLengthM: 0.406,
    receiverWidthM: 0.044,
    receiverHeightM: 0.092,
    receiverLengthM: 0.365,
    handguardLengthM: 0.175,
    stockLengthM: 0.245,
    gripAnchor: [0, -0.058, -0.070],
    foregripAnchor: [0, 0.008, 0.265],
    dimensionsVerified: true,
    publicSource: 'FN SCAR-H (Mk 17) Standard 16" public spec (965 mm OAL extended, 406 mm barrel)',
  },
  m27_iar: {
    id: 'm27_iar',
    name: 'M27 IAR',
    category: 'rifle',
    overallLengthM: 0.940,
    barrelLengthM: 0.419,
    receiverWidthM: 0.039,
    receiverHeightM: 0.094,
    receiverLengthM: 0.205,
    handguardLengthM: 0.278,
    stockLengthM: 0.250,
    gripAnchor: [0, -0.056, -0.072],
    foregripAnchor: [0, 0.010, 0.275],
    dimensionsVerified: true,
    publicSource: 'USMC M27 IAR (HK416 16.5") public spec (940 mm OAL extended, 419 mm barrel)',
  },
  mossberg_500: {
    id: 'mossberg_500',
    name: 'Mossberg 500',
    category: 'shotgun',
    overallLengthM: 1.003,
    barrelLengthM: 0.508,
    receiverWidthM: 0.042,
    receiverHeightM: 0.068,
    receiverLengthM: 0.210,
    handguardLengthM: 0.195,
    stockLengthM: 0.325,
    gripAnchor: [0, -0.046, -0.105],
    foregripAnchor: [0, -0.008, 0.255],
    dimensionsVerified: true,
    publicSource: 'Mossberg 500 Tactical 20" public spec (1003 mm OAL, 508 mm barrel)',
  },
  benelli_m4: {
    id: 'benelli_m4',
    name: 'Benelli M4',
    category: 'shotgun',
    overallLengthM: 1.010,
    barrelLengthM: 0.470,
    receiverWidthM: 0.042,
    receiverHeightM: 0.068,
    receiverLengthM: 0.215,
    handguardLengthM: 0.245,
    stockLengthM: 0.315,
    gripAnchor: [0, -0.060, -0.088],
    foregripAnchor: [0, -0.004, 0.265],
    dimensionsVerified: true,
    publicSource: 'Benelli M4 / USMC M1014 public spec (1010 mm OAL extended, 470 mm barrel)',
  },
  m110: {
    id: 'm110',
    name: 'M110',
    category: 'precision',
    overallLengthM: 1.029,
    barrelLengthM: 0.508,
    receiverWidthM: 0.042,
    receiverHeightM: 0.094,
    receiverLengthM: 0.235,
    handguardLengthM: 0.318,
    stockLengthM: 0.285,
    gripAnchor: [0, -0.056, -0.082],
    foregripAnchor: [0, 0.010, 0.285],
    dimensionsVerified: true,
    publicSource: 'US Army M110 SASS (KAC SR-25) public spec (1029 mm OAL, 508 mm barrel)',
  },
  m40a5: {
    id: 'm40a5',
    name: 'M40A5',
    category: 'precision',
    overallLengthM: 1.124,
    barrelLengthM: 0.610,
    receiverWidthM: 0.046,
    receiverHeightM: 0.072,
    receiverLengthM: 0.240,
    handguardLengthM: 0.305,
    stockLengthM: 0.340,
    gripAnchor: [0, -0.048, -0.095],
    foregripAnchor: [0, -0.012, 0.265],
    dimensionsVerified: true,
    publicSource: 'USMC M40A5 (McMillan A4 / 24" match barrel) public spec (1124 mm OAL, 610 mm barrel)',
  },
};

export function getWeaponExteriorSpec(weaponId: string): WeaponExteriorSpec {
  return WEAPON_EXTERIOR_SPECS[weaponId] ?? WEAPON_EXTERIOR_SPECS.m4a1;
}
