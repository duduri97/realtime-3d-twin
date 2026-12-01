import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { EquipmentNode, EquipStatus } from './sensorStream';
import { computeLocalOriginPrecision, type PrecisionMode } from './ecosystemClient';
import {
  extractPolygonRingsLonLat,
  wgs84ToGrid,
  type SafetyZoneSnapshot,
  type SpatialFilterPolygon,
} from './publishedLayer';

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
  precisionMode: PrecisionMode;
  clippingX: number;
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
  precisionMode,
  clippingX,
  onSelectNode,
  onMetrics,
}: TwinCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const instancedRef = useRef<THREE.InstancedMesh | null>(null);
  const standardMeshesRef = useRef<THREE.Mesh[]>([]);
  const zoneGroupRef = useRef<THREE.Group | null>(null);
  const filterGroupRef = useRef<THREE.Group | null>(null);
  const dummyRef = useRef<THREE.Object3D>(new THREE.Object3D());
  const clipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(-1, 0, 0), 65));
  const cameraTargetRef = useRef<{ pos: THREE.Vector3; look: THREE.Vector3 } | null>(null);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const onSelectNodeRef = useRef(onSelectNode);
  onSelectNodeRef.current = onSelectNode;
  const onMetricsRef = useRef(onMetrics);
  onMetricsRef.current = onMetrics;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#020617');
    scene.fog = new THREE.FogExp2('#020617', 0.0065);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      50,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      500
    );
    camera.position.set(45, 42, 55);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.localClippingEnabled = true;
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2.05;

    scene.add(new THREE.AmbientLight('#cbd5e1', 0.8));
    const dirLight = new THREE.DirectionalLight('#ffffff', 1.2);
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
      if (cameraTargetRef.current) {
        camera.position.lerp(cameraTargetRef.current.pos, 0.08);
        controls.target.lerp(cameraTargetRef.current.look, 0.08);
        if (camera.position.distanceTo(cameraTargetRef.current.pos) < 0.3) {
          cameraTargetRef.current = null;
        }
      }
      controls.update();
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
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      disposeObjectGroup(zoneGroup);
      disposeObjectGroup(filterGroup);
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

  return <div ref={containerRef} className="canvas-host" />;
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
