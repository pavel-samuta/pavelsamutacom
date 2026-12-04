import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Flame,
  RotateCcw,
} from 'lucide-react';
import { SECTION_LABELS } from '../data/targetUrls.ts';
import type {
  ConnectivityTier,
  PageAuditResult,
  PageLinkEquityNode,
  PageSection,
} from '../types/audit.ts';
import { computeLinkEquityDistribution } from '../utils/auditAnalytics.ts';

interface SiteTopology3DProps {
  pages: PageAuditResult[];
  onInspectUrl: (url: string) => void;
}

type CameraPresetKey = 'overview' | 'core' | 'services' | 'articles' | 'orphans';

interface CameraPreset {
  key: CameraPresetKey;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

const CAMERA_PRESETS: CameraPreset[] = [
  {
    key: 'overview',
    label: 'Общий вид',
    position: [0, 22, 29],
    target: [0, 1.2, 1],
  },
  {
    key: 'core',
    label: 'Ядро сайта',
    position: [0, 11, 4],
    target: [0, 1.5, -9],
  },
  {
    key: 'services',
    label: 'Услуги (B2B)',
    position: [20, 12, 12],
    target: [10.5, 1.5, 1.5],
  },
  {
    key: 'articles',
    label: 'Статьи (35)',
    position: [-23, 14, 13],
    target: [-10.5, 1.2, 1.5],
  },
  {
    key: 'orphans',
    label: 'Фото и изолированные',
    position: [9, 12, 23],
    target: [0, 1.0, 11.5],
  },
];

const HUB_LAYOUT: Record<
  PageSection,
  { center: [number, number]; accentHex: string; startAngle: number }
> = {
  core: { center: [0, -9], accentHex: '#2563eb', startAngle: Math.PI * 0.2 },
  services: { center: [10.5, 1.5], accentHex: '#059669', startAngle: -Math.PI * 0.35 },
  articles: { center: [-10.5, 1.5], accentHex: '#6366f1', startAngle: Math.PI * 0.55 },
  photoalbums: { center: [0, 11.5], accentHex: '#d97706', startAngle: Math.PI * 0.1 },
};

function detectSoftwareRenderer(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const rendererStr = String(
      gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '',
    );
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      rendererStr,
    );
  } catch {
    return false;
  }
}

function createEngineeringGridTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);

    // Subtle radial illumination under center
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      30,
      size / 2,
      size / 2,
      size * 0.48,
    );
    grad.addColorStop(0, '#172542');
    grad.addColorStop(1, '#0c121e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Minor CAD grid
    const step = 32;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Major CAD grid
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.16)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= size; i += step * 4) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Concentric calibration rings
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1.25;
    for (const r of [140, 270, 410]) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      4,
      size / 2,
      size / 2,
      size / 2,
    );
    grad.addColorStop(0, 'rgba(2, 6, 23, 0.72)');
    grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.34)');
    grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getTierColorHex(tier: ConnectivityTier, isHighAuthority: boolean): string {
  if (tier === 'orphan') return '#ef4444';
  if (tier === 'weak') return '#f59e0b';
  if (isHighAuthority) return '#3b82f6';
  return '#10b981';
}

function getTierLabel(tier: ConnectivityTier, isHighAuthority: boolean): string {
  if (tier === 'orphan') return 'Изолирована (0 вх.)';
  if (tier === 'weak') return 'Слабые связи (1 вх.)';
  if (isHighAuthority) return 'Высокий авторитет';
  return 'Сбалансированная';
}

export function SiteTopology3D({ pages, onInspectUrl }: SiteTopology3DProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [showLinkArcs, setShowLinkArcs] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPresetKey>('overview');
  const [selectedNode, setSelectedNode] = useState<PageLinkEquityNode | null>(
    null,
  );
  const [hoveredInfo, setHoveredInfo] = useState<{
    node: PageLinkEquityNode;
    x: number;
    y: number;
  } | null>(null);

  const linkArcsGroupRef = useRef<THREE.Group | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const setCameraPresetRef = useRef<(preset: CameraPreset) => void>(() => {});

  const distribution = useMemo(
    () => computeLinkEquityDistribution(pages),
    [pages],
  );

  // Build display nodes: use real PageRank nodes when scanned, or fallback nodes while scanning
  const topologyNodes = useMemo<PageLinkEquityNode[]>(() => {
    if (distribution.nodes.length > 0) return distribution.nodes;
    return pages.map((p) => ({
      url: p.url,
      path: p.path,
      section: p.section,
      title: p.h1List?.[0] || p.title || p.path,
      inboundCount: 0,
      outboundCount: 0,
      equityScore: 0.4,
      equitySharePct: pages.length > 0 ? Math.round((100 / pages.length) * 100) / 100 : 0,
      tier: p.path === '/' ? 'healthy' : 'orphan',
      inboundFrom: [],
      outboundTo: [],
    }));
  }, [distribution.nodes, pages]);

  const maxEquityScore = useMemo(() => {
    if (topologyNodes.length === 0) return 1;
    return Math.max(...topologyNodes.map((n) => n.equityScore), 0.2);
  }, [topologyNodes]);

  // Keep selected node synced with latest metrics
  useEffect(() => {
    if (!selectedNode) return;
    const updated = topologyNodes.find((n) => n.url === selectedNode.url);
    if (updated) setSelectedNode(updated);
  }, [topologyNodes, selectedNode]);

  // Toggle link arcs visibility without rebuilding scene
  useEffect(() => {
    if (linkArcsGroupRef.current) {
      linkArcsGroupRef.current.visible = showLinkArcs;
      requestRenderRef.current();
    }
  }, [showLinkArcs]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareRenderer();
    const width = mount.clientWidth || 960;
    const height = mount.clientHeight || 600;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c121e');
    scene.fog = new THREE.FogExp2('#0c121e', 0.012);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.85;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.25, 180);
    camera.position.set(0, 22, 29);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 1.2, 1);
    controls.minDistance = 7;
    controls.maxDistance = 54;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI * 0.455;
    controls.update();

    // Lighting rig (identical across hardware and software GL)
    const hemiLight = new THREE.HemisphereLight('#b8d4ff', '#141e30', 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff2dc', 2.55);
    keyLight.position.set(18, 28, 16);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 75;
    keyLight.shadow.camera.left = -28;
    keyLight.shadow.camera.right = 28;
    keyLight.shadow.camera.top = 28;
    keyLight.shadow.camera.bottom = -28;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#60a5fa', 0.6);
    rimLight.position.set(-22, 14, -18);
    scene.add(rimLight);

    // Track disposable resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const gridTex = createEngineeringGridTexture();
    gridTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    textures.push(gridTex);

    const shadowTex = createContactShadowTexture();
    textures.push(shadowTex);

    // Ground CAD floor plane
    const floorGeo = new THREE.PlaneGeometry(76, 76);
    const floorMat = new THREE.MeshStandardMaterial({
      map: gridTex,
      roughness: 0.88,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    geometries.push(floorGeo);
    materials.push(floorMat);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const contactShadowGeo = new THREE.PlaneGeometry(1, 1);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    geometries.push(contactShadowGeo);
    materials.push(contactShadowMat);

    // Shared brushed metallic collar material (high metalness, low roughness for contrast)
    const alloyMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.22,
      metalness: 0.85,
    });
    const darkBaseMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.78,
      metalness: 0.18,
    });
    materials.push(alloyMat, darkBaseMat);

    // Build 4 multi-part Section Hubs (>= 5 distinct parts per hub)
    const hubPlinthGeo = new THREE.CylinderGeometry(2.1, 2.45, 0.34, 8);
    const hubCollarGeo = new THREE.CylinderGeometry(1.55, 1.75, 0.22, 16);
    const hubCoreGeo = new THREE.CylinderGeometry(0.92, 1.12, 1.45, 6);
    const lathePoints = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(1.18, 0.0),
      new THREE.Vector2(1.25, 0.12),
      new THREE.Vector2(0.85, 0.28),
      new THREE.Vector2(0.28, 0.34),
      new THREE.Vector2(0.0, 0.34),
    ];
    const hubCapGeo = new THREE.LatheGeometry(lathePoints, 16);
    const hubSpireGeo = new THREE.CylinderGeometry(0.08, 0.16, 0.9, 8);
    geometries.push(
      hubPlinthGeo,
      hubCollarGeo,
      hubCoreGeo,
      hubCapGeo,
      hubSpireGeo,
    );

    const sectionOrder: PageSection[] = [
      'core',
      'services',
      'articles',
      'photoalbums',
    ];
    for (const sec of sectionOrder) {
      const cfg = HUB_LAYOUT[sec];
      const hubGroup = new THREE.Group();
      hubGroup.position.set(cfg.center[0], 0, cfg.center[1]);

      const hubBeaconMat = new THREE.MeshStandardMaterial({
        color: cfg.accentHex,
        emissive: cfg.accentHex,
        emissiveIntensity: 0.22,
        roughness: 0.38,
        metalness: 0.2,
      });
      materials.push(hubBeaconMat);

      const plinth = new THREE.Mesh(hubPlinthGeo, darkBaseMat);
      plinth.position.y = 0.17;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      hubGroup.add(plinth);

      const collar = new THREE.Mesh(hubCollarGeo, alloyMat);
      collar.position.y = 0.45;
      collar.castShadow = true;
      hubGroup.add(collar);

      const core = new THREE.Mesh(hubCoreGeo, hubBeaconMat);
      core.position.y = 1.28;
      core.castShadow = true;
      hubGroup.add(core);

      const cap = new THREE.Mesh(hubCapGeo, alloyMat);
      cap.position.y = 2.01;
      cap.castShadow = true;
      hubGroup.add(cap);

      const spire = new THREE.Mesh(hubSpireGeo, hubBeaconMat);
      spire.position.y = 2.75;
      hubGroup.add(spire);

      const hubShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
      hubShadow.rotation.x = -Math.PI / 2;
      hubShadow.position.y = 0.005;
      hubShadow.scale.set(6.4, 6.4, 1);
      hubGroup.add(hubShadow);

      scene.add(hubGroup);
    }

    // Build Page Towers grouped radially around their parent Section Hub
    const towerFootGeo = new THREE.CylinderGeometry(0.42, 0.48, 0.14, 6);
    const towerBodyUnitGeo = new THREE.CylinderGeometry(0.28, 0.32, 1, 6);
    const towerCapGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12);
    const feederLineMat = new THREE.LineBasicMaterial({
      color: '#475569',
      transparent: true,
      opacity: 0.35,
    });
    geometries.push(towerFootGeo, towerBodyUnitGeo, towerCapGeo);
    materials.push(feederLineMat);

    const pickableMeshes: THREE.Mesh[] = [];
    const nodePositions = new Map<string, THREE.Vector3>();
    const feederVertices: number[] = [];

    // Shared tier materials for towers (4 distinct statuses)
    const tierMaterials: Record<string, THREE.MeshStandardMaterial> = {
      high: new THREE.MeshStandardMaterial({
        color: '#3b82f6',
        emissive: '#1d4ed8',
        emissiveIntensity: 0.18,
        roughness: 0.4,
        metalness: 0.25,
      }),
      healthy: new THREE.MeshStandardMaterial({
        color: '#10b981',
        emissive: '#047857',
        emissiveIntensity: 0.14,
        roughness: 0.44,
        metalness: 0.2,
      }),
      weak: new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#b45309',
        emissiveIntensity: 0.18,
        roughness: 0.46,
        metalness: 0.2,
      }),
      orphan: new THREE.MeshStandardMaterial({
        color: '#ef4444',
        emissive: '#b91c1c',
        emissiveIntensity: 0.22,
        roughness: 0.48,
        metalness: 0.18,
      }),
    };
    Object.values(tierMaterials).forEach((m) => materials.push(m));

    const selectionRingGeo = new THREE.RingGeometry(0.55, 0.72, 24);
    const selectionRingMat = new THREE.MeshBasicMaterial({
      color: '#f8fafc',
      side: THREE.DoubleSide,
    });
    geometries.push(selectionRingGeo);
    materials.push(selectionRingMat);
    const selectionRing = new THREE.Mesh(selectionRingGeo, selectionRingMat);
    selectionRing.rotation.x = -Math.PI / 2;
    selectionRing.position.y = 0.03;
    selectionRing.visible = false;
    scene.add(selectionRing);

    for (const sec of sectionOrder) {
      const secNodes = topologyNodes.filter((n) => n.section === sec);
      const hubCfg = HUB_LAYOUT[sec];
      const hubPos = new THREE.Vector3(hubCfg.center[0], 0, hubCfg.center[1]);

      // Distribute across 1 or 2 concentric rings depending on count
      const innerCapacity = sec === 'articles' ? 14 : 12;
      secNodes.forEach((node, idx) => {
        const isInner = idx < innerCapacity;
        const ringCount = isInner
          ? Math.min(secNodes.length, innerCapacity)
          : Math.max(secNodes.length - innerCapacity, 1);
        const indexInRing = isInner ? idx : idx - innerCapacity;
        const radius = isInner ? 4.4 : 6.7;
        const angle =
          hubCfg.startAngle +
          (indexInRing / ringCount) * Math.PI * 2 +
          (isInner ? 0 : Math.PI / ringCount);

        const x = hubPos.x + Math.cos(angle) * radius;
        const z = hubPos.z + Math.sin(angle) * radius;

        const normRank = Math.min(node.equityScore / maxEquityScore, 1);
        const towerHeight = 0.55 + normRank * 4.4;
        const isHighAuthority =
          node.tier === 'healthy' &&
          (normRank >= 0.45 || node.equityScore >= 1.25);

        const matKey =
          node.tier === 'orphan'
            ? 'orphan'
            : node.tier === 'weak'
              ? 'weak'
              : isHighAuthority
                ? 'high'
                : 'healthy';

        const towerGroup = new THREE.Group();
        towerGroup.position.set(x, 0, z);

        const foot = new THREE.Mesh(towerFootGeo, darkBaseMat);
        foot.position.y = 0.07;
        foot.castShadow = true;
        foot.receiveShadow = true;
        foot.userData = { node };
        towerGroup.add(foot);

        const body = new THREE.Mesh(towerBodyUnitGeo, tierMaterials[matKey]);
        body.scale.set(1, towerHeight, 1);
        body.position.y = 0.14 + towerHeight / 2;
        body.castShadow = true;
        body.receiveShadow = true;
        body.userData = { node };
        towerGroup.add(body);

        const cap = new THREE.Mesh(towerCapGeo, alloyMat);
        cap.position.y = 0.14 + towerHeight + 0.04;
        cap.castShadow = true;
        cap.userData = { node };
        towerGroup.add(cap);

        const tShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
        tShadow.rotation.x = -Math.PI / 2;
        tShadow.position.y = 0.004;
        tShadow.scale.set(1.45, 1.45, 1);
        towerGroup.add(tShadow);

        scene.add(towerGroup);
        pickableMeshes.push(body, cap, foot);
        nodePositions.set(
          node.url,
          new THREE.Vector3(x, 0.14 + towerHeight + 0.1, z),
        );

        // Radial structural line back to section hub
        feederVertices.push(hubPos.x, 0.18, hubPos.z, x, 0.14, z);
      });
    }

    if (feederVertices.length > 0) {
      const feederGeo = new THREE.BufferGeometry();
      feederGeo.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(feederVertices, 3),
      );
      geometries.push(feederGeo);
      const feederLines = new THREE.LineSegments(feederGeo, feederLineMat);
      scene.add(feederLines);
    }

    // Internal link arcs (capped to top 85 strongest edges for clarity and framerate)
    const linkArcsGroup = new THREE.Group();
    linkArcsGroup.visible = showLinkArcs;
    linkArcsGroupRef.current = linkArcsGroup;

    const arcEdges: Array<{ from: string; to: string; crossSection: boolean }> = [];
    for (const src of topologyNodes) {
      for (const dstUrl of src.outboundTo) {
        if (!nodePositions.has(dstUrl)) continue;
        const dstNode = topologyNodes.find((n) => n.url === dstUrl);
        arcEdges.push({
          from: src.url,
          to: dstUrl,
          crossSection: dstNode ? dstNode.section !== src.section : false,
        });
      }
    }

    arcEdges.sort((a, b) => Number(b.crossSection) - Number(a.crossSection));
    const cappedEdges = arcEdges.slice(0, 85);

    const crossArcMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.3,
      transparent: true,
      opacity: 0.78,
    });
    const intraArcMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.55,
      metalness: 0.25,
      transparent: true,
      opacity: 0.45,
    });
    materials.push(crossArcMat, intraArcMat);

    for (const edge of cappedEdges) {
      const p0 = nodePositions.get(edge.from);
      const p2 = nodePositions.get(edge.to);
      if (!p0 || !p2) continue;
      const mid = new THREE.Vector3().addVectors(p0, p2).multiplyScalar(0.5);
      const dist = p0.distanceTo(p2);
      mid.y = Math.max(p0.y, p2.y) + Math.min(Math.max(dist * 0.22, 1.4), 6.2);

      const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
      const tubeGeo = new THREE.TubeGeometry(
        curve,
        16,
        edge.crossSection ? 0.045 : 0.028,
        6,
        false,
      );
      geometries.push(tubeGeo);
      const tubeMesh = new THREE.Mesh(
        tubeGeo,
        edge.crossSection ? crossArcMat : intraArcMat,
      );
      linkArcsGroup.add(tubeMesh);
    }
    scene.add(linkArcsGroup);

    // Pre-allocated scratch helpers outside render loop
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const desiredCamPos = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    let isTransitioning = false;
    let rafId: number | null = null;
    let disposed = false;
    let lastClock = performance.now();
    let lastHoverTime = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const renderFrame = () => {
      renderer.render(scene, camera);
      if (isSoftwareGl) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (gl && typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          if (sync) {
            gl.flush();
            gl.clientWaitSync(sync, 0, 0);
            gl.deleteSync(sync);
          }
        }
      }
    };

    const tick = () => {
      rafId = null;
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min((now - lastClock) / 1000, 0.1);
      lastClock = now;

      let keepAnimating = false;
      if (isTransitioning) {
        const lambda = 7.5;
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          desiredCamPos.x,
          lambda,
          dt,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          desiredCamPos.y,
          lambda,
          dt,
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          desiredCamPos.z,
          lambda,
          dt,
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          desiredTarget.x,
          lambda,
          dt,
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          desiredTarget.y,
          lambda,
          dt,
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          desiredTarget.z,
          lambda,
          dt,
        );
        if (
          camera.position.distanceTo(desiredCamPos) < 0.08 &&
          controls.target.distanceTo(desiredTarget) < 0.08
        ) {
          isTransitioning = false;
        } else {
          keepAnimating = true;
        }
      }

      const controlsChanged = controls.update();
      renderFrame();

      if (keepAnimating || controlsChanged) {
        scheduleRender();
      }
    };

    const scheduleRender = () => {
      if (disposed || rafId !== null) return;
      rafId = window.requestAnimationFrame(tick);
    };

    requestRenderRef.current = scheduleRender;
    setCameraPresetRef.current = (preset: CameraPreset) => {
      desiredCamPos.set(...preset.position);
      desiredTarget.set(...preset.target);
      isTransitioning = true;
      lastClock = performance.now();
      scheduleRender();
    };

    const handleControlStart = () => {
      isTransitioning = false;
    };
    const handleControlChange = () => {
      scheduleRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    // ResizeObserver for crisp viewport resize
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(entry.contentRect.width, 200);
      const h = Math.max(entry.contentRect.height, 200);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      scheduleRender();
    });
    resizeObserver.observe(mount);

    // Throttled pointer hover & click picking
    const pickNodeAtEvent = (
      ev: PointerEvent,
    ): { node: PageLinkEquityNode; localX: number; localY: number } | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      const localX = ev.clientX - rect.left;
      const localY = ev.clientY - rect.top;
      pointerNdc.x = (localX / rect.width) * 2 - 1;
      pointerNdc.y = -(localY / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(pickableMeshes, false);
      const hitNode = hits[0]?.object?.userData?.node as
        | PageLinkEquityNode
        | undefined;
      if (!hitNode) return null;
      return { node: hitNode, localX, localY };
    };

    const handlePointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverTime < 55) return;
      lastHoverTime = now;

      const hit = pickNodeAtEvent(ev);
      if (hit) {
        renderer.domElement.style.cursor = 'pointer';
        setHoveredInfo({ node: hit.node, x: hit.localX, y: hit.localY });
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredInfo(null);
      }
    };

    const handlePointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const handlePointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(
        ev.clientX - pointerDownPos.x,
        ev.clientY - pointerDownPos.y,
      );
      if (dist > 6) return;
      const hit = pickNodeAtEvent(ev);
      if (hit) {
        setSelectedNode(hit.node);
        const pos = nodePositions.get(hit.node.url);
        if (pos) {
          selectionRing.position.set(pos.x, 0.03, pos.z);
          selectionRing.visible = true;
          scheduleRender();
        }
      }
    };

    const handlePointerLeave = () => {
      setHoveredInfo(null);
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

    // Initial draw
    scheduleRender();

    return () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);

      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTarget.dispose();
      roomEnv.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [topologyNodes, maxEquityScore]);

  const handleSelectPreset = (preset: CameraPreset) => {
    setActivePreset(preset.key);
    setCameraPresetRef.current(preset);
  };

  const selectedIsHigh = selectedNode
    ? selectedNode.tier === 'healthy' &&
      (selectedNode.equityScore / maxEquityScore >= 0.45 ||
        selectedNode.equityScore >= 1.25)
    : false;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500">
            3D-архитектура перелинковки · {topologyNodes.length} узлов ·{' '}
            {distribution.totalInternalLinks} внутренних связей
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
            Интерактивная 3D-карта сайта и веса PageRank
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-blue-600" />
            Высокий авторитет
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
            Сбалансированные
          </span>
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            Слабые (1 вх.)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <AlertOctagon className="w-3.5 h-3.5 text-red-500" />
            Изолированные (0 вх.)
          </span>
        </div>
      </div>

      {/* Full-viewport 3D stage (isolated mount div, no backdrop-filter over WebGL) */}
      <div className="relative w-full h-[calc(100vh-11.5rem)] min-h-[540px] rounded-lg overflow-hidden border border-slate-200 bg-[#0c121e]">
        <div ref={canvasMountRef} className="w-full h-full" />

        {/* Hover tooltip (solid surface, no backdrop-filter) */}
        {hoveredInfo && (
          <div
            className="pointer-events-none absolute z-20 max-w-xs px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-white shadow-lg text-xs"
            style={{
              left: Math.min(hoveredInfo.x + 14, 620),
              top: Math.max(hoveredInfo.y - 68, 12),
            }}
          >
            <div className="font-semibold truncate">{hoveredInfo.node.title}</div>
            <div className="font-mono text-[11px] text-slate-400 truncate mt-0.5">
              {hoveredInfo.node.path}
            </div>
            <div className="flex items-center gap-3 mt-1.5 font-mono tabular-nums text-[11px] text-slate-200">
              <span>PR: {hoveredInfo.node.equityScore.toFixed(2)}</span>
              <span>Вх: {hoveredInfo.node.inboundCount}</span>
              <span>Исх: {hoveredInfo.node.outboundCount}</span>
            </div>
          </div>
        )}

        {/* Single collapsible bottom dock (solid bg, <= 15% height) */}
        <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-col items-stretch pointer-events-none">
          <div className="pointer-events-auto bg-slate-900/95 border border-slate-700 rounded-md px-3.5 py-2.5 text-slate-100 shadow-lg">
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {CAMERA_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                      activePreset === preset.key
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => setShowLinkArcs((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-sm bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer ml-1"
                >
                  {showLinkArcs ? (
                    <Eye className="w-3.5 h-3.5 text-sky-400" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  Потоки ссылок
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectPreset(CAMERA_PRESETS[0])}
                  title="Сбросить ракурс камеры"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-sm cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setDockCollapsed((v) => !v)}
                aria-label={dockCollapsed ? 'Развернуть панель' : 'Свернуть панель'}
                className="p-1 text-slate-400 hover:text-white cursor-pointer shrink-0"
              >
                {dockCollapsed ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
            </div>

            {!dockCollapsed && (
              <div className="mt-2 pt-2 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                {selectedNode ? (
                  <>
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{
                          backgroundColor: getTierColorHex(
                            selectedNode.tier,
                            selectedIsHigh,
                          ),
                        }}
                      />
                      <span className="font-semibold text-white truncate">
                        {selectedNode.title}
                      </span>
                      <span className="text-slate-400 font-mono truncate hidden md:inline">
                        {selectedNode.path}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-300 whitespace-nowrap">
                        {SECTION_LABELS[selectedNode.section]} ·{' '}
                        {getTierLabel(selectedNode.tier, selectedIsHigh)}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums">
                      <span className="text-sky-300">
                        PageRank {selectedNode.equityScore.toFixed(2)} (
                        {selectedNode.equitySharePct.toFixed(2)}%)
                      </span>
                      <span className="text-slate-300">
                        Вх {selectedNode.inboundCount} / Исх{' '}
                        {selectedNode.outboundCount}
                      </span>
                      <button
                        type="button"
                        onClick={() => onInspectUrl(selectedNode.url)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 font-sans font-semibold text-xs bg-white text-slate-900 hover:bg-slate-200 rounded-sm cursor-pointer"
                      >
                        Инспектор
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="text-slate-400 flex flex-wrap items-center justify-between w-full gap-2">
                    <span>
                      ЛКМ — вращение · ПКМ — панорама · Колесо — зум · Клик по башне — детальные метрики PageRank и переход к странице
                    </span>
                    <span className="font-mono tabular-nums text-slate-300">
                      Высота башни = PageRank · Голубые дуги = межузловые связи
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
