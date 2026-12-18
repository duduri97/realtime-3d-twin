import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  NodeGrid,
  WALK_EYE_HEIGHT,
  clampPitch,
  clampToBounds,
  lookPoint,
  walkKeyFor,
  walkStart,
  walkStep,
  walkVelocity,
  type WalkKey,
} from './walkMode';
import type { EquipmentNode, EquipStatus } from './sensorStream';
import { computeLocalOriginPrecision, type PrecisionMode } from './ecosystemClient';
import {
  extractPolygonRingsLonLat,
  wgs84ToGrid,
  type SafetyZoneSnapshot,
  type SpatialFilterPolygon,
} from './publishedLayer';
import {
  SYNTHETIC_SUBSURFACE_CORRIDORS,
  type CrossSectionReport,
  type SectionLine,
} from './subsurfaceSection';
import {
  cameraViewToThreePose,
  threePoseToOl2D,
  type SharedCameraView,
} from './cameraSync';
import { createWhiteMassingShaderMaterial, type BuildingShaderMode } from './buildingShader';
import { computeRayDollyPose } from './timeseriesVram';

export interface RenderMetrics {
  fps: number;
  drawCalls: number;
  triangles: number;
}

interface TwinCanvasProps {
  nodes: EquipmentNode[];
  useInstancing: boolean;
  revision: number;
  focusIndex: number | null;
  safetyZones: SafetyZoneSnapshot;
  showSafetyZones: boolean;
  spatialFilter: SpatialFilterPolygon | null;
  matchedSet: Set<number> | null;
  sectionLine: SectionLine | null;
  sectionReport: CrossSectionReport | null;
  trenchHalfWidth: number;
  showSubsurface3D: boolean;
  precisionMode: PrecisionMode;
  clippingX: number;
  sharedCamera: SharedCameraView;
  cameraSyncEnabled: boolean;
  shaderMode?: BuildingShaderMode;
  shaderAlpha?: number;
  timeseriesScale?: number;
  paused?: boolean;
  dollyCommand?: { seq: number; factor: number } | null;
  captureSeq?: number;
  onCameraChange3D: (lon: number, lat: number, resolutionMpp: number, rotationRad: number, polarRad: number) => void;
  onSelectNode: (node: EquipmentNode) => void;
  onMetrics: (metrics: RenderMetrics) => void;
}

const STATUS_COLOR: Record<EquipStatus, THREE.Color> = {
  NORMAL: new THREE.Color('#38bdf8'),
  WARN: new THREE.Color('#f59e0b'),
  ALARM: new THREE.Color('#ef4444'),
};
const DIMMED_COLOR = new THREE.Color('#1e293b');

export function TwinCanvas({
  nodes,
  useInstancing,
  revision,
  focusIndex,
  safetyZones,
  showSafetyZones,
  spatialFilter,
  matchedSet,
  sectionLine,
  sectionReport,
  trenchHalfWidth,
  showSubsurface3D,
  precisionMode,
  clippingX,
  sharedCamera,
  cameraSyncEnabled,
  shaderMode = 'STANDARD',
  shaderAlpha = 0.86,
  timeseriesScale = 1.0,
  paused = false,
  dollyCommand = null,
  captureSeq = 0,
  onCameraChange3D,
  onSelectNode,
  onMetrics,
}: TwinCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const applyingExternalCameraRef = useRef(false);
  const initialCameraRef = useRef(sharedCamera);
  initialCameraRef.current = sharedCamera;
  const onCameraChange3DRef = useRef(onCameraChange3D);
  onCameraChange3DRef.current = onCameraChange3D;
  const instancedRef = useRef<THREE.InstancedMesh | null>(null);
  const standardMeshesRef = useRef<THREE.Mesh[]>([]);
  const zoneGroupRef = useRef<THREE.Group | null>(null);
  const filterGroupRef = useRef<THREE.Group | null>(null);
  const corridorPipesGroupRef = useRef<THREE.Group | null>(null);
  const subsurfaceGroupRef = useRef<THREE.Group | null>(null);
  const dummyRef = useRef<THREE.Object3D>(new THREE.Object3D());
  const clipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(-1, 0, 0), 65));
  const cameraTargetRef = useRef<{ pos: THREE.Vector3; look: THREE.Vector3 } | null>(null);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const onSelectNodeRef = useRef(onSelectNode);
  onSelectNodeRef.current = onSelectNode;
  const onMetricsRef = useRef(onMetrics);
  onMetricsRef.current = onMetrics;
  // "걸어서 보기": first-person walking; the render loop reads this ref.
  const [walking, setWalking] = useState(false);
  const walkRef = useRef({
    on: false,
    yaw: 0,
    pitch: 0,
    last: 0,
    keys: new Set<WalkKey>(),
    saved: null as { pos: THREE.Vector3; target: THREE.Vector3 } | null,
    grid: new NodeGrid([]),
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#040914');
    scene.fog = new THREE.FogExp2('#040914', 0.0062);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      50,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      500
    );
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    rendererRef.current = renderer;
    renderer.localClippingEnabled = true;
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.48;
    controlsRef.current = controls;
    // A rebuilt scene starts in orbit view again.
    if (walkRef.current.on) {
      walkRef.current.on = false;
      walkRef.current.keys.clear();
      setWalking(false);
    }

    // Initialize 3D camera at the exact synced 2D/shared geographic target & ground scale
    const initPose = cameraViewToThreePose(initialCameraRef.current, container.clientHeight || 640, 50);
    camera.position.set(initPose.position[0], initPose.position[1], initPose.position[2]);
    controls.target.set(initPose.target[0], initPose.target[1], initPose.target[2]);
    controls.update();

    let camEmitRaf = 0;
    const onControlStart = () => {
      // Cancel any automated camera lerp immediately when the user takes manual control
      cameraTargetRef.current = null;
    };
    const onControlChange = () => {
      if (applyingExternalCameraRef.current || camEmitRaf !== 0) return;
      camEmitRaf = window.requestAnimationFrame(() => {
        camEmitRaf = 0;
        if (applyingExternalCameraRef.current || !container) return;
        const olPose = threePoseToOl2D(
          [camera.position.x, camera.position.y, camera.position.z],
          [controls.target.x, controls.target.y, controls.target.z],
          container.clientHeight || 640,
          camera.fov
        );
        onCameraChange3DRef.current(
          olPose.lon,
          olPose.lat,
          olPose.resolutionMpp,
          olPose.rotationRad,
          olPose.polarRad
        );
      });
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    scene.add(new THREE.AmbientLight('#cbd5e1', 0.82));
    const dirLight = new THREE.DirectionalLight('#ffffff', 1.25);
    dirLight.position.set(40, 80, 40);
    scene.add(dirLight);

    const grid = new THREE.GridHelper(180, 60, '#1e293b', '#0f172a');
    scene.add(grid);

    const zoneGroup = new THREE.Group();
    scene.add(zoneGroup);
    zoneGroupRef.current = zoneGroup;

    const filterGroup = new THREE.Group();
    scene.add(filterGroup);
    filterGroupRef.current = filterGroup;

    const corridorPipesGroup = new THREE.Group();
    scene.add(corridorPipesGroup);
    corridorPipesGroupRef.current = corridorPipesGroup;

    const subsurfaceGroup = new THREE.Group();
    scene.add(subsurfaceGroup);
    subsurfaceGroupRef.current = subsurfaceGroup;

    const geometry = new THREE.BoxGeometry(1.5, 1, 1.5);
    const dummy = dummyRef.current;
    const activeClipPlanes = [clipPlaneRef.current];

    instancedRef.current = null;
    standardMeshesRef.current = [];

    if (useInstancing) {
      const material = new THREE.MeshStandardMaterial({
        roughness: 0.35,
        metalness: 0.3,
        clippingPlanes: activeClipPlanes,
      });
      const instanced = new THREE.InstancedMesh(geometry, material, nodes.length);
      nodes.forEach((n, idx) => {
        dummy.position.set(n.x, n.height / 2, n.z);
        dummy.scale.set(1, n.height, 1);
        dummy.updateMatrix();
        instanced.setMatrixAt(idx, dummy.matrix);
        instanced.setColorAt(idx, STATUS_COLOR[n.status]);
      });
      instanced.instanceMatrix.needsUpdate = true;
      if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
      scene.add(instanced);
      instancedRef.current = instanced;
    } else {
      const meshes: THREE.Mesh[] = [];
      nodes.forEach((n) => {
        const mat = new THREE.MeshStandardMaterial({
          color: STATUS_COLOR[n.status],
          roughness: 0.35,
          metalness: 0.3,
          clippingPlanes: activeClipPlanes,
        });
        const mesh = new THREE.Mesh(geometry, mat);
        mesh.position.set(n.x, n.height / 2, n.z);
        mesh.scale.set(1, n.height, 1);
        mesh.userData.equipIndex = n.index;
        scene.add(mesh);
        meshes.push(mesh);
      });
      standardMeshesRef.current = meshes;
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      if (instancedRef.current) {
        const hits = raycaster.intersectObject(instancedRef.current);
        if (hits.length > 0 && hits[0].instanceId !== undefined) {
          onSelectNodeRef.current(nodesRef.current[hits[0].instanceId]);
        }
      } else {
        const hits = raycaster.intersectObjects(standardMeshesRef.current);
        if (hits.length > 0) {
          const idx = hits[0].object.userData.equipIndex as number;
          onSelectNodeRef.current(nodesRef.current[idx]);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    // Drag to look around while walking (orbit controls are off then).
    let lookDrag: { id: number; x: number; y: number } | null = null;
    const onLookDown = (e: PointerEvent) => {
      if (walkRef.current.on) lookDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const onLookMove = (e: PointerEvent) => {
      if (!lookDrag || lookDrag.id !== e.pointerId || !walkRef.current.on) return;
      walkRef.current.yaw -= (e.clientX - lookDrag.x) * 0.005;
      walkRef.current.pitch = clampPitch(walkRef.current.pitch - (e.clientY - lookDrag.y) * 0.004);
      lookDrag.x = e.clientX;
      lookDrag.y = e.clientY;
    };
    const onLookUp = () => {
      lookDrag = null;
    };
    renderer.domElement.addEventListener('pointerdown', onLookDown);
    window.addEventListener('pointermove', onLookMove);
    window.addEventListener('pointerup', onLookUp);

    const onResize = () => {
      if (!container || container.clientWidth === 0 || container.clientHeight === 0) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', onResize);

    let animId = 0;
    let frames = 0;
    let lastTime = performance.now();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (pausedRef.current) {
        return;
      }
      const walk = walkRef.current;
      if (walk.on) {
        const now = performance.now();
        const dt = Math.min(0.05, (now - walk.last) / 1000);
        walk.last = now;
        const [vx, vz] = walkVelocity(walk.keys, walk.yaw);
        const [nx, nz] = walkStep(camera.position.x, camera.position.z, vx, vz, dt, walk.grid);
        camera.position.set(nx, WALK_EYE_HEIGHT, nz);
        const [lx, ly, lz] = lookPoint(nx, WALK_EYE_HEIGHT, nz, walk.yaw, walk.pitch);
        camera.lookAt(lx, ly, lz);
      } else {
        if (cameraTargetRef.current) {
          camera.position.lerp(cameraTargetRef.current.pos, 0.08);
          controls.target.lerp(cameraTargetRef.current.look, 0.08);
          if (camera.position.distanceTo(cameraTargetRef.current.pos) < 0.3) {
            cameraTargetRef.current = null;
          }
        }
        controls.update();
      }
      renderer.render(scene, camera);

      frames++;
      const now = performance.now();
      if (now - lastTime >= 500) {
        const fps = Math.round((frames * 1000) / (now - lastTime));
        onMetricsRef.current({
          fps,
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
        });
        frames = 0;
        lastTime = now;
      }
    };
    animate();

    return () => {
      if (camEmitRaf !== 0) window.cancelAnimationFrame(camEmitRaf);
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerdown', onLookDown);
      window.removeEventListener('pointermove', onLookMove);
      window.removeEventListener('pointerup', onLookUp);
      disposeObjectGroup(zoneGroup);
      disposeObjectGroup(filterGroup);
      disposeObjectGroup(corridorPipesGroup);
      disposeObjectGroup(subsurfaceGroup);
      if (instancedRef.current) {
        (instancedRef.current.material as THREE.Material).dispose();
        instancedRef.current.dispose();
      }
      for (const m of standardMeshesRef.current) {
        (m.material as THREE.Material).dispose();
      }
      grid.geometry.dispose();
      if (Array.isArray(grid.material)) {
        grid.material.forEach((m) => m.dispose());
      } else {
        (grid.material as THREE.Material).dispose();
      }
      controls.dispose();
      geometry.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [nodes.length, useInstancing]);

  // Update 3D cross-section clipping plane position dynamically
  useEffect(() => {
    clipPlaneRef.current.constant = clippingX;
  }, [clippingX]);

  // Apply external 2D -> 3D camera sync or Compass North-Reset without feedback echo
  useEffect(() => {
    if (sharedCamera.version === 0 || sharedCamera.source === '3D') return;
    if (walkRef.current.on) return;
    if (sharedCamera.source === '2D' && !cameraSyncEnabled) return;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const container = containerRef.current;
    if (!camera || !controls || !container) return;

    const pose = cameraViewToThreePose(sharedCamera, container.clientHeight || 640, camera.fov);
    if (sharedCamera.source === 'INIT') {
      // Smooth lerp for Compass North-Reset while keeping ground target
      cameraTargetRef.current = {
        pos: new THREE.Vector3(pose.position[0], pose.position[1], pose.position[2]),
        look: new THREE.Vector3(pose.target[0], pose.target[1], pose.target[2]),
      };
      return;
    }

    cameraTargetRef.current = null;
    applyingExternalCameraRef.current = true;
    try {
      camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
      controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
      controls.update();
    } finally {
      applyingExternalCameraRef.current = false;
    }
  }, [sharedCamera, cameraSyncEnabled]);

  // Render published QA Safety Zone polygons as 3D extruded translucent boundaries in local-origin scene
  useEffect(() => {
    const group = zoneGroupRef.current;
    if (!group) return;
    disposeObjectGroup(group);
    if (!showSafetyZones) return;

    const zones = extractPolygonRingsLonLat(safetyZones);
    for (const z of zones) {
      const pts2d = z.ring.map(([lon, lat]) => wgs84ToGrid(lon, lat));
      addExtrudedFence(group, pts2d, 3.2, '#10b981', '#34d399', 0.14);
    }
  }, [safetyZones, showSafetyZones, nodes.length, useInstancing]);

  // Render active 2D-drawn spatial filter polygon as a glowing cyan 3D selection fence
  useEffect(() => {
    const group = filterGroupRef.current;
    if (!group) return;
    disposeObjectGroup(group);
    if (!spatialFilter || spatialFilter.ringLonLat.length < 4) return;

    const pts2d = spatialFilter.ringLonLat.map(([lon, lat]) => wgs84ToGrid(lon, lat));
    addExtrudedFence(group, pts2d, 4.2, '#0ea5e9', '#38bdf8', 0.16);
  }, [spatialFilter, nodes.length, useInstancing]);

  // Render static 3D underground utility conduits below GL 0m (rebuilt only when visibility toggles)
  const hasActiveSection = Boolean(sectionLine);
  useEffect(() => {
    const pipeGroup = corridorPipesGroupRef.current;
    if (!pipeGroup) return;
    disposeObjectGroup(pipeGroup);
    if (!showSubsurface3D && !hasActiveSection) return;

    const depthVisualScale = 3.2;
    const upAxis = new THREE.Vector3(0, 1, 0);

    for (const corridor of SYNTHETIC_SUBSURFACE_CORRIDORS) {
      const pipeRadius = Math.max(0.22, (corridor.diameterMm / 1000.0) * 0.65);
      for (let i = 0; i < corridor.waypoints.length - 1; i++) {
        const w1 = corridor.waypoints[i];
        const w2 = corridor.waypoints[i + 1];
        const [x1, z1] = wgs84ToGrid(w1.lon, w1.lat);
        const [x2, z2] = wgs84ToGrid(w2.lon, w2.lat);
        const p1 = new THREE.Vector3(x1, -w1.depthMeters * depthVisualScale, z1);
        const p2 = new THREE.Vector3(x2, -w2.depthMeters * depthVisualScale, z2);
        const dir = new THREE.Vector3().subVectors(p2, p1);
        const len = dir.length();
        if (len < 0.05) continue;

        const cylGeom = new THREE.CylinderGeometry(pipeRadius, pipeRadius, len, 14);
        const cylMat = new THREE.MeshStandardMaterial({
          color: corridor.colorHex,
          roughness: 0.28,
          metalness: 0.45,
          emissive: corridor.colorHex,
          emissiveIntensity: 0.22,
        });
        const mesh = new THREE.Mesh(cylGeom, cylMat);
        mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(upAxis, dir.clone().normalize());
        pipeGroup.add(mesh);
      }
    }
  }, [showSubsurface3D, hasActiveSection, nodes.length, useInstancing]);

  // Render dynamic A->B excavation section curtain, 3D trench corridor volume & risk markers
  useEffect(() => {
    const group = subsurfaceGroupRef.current;
    if (!group) return;
    disposeObjectGroup(group);
    if (!sectionLine) return;

    const depthVisualScale = 3.2;
    const [sx, sz] = wgs84ToGrid(sectionLine.startLonLat[0], sectionLine.startLonLat[1]);
    const [ex, ez] = wgs84ToGrid(sectionLine.endLonLat[0], sectionLine.endLonLat[1]);
    const excavBottomY = -(sectionReport?.excavationDepthMeters ?? 1.85) * depthVisualScale;
    const topY = 2.0;

    // 1. Centerline cut curtain
    const curtainVerts = new Float32Array([
      sx, topY, sz,
      ex, topY, ez,
      ex, excavBottomY, ez,
      sx, topY, sz,
      ex, excavBottomY, ez,
      sx, excavBottomY, sz,
    ]);
    const curtainGeom = new THREE.BufferGeometry();
    curtainGeom.setAttribute('position', new THREE.BufferAttribute(curtainVerts, 3));
    curtainGeom.computeVertexNormals();
    const curtainMat = new THREE.MeshBasicMaterial({
      color: '#fb7185',
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    group.add(new THREE.Mesh(curtainGeom, curtainMat));

    // 2. 3D Trench Corridor Box Volume (±trenchHalfWidth) below GL 0m
    const dx = ex - sx;
    const dz = ez - sz;
    const horizLen = Math.hypot(dx, dz);
    if (horizLen > 0.1) {
      const trenchHeight = Math.max(0.5, -excavBottomY);
      const visualTrenchWidth = Math.max(0.7, trenchHalfWidth * 1.15);
      const trenchGeom = new THREE.BoxGeometry(horizLen, trenchHeight, visualTrenchWidth);
      const trenchMat = new THREE.MeshBasicMaterial({
        color: '#f43f5e',
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
      });
      const trenchMesh = new THREE.Mesh(trenchGeom, trenchMat);
      trenchMesh.position.set((sx + ex) / 2, -trenchHeight / 2, (sz + ez) / 2);
      trenchMesh.rotation.y = -Math.atan2(dz, dx);
      group.add(trenchMesh);

      const edgesGeom = new THREE.EdgesGeometry(trenchGeom);
      const edgesLine = new THREE.LineSegments(
        edgesGeom,
        new THREE.LineBasicMaterial({ color: '#fb7185', transparent: true, opacity: 0.65 })
      );
      edgesLine.position.copy(trenchMesh.position);
      edgesLine.rotation.copy(trenchMesh.rotation);
      group.add(edgesLine);
    }

    const cutBorder = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(sx, topY, sz),
      new THREE.Vector3(ex, topY, ez),
      new THREE.Vector3(ex, excavBottomY, ez),
      new THREE.Vector3(sx, excavBottomY, sz),
      new THREE.Vector3(sx, topY, sz),
    ]);
    group.add(new THREE.Line(cutBorder, new THREE.LineBasicMaterial({ color: '#fda4af' })));

    if (sectionReport) {
      for (const hit of sectionReport.hits) {
        const [hx, hz] = wgs84ToGrid(hit.lon, hit.lat);
        const hy = -hit.centerDepthMeters * depthVisualScale;
        const markerColor =
          hit.riskLevel === 'CRITICAL_STRIKE'
            ? '#ef4444'
            : hit.riskLevel === 'WARNING_CLEARANCE'
              ? '#f59e0b'
              : '#34d399';
        const sphereGeom = new THREE.SphereGeometry(hit.riskLevel === 'SAFE' ? 0.65 : 0.95, 14, 14);
        const sphereMat = new THREE.MeshBasicMaterial({ color: markerColor });
        const marker = new THREE.Mesh(sphereGeom, sphereMat);
        marker.position.set(hx, hy, hz);
        group.add(marker);
      }

      // 3. Highlight parallel proximity hazard conduits (denom == 0 blind-spot protection)
      const upAxis = new THREE.Vector3(0, 1, 0);
      for (const hz of sectionReport.parallelCorridorHazards ?? []) {
        const matchedCorridor = SYNTHETIC_SUBSURFACE_CORRIDORS.find((c) => c.id === hz.corridorId);
        if (!matchedCorridor) continue;
        const sleeveColor = hz.riskLevel === 'CRITICAL_PARALLEL_INTRUSION' ? '#ef4444' : '#fb7185';
        const sleeveRadius = Math.max(0.45, (matchedCorridor.diameterMm / 1000.0) * 0.95);
        for (let i = 0; i < matchedCorridor.waypoints.length - 1; i++) {
          const w1 = matchedCorridor.waypoints[i];
          const w2 = matchedCorridor.waypoints[i + 1];
          const [x1, z1] = wgs84ToGrid(w1.lon, w1.lat);
          const [x2, z2] = wgs84ToGrid(w2.lon, w2.lat);
          const p1 = new THREE.Vector3(x1, -w1.depthMeters * depthVisualScale, z1);
          const p2 = new THREE.Vector3(x2, -w2.depthMeters * depthVisualScale, z2);
          const dir = new THREE.Vector3().subVectors(p2, p1);
          const len = dir.length();
          if (len < 0.05) continue;
          const sleeveGeom = new THREE.CylinderGeometry(sleeveRadius, sleeveRadius, len, 14);
          const sleeveMat = new THREE.MeshBasicMaterial({
            color: sleeveColor,
            transparent: true,
            opacity: 0.34,
            depthWrite: false,
          });
          const sleeve = new THREE.Mesh(sleeveGeom, sleeveMat);
          sleeve.position.copy(p1).add(p2).multiplyScalar(0.5);
          sleeve.quaternion.setFromUnitVectors(upAxis, dir.clone().normalize());
          group.add(sleeve);
        }
      }
    }
  }, [sectionLine, sectionReport, trenchHalfWidth, nodes.length, useInstancing]);

  // Sync updated colors, spatial filter dimming, and RTC vs Direct Float32 positions without rebuilding scene
  useEffect(() => {
    const dummy = dummyRef.current;

    if (instancedRef.current) {
      const instanced = instancedRef.current;
      nodes.forEach((n, idx) => {
        const inFilter = matchedSet ? matchedSet.has(n.index) : true;
        const effHeight = inFilter ? n.height : n.height * 0.32;
        let px = n.x;
        let pz = n.z;
        if (precisionMode === 'DIRECT_FLOAT32_3857') {
          const q = computeLocalOriginPrecision(n.x, n.z, effHeight);
          px = q.quantizedX;
          pz = q.quantizedZ;
        }
        dummy.position.set(px, effHeight / 2, pz);
        dummy.scale.set(1, effHeight, 1);
        dummy.updateMatrix();
        instanced.setMatrixAt(idx, dummy.matrix);
        instanced.setColorAt(idx, inFilter ? STATUS_COLOR[n.status] : DIMMED_COLOR);
      });
      instanced.instanceMatrix.needsUpdate = true;
      if (instanced.instanceColor) {
        instanced.instanceColor.needsUpdate = true;
      }
    } else if (standardMeshesRef.current.length === nodes.length) {
      nodes.forEach((n, idx) => {
        const mesh = standardMeshesRef.current[idx];
        const inFilter = matchedSet ? matchedSet.has(n.index) : true;
        const effHeight = inFilter ? n.height : n.height * 0.32;
        let px = n.x;
        let pz = n.z;
        if (precisionMode === 'DIRECT_FLOAT32_3857') {
          const q = computeLocalOriginPrecision(n.x, n.z, effHeight);
          px = q.quantizedX;
          pz = q.quantizedZ;
        }
        mesh.position.set(px, effHeight / 2, pz);
        mesh.scale.set(1, effHeight, 1);
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.color.copy(inFilter ? STATUS_COLOR[n.status] : DIMMED_COLOR);
      });
    }
  }, [revision, nodes, matchedSet, precisionMode, useInstancing]);

  useEffect(() => {
    if (focusIndex === null || !nodes[focusIndex]) return;
    const n = nodes[focusIndex];
    cameraTargetRef.current = {
      pos: new THREE.Vector3(n.x + 10, n.height + 10, n.z + 12),
      look: new THREE.Vector3(n.x, n.height / 2, n.z),
    };
  }, [focusIndex, nodes]);

  // Swap InstancedMesh material between Standard PBR and runtime dFdx/dFdy White Massing GLSL shader
  useEffect(() => {
    const instanced = instancedRef.current;
    if (!instanced) return;
    const prevMat = instanced.material as THREE.Material;
    if (shaderMode === 'WHITE_MASSING') {
      instanced.material = createWhiteMassingShaderMaterial(shaderAlpha);
    } else {
      instanced.material = new THREE.MeshStandardMaterial({
        roughness: 0.35,
        metalness: 0.3,
        clippingPlanes: [clipPlaneRef.current],
      });
    }
    prevMat.dispose();
  }, [shaderMode, shaderAlpha, useInstancing, nodes.length]);

  // Apply timeseries height scaling dynamically
  useEffect(() => {
    const instanced = instancedRef.current;
    if (!instanced) return;
    const dummy = dummyRef.current;
    nodes.forEach((n, idx) => {
      const h = Math.max(0.6, n.height * timeseriesScale);
      dummy.position.set(n.x, h / 2, n.z);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      instanced.setMatrixAt(idx, dummy.matrix);
    });
    instanced.instanceMatrix.needsUpdate = true;
  }, [timeseriesScale, nodes]);

  // Report FPS 0 immediately when WebGL render loop is paused in 2D mode
  useEffect(() => {
    if (paused) {
      onMetricsRef.current({ fps: 0, drawCalls: 0, triangles: 0 });
    }
  }, [paused]);

  // Execute Ray-based 3D Dolly zoom preserving exact heading & pitch
  useEffect(() => {
    if (!dollyCommand || !cameraRef.current || !controlsRef.current) return;
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    const next = computeRayDollyPose(
      [cam.position.x, cam.position.y, cam.position.z],
      [ctrl.target.x, ctrl.target.y, ctrl.target.z],
      dollyCommand.factor
    );
    cam.position.set(next[0], next[1], next[2]);
    ctrl.update();
  }, [dollyCommand]);

  // Capture current WebGL canvas as PNG snapshot
  useEffect(() => {
    if (captureSeq === 0 || !rendererRef.current) return;
    try {
      const url = rendererRef.current.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `realtime-3d-twin-${Date.now()}.png`;
      a.click();
    } catch {
      /* ignore headless capture limitation */
    }
  }, [captureSeq]);

  const toggleWalk = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const w = walkRef.current;
    if (!w.on) {
      w.saved = { pos: camera.position.clone(), target: controls.target.clone() };
      cameraTargetRef.current = null;
      controls.enabled = false;
      // Stand at the edge of the equipment field and look into it; boxes block the way.
      w.grid = new NodeGrid(nodesRef.current);
      const start = walkStart(nodesRef.current);
      w.yaw = start.yaw;
      w.pitch = 0.12;
      camera.position.set(start.x, WALK_EYE_HEIGHT, start.z);
      w.keys.clear();
      w.last = performance.now();
      w.on = true;
      setWalking(true);
      containerRef.current?.querySelector('canvas')?.focus();
    } else {
      w.on = false;
      w.keys.clear();
      if (w.saved) {
        camera.position.copy(w.saved.pos);
        controls.target.copy(w.saved.target);
      }
      controls.enabled = true;
      controls.update();
      setWalking(false);
    }
  };
  const toggleWalkRef = useRef(toggleWalk);
  toggleWalkRef.current = toggleWalk;

  // Keyboard while walking: WASD / arrows, Shift to run, Esc to stop.
  useEffect(() => {
    if (!walking) return;
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && t.closest('input, textarea, select, [contenteditable]') !== null;
    const down = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (e.code === 'Escape') {
        toggleWalkRef.current();
        return;
      }
      const k = walkKeyFor(e.code);
      if (!k) return;
      walkRef.current.keys.add(k);
      e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      const k = walkKeyFor(e.code);
      if (k) walkRef.current.keys.delete(k);
    };
    const blur = () => walkRef.current.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [walking]);

  return (
    <div className="canvas-host walk-host">
      <div ref={containerRef} className="canvas-host" style={{ zoom: 1 }} />
      <button
        type="button"
        className={walking ? 'walk-toggle on' : 'walk-toggle'}
        aria-pressed={walking}
        onClick={toggleWalk}
        title={walking ? 'Esc로도 끝낼 수 있어요' : '거리 높이에서 WASD로 걸어 다니며 봅니다'}
      >
        {walking ? '걷기 끝내기' : '🚶 걸어서 보기'}
      </button>
      {walking && (
        <div className="walk-hint" role="status">
          <kbd>W</kbd>
          <kbd>A</kbd>
          <kbd>S</kbd>
          <kbd>D</kbd> 걷기 · <kbd>Shift</kbd> 달리기 · 끌어서 둘러보기 · <kbd>Esc</kbd> 끝내기
        </div>
      )}
    </div>
  );
}

function addExtrudedFence(
  group: THREE.Group,
  pts2d: [number, number][],
  depth: number,
  fillHex: string,
  strokeHex: string,
  opacity: number
): void {
  if (pts2d.length < 3) return;
  const shape = new THREE.Shape();
  pts2d.forEach(([gx, gz], idx) => {
    if (idx === 0) shape.moveTo(gx, -gz);
    else shape.lineTo(gx, -gz);
  });

  const extrudeGeom = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  extrudeGeom.rotateX(-Math.PI / 2);
  const fillMat = new THREE.MeshBasicMaterial({
    color: fillHex,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(extrudeGeom, fillMat));

  const borderPts = pts2d.map(([gx, gz]) => new THREE.Vector3(gx, depth + 0.05, gz));
  const lineGeom = new THREE.BufferGeometry().setFromPoints(borderPts);
  const lineMat = new THREE.LineBasicMaterial({ color: strokeHex });
  group.add(new THREE.Line(lineGeom, lineMat));
}

function disposeObjectGroup(group: THREE.Group): void {
  for (const child of [...group.children]) {
    group.remove(child);
    if ('geometry' in child && child.geometry instanceof THREE.BufferGeometry) {
      child.geometry.dispose();
    }
    if ('material' in child) {
      const mat = (child as THREE.Mesh | THREE.Line).material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else if (mat instanceof THREE.Material) {
        mat.dispose();
      }
    }
  }
}
