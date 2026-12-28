import {
  AttachmentOption,
  AttachmentSlot,
  WeaponConfiguration,
  WeaponDefinition,
  WeaponFinishId,
} from '../types/game';

export const WEAPON_FINISHES: Record<
  WeaponFinishId,
  { name: string; primaryHex: number; secondaryHex: number; metalness: number; roughness: number }
> = {
  matte_oxide: {
    name: 'Matte Black Oxide',
    primaryHex: 0x222629,
    secondaryHex: 0x16191b,
    metalness: 0.72,
    roughness: 0.42,
  },
  flat_dark_earth: {
    name: 'Flat Dark Earth',
    primaryHex: 0x8b7659,
    secondaryHex: 0x3b352c,
    metalness: 0.38,
    roughness: 0.54,
  },
  coyote_tan: {
    name: 'Coyote Tan',
    primaryHex: 0xa28c68,
    secondaryHex: 0x2a2621,
    metalness: 0.32,
    roughness: 0.58,
  },
  ranger_green: {
    name: 'Ranger Green',
    primaryHex: 0x4b5545,
    secondaryHex: 0x202420,
    metalness: 0.42,
    roughness: 0.5,
  },
  brushed_steel: {
    name: 'Brushed Stainless',
    primaryHex: 0x9aa2a8,
    secondaryHex: 0x23272a,
    metalness: 0.88,
    roughness: 0.24,
  },
  titanium_cerakote: {
    name: 'Tungsten Cerakote',
    primaryHex: 0x565d64,
    secondaryHex: 0x1e2226,
    metalness: 0.68,
    roughness: 0.36,
  },
  woodland_patrol: {
    name: 'Appalachian Olive',
    primaryHex: 0x3f4c38,
    secondaryHex: 0x4b3f30,
    metalness: 0.35,
    roughness: 0.6,
  },
};

export const ATTACHMENTS: Record<string, AttachmentOption> = {
  // Barrels
  barrel_pistol_std: { id: 'barrel_pistol_std', slot: 'barrel', name: 'Standard Duty Barrel', lengthDelta: 0, weightDeltaKg: 0, handlingDelta: 0, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 0, visualStyle: 'standard' },
  barrel_pistol_threaded: { id: 'barrel_pistol_threaded', slot: 'barrel', name: 'Threaded Match Barrel', lengthDelta: 0.025, weightDeltaKg: 0.06, handlingDelta: -1, stabilityDelta: 3, rangeDelta: 4, concealmentDelta: -2, visualStyle: 'threaded' },
  barrel_smg_compact: { id: 'barrel_smg_compact', slot: 'barrel', name: 'Compact Entry Barrel', lengthDelta: -0.04, weightDeltaKg: -0.14, handlingDelta: 6, stabilityDelta: -3, rangeDelta: -5, concealmentDelta: 7, visualStyle: 'short' },
  barrel_smg_std: { id: 'barrel_smg_std', slot: 'barrel', name: 'Standard Subgun Barrel', lengthDelta: 0, weightDeltaKg: 0, handlingDelta: 0, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 0, visualStyle: 'standard' },
  barrel_carbine_105: { id: 'barrel_carbine_105', slot: 'barrel', name: 'CQB Short Barrel', lengthDelta: -0.09, weightDeltaKg: -0.25, handlingDelta: 9, stabilityDelta: -4, rangeDelta: -7, concealmentDelta: 10, visualStyle: 'short' },
  barrel_carbine_145: { id: 'barrel_carbine_145', slot: 'barrel', name: 'Standard Carbine Barrel', lengthDelta: 0, weightDeltaKg: 0, handlingDelta: 0, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 0, visualStyle: 'standard' },
  barrel_rifle_165: { id: 'barrel_rifle_165', slot: 'barrel', name: 'Heavy Field Barrel', lengthDelta: 0.08, weightDeltaKg: 0.32, handlingDelta: -5, stabilityDelta: 6, rangeDelta: 8, concealmentDelta: -6, visualStyle: 'heavy' },
  barrel_shotgun_185: { id: 'barrel_shotgun_185', slot: 'barrel', name: 'Breacher Cylinder Barrel', lengthDelta: -0.07, weightDeltaKg: -0.22, handlingDelta: 7, stabilityDelta: -3, rangeDelta: -4, concealmentDelta: 6, visualStyle: 'short' },
  barrel_shotgun_20: { id: 'barrel_shotgun_20', slot: 'barrel', name: 'Standard Tactical Barrel', lengthDelta: 0, weightDeltaKg: 0, handlingDelta: 0, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 0, visualStyle: 'standard' },
  barrel_precision_20: { id: 'barrel_precision_20', slot: 'barrel', name: 'Match Fluted Barrel', lengthDelta: 0, weightDeltaKg: 0, handlingDelta: 0, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 0, visualStyle: 'fluted' },
  barrel_precision_24: { id: 'barrel_precision_24', slot: 'barrel', name: 'Long-Range Bull Barrel', lengthDelta: 0.12, weightDeltaKg: 0.45, handlingDelta: -8, stabilityDelta: 9, rangeDelta: 10, concealmentDelta: -9, visualStyle: 'heavy_long' },

  // Muzzles
  muzzle_none: { id: 'muzzle_none', slot: 'muzzle', name: 'Bare Thread / Factory', lengthDelta: 0, weightDeltaKg: 0, handlingDelta: 1, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 2, visualStyle: 'none' },
  muzzle_flash_hider: { id: 'muzzle_flash_hider', slot: 'muzzle', name: 'Three-Prong Flash Hider', lengthDelta: 0.04, weightDeltaKg: 0.08, handlingDelta: 0, stabilityDelta: 3, rangeDelta: 1, concealmentDelta: -1, visualStyle: 'flash_hider' },
  muzzle_compensator: { id: 'muzzle_compensator', slot: 'muzzle', name: 'Tactical Brake / Comp', lengthDelta: 0.05, weightDeltaKg: 0.11, handlingDelta: -1, stabilityDelta: 8, rangeDelta: 2, concealmentDelta: -2, visualStyle: 'brake' },
  muzzle_suppressor_pistol: { id: 'muzzle_suppressor_pistol', slot: 'muzzle', name: 'Compact Sound Moderator', lengthDelta: 0.14, weightDeltaKg: 0.24, handlingDelta: -5, stabilityDelta: 6, rangeDelta: 4, concealmentDelta: -9, visualStyle: 'suppressor_compact' },
  muzzle_suppressor_rifle: { id: 'muzzle_suppressor_rifle', slot: 'muzzle', name: 'QD Tactical Suppressor', lengthDelta: 0.16, weightDeltaKg: 0.42, handlingDelta: -6, stabilityDelta: 8, rangeDelta: 5, concealmentDelta: -10, visualStyle: 'suppressor_rifle' },
  muzzle_shotgun_choke: { id: 'muzzle_shotgun_choke', slot: 'muzzle', name: 'Breacher Standoff Choke', lengthDelta: 0.05, weightDeltaKg: 0.12, handlingDelta: -1, stabilityDelta: 4, rangeDelta: 5, concealmentDelta: -2, visualStyle: 'choke' },

  // Optics
  optic_irons: { id: 'optic_irons', slot: 'optic', name: 'Iron Sights', weightDeltaKg: 0, handlingDelta: 4, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 4, visualStyle: 'irons' },
  optic_mini_reflex: { id: 'optic_mini_reflex', slot: 'optic', name: 'Micro Slide Reflex', weightDeltaKg: 0.05, handlingDelta: 3, stabilityDelta: 2, rangeDelta: 4, concealmentDelta: -1, visualStyle: 'micro_red_dot' },
  optic_red_dot: { id: 'optic_red_dot', slot: 'optic', name: 'Tactical Red Dot', weightDeltaKg: 0.18, handlingDelta: 2, stabilityDelta: 2, rangeDelta: 6, concealmentDelta: -2, visualStyle: 'tube_red_dot' },
  optic_holo: { id: 'optic_holo', slot: 'optic', name: 'Holographic Sight', weightDeltaKg: 0.28, handlingDelta: 0, stabilityDelta: 4, rangeDelta: 7, concealmentDelta: -3, visualStyle: 'holo' },
  optic_acog_4x: { id: 'optic_acog_4x', slot: 'optic', name: '4x Prism Combat Optic', weightDeltaKg: 0.42, handlingDelta: -3, stabilityDelta: 3, rangeDelta: 14, concealmentDelta: -4, visualStyle: 'prism_4x' },
  optic_lpvo_6x: { id: 'optic_lpvo_6x', slot: 'optic', name: '1-6x Variable LPVO', weightDeltaKg: 0.56, handlingDelta: -5, stabilityDelta: 4, rangeDelta: 16, concealmentDelta: -6, visualStyle: 'lpvo' },
  optic_sniper_12x: { id: 'optic_sniper_12x', slot: 'optic', name: '3-12x Precision Scope', weightDeltaKg: 0.85, handlingDelta: -8, stabilityDelta: 5, rangeDelta: 22, concealmentDelta: -9, visualStyle: 'sniper_scope' },

  // Handguards
  hg_polymer_std: { id: 'hg_polymer_std', slot: 'handguard', name: 'Factory Polymer Forend', weightDeltaKg: 0, handlingDelta: 2, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 2, visualStyle: 'polymer' },
  hg_quad_rail: { id: 'hg_quad_rail', slot: 'handguard', name: 'RIS Quad Rail', weightDeltaKg: 0.22, handlingDelta: -2, stabilityDelta: 5, rangeDelta: 2, concealmentDelta: -2, visualStyle: 'quad_rail' },
  hg_mlok_slim: { id: 'hg_mlok_slim', slot: 'handguard', name: 'M-LOK Free-Float Rail', weightDeltaKg: 0.11, handlingDelta: 4, stabilityDelta: 4, rangeDelta: 4, concealmentDelta: 1, visualStyle: 'mlok' },
  hg_ribbed_pump: { id: 'hg_ribbed_pump', slot: 'handguard', name: 'Ribbed Tactical Forend', weightDeltaKg: 0.08, handlingDelta: 3, stabilityDelta: 4, rangeDelta: 0, concealmentDelta: 0, visualStyle: 'ribbed' },
  hg_chassis_shroud: { id: 'hg_chassis_shroud', slot: 'handguard', name: 'Precision NV Bridge Rail', weightDeltaKg: 0.25, handlingDelta: -3, stabilityDelta: 7, rangeDelta: 5, concealmentDelta: -3, visualStyle: 'chassis_rail' },

  // Underbarrel / Accessories
  ub_none: { id: 'ub_none', slot: 'underbarrel', name: 'Clean Rail', weightDeltaKg: 0, handlingDelta: 2, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 3, visualStyle: 'none' },
  ub_tac_light: { id: 'ub_tac_light', slot: 'underbarrel', name: 'Weapon Mounted Light', weightDeltaKg: 0.12, handlingDelta: -1, stabilityDelta: 2, rangeDelta: 3, concealmentDelta: -2, visualStyle: 'light' },
  ub_laser_module: { id: 'ub_laser_module', slot: 'underbarrel', name: 'Aiming Laser Box', weightDeltaKg: 0.19, handlingDelta: 1, stabilityDelta: 4, rangeDelta: 5, concealmentDelta: -3, visualStyle: 'laser' },
  ub_vert_grip: { id: 'ub_vert_grip', slot: 'underbarrel', name: 'Vertical Foregrip', weightDeltaKg: 0.14, handlingDelta: 2, stabilityDelta: 8, rangeDelta: 0, concealmentDelta: -3, visualStyle: 'vertical_grip' },
  ub_angled_grip: { id: 'ub_angled_grip', slot: 'underbarrel', name: 'Angled Foregrip', weightDeltaKg: 0.1, handlingDelta: 5, stabilityDelta: 5, rangeDelta: 0, concealmentDelta: -1, visualStyle: 'angled_grip' },
  ub_bipod: { id: 'ub_bipod', slot: 'underbarrel', name: 'Folding Tactical Bipod', weightDeltaKg: 0.36, handlingDelta: -6, stabilityDelta: 14, rangeDelta: 8, concealmentDelta: -5, visualStyle: 'bipod' },

  // Magazines
  mag_std: { id: 'mag_std', slot: 'magazine', name: 'Standard Issue Mag', weightDeltaKg: 0, handlingDelta: 0, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 0, visualStyle: 'standard' },
  mag_extended: { id: 'mag_extended', slot: 'magazine', name: 'Extended Capacity Mag', weightDeltaKg: 0.24, handlingDelta: -4, stabilityDelta: 2, rangeDelta: 0, concealmentDelta: -6, visualStyle: 'extended' },
  mag_polymer_window: { id: 'mag_polymer_window', slot: 'magazine', name: 'Windowed Polymer Mag', weightDeltaKg: -0.05, handlingDelta: 3, stabilityDelta: 1, rangeDelta: 0, concealmentDelta: 1, visualStyle: 'polymer' },
  mag_tube_ext: { id: 'mag_tube_ext', slot: 'magazine', name: 'Extended Tube (+2)', weightDeltaKg: 0.18, handlingDelta: -3, stabilityDelta: 3, rangeDelta: 0, concealmentDelta: -3, visualStyle: 'tube_ext' },
  mag_rpk_drum: { id: 'mag_rpk_drum', slot: 'magazine', name: '75-Rd Steel Drum Mag', weightDeltaKg: 0.92, handlingDelta: -9, stabilityDelta: 5, rangeDelta: 0, concealmentDelta: -10, visualStyle: 'rpk_drum' },
  mag_m240_belt_100: { id: 'mag_m240_belt_100', slot: 'magazine', name: '100-Rd Assault Belt Pouch', weightDeltaKg: 0, handlingDelta: 0, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 0, visualStyle: 'belt_100' },
  mag_m240_belt_200: { id: 'mag_m240_belt_200', slot: 'magazine', name: '200-Rd Linked Ammo Box', weightDeltaKg: 1.45, handlingDelta: -10, stabilityDelta: 8, rangeDelta: 0, concealmentDelta: -12, visualStyle: 'belt_200' },

  // Stocks
  stock_std: { id: 'stock_std', slot: 'stock', name: 'Factory Standard Stock', weightDeltaKg: 0, handlingDelta: 0, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 0, visualStyle: 'standard' },
  stock_collapsed: { id: 'stock_collapsed', slot: 'stock', name: 'Collapsed / Folded Stock', weightDeltaKg: -0.1, handlingDelta: 8, stabilityDelta: -6, rangeDelta: -3, concealmentDelta: 12, visualStyle: 'collapsed' },
  stock_crane: { id: 'stock_crane', slot: 'stock', name: 'SOPMOD Crane Stock', weightDeltaKg: 0.14, handlingDelta: -1, stabilityDelta: 7, rangeDelta: 3, concealmentDelta: -2, visualStyle: 'crane' },
  stock_precision_adj: { id: 'stock_precision_adj', slot: 'stock', name: 'Adjustable Cheek-Riser Stock', weightDeltaKg: 0.34, handlingDelta: -5, stabilityDelta: 11, rangeDelta: 7, concealmentDelta: -6, visualStyle: 'precision_adj' },

  // Grips
  grip_std: { id: 'grip_std', slot: 'grip', name: 'Factory Ergonomic Grip', weightDeltaKg: 0, handlingDelta: 0, stabilityDelta: 0, rangeDelta: 0, concealmentDelta: 0, visualStyle: 'standard' },
  grip_stippled: { id: 'grip_stippled', slot: 'grip', name: 'Stippled High-Traction Grip', weightDeltaKg: 0.02, handlingDelta: 4, stabilityDelta: 4, rangeDelta: 0, concealmentDelta: 0, visualStyle: 'stippled' },
  grip_rubberized: { id: 'grip_rubberized', slot: 'grip', name: 'Overmolded Rubber Grip', weightDeltaKg: 0.05, handlingDelta: 2, stabilityDelta: 6, rangeDelta: 0, concealmentDelta: -1, visualStyle: 'rubber' },
};

export const WEAPONS: WeaponDefinition[] = [
  // HANDGUNS (1-3)
  {
    id: 'sig_m17',
    name: 'SIG M17',
    manufacturer: 'SIG Defense',
    category: 'handgun',
    caliberFamily: 'pulse_9x',
    caliberLabel: '9X Duty',
    magCapacity: 17,
    fireModes: ['semi'],
    rpmGame: 360,
    baseWeightKg: 0.84,
    baseStats: { handling: 88, stability: 72, range: 36, concealment: 92 },
    silhouette: { bodyLength: 0.21, bodyHeight: 0.14, bodyWidth: 0.034, barrelLength: 0.12, barrelRadius: 0.009, stockStyle: 'none', magStyle: 'pistol_grip', receiverStyle: 'pistol_closed' },
    supportedSlots: ['barrel', 'muzzle', 'optic', 'underbarrel', 'magazine', 'grip'],
    compatibleAttachments: {
      barrel: ['barrel_pistol_std', 'barrel_pistol_threaded'],
      muzzle: ['muzzle_none', 'muzzle_compensator', 'muzzle_suppressor_pistol'],
      optic: ['optic_irons', 'optic_mini_reflex'],
      underbarrel: ['ub_none', 'ub_tac_light'],
      magazine: ['mag_std', 'mag_extended'],
      grip: ['grip_std', 'grip_stippled'],
    },
    defaultAttachments: { barrel: 'barrel_pistol_std', muzzle: 'muzzle_none', optic: 'optic_irons', underbarrel: 'ub_none', magazine: 'mag_std', grip: 'grip_std' },
    defaultFinish: 'coyote_tan',
    description: 'Modular coyote-finished service handgun with optic-ready slide and crisp duty balance.',
  },
  {
    id: 'glock_19',
    name: 'Glock 19',
    manufacturer: 'Glock Systems',
    category: 'handgun',
    caliberFamily: 'pulse_9x',
    caliberLabel: '9X Duty',
    magCapacity: 15,
    fireModes: ['semi'],
    rpmGame: 380,
    baseWeightKg: 0.67,
    baseStats: { handling: 92, stability: 70, range: 34, concealment: 95 },
    silhouette: { bodyLength: 0.185, bodyHeight: 0.128, bodyWidth: 0.032, barrelLength: 0.102, barrelRadius: 0.0085, stockStyle: 'none', magStyle: 'pistol_grip', receiverStyle: 'pistol_closed' },
    supportedSlots: ['barrel', 'muzzle', 'optic', 'underbarrel', 'magazine', 'grip'],
    compatibleAttachments: {
      barrel: ['barrel_pistol_std', 'barrel_pistol_threaded'],
      muzzle: ['muzzle_none', 'muzzle_compensator', 'muzzle_suppressor_pistol'],
      optic: ['optic_irons', 'optic_mini_reflex'],
      underbarrel: ['ub_none', 'ub_tac_light'],
      magazine: ['mag_std', 'mag_extended'],
      grip: ['grip_std', 'grip_stippled', 'grip_rubberized'],
    },
    defaultAttachments: { barrel: 'barrel_pistol_std', muzzle: 'muzzle_none', optic: 'optic_irons', underbarrel: 'ub_none', magazine: 'mag_std', grip: 'grip_std' },
    defaultFinish: 'matte_oxide',
    description: 'Compact polymer-framed sidearm prized for low bore axis, rapid handling, and field reliability.',
  },
  {
    id: 'beretta_m9',
    name: 'Beretta M9',
    manufacturer: 'Beretta Ordnance',
    category: 'handgun',
    caliberFamily: 'pulse_9x',
    caliberLabel: '9X Duty',
    magCapacity: 15,
    fireModes: ['semi'],
    rpmGame: 340,
    baseWeightKg: 0.96,
    baseStats: { handling: 82, stability: 78, range: 39, concealment: 84 },
    silhouette: { bodyLength: 0.217, bodyHeight: 0.137, bodyWidth: 0.038, barrelLength: 0.125, barrelRadius: 0.0095, stockStyle: 'none', magStyle: 'pistol_grip', receiverStyle: 'pistol_open' },
    supportedSlots: ['barrel', 'muzzle', 'underbarrel', 'magazine', 'grip'],
    compatibleAttachments: {
      barrel: ['barrel_pistol_std', 'barrel_pistol_threaded'],
      muzzle: ['muzzle_none', 'muzzle_suppressor_pistol'],
      underbarrel: ['ub_none', 'ub_tac_light'],
      magazine: ['mag_std', 'mag_extended'],
      grip: ['grip_std', 'grip_rubberized'],
    },
    defaultAttachments: { barrel: 'barrel_pistol_std', muzzle: 'muzzle_none', underbarrel: 'ub_none', magazine: 'mag_std', grip: 'grip_std' },
    defaultFinish: 'matte_oxide',
    description: 'Full-size alloy-frame handgun featuring the signature open-top slide and steady recoil control.',
  },

  // SUBMACHINE GUNS (4-6)
  {
    id: 'hk_mp5a3',
    name: 'HK MP5A3',
    manufacturer: 'Heckler Tactical',
    category: 'smg',
    caliberFamily: 'pulse_9x',
    caliberLabel: '9X Subgun',
    magCapacity: 30,
    fireModes: ['semi', 'burst', 'auto'],
    rpmGame: 760,
    baseWeightKg: 2.9,
    baseStats: { handling: 80, stability: 82, range: 52, concealment: 72 },
    silhouette: { bodyLength: 0.42, bodyHeight: 0.17, bodyWidth: 0.048, barrelLength: 0.225, barrelRadius: 0.011, stockStyle: 'telescoping', magStyle: 'curved_smg', receiverStyle: 'mp5' },
    supportedSlots: ['barrel', 'muzzle', 'optic', 'handguard', 'underbarrel', 'magazine', 'stock'],
    compatibleAttachments: {
      barrel: ['barrel_smg_std', 'barrel_smg_compact'],
      muzzle: ['muzzle_none', 'muzzle_flash_hider', 'muzzle_suppressor_pistol'],
      optic: ['optic_irons', 'optic_red_dot', 'optic_holo'],
      handguard: ['hg_polymer_std', 'hg_quad_rail', 'hg_mlok_slim'],
      underbarrel: ['ub_none', 'ub_tac_light', 'ub_vert_grip'],
      magazine: ['mag_std', 'mag_extended'],
      stock: ['stock_std', 'stock_collapsed'],
    },
    defaultAttachments: { barrel: 'barrel_smg_std', muzzle: 'muzzle_flash_hider', optic: 'optic_irons', handguard: 'hg_polymer_std', underbarrel: 'ub_none', magazine: 'mag_std', stock: 'stock_std' },
    defaultFinish: 'matte_oxide',
    description: 'Iconic roller-delayed submachine gun with curved magazine, hooded front sight, and collapsible rail stock.',
  },
  {
    id: 'hk_mp7a2',
    name: 'HK MP7A2',
    manufacturer: 'Heckler Tactical',
    category: 'smg',
    caliberFamily: 'compact_46p',
    caliberLabel: '46P Compact',
    magCapacity: 40,
    fireModes: ['semi', 'auto'],
    rpmGame: 860,
    baseWeightKg: 1.9,
    baseStats: { handling: 90, stability: 78, range: 55, concealment: 86 },
    silhouette: { bodyLength: 0.36, bodyHeight: 0.16, bodyWidth: 0.044, barrelLength: 0.18, barrelRadius: 0.009, stockStyle: 'telescoping', magStyle: 'pistol_grip', receiverStyle: 'mp7' },
    supportedSlots: ['muzzle', 'optic', 'underbarrel', 'magazine', 'stock'],
    compatibleAttachments: {
      muzzle: ['muzzle_flash_hider', 'muzzle_suppressor_pistol'],
      optic: ['optic_irons', 'optic_mini_reflex', 'optic_red_dot'],
      underbarrel: ['ub_none', 'ub_vert_grip', 'ub_laser_module'],
      magazine: ['mag_std', 'mag_extended'],
      stock: ['stock_std', 'stock_collapsed'],
    },
    defaultAttachments: { muzzle: 'muzzle_flash_hider', optic: 'optic_red_dot', underbarrel: 'ub_vert_grip', magazine: 'mag_std', stock: 'stock_std' },
    defaultFinish: 'titanium_cerakote',
    description: 'Ultra-compact personal defense weapon with grip-fed magazine and full-length top Picatinny rail.',
  },
  {
    id: 'ump45',
    name: 'UMP45',
    manufacturer: 'Heckler Tactical',
    category: 'smg',
    caliberFamily: 'velocity_45c',
    caliberLabel: '45C Heavy',
    magCapacity: 25,
    fireModes: ['semi', 'burst', 'auto'],
    rpmGame: 600,
    baseWeightKg: 2.5,
    baseStats: { handling: 82, stability: 74, range: 50, concealment: 75 },
    silhouette: { bodyLength: 0.44, bodyHeight: 0.18, bodyWidth: 0.052, barrelLength: 0.2, barrelRadius: 0.012, stockStyle: 'folding', magStyle: 'straight_smg', receiverStyle: 'ump' },
    supportedSlots: ['muzzle', 'optic', 'underbarrel', 'magazine', 'stock'],
    compatibleAttachments: {
      muzzle: ['muzzle_none', 'muzzle_compensator', 'muzzle_suppressor_pistol'],
      optic: ['optic_irons', 'optic_red_dot', 'optic_holo'],
      underbarrel: ['ub_none', 'ub_vert_grip', 'ub_angled_grip', 'ub_tac_light'],
      magazine: ['mag_std', 'mag_extended'],
      stock: ['stock_std', 'stock_collapsed'],
    },
    defaultAttachments: { muzzle: 'muzzle_none', optic: 'optic_holo', underbarrel: 'ub_angled_grip', magazine: 'mag_std', stock: 'stock_std' },
    defaultFinish: 'matte_oxide',
    description: 'Polymer-receiver submachine gun with straight stick magazine and side-folding skeleton stock.',
  },

  // RIFLES & CARBINES (7-11)
  {
    id: 'm4a1',
    name: 'M4A1',
    manufacturer: 'Colt Defense',
    category: 'rifle',
    caliberFamily: 'tactical_55t',
    caliberLabel: '55T Carbine',
    magCapacity: 30,
    fireModes: ['semi', 'auto'],
    rpmGame: 740,
    baseWeightKg: 3.1,
    baseStats: { handling: 76, stability: 76, range: 72, concealment: 52 },
    silhouette: { bodyLength: 0.56, bodyHeight: 0.19, bodyWidth: 0.056, barrelLength: 0.368, barrelRadius: 0.011, stockStyle: 'telescoping', magStyle: 'stanag', receiverStyle: 'ar15' },
    supportedSlots: ['barrel', 'muzzle', 'optic', 'handguard', 'underbarrel', 'magazine', 'stock', 'grip'],
    compatibleAttachments: {
      barrel: ['barrel_carbine_105', 'barrel_carbine_145', 'barrel_rifle_165'],
      muzzle: ['muzzle_flash_hider', 'muzzle_compensator', 'muzzle_suppressor_rifle'],
      optic: ['optic_irons', 'optic_red_dot', 'optic_holo', 'optic_acog_4x', 'optic_lpvo_6x'],
      handguard: ['hg_polymer_std', 'hg_quad_rail', 'hg_mlok_slim'],
      underbarrel: ['ub_none', 'ub_vert_grip', 'ub_angled_grip', 'ub_laser_module', 'ub_tac_light'],
      magazine: ['mag_std', 'mag_polymer_window', 'mag_extended'],
      stock: ['stock_std', 'stock_crane', 'stock_collapsed'],
      grip: ['grip_std', 'grip_stippled', 'grip_rubberized'],
    },
    defaultAttachments: { barrel: 'barrel_carbine_145', muzzle: 'muzzle_flash_hider', optic: 'optic_red_dot', handguard: 'hg_quad_rail', underbarrel: 'ub_vert_grip', magazine: 'mag_std', stock: 'stock_crane', grip: 'grip_std' },
    defaultFinish: 'matte_oxide',
    description: 'Versatile modern service carbine with full modular rail compatibility across CQB and field roles.',
  },
  {
    id: 'hk416a5',
    name: 'HK416A5',
    manufacturer: 'Heckler Tactical',
    category: 'rifle',
    caliberFamily: 'tactical_55t',
    caliberLabel: '55T Carbine',
    magCapacity: 30,
    fireModes: ['semi', 'auto'],
    rpmGame: 760,
    baseWeightKg: 3.45,
    baseStats: { handling: 74, stability: 82, range: 74, concealment: 50 },
    silhouette: { bodyLength: 0.57, bodyHeight: 0.2, bodyWidth: 0.058, barrelLength: 0.368, barrelRadius: 0.0115, stockStyle: 'telescoping', magStyle: 'stanag', receiverStyle: 'ar15' },
    supportedSlots: ['barrel', 'muzzle', 'optic', 'handguard', 'underbarrel', 'magazine', 'stock', 'grip'],
    compatibleAttachments: {
      barrel: ['barrel_carbine_105', 'barrel_carbine_145', 'barrel_rifle_165'],
      muzzle: ['muzzle_flash_hider', 'muzzle_compensator', 'muzzle_suppressor_rifle'],
      optic: ['optic_irons', 'optic_red_dot', 'optic_holo', 'optic_acog_4x', 'optic_lpvo_6x'],
      handguard: ['hg_quad_rail', 'hg_mlok_slim'],
      underbarrel: ['ub_none', 'ub_vert_grip', 'ub_angled_grip', 'ub_laser_module', 'ub_tac_light'],
      magazine: ['mag_std', 'mag_polymer_window', 'mag_extended'],
      stock: ['stock_std', 'stock_crane'],
      grip: ['grip_std', 'grip_rubberized'],
    },
    defaultAttachments: { barrel: 'barrel_carbine_145', muzzle: 'muzzle_flash_hider', optic: 'optic_holo', handguard: 'hg_mlok_slim', underbarrel: 'ub_angled_grip', magazine: 'mag_polymer_window', stock: 'stock_std', grip: 'grip_std' },
    defaultFinish: 'flat_dark_earth',
    description: 'Short-stroke piston carbine featuring raised upper profile, ambidextrous controls, and slim tactical rail.',
  },
  {
    id: 'ak12',
    name: 'AK-12',
    manufacturer: 'Izhmash Modern',
    category: 'rifle',
    caliberFamily: 'tactical_55t',
    caliberLabel: '54T Field',
    magCapacity: 30,
    fireModes: ['semi', 'burst', 'auto'],
    rpmGame: 680,
    baseWeightKg: 3.3,
    baseStats: { handling: 72, stability: 74, range: 73, concealment: 48 },
    silhouette: { bodyLength: 0.6, bodyHeight: 0.2, bodyWidth: 0.058, barrelLength: 0.415, barrelRadius: 0.0115, stockStyle: 'folding', magStyle: 'ak_curved', receiverStyle: 'ak12' },
    supportedSlots: ['muzzle', 'optic', 'handguard', 'underbarrel', 'magazine', 'stock', 'grip'],
    compatibleAttachments: {
      muzzle: ['muzzle_compensator', 'muzzle_flash_hider', 'muzzle_suppressor_rifle'],
      optic: ['optic_irons', 'optic_red_dot', 'optic_holo', 'optic_acog_4x'],
      handguard: ['hg_polymer_std', 'hg_quad_rail'],
      underbarrel: ['ub_none', 'ub_vert_grip', 'ub_angled_grip', 'ub_laser_module'],
      magazine: ['mag_std', 'mag_polymer_window', 'mag_extended'],
      stock: ['stock_std', 'stock_collapsed'],
      grip: ['grip_std', 'grip_stippled'],
    },
    defaultAttachments: { muzzle: 'muzzle_compensator', optic: 'optic_red_dot', handguard: 'hg_polymer_std', underbarrel: 'ub_none', magazine: 'mag_std', stock: 'stock_std', grip: 'grip_std' },
    defaultFinish: 'matte_oxide',
    description: 'Modernized stamped-receiver rifle with free-floated forend, full top rail, and distinctive curved magazine.',
  },
  {
    id: 'fn_scar_h',
    name: 'FN SCAR-H',
    manufacturer: 'Fabrique Tactical',
    category: 'rifle',
    caliberFamily: 'heavy_76h',
    caliberLabel: '76H Battle',
    magCapacity: 20,
    fireModes: ['semi', 'auto'],
    rpmGame: 600,
    baseWeightKg: 3.7,
    baseStats: { handling: 66, stability: 70, range: 84, concealment: 44 },
    silhouette: { bodyLength: 0.62, bodyHeight: 0.21, bodyWidth: 0.064, barrelLength: 0.406, barrelRadius: 0.0125, stockStyle: 'scar_boot', magStyle: 'box_762', receiverStyle: 'scar' },
    supportedSlots: ['barrel', 'muzzle', 'optic', 'underbarrel', 'magazine', 'stock', 'grip'],
    compatibleAttachments: {
      barrel: ['barrel_carbine_145', 'barrel_rifle_165'],
      muzzle: ['muzzle_compensator', 'muzzle_flash_hider', 'muzzle_suppressor_rifle'],
      optic: ['optic_irons', 'optic_holo', 'optic_acog_4x', 'optic_lpvo_6x'],
      underbarrel: ['ub_none', 'ub_vert_grip', 'ub_angled_grip', 'ub_bipod', 'ub_laser_module'],
      magazine: ['mag_std', 'mag_extended'],
      stock: ['stock_std', 'stock_collapsed'],
      grip: ['grip_std', 'grip_rubberized'],
    },
    defaultAttachments: { barrel: 'barrel_carbine_145', muzzle: 'muzzle_compensator', optic: 'optic_acog_4x', underbarrel: 'ub_angled_grip', magazine: 'mag_std', stock: 'stock_std', grip: 'grip_std' },
    defaultFinish: 'flat_dark_earth',
    description: 'Monolithic heavy battle rifle recognizable by its boxy FDE upper receiver and folding adjustable boot stock.',
  },
  {
    id: 'm27_iar',
    name: 'M27 IAR',
    manufacturer: 'Heckler Tactical',
    category: 'rifle',
    caliberFamily: 'tactical_55t',
    caliberLabel: '55T Support',
    magCapacity: 30,
    fireModes: ['semi', 'auto'],
    rpmGame: 750,
    baseWeightKg: 3.9,
    baseStats: { handling: 64, stability: 85, range: 80, concealment: 40 },
    silhouette: { bodyLength: 0.64, bodyHeight: 0.2, bodyWidth: 0.06, barrelLength: 0.42, barrelRadius: 0.0125, stockStyle: 'telescoping', magStyle: 'stanag', receiverStyle: 'ar15' },
    supportedSlots: ['muzzle', 'optic', 'handguard', 'underbarrel', 'magazine', 'stock', 'grip'],
    compatibleAttachments: {
      muzzle: ['muzzle_flash_hider', 'muzzle_compensator', 'muzzle_suppressor_rifle'],
      optic: ['optic_irons', 'optic_acog_4x', 'optic_lpvo_6x', 'optic_holo'],
      handguard: ['hg_quad_rail', 'hg_mlok_slim'],
      underbarrel: ['ub_bipod', 'ub_vert_grip', 'ub_laser_module', 'ub_none'],
      magazine: ['mag_std', 'mag_polymer_window', 'mag_extended'],
      stock: ['stock_std', 'stock_crane'],
      grip: ['grip_std', 'grip_rubberized'],
    },
    defaultAttachments: { muzzle: 'muzzle_flash_hider', optic: 'optic_acog_4x', handguard: 'hg_quad_rail', underbarrel: 'ub_bipod', magazine: 'mag_polymer_window', stock: 'stock_crane', grip: 'grip_std' },
    defaultFinish: 'matte_oxide',
    description: 'Infantry automatic rifle built with heavy free-floating barrel and extended rail for sustained accuracy.',
  },

  // SHOTGUNS (12-13)
  {
    id: 'mossberg_500',
    name: 'Mossberg 500',
    manufacturer: 'Mossberg Arms',
    category: 'shotgun',
    caliberFamily: 'scatter_12s',
    caliberLabel: '12S Utility',
    magCapacity: 6,
    fireModes: ['pump'],
    rpmGame: 78,
    baseWeightKg: 3.3,
    baseStats: { handling: 72, stability: 64, range: 32, concealment: 46 },
    silhouette: { bodyLength: 0.66, bodyHeight: 0.16, bodyWidth: 0.052, barrelLength: 0.508, barrelRadius: 0.014, stockStyle: 'fixed', magStyle: 'tube', receiverStyle: 'shotgun_pump' },
    supportedSlots: ['barrel', 'muzzle', 'optic', 'handguard', 'underbarrel', 'magazine', 'stock'],
    compatibleAttachments: {
      barrel: ['barrel_shotgun_185', 'barrel_shotgun_20'],
      muzzle: ['muzzle_none', 'muzzle_shotgun_choke'],
      optic: ['optic_irons', 'optic_red_dot'],
      handguard: ['hg_ribbed_pump', 'hg_polymer_std'],
      underbarrel: ['ub_none', 'ub_tac_light'],
      magazine: ['mag_std', 'mag_tube_ext'],
      stock: ['stock_std', 'stock_collapsed'],
    },
    defaultAttachments: { barrel: 'barrel_shotgun_20', muzzle: 'muzzle_shotgun_choke', optic: 'optic_irons', handguard: 'hg_ribbed_pump', underbarrel: 'ub_none', magazine: 'mag_std', stock: 'stock_std' },
    defaultFinish: 'matte_oxide',
    description: 'Rugged pump-action tactical shotgun with under-barrel tubular magazine and tang safety.',
  },
  {
    id: 'benelli_m4',
    name: 'Benelli M4',
    manufacturer: 'Benelli Ordnance',
    category: 'shotgun',
    caliberFamily: 'scatter_12s',
    caliberLabel: '12S Tactical',
    magCapacity: 7,
    fireModes: ['semi'],
    rpmGame: 210,
    baseWeightKg: 3.82,
    baseStats: { handling: 68, stability: 72, range: 36, concealment: 42 },
    silhouette: { bodyLength: 0.68, bodyHeight: 0.17, bodyWidth: 0.056, barrelLength: 0.47, barrelRadius: 0.0145, stockStyle: 'telescoping', magStyle: 'tube', receiverStyle: 'shotgun_semi' },
    supportedSlots: ['barrel', 'muzzle', 'optic', 'underbarrel', 'magazine', 'stock', 'grip'],
    compatibleAttachments: {
      barrel: ['barrel_shotgun_185', 'barrel_shotgun_20'],
      muzzle: ['muzzle_none', 'muzzle_shotgun_choke'],
      optic: ['optic_irons', 'optic_red_dot', 'optic_holo'],
      underbarrel: ['ub_none', 'ub_tac_light'],
      magazine: ['mag_std', 'mag_tube_ext'],
      stock: ['stock_std', 'stock_collapsed'],
      grip: ['grip_std', 'grip_rubberized'],
    },
    defaultAttachments: { barrel: 'barrel_shotgun_185', muzzle: 'muzzle_none', optic: 'optic_red_dot', underbarrel: 'ub_tac_light', magazine: 'mag_tube_ext', stock: 'stock_std', grip: 'grip_std' },
    defaultFinish: 'titanium_cerakote',
    description: 'Auto-regulating semi-automatic combat shotgun with pistol-grip collapsible stock and ghost-ring rail.',
  },

  // PRECISION RIFLES (14-15)
  {
    id: 'm110',
    name: 'M110',
    manufacturer: 'Knight Precision',
    category: 'precision',
    caliberFamily: 'match_30m',
    caliberLabel: '30M Marksman',
    magCapacity: 20,
    fireModes: ['semi'],
    rpmGame: 240,
    baseWeightKg: 4.9,
    baseStats: { handling: 54, stability: 84, range: 92, concealment: 28 },
    silhouette: { bodyLength: 0.72, bodyHeight: 0.2, bodyWidth: 0.06, barrelLength: 0.508, barrelRadius: 0.013, stockStyle: 'fixed', magStyle: 'dmr_box', receiverStyle: 'ar15' },
    supportedSlots: ['barrel', 'muzzle', 'optic', 'handguard', 'underbarrel', 'magazine', 'stock', 'grip'],
    compatibleAttachments: {
      barrel: ['barrel_precision_20', 'barrel_precision_24'],
      muzzle: ['muzzle_flash_hider', 'muzzle_compensator', 'muzzle_suppressor_rifle'],
      optic: ['optic_acog_4x', 'optic_lpvo_6x', 'optic_sniper_12x'],
      handguard: ['hg_quad_rail', 'hg_mlok_slim'],
      underbarrel: ['ub_bipod', 'ub_angled_grip', 'ub_none'],
      magazine: ['mag_std', 'mag_extended'],
      stock: ['stock_std', 'stock_precision_adj'],
      grip: ['grip_std', 'grip_rubberized'],
    },
    defaultAttachments: { barrel: 'barrel_precision_20', muzzle: 'muzzle_suppressor_rifle', optic: 'optic_sniper_12x', handguard: 'hg_quad_rail', underbarrel: 'ub_bipod', magazine: 'mag_std', stock: 'stock_precision_adj', grip: 'grip_std' },
    defaultFinish: 'coyote_tan',
    description: 'Semi-automatic precision marksman system with free-floating rail, quick-detach suppressor, and fixed stock.',
  },
  {
    id: 'm40a5',
    name: 'M40A5',
    manufacturer: 'Quantico Precision',
    category: 'precision',
    caliberFamily: 'match_30m',
    caliberLabel: '30M Match',
    magCapacity: 5,
    fireModes: ['bolt'],
    rpmGame: 46,
    baseWeightKg: 6.2,
    baseStats: { handling: 46, stability: 90, range: 98, concealment: 24 },
    silhouette: { bodyLength: 0.78, bodyHeight: 0.19, bodyWidth: 0.062, barrelLength: 0.61, barrelRadius: 0.014, stockStyle: 'precision_chassis', magStyle: 'dmr_box', receiverStyle: 'bolt_action' },
    supportedSlots: ['barrel', 'muzzle', 'optic', 'handguard', 'underbarrel', 'magazine', 'stock'],
    compatibleAttachments: {
      barrel: ['barrel_precision_20', 'barrel_precision_24'],
      muzzle: ['muzzle_compensator', 'muzzle_suppressor_rifle', 'muzzle_none'],
      optic: ['optic_lpvo_6x', 'optic_sniper_12x'],
      handguard: ['hg_chassis_shroud', 'hg_polymer_std'],
      underbarrel: ['ub_bipod', 'ub_none'],
      magazine: ['mag_std', 'mag_extended'],
      stock: ['stock_precision_adj', 'stock_std'],
    },
    defaultAttachments: { barrel: 'barrel_precision_24', muzzle: 'muzzle_compensator', optic: 'optic_sniper_12x', handguard: 'hg_chassis_shroud', underbarrel: 'ub_bipod', magazine: 'mag_std', stock: 'stock_precision_adj' },
    defaultFinish: 'ranger_green',
    description: 'Bolt-action precision rifle with heavy match barrel, adjustable cheek saddle, and night-vision bridge.',
  },

  // LIGHT & MEDIUM MACHINE GUNS (16-17)
  {
    id: 'rpk',
    name: 'RPK',
    manufacturer: 'Molot Vyatskie',
    category: 'lmg',
    caliberFamily: 'heavy_76h',
    caliberLabel: '76S Squad Auto',
    magCapacity: 45,
    fireModes: ['semi', 'auto'],
    rpmGame: 620,
    baseWeightKg: 4.8,
    baseStats: { handling: 54, stability: 82, range: 78, concealment: 26 },
    silhouette: {
      bodyLength: 0.72,
      bodyHeight: 0.22,
      bodyWidth: 0.058,
      barrelLength: 0.59,
      barrelRadius: 0.0135,
      stockStyle: 'rpk_clubfoot',
      magStyle: 'rpk_45_curved',
      receiverStyle: 'rpk',
    },
    supportedSlots: ['muzzle', 'optic', 'handguard', 'underbarrel', 'magazine', 'stock', 'grip'],
    compatibleAttachments: {
      muzzle: ['muzzle_none', 'muzzle_flash_hider', 'muzzle_compensator', 'muzzle_suppressor_rifle'],
      optic: ['optic_irons', 'optic_red_dot', 'optic_holo', 'optic_acog_4x'],
      handguard: ['hg_polymer_std', 'hg_quad_rail'],
      underbarrel: ['ub_bipod', 'ub_none', 'ub_vert_grip'],
      magazine: ['mag_std', 'mag_rpk_drum'],
      stock: ['stock_std', 'stock_collapsed'],
      grip: ['grip_std', 'grip_stippled'],
    },
    defaultAttachments: {
      muzzle: 'muzzle_flash_hider',
      optic: 'optic_irons',
      handguard: 'hg_polymer_std',
      underbarrel: 'ub_bipod',
      magazine: 'mag_std',
      stock: 'stock_std',
      grip: 'grip_std',
    },
    defaultFinish: 'matte_oxide',
    description: 'Heavy-barreled squad automatic rifle with bulged trunnion receiver, clubfoot stock, folding front bipod, and extended curved or drum magazines.',
  },
  {
    id: 'm240b',
    name: 'M240B',
    manufacturer: 'FN Ordnance',
    category: 'lmg',
    caliberFamily: 'heavy_76h',
    caliberLabel: '76H Belt-Fed',
    magCapacity: 100,
    fireModes: ['auto'],
    rpmGame: 650,
    baseWeightKg: 12.2,
    baseStats: { handling: 34, stability: 90, range: 90, concealment: 12 },
    silhouette: {
      bodyLength: 0.86,
      bodyHeight: 0.24,
      bodyWidth: 0.088,
      barrelLength: 0.551,
      barrelRadius: 0.0155,
      stockStyle: 'm240_buttstock',
      magStyle: 'm240_belt_box',
      receiverStyle: 'm240b',
    },
    supportedSlots: ['muzzle', 'optic', 'underbarrel', 'magazine', 'stock', 'grip'],
    compatibleAttachments: {
      muzzle: ['muzzle_flash_hider', 'muzzle_compensator'],
      optic: ['optic_irons', 'optic_red_dot', 'optic_holo', 'optic_acog_4x', 'optic_lpvo_6x'],
      underbarrel: ['ub_bipod', 'ub_none'],
      magazine: ['mag_m240_belt_100', 'mag_m240_belt_200'],
      stock: ['stock_std'],
      grip: ['grip_std', 'grip_rubberized'],
    },
    defaultAttachments: {
      muzzle: 'muzzle_flash_hider',
      optic: 'optic_acog_4x',
      underbarrel: 'ub_bipod',
      magazine: 'mag_m240_belt_100',
      stock: 'stock_std',
      grip: 'grip_std',
    },
    defaultFinish: 'matte_oxide',
    description: 'Full-size belt-fed general-purpose machine gun with hinged railed feed cover, perforated heat shield, linked ammunition box, and heavy bipod.',
  },
];

export function getWeaponById(id: string): WeaponDefinition {
  return WEAPONS.find((w) => w.id === id) ?? WEAPONS[6]; // fallback M4A1
}

export function createDefaultWeaponConfig(weapon: WeaponDefinition): WeaponConfiguration {
  return {
    weaponId: weapon.id,
    attachments: { ...weapon.defaultAttachments },
    finish: weapon.defaultFinish,
    weathering: 0.15,
  };
}

export function isAttachmentCompatible(
  weapon: WeaponDefinition,
  slot: AttachmentSlot,
  attachmentId: string
): boolean {
  if (!weapon.supportedSlots.includes(slot)) return false;
  const allowed = weapon.compatibleAttachments[slot];
  if (!allowed || !allowed.includes(attachmentId)) return false;
  const opt = ATTACHMENTS[attachmentId];
  return Boolean(opt && opt.slot === slot);
}

export function validateWeaponConfiguration(config: WeaponConfiguration): {
  valid: boolean;
  issues: string[];
  sanitized: WeaponConfiguration;
} {
  const weapon = getWeaponById(config.weaponId);
  const issues: string[] = [];
  const sanitizedAttachments: Partial<Record<AttachmentSlot, string>> = {};

  for (const slot of weapon.supportedSlots) {
    const chosen = config.attachments[slot];
    if (chosen && isAttachmentCompatible(weapon, slot, chosen)) {
      sanitizedAttachments[slot] = chosen;
    } else {
      if (chosen) {
        issues.push(`Incompatible ${slot} "${chosen}" replaced with default for ${weapon.name}`);
      }
      if (weapon.defaultAttachments[slot]) {
        sanitizedAttachments[slot] = weapon.defaultAttachments[slot];
      }
    }
  }

  // Pistol suppressor requires threaded barrel on handguns
  if (
    weapon.category === 'handgun' &&
    sanitizedAttachments.muzzle === 'muzzle_suppressor_pistol' &&
    sanitizedAttachments.barrel === 'barrel_pistol_std'
  ) {
    sanitizedAttachments.barrel = 'barrel_pistol_threaded';
    issues.push('Auto-selected Threaded Match Barrel for pistol sound moderator');
  }

  return {
    valid: issues.length === 0,
    issues,
    sanitized: {
      weaponId: weapon.id,
      attachments: sanitizedAttachments,
      finish: WEAPON_FINISHES[config.finish] ? config.finish : weapon.defaultFinish,
      weathering: Math.max(0, Math.min(1, config.weathering)),
    },
  };
}

export interface ComputedWeaponMetrics {
  weightKg: number;
  handling: number;
  stability: number;
  range: number;
  concealment: number;
  effectiveMagCapacity: number;
}

export function computeWeaponMetrics(config: WeaponConfiguration): ComputedWeaponMetrics {
  const weapon = getWeaponById(config.weaponId);
  let weightKg = weapon.baseWeightKg;
  let handling = weapon.baseStats.handling;
  let stability = weapon.baseStats.stability;
  let range = weapon.baseStats.range;
  let concealment = weapon.baseStats.concealment;
  let magBonus = 0;

  for (const slot of weapon.supportedSlots) {
    const attId = config.attachments[slot];
    if (!attId) continue;
    const att = ATTACHMENTS[attId];
    if (!att) continue;
    weightKg += att.weightDeltaKg;
    handling += att.handlingDelta;
    stability += att.stabilityDelta;
    range += att.rangeDelta;
    concealment += att.concealmentDelta;
    if (slot === 'magazine') {
      if (attId === 'mag_extended') magBonus = Math.max(4, Math.round(weapon.magCapacity * 0.4));
      if (attId === 'mag_tube_ext') magBonus = 2;
      if (attId === 'mag_rpk_drum') magBonus = 30; // 45 -> 75 rd steel drum
      if (attId === 'mag_m240_belt_200') magBonus = 100; // 100 -> 200 rd belt box
    }
  }

  const clamp = (v: number) => Math.max(5, Math.min(100, Math.round(v)));
  return {
    weightKg: Math.round(Math.max(0.4, weightKg) * 100) / 100,
    handling: clamp(handling),
    stability: clamp(stability),
    range: clamp(range),
    concealment: clamp(concealment),
    effectiveMagCapacity: weapon.magCapacity + magBonus,
  };
}

export function compareWeaponConfigs(a: WeaponConfiguration, b: WeaponConfiguration) {
  const mA = computeWeaponMetrics(a);
  const mB = computeWeaponMetrics(b);
  return {
    a: mA,
    b: mB,
    delta: {
      weightKg: Math.round((mB.weightKg - mA.weightKg) * 100) / 100,
      handling: mB.handling - mA.handling,
      stability: mB.stability - mA.stability,
      range: mB.range - mA.range,
      concealment: mB.concealment - mA.concealment,
      effectiveMagCapacity: mB.effectiveMagCapacity - mA.effectiveMagCapacity,
    },
  };
}
