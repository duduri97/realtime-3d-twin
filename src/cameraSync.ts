import { gridToWgs84 } from './ecosystemClient';
import { wgs84ToGrid } from './publishedLayer';

/**
 * Mean local ground meters per 1 Three.js grid unit around Seoul anchor (37.5665°N):
 * X = 0.00012° lon ≈ 10.59m, Z = 0.0001° lat ≈ 11.13m -> mean ≈ 10.86 m/unit.
 */
export const GRID_UNIT_METERS = 10.86;
export const DEFAULT_POLAR_RAD = Math.PI / 4; // 45° oblique bird's-eye tilt
export const MIN_CAMERA_RANGE = 8;
export const MAX_CAMERA_RANGE = 260;
export const MIN_RES_3857 = 0.15;
export const MAX_RES_3857 = 40;

export interface SharedCameraView {
  lon: number;
  lat: number;
  resolutionMpp: number; // true ground meters per pixel (cos(lat)-adjusted)
  rotationRad: number;   // OpenLayers view rotation (radians; 0 = North-up)
  polarRad: number;      // Three.js polar angle from +Y (0.08 .. maxPolar)
  source: '2D' | '3D' | 'INIT';
  version: number;
}

export const INITIAL_SHARED_CAMERA: SharedCameraView = {
  lon: 126.978,
  lat: 37.5665,
  resolutionMpp: 1.65,
  rotationRad: 0,
  polarRad: DEFAULT_POLAR_RAD,
  source: 'INIT',
  version: 0,
};

export interface ThreeCameraPose {
  target: [number, number, number];
  position: [number, number, number];
  rangeGridUnits: number;
}

export interface Ol2DCameraPose {
  lon: number;
  lat: number;
  res3857: number;
  resolutionMpp: number;
  rotationRad: number;
  polarRad: number;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Converts a canonical 2D map view (lon/lat center, true meters-per-pixel, heading)
 * into a target-centric Three.js OrbitControls pose so oblique pitch (-45°) keeps
 * the exact geographic point centered on screen without forward drift.
 */
export function cameraViewToThreePose(
  view: SharedCameraView,
  canvasHeightPx: number,
  fovDeg = 50,
  maxPolarRad = Math.PI * 0.48
): ThreeCameraPose {
  const safeH = Math.max(120, canvasHeightPx);
  const halfFovRad = ((fovDeg * Math.PI) / 180) / 2;
  const tanHalfFov = Math.tan(halfFovRad);

  const [tx, tz] = wgs84ToGrid(view.lon, view.lat);
  const visibleGridH = (Math.max(0.05, view.resolutionMpp) * safeH) / GRID_UNIT_METERS;
  const range = clamp(visibleGridH / (2 * tanHalfFov), MIN_CAMERA_RANGE, MAX_CAMERA_RANGE);
  const polar = clamp(view.polarRad, 0.08, maxPolarRad);
  const azimuth = Number.isFinite(view.rotationRad) ? view.rotationRad : 0;

  // Spherical offset matching Three.js Vector3.setFromSphericalCoords(range, polar, azimuth)
  // azimuth = 0 -> camera sits at +Z looking toward -Z (North-up)
  const sinPhi = Math.sin(polar);
  const ox = range * sinPhi * Math.sin(azimuth);
  const oy = range * Math.cos(polar);
  const oz = range * sinPhi * Math.cos(azimuth);

  return {
    target: [tx, 0, tz],
    position: [tx + ox, oy, tz + oz],
    rangeGridUnits: range,
  };
}

/**
 * Converts a Three.js OrbitControls camera + target pose back into OpenLayers 2D view state
 * (EPSG:4326 lon/lat, EPSG:3857 cos(lat)-compensated resolution, and heading rotation).
 * Uses ray-to-ground (y=0) intersection when looking downward, falling back safely to
 * controls.target horizontal coordinates if the view ray is near/above the horizon.
 */
export function threePoseToOl2D(
  camPos: [number, number, number],
  targetPos: [number, number, number],
  canvasHeightPx: number,
  fovDeg = 50
): Ol2DCameraPose {
  const safeH = Math.max(120, canvasHeightPx);
  const halfFovRad = ((fovDeg * Math.PI) / 180) / 2;
  const tanHalfFov = Math.tan(halfFovRad);

  // Direction from camera to target
  const dx = targetPos[0] - camPos[0];
  const dy = targetPos[1] - camPos[1];
  const dz = targetPos[2] - camPos[2];
  const dist = Math.max(0.01, Math.hypot(dx, dy, dz));

  // Ground-plane (y=0) intersection with horizon guard
  let gx = targetPos[0];
  let gz = targetPos[2];
  const dirY = dy / dist;
  if (camPos[1] > 0.1 && dirY < -0.05) {
    const tGround = -camPos[1] / dirY;
    if (Number.isFinite(tGround) && tGround > 0 && tGround < 1500) {
      gx = camPos[0] + (dx / dist) * tGround;
      gz = camPos[2] + (dz / dist) * tGround;
    }
  }

  const [lon, lat] = gridToWgs84(gx, gz);
  const effectiveRange = clamp(Math.hypot(camPos[0] - gx, camPos[1], camPos[2] - gz), MIN_CAMERA_RANGE, MAX_CAMERA_RANGE);
  const mpp = (2 * effectiveRange * tanHalfFov * GRID_UNIT_METERS) / safeH;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const res3857 = clamp(mpp / cosLat, MIN_RES_3857, MAX_RES_3857);

  // Offset from target to camera -> azimuth & polar angle
  const ox = camPos[0] - gx;
  const oy = camPos[1];
  const oz = camPos[2] - gz;
  const rotationRad = Math.atan2(ox, oz);
  const polarRad = Math.acos(clamp(oy / Math.max(0.01, Math.hypot(ox, oy, oz)), -1, 1));

  return {
    lon,
    lat,
    res3857,
    resolutionMpp: mpp,
    rotationRad,
    polarRad,
  };
}

/**
 * Formats a clean 1-2-5 snapped scale bar label for a given ground resolution (meters/px).
 */
export function formatScaleBar(resolutionMpp: number, targetBarPx = 90): { label: string; widthPx: number } {
  const rawMeters = Math.max(1, resolutionMpp * targetBarPx);
  const mag = Math.pow(10, Math.floor(Math.log10(rawMeters)));
  const norm = rawMeters / mag;
  const step = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10;
  const snappedMeters = step * mag;
  const widthPx = Math.round(clamp(snappedMeters / Math.max(0.05, resolutionMpp), 42, 140));
  const label = snappedMeters >= 1000 ? `${(snappedMeters / 1000).toFixed(snappedMeters % 1000 === 0 ? 0 : 1)} km` : `${Math.round(snappedMeters)} m`;
  return { label, widthPx };
}
