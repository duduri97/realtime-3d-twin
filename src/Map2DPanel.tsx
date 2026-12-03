import { useEffect, useRef, useState } from 'react';
import 'ol/ol.css';
import Map from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import ImageLayer from 'ol/layer/Image';
import VectorLayer from 'ol/layer/Vector';
import VectorTileLayer from 'ol/layer/VectorTile';
import OSM from 'ol/source/OSM';
import ImageWMS from 'ol/source/ImageWMS';
import ImageCanvasSource from 'ol/source/ImageCanvas';
import VectorSource from 'ol/source/Vector';
import VectorTileSource from 'ol/source/VectorTile';
import MVT from 'ol/format/MVT';
import Feature from 'ol/Feature';
import Point from 'ol/geom/Point';
import LineString from 'ol/geom/LineString';
import Polygon, { fromCircle } from 'ol/geom/Polygon';
import type Circle from 'ol/geom/Circle';
import Draw from 'ol/interaction/Draw';
import { fromLonLat, toLonLat } from 'ol/proj';
import { getArea, getLength } from 'ol/sphere';
import { Circle as CircleStyle, Fill, Stroke, Style, Text as TextStyle } from 'ol/style';
import type { EquipmentNode } from './sensorStream';
import { gridToWgs84 } from './ecosystemClient';
import {
  PRESET_CORE_FILTER,
  zoneFeatures,
  type SafetyZoneSnapshot,
  type SpatialFilterPolygon,
} from './publishedLayer';
import {
  PRESET_EXCAVATION_LINE,
  PRESET_PARALLEL_TRENCH_LINE,
  SYNTHETIC_SUBSURFACE_CORRIDORS,
  type CrossSectionReport,
  type SectionLine,
} from './subsurfaceSection';
import { clamp, MAX_RES_3857, MIN_RES_3857, type SharedCameraView } from './cameraSync';

export type WmsMode = 'AUTO_8080' | 'MVT_VECTOR_8080' | 'GEOSERVER_8600' | 'OFFLINE_CANVAS';
type DrawMode = 'NONE' | 'MEASURE' | 'FILTER_POLYGON' | 'FILTER_RADIUS' | 'SECTION_LINE';

interface Map2DPanelProps {
  nodes: EquipmentNode[];
  revision: number;
  selected: EquipmentNode | null;
  spatialOnline: boolean;
  safetyZones: SafetyZoneSnapshot;
  showSafetyZones: boolean;
  spatialFilter: SpatialFilterPolygon | null;
  matchedSet: Set<number> | null;
  sectionLine: SectionLine | null;
  sectionReport: CrossSectionReport | null;
  trenchHalfWidth: number;
  showSubsurface3D: boolean;
  sharedCamera: SharedCameraView;
  cameraSyncEnabled: boolean;
  onCameraChange2D: (lon: number, lat: number, resolutionMpp: number, rotationRad: number) => void;
  onToggleSafetyZones: (visible: boolean) => void;
  onRefreshSafetyZones: () => void;
  onChangeSpatialFilter: (filter: SpatialFilterPolygon | null) => void;
  onChangeSectionLine: (line: SectionLine | null) => void;
  onSelectNode: (node: EquipmentNode) => void;
}

const SEOUL_ANCHOR: [number, number] = [126.978, 37.5665];

const FALLBACK_FACILITIES = [
  { name: 'Seoul City Hall', layer: 'LANDMARK', lon: 126.978, lat: 37.5665 },
  { name: 'Gwanghwamun Gate', layer: 'LANDMARK', lon: 126.9769, lat: 37.5759 },
  { name: 'Seoul Station', layer: 'TRANSIT', lon: 126.9707, lat: 37.5547 },
  { name: 'N Seoul Tower', layer: 'LANDMARK', lon: 126.9882, lat: 37.5512 },
  { name: 'AQ-Station-Jongno', layer: 'SENSOR', lon: 126.983, lat: 37.572 },
];

export function Map2DPanel({
  nodes,
  revision,
  selected,
  spatialOnline,
  safetyZones,
  showSafetyZones,
  spatialFilter,
  matchedSet,
  sectionLine,
  sectionReport,
  trenchHalfWidth,
  showSubsurface3D,
  sharedCamera,
  cameraSyncEnabled,
  onCameraChange2D,
  onToggleSafetyZones,
  onRefreshSafetyZones,
  onChangeSpatialFilter,
  onChangeSectionLine,
  onSelectNode,
}: Map2DPanelProps) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const baseOsmRef = useRef<TileLayer<OSM> | null>(null);
  const baseDarkRef = useRef<TileLayer<OSM> | null>(null);
  const wmsLayerRef = useRef<ImageLayer<ImageWMS | ImageCanvasSource> | null>(null);
  const mvtLayerRef = useRef<VectorTileLayer | null>(null);
  const safetyZoneSourceRef = useRef<VectorSource>(new VectorSource());
  const safetyZoneLayerRef = useRef<VectorLayer<VectorSource> | null>(null);
  const corridorSourceRef = useRef<VectorSource>(new VectorSource());
  const sectionSourceRef = useRef<VectorSource>(new VectorSource());
  const filterSourceRef = useRef<VectorSource>(new VectorSource());
  const equipSourceRef = useRef<VectorSource>(new VectorSource());
  const measureSourceRef = useRef<VectorSource>(new VectorSource());
  const drawRef = useRef<Draw | null>(null);

  const [baseStyle, setBaseStyle] = useState<'DARK' | 'OSM'>('DARK');
  const [wmsMode, setWmsMode] = useState<WmsMode>(spatialOnline ? 'AUTO_8080' : 'OFFLINE_CANVAS');
  const [wmsVisible, setWmsVisible] = useState(true);
  const [equipVisible, setEquipVisible] = useState(true);
  const [wmsOpacity, setWmsOpacity] = useState(0.85);
  const [drawMode, setDrawMode] = useState<DrawMode>('NONE');
  const [measuredText, setMeasuredText] = useState<string>('');
  const [cursorCoord, setCursorCoord] = useState<string>('126.97800, 37.56650');
  const [zoomLevel, setZoomLevel] = useState<number>(15);

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const onSelectNodeRef = useRef(onSelectNode);
  onSelectNodeRef.current = onSelectNode;
  const onChangeSectionLineRef = useRef(onChangeSectionLine);
  onChangeSectionLineRef.current = onChangeSectionLine;
  const onCameraChange2DRef = useRef(onCameraChange2D);
  onCameraChange2DRef.current = onCameraChange2D;
  const applyingExternalCameraRef = useRef(false);
  const initialCameraRef = useRef(sharedCamera);

  useEffect(() => {
    if (spatialOnline && wmsMode === 'OFFLINE_CANVAS') {
      setWmsMode('AUTO_8080');
    }
  }, [spatialOnline]);

  useEffect(() => {
    if (!mapElRef.current) return;

    const osmLayer = new TileLayer({
      source: new OSM(),
      visible: false,
    });

    const darkLayer = new TileLayer({
      className: 'ol-layer-dark-osm',
      source: new OSM(),
      visible: true,
    });

    const wmsLayer = new ImageLayer({
      source: createWmsSource(wmsMode),
      opacity: wmsOpacity,
      visible: wmsVisible && wmsMode !== 'MVT_VECTOR_8080',
    });

    const mvtLayer = new VectorTileLayer({
      source: new VectorTileSource({
        format: new MVT(),
        url: 'http://localhost:8080/tiles/v1/{z}/{x}/{y}.mvt',
      }),
      opacity: wmsOpacity,
      visible: wmsVisible && wmsMode === 'MVT_VECTOR_8080',
      style: (feat) => {
        const layerName = String(feat.get('layer') || '');
        if (layerName === 'subsurface_corridors') {
          return new Style({
            stroke: new Stroke({
              color: String(feat.get('colorHex') || '#38bdf8'),
              width: 2.8,
            }),
          });
        }
        return new Style({
          image: new CircleStyle({
            radius: 6,
            fill: new Fill({ color: '#34d399' }),
            stroke: new Stroke({ color: '#020617', width: 1.5 }),
          }),
        });
      },
    });

    const safetyZoneLayer = new VectorLayer({
      source: safetyZoneSourceRef.current,
      visible: showSafetyZones,
      style: (feat) =>
        new Style({
          fill: new Fill({ color: 'rgba(16, 185, 129, 0.18)' }),
          stroke: new Stroke({ color: '#10b981', width: 2.4, lineDash: [8, 5] }),
          text: new TextStyle({
            text: String(feat.get('name') || 'Safety Zone'),
            fill: new Fill({ color: '#6ee7b7' }),
            stroke: new Stroke({ color: '#020617', width: 3 }),
            font: '600 11px sans-serif',
          }),
        }),
    });

    const filterLayer = new VectorLayer({
      source: filterSourceRef.current,
      style: (feat) =>
        new Style({
          fill: new Fill({ color: 'rgba(56, 189, 248, 0.18)' }),
          stroke: new Stroke({ color: '#38bdf8', width: 2.6, lineDash: [6, 4] }),
          text: new TextStyle({
            text: String(feat.get('label') || '3D 공간필터 영역'),
            fill: new Fill({ color: '#e0f2fe' }),
            stroke: new Stroke({ color: '#020617', width: 3 }),
            font: '600 11px sans-serif',
          }),
        }),
    });

    const equipLayer = new VectorLayer({
      source: equipSourceRef.current,
      style: (feat) => {
        const st = feat.get('status') as string;
        const isSelected = Boolean(feat.get('selected'));
        const dimmed = Boolean(feat.get('dimmed'));
        if (dimmed && !isSelected) {
          return new Style({
            image: new CircleStyle({
              radius: 3,
              fill: new Fill({ color: 'rgba(71, 85, 105, 0.35)' }),
            }),
          });
        }
        const color = st === 'ALARM' ? '#ef4444' : st === 'WARN' ? '#f59e0b' : '#38bdf8';
        return new Style({
          image: new CircleStyle({
            radius: isSelected ? 8 : st === 'NORMAL' ? 4.5 : 6.2,
            fill: new Fill({ color }),
            stroke: new Stroke({ color: isSelected ? '#ffffff' : '#0f172a', width: isSelected ? 2.5 : 1.2 }),
          }),
        });
      },
    });

    const measureLayer = new VectorLayer({
      source: measureSourceRef.current,
      style: new Style({
        stroke: new Stroke({ color: '#34d399', width: 2.5, lineDash: [6, 4] }),
      }),
    });

    const corridorLayer = new VectorLayer({
      source: corridorSourceRef.current,
      style: (feat) => {
        const isParallelHazard = Boolean(feat.get('parallelHazard'));
        return new Style({
          stroke: new Stroke({
            color: isParallelHazard ? '#fb7185' : String(feat.get('colorHex') || '#38bdf8'),
            width: isParallelHazard ? 4.0 : 2.2,
            lineDash: isParallelHazard ? [8, 4] : [5, 5],
          }),
        });
      },
    });

    const sectionLayer = new VectorLayer({
      source: sectionSourceRef.current,
      style: (feat) => {
        const kind = feat.get('featureKind');
        if (kind === 'TRENCH_BUFFER') {
          return new Style({
            fill: new Fill({ color: 'rgba(251, 113, 133, 0.16)' }),
            stroke: new Stroke({ color: 'rgba(251, 113, 133, 0.68)', width: 1.5, lineDash: [4, 3] }),
          });
        }
        if (kind === 'HIT_POINT') {
          const risk = String(feat.get('riskLevel') || 'SAFE');
          const fillHex = risk === 'CRITICAL_STRIKE' ? '#ef4444' : risk === 'WARNING_CLEARANCE' ? '#f59e0b' : '#34d399';
          return new Style({
            image: new CircleStyle({
              radius: risk === 'SAFE' ? 5.5 : 7.5,
              fill: new Fill({ color: fillHex }),
              stroke: new Stroke({ color: '#020617', width: 2 }),
            }),
          });
        }
        return new Style({
          stroke: new Stroke({ color: '#fb7185', width: 3.2, lineDash: [8, 4] }),
          text: new TextStyle({
            text: String(feat.get('label') || 'A → B 절단선'),
            fill: new Fill({ color: '#ffe4e6' }),
            stroke: new Stroke({ color: '#020617', width: 3 }),
            font: '700 11px sans-serif',
            offsetY: -12,
          }),
        });
      },
    });

    const initCam = initialCameraRef.current;
    const initCosLat = Math.max(0.2, Math.cos((initCam.lat * Math.PI) / 180));
    const initRes3857 = clamp(initCam.resolutionMpp / initCosLat, MIN_RES_3857, MAX_RES_3857);

    const map = new Map({
      target: mapElRef.current,
      layers: [darkLayer, osmLayer, wmsLayer, mvtLayer, corridorLayer, safetyZoneLayer, filterLayer, equipLayer, sectionLayer, measureLayer],
      view: new View({
        center: fromLonLat([initCam.lon, initCam.lat]),
        resolution: initRes3857,
        rotation: initCam.rotationRad,
      }),
    });

    map.on('pointermove', (evt) => {
      const [lon, lat] = toLonLat(evt.coordinate);
      setCursorCoord(`${lon.toFixed(5)}, ${lat.toFixed(5)}`);
    });

    let cameraRafId = 0;
    const emitCameraToParent = () => {
      if (applyingExternalCameraRef.current || cameraRafId !== 0) return;
      cameraRafId = window.requestAnimationFrame(() => {
        cameraRafId = 0;
        if (applyingExternalCameraRef.current) return;
        const view = map.getView();
        const center = view.getCenter();
        const res = view.getResolution();
        if (!center || !res) return;
        const [lon, lat] = toLonLat(center);
        const mpp = res * Math.max(0.2, Math.cos((lat * Math.PI) / 180));
        onCameraChange2DRef.current(lon, lat, mpp, view.getRotation() || 0);
      });
    };

    map.getView().on('change:resolution', () => {
      setZoomLevel(Math.round((map.getView().getZoom() || 15) * 10) / 10);
      emitCameraToParent();
    });
    map.getView().on('change:center', emitCameraToParent);
    map.getView().on('change:rotation', emitCameraToParent);

    map.on('singleclick', (evt) => {
      if (drawRef.current) return;
      map.forEachFeatureAtPixel(evt.pixel, (feat) => {
        const idx = feat.get('equipIndex');
        if (typeof idx === 'number' && nodesRef.current[idx]) {
          onSelectNodeRef.current(nodesRef.current[idx]);
          return true;
        }
        return false;
      });
    });

    baseOsmRef.current = osmLayer;
    baseDarkRef.current = darkLayer;
    wmsLayerRef.current = wmsLayer;
    mvtLayerRef.current = mvtLayer;
    safetyZoneLayerRef.current = safetyZoneLayer;
    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => map.updateSize());
    resizeObserver.observe(mapElRef.current);

    return () => {
      if (cameraRafId !== 0) window.cancelAnimationFrame(cameraRafId);
      resizeObserver.disconnect();
      map.setTarget(undefined);
    };
  }, []);

  // Apply external 3D -> 2D camera sync without triggering feedback echo
  useEffect(() => {
    if (!cameraSyncEnabled || sharedCamera.source === '2D' || sharedCamera.version === 0) return;
    const map = mapRef.current;
    if (!map) return;
    const view = map.getView();
    const cosLat = Math.max(0.2, Math.cos((sharedCamera.lat * Math.PI) / 180));
    const targetRes = clamp(sharedCamera.resolutionMpp / cosLat, MIN_RES_3857, MAX_RES_3857);
    applyingExternalCameraRef.current = true;
    try {
      view.setCenter(fromLonLat([sharedCamera.lon, sharedCamera.lat]));
      view.setResolution(targetRes);
      view.setRotation(sharedCamera.rotationRad);
    } finally {
      applyingExternalCameraRef.current = false;
    }
  }, [sharedCamera, cameraSyncEnabled]);

  useEffect(() => {
    baseDarkRef.current?.setVisible(baseStyle === 'DARK');
    baseOsmRef.current?.setVisible(baseStyle === 'OSM');
  }, [baseStyle]);

  useEffect(() => {
    if (!wmsLayerRef.current) return;
    if (wmsMode !== 'MVT_VECTOR_8080') {
      wmsLayerRef.current.setSource(createWmsSource(wmsMode));
    }
    wmsLayerRef.current.setVisible(wmsVisible && wmsMode !== 'MVT_VECTOR_8080');
    mvtLayerRef.current?.setVisible(wmsVisible && wmsMode === 'MVT_VECTOR_8080');
  }, [wmsMode, wmsVisible]);

  useEffect(() => {
    wmsLayerRef.current?.setOpacity(wmsOpacity);
    mvtLayerRef.current?.setOpacity(wmsOpacity);
  }, [wmsOpacity]);

  useEffect(() => {
    safetyZoneSourceRef.current.clear();
    safetyZoneSourceRef.current.addFeatures(zoneFeatures(safetyZones));
  }, [safetyZones]);

  useEffect(() => {
    safetyZoneLayerRef.current?.setVisible(showSafetyZones);
  }, [showSafetyZones]);

  useEffect(() => {
    if (drawMode === 'FILTER_POLYGON' || drawMode === 'FILTER_RADIUS') return;
    filterSourceRef.current.clear();
    if (!spatialFilter || spatialFilter.ringLonLat.length < 4) return;
    const coords3857 = spatialFilter.ringLonLat.map((pt) => fromLonLat(pt));
    filterSourceRef.current.addFeature(
      new Feature({
        geometry: new Polygon([coords3857]),
        label: spatialFilter.label,
      })
    );
  }, [spatialFilter, drawMode]);

  useEffect(() => {
    corridorSourceRef.current.clear();
    if (!showSubsurface3D && !sectionLine) return;
    const hazardIds = new Set(
      (sectionReport?.parallelCorridorHazards ?? []).map((hz) => hz.corridorId)
    );
    for (const c of SYNTHETIC_SUBSURFACE_CORRIDORS) {
      const coords = c.waypoints.map((w) => fromLonLat([w.lon, w.lat]));
      corridorSourceRef.current.addFeature(
        new Feature({
          geometry: new LineString(coords),
          colorHex: c.colorHex,
          parallelHazard: hazardIds.has(c.id),
        })
      );
    }
  }, [showSubsurface3D, sectionLine, sectionReport]);

  useEffect(() => {
    if (drawMode === 'SECTION_LINE') return;
    sectionSourceRef.current.clear();
    if (!sectionLine) return;

    const pStart = fromLonLat(sectionLine.startLonLat);
    const pEnd = fromLonLat(sectionLine.endLonLat);
    const dx = pEnd[0] - pStart[0];
    const dy = pEnd[1] - pStart[1];
    const segLen = Math.hypot(dx, dy);

    // Render 2D trench excavation buffer band (scaled for Web Mercator sec(lat), with minimum visual visibility)
    if (segLen > 0.1) {
      const cosLat = Math.max(0.2, Math.cos((sectionLine.startLonLat[1] * Math.PI) / 180));
      const mercatorOffset = Math.max(8, (trenchHalfWidth / cosLat) * 6.5);
      const nx = (-dy / segLen) * mercatorOffset;
      const ny = (dx / segLen) * mercatorOffset;
      sectionSourceRef.current.addFeature(
        new Feature({
          geometry: new Polygon([[
            [pStart[0] + nx, pStart[1] + ny],
            [pEnd[0] + nx, pEnd[1] + ny],
            [pEnd[0] - nx, pEnd[1] - ny],
            [pStart[0] - nx, pStart[1] - ny],
            [pStart[0] + nx, pStart[1] + ny],
          ]]),
          featureKind: 'TRENCH_BUFFER',
        })
      );
    }

    sectionSourceRef.current.addFeature(
      new Feature({
        geometry: new LineString([pStart, pEnd]),
        featureKind: 'CUT_LINE',
        label: sectionLine.label,
      })
    );
    if (sectionReport) {
      for (const h of sectionReport.hits) {
        sectionSourceRef.current.addFeature(
          new Feature({
            geometry: new Point(fromLonLat([h.lon, h.lat])),
            featureKind: 'HIT_POINT',
            riskLevel: h.riskLevel,
          })
        );
      }
    }
  }, [sectionLine, sectionReport, trenchHalfWidth, drawMode]);

  useEffect(() => {
    const src = equipSourceRef.current;
    src.clear();
    if (!equipVisible) return;

    const stride = nodes.length > 800 ? 4 : 2;
    const feats: Feature[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const isSelected = selected?.index === n.index;
      const inFilter = matchedSet ? matchedSet.has(n.index) : true;
      if (n.status === 'NORMAL' && !isSelected && !matchedSet && i % stride !== 0) continue;
      if (matchedSet && !inFilter && n.status === 'NORMAL' && i % stride !== 0) continue;

      const [lon, lat] = gridToWgs84(n.x, n.z);
      const f = new Feature({
        geometry: new Point(fromLonLat([lon, lat])),
        equipIndex: n.index,
        status: n.status,
        selected: isSelected,
        dimmed: matchedSet ? !inFilter : false,
      });
      if (isSelected) {
        f.setStyle(
          new Style({
            image: new CircleStyle({
              radius: 9,
              fill: new Fill({ color: '#38bdf8' }),
              stroke: new Stroke({ color: '#ffffff', width: 2.5 }),
            }),
            text: new TextStyle({
              text: `${n.id} (${n.temperature}°C)`,
              offsetY: -16,
              fill: new Fill({ color: '#f8fafc' }),
              stroke: new Stroke({ color: '#020617', width: 3 }),
              font: '600 12px sans-serif',
            }),
          })
        );
      }
      feats.push(f);
    }
    src.addFeatures(feats);
  }, [nodes, revision, selected, equipVisible, matchedSet]);

  useEffect(() => {
    if (!selected || !mapRef.current) return;
    const [lon, lat] = gridToWgs84(selected.x, selected.z);
    mapRef.current.getView().animate({
      center: fromLonLat([lon, lat]),
      duration: 350,
    });
  }, [selected]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (drawRef.current) {
      map.removeInteraction(drawRef.current);
      drawRef.current = null;
    }

    if (drawMode === 'MEASURE') {
      const draw = new Draw({
        source: measureSourceRef.current,
        type: 'LineString',
      });
      draw.on('drawend', (evt) => {
        const geom = evt.feature.getGeometry() as LineString;
        const meters = getLength(geom);
        setMeasuredText(
          meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`
        );
      });
      map.addInteraction(draw);
      drawRef.current = draw;
    } else if (drawMode === 'FILTER_POLYGON') {
      const draw = new Draw({
        source: filterSourceRef.current,
        type: 'Polygon',
      });
      draw.on('drawstart', () => filterSourceRef.current.clear());
      draw.on('drawend', (evt) => {
        const poly = evt.feature.getGeometry() as Polygon;
        const ring3857 = poly.getCoordinates()[0] || [];
        const ringLonLat = ring3857.map((c) => {
          const [lon, lat] = toLonLat(c);
          return [Number(lon.toFixed(6)), Number(lat.toFixed(6))] as [number, number];
        });
        if (ringLonLat.length >= 4) {
          onChangeSpatialFilter({
            label: '2D 다각형 드로잉 필터',
            ringLonLat,
            areaSqMeters: Math.round(getArea(poly)),
          });
        }
        setDrawMode('NONE');
      });
      map.addInteraction(draw);
      drawRef.current = draw;
    } else if (drawMode === 'FILTER_RADIUS') {
      const draw = new Draw({
        source: filterSourceRef.current,
        type: 'Circle',
      });
      draw.on('drawstart', () => filterSourceRef.current.clear());
      draw.on('drawend', (evt) => {
        const circle = evt.feature.getGeometry() as Circle;
        const poly = fromCircle(circle, 32);
        const ring3857 = poly.getCoordinates()[0] || [];
        const ringLonLat = ring3857.map((c) => {
          const [lon, lat] = toLonLat(c);
          return [Number(lon.toFixed(6)), Number(lat.toFixed(6))] as [number, number];
        });
        onChangeSpatialFilter({
          label: '2D 반경 버퍼 필터',
          ringLonLat,
          areaSqMeters: Math.round(getArea(poly)),
        });
        setDrawMode('NONE');
      });
      map.addInteraction(draw);
      drawRef.current = draw;
    } else if (drawMode === 'SECTION_LINE') {
      const draw = new Draw({
        source: sectionSourceRef.current,
        type: 'LineString',
        maxPoints: 2,
      });
      draw.on('drawstart', () => sectionSourceRef.current.clear());
      draw.on('drawend', (evt) => {
        const lineGeom = evt.feature.getGeometry() as LineString;
        const coords = lineGeom.getCoordinates();
        if (coords.length >= 2 && getLength(lineGeom) >= 1.0) {
          const [sLon, sLat] = toLonLat(coords[0]);
          const [eLon, eLat] = toLonLat(coords[coords.length - 1]);
          onChangeSectionLineRef.current({
            label: '사용자 지정 굴착 단면 (A→B)',
            startLonLat: [Number(sLon.toFixed(6)), Number(sLat.toFixed(6))],
            endLonLat: [Number(eLon.toFixed(6)), Number(eLat.toFixed(6))],
          });
        }
        setDrawMode('NONE');
      });
      map.addInteraction(draw);
      drawRef.current = draw;
    }

    return () => {
      if (drawRef.current) {
        map.removeInteraction(drawRef.current);
        drawRef.current = null;
      }
    };
  }, [drawMode, onChangeSpatialFilter]);

  const resetExtent = () => {
    mapRef.current?.getView().animate({
      center: fromLonLat(SEOUL_ANCHOR),
      zoom: 15,
      duration: 350,
    });
  };

  const clearMeasure = () => {
    measureSourceRef.current.clear();
    setMeasuredText('');
    if (drawMode === 'MEASURE') setDrawMode('NONE');
  };

  const toggleDrawMode = (target: DrawMode) => {
    setDrawMode((prev) => (prev === target ? 'NONE' : target));
  };

  const parallelCount = sectionReport?.parallelCorridorHazards?.length ?? 0;

  return (
    <div className="map2d-wrap">
      <div className="map2d-toolbar">
        <div className="tool-cluster" role="group" aria-label="배경 및 WMS 레이어 설정">
          <select aria-label="배경지도 선택" value={baseStyle} onChange={(e) => setBaseStyle(e.target.value as 'DARK' | 'OSM')}>
            <option value="DARK">Dark 관제지도</option>
            <option value="OSM">OSM 일반지도</option>
          </select>

          <select aria-label="WMS 서버 소스 선택" value={wmsMode} onChange={(e) => setWmsMode(e.target.value as WmsMode)}>
            <option value="AUTO_8080">WMS PNG (:8080 Built-in)</option>
            <option value="MVT_VECTOR_8080">Vector Tile MVT .pbf (:8080 · -90% 대역폭)</option>
            <option value="GEOSERVER_8600">WMS PNG (:8600 GeoServer)</option>
            <option value="OFFLINE_CANVAS">WMS Offline 래스터</option>
          </select>

          <label className="chk">
            <input type="checkbox" checked={wmsVisible} onChange={(e) => setWmsVisible(e.target.checked)} />
            WMS
          </label>

          <label className="chk">
            투명도
            <input
              aria-label="WMS 투명도"
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={wmsOpacity}
              onChange={(e) => setWmsOpacity(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="tool-cluster" role="group" aria-label="피처 및 QA 안전구역">
          <label className="chk">
            <input type="checkbox" checked={equipVisible} onChange={(e) => setEquipVisible(e.target.checked)} />
            센서
          </label>

          <label className="chk">
            <input
              type="checkbox"
              checked={showSafetyZones}
              onChange={(e) => onToggleSafetyZones(e.target.checked)}
            />
            QA 안전구역
          </label>

          <button type="button" className="mini-btn ghost-btn" onClick={onRefreshSafetyZones}>
            동기화
          </button>
        </div>

        <div className="tool-cluster" role="group" aria-label="2D-3D 공간필터 및 지하단면 도구">
          <button
            type="button"
            className={`mini-btn ${drawMode === 'FILTER_POLYGON' ? 'active-btn' : ''}`}
            onClick={() => toggleDrawMode('FILTER_POLYGON')}
          >
            {drawMode === 'FILTER_POLYGON' ? '다각형 클릭 중...' : '다각형 3D필터'}
          </button>

          <button
            type="button"
            className={`mini-btn ${drawMode === 'FILTER_RADIUS' ? 'active-btn' : ''}`}
            onClick={() => toggleDrawMode('FILTER_RADIUS')}
          >
            {drawMode === 'FILTER_RADIUS' ? '반경 드래그 중...' : '반경 3D필터'}
          </button>

          <button
            type="button"
            className={`mini-btn ${drawMode === 'SECTION_LINE' ? 'active-btn' : ''}`}
            onClick={() => toggleDrawMode('SECTION_LINE')}
          >
            {drawMode === 'SECTION_LINE' ? '절단선 2점 클릭...' : '절단선 A-B'}
          </button>

          <button
            type="button"
            className={`mini-btn ${sectionLine?.label === PRESET_EXCAVATION_LINE.label ? 'active-btn' : ''}`}
            onClick={() => {
              setDrawMode('NONE');
              onChangeSectionLine(
                sectionLine?.label === PRESET_EXCAVATION_LINE.label ? null : PRESET_EXCAVATION_LINE
              );
            }}
          >
            사선 단면
          </button>

          <button
            type="button"
            className={`mini-btn ${sectionLine?.label === PRESET_PARALLEL_TRENCH_LINE.label ? 'active-btn' : ''}`}
            onClick={() => {
              setDrawMode('NONE');
              onChangeSectionLine(
                sectionLine?.label === PRESET_PARALLEL_TRENCH_LINE.label ? null : PRESET_PARALLEL_TRENCH_LINE
              );
            }}
          >
            평행 단면(denom=0)
          </button>

          {spatialFilter && (
            <button
              type="button"
              className="mini-btn active-btn"
              onClick={() => {
                setDrawMode('NONE');
                onChangeSpatialFilter(null);
              }}
            >
              필터 해제 ({matchedSet ? matchedSet.size : 0}대)
            </button>
          )}
        </div>

        <div className="tool-cluster" role="group" aria-label="측정 및 시점 제어">
          <button
            type="button"
            className={`mini-btn ghost-btn ${drawMode === 'MEASURE' ? 'active-btn' : ''}`}
            onClick={() => toggleDrawMode('MEASURE')}
          >
            {drawMode === 'MEASURE' ? '측정 종료' : '거리 측정'}
          </button>
          <button type="button" className="mini-btn ghost-btn" onClick={resetExtent}>
            초기 영역
          </button>
          <button
            type="button"
            className="mini-btn ghost-btn"
            onClick={() => {
              setDrawMode('NONE');
              onChangeSpatialFilter(PRESET_CORE_FILTER);
            }}
          >
            샘플 필터
          </button>
          {measuredText && (
            <button type="button" className="mini-btn active-btn" onClick={clearMeasure}>
              {measuredText} ×
            </button>
          )}
        </div>
      </div>

      <div ref={mapElRef} className="map2d-canvas" />

      <div className="map2d-hud">
        <span>EPSG:3857 (표시 WGS84)</span>
        <span>좌표: {cursorCoord}</span>
        <span>Zoom: {zoomLevel}</span>
        {sectionLine && (
          <span>
            트렌치 반폭: ±{trenchHalfWidth.toFixed(1)}m
            {parallelCount > 0 ? ` · 평행위험 ${parallelCount}건` : ''}
          </span>
        )}
        {spatialFilter && (
          <span>
            공간필터: {spatialFilter.label} ({matchedSet ? matchedSet.size : 0}대)
          </span>
        )}
      </div>
    </div>
  );
}

function createWmsSource(mode: WmsMode): ImageWMS | ImageCanvasSource {
  if (mode === 'AUTO_8080') {
    return new ImageWMS({
      url: 'http://localhost:8080/geoserver/spatial/wms',
      params: {
        LAYERS: 'spatial:spatial_features',
        FORMAT: 'image/png',
        TRANSPARENT: true,
        VERSION: '1.3.0',
      },
      ratio: 1,
      crossOrigin: 'anonymous',
    });
  }

  if (mode === 'GEOSERVER_8600') {
    return new ImageWMS({
      url: 'http://localhost:8600/geoserver/spatial/wms',
      params: {
        LAYERS: 'spatial:spatial_features',
        FORMAT: 'image/png',
        TRANSPARENT: true,
        VERSION: '1.1.1',
      },
      ratio: 1,
      crossOrigin: 'anonymous',
    });
  }

  return new ImageCanvasSource({
    canvasFunction: (extent, _resolution, pixelRatio, size) => {
      const canvas = document.createElement('canvas');
      canvas.width = size[0];
      canvas.height = size[1];
      const ctx = canvas.getContext('2d');
      if (!ctx) return canvas;

      const [minX, minY, maxX, maxY] = extent;
      const toPx = (lon: number, lat: number): [number, number] => {
        const [mx, my] = fromLonLat([lon, lat]);
        const px = ((mx - minX) / (maxX - minX)) * size[0];
        const py = ((maxY - my) / (maxY - minY)) * size[1];
        return [px, py];
      };

      const [zx1, zy1] = toPx(126.971, 37.572);
      const [zx2, zy2] = toPx(126.985, 37.561);
      const rx = Math.min(zx1, zx2);
      const ry = Math.min(zy1, zy2);
      const rw = Math.abs(zx2 - zx1);
      const rh = Math.abs(zy2 - zy1);

      ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
      ctx.lineWidth = 1.6 * pixelRatio;
      ctx.setLineDash([6 * pixelRatio, 4 * pixelRatio]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);

      ctx.font = `bold ${Math.round(11 * pixelRatio)}px sans-serif`;
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('WMS LAYER — 3D TWIN SENSOR ZONE', rx + 8, ry + 16 * pixelRatio);

      for (const f of FALLBACK_FACILITIES) {
        const [px, py] = toPx(f.lon, f.lat);
        ctx.beginPath();
        ctx.arc(px, py, 10 * pixelRatio, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(52, 211, 153, 0.25)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(px, py, 5 * pixelRatio, 0, Math.PI * 2);
        ctx.fillStyle = f.layer === 'SENSOR' ? '#ef4444' : '#34d399';
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5 * pixelRatio;
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.fillText(f.name, px + 8 * pixelRatio, py + 4 * pixelRatio);
      }
      return canvas;
    },
    ratio: 1,
  });
}
