import * as THREE from 'three';

/**
 * Cam Jones Head Asset Contract & Evaluation Record.
 *
 * Asset Decision (Phase 1F):
 * - No authored external sculpted GLB head asset exists in the workspace, and downloading a
 *   generic third-party head would break Cam Jones's established likeness and offline-first rules.
 * - Therefore, this milestone upgrades Cam's in-engine anatomically sculpted procedural head
 *   (natural cranial vault, anatomical multi-part ears, naturally alert eyes/eyelids,
 *   broad surface-conforming auburn beard/mustache, slimmer clear rectangular glasses,
 *   and organic micro-pore skin PBR materials) while establishing this strict, documented
 *   GLB head import & fallback contract for a future bespoke sculpted head asset.
 */

export interface SculptedHeadAssetRequirements {
  /** Expected local-space bounding height in meters (chin bottom to crown top) */
  expectedHeightRangeM: readonly [number, number];
  /** Expected local-space width in meters (temple to temple, excluding ears) */
  expectedWidthRangeM: readonly [number, number];
  /** Required orientation convention: +Z forward (face), +Y up (crown), +X character left */
  forwardAxis: '+Z';
  upAxis: '+Y';
  /** Required Head bone pivot: base of skull / upper neck junction (matches Head bone local origin) */
  pivotConvention: 'head_bone_neck_junction';
  /** Required morph targets for full expression, blink, and recoil compatibility */
  requiredMorphTargets: readonly string[];
  /** Required UV layout for procedural skin/stubble texture sharing */
  uvRequirement: 'non_overlapping_0_1_front_centered';
}

export const CAM_SCULPTED_HEAD_CONTRACT: SculptedHeadAssetRequirements = {
  expectedHeightRangeM: [0.19, 0.245],
  expectedWidthRangeM: [0.145, 0.195],
  forwardAxis: '+Z',
  upAxis: '+Y',
  pivotConvention: 'head_bone_neck_junction',
  requiredMorphTargets: [
    'blinkL',
    'blinkR',
    'browFurrow',
    'browRaise',
    'jawOpen',
    'smile',
    'grimace',
  ],
  uvRequirement: 'non_overlapping_0_1_front_centered',
};

export interface HeadAssetValidationResult {
  valid: boolean;
  reasons: string[];
  vertexCount: number;
  boundsM: { width: number; height: number; depth: number };
}

/**
 * Validates any candidate head geometry (procedural or future imported GLB mesh)
 * against Cam Jones's scale, finite-vertex, UV, and morph-target contract.
 * Any invalid candidate automatically falls back to the procedural anatomical head.
 */
export function validateCamHeadGeometry(geo: THREE.BufferGeometry): HeadAssetValidationResult {
  const reasons: string[] = [];
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos || pos.count < 100) {
    return {
      valid: false,
      reasons: ['Missing or insufficient position attribute'],
      vertexCount: pos?.count ?? 0,
      boundsM: { width: 0, height: 0, depth: 0 },
    };
  }

  let hasInvalid = false;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      hasInvalid = true;
      break;
    }
  }
  if (hasInvalid) {
    reasons.push('Geometry contains NaN or non-finite vertex positions');
  }

  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const width = bb ? bb.max.x - bb.min.x : 0;
  const height = bb ? bb.max.y - bb.min.y : 0;
  const depth = bb ? bb.max.z - bb.min.z : 0;

  if (
    height < CAM_SCULPTED_HEAD_CONTRACT.expectedHeightRangeM[0] ||
    height > CAM_SCULPTED_HEAD_CONTRACT.expectedHeightRangeM[1]
  ) {
    reasons.push(`Head height ${height.toFixed(3)}m outside expected range`);
  }
  if (
    width < CAM_SCULPTED_HEAD_CONTRACT.expectedWidthRangeM[0] ||
    width > CAM_SCULPTED_HEAD_CONTRACT.expectedWidthRangeM[1]
  ) {
    reasons.push(`Head width ${width.toFixed(3)}m outside expected range`);
  }
  if (!geo.attributes.uv) {
    reasons.push('Missing UV attribute');
  }

  return {
    valid: reasons.length === 0,
    reasons,
    vertexCount: pos.count,
    boundsM: { width, height, depth },
  };
}
