/**
 * ONAS TECH - Interactive 3D PCB Engine
 * Features:
 *  - Grounded OrbitControls (firm damping, bounded polar angle, clamped pan target, zero wild spinning)
 *  - Shared KiCad-aligned 3D PCB layout for IMB*, ODC*, and IOTC* boards
 *  - Clean empty PCB workspace + manual/photo-scanned components for all other models (FRB, FCT, OMM, OAM, ODM, INB, OTC, UI)
 *  - Section highlighting (AO, Relays, ESP32, UI, Power, Back) & Signal Chain X-Ray
 *  - Reliable Raycast selection -> triggers host Action Modals in Inspection & Maintenance modes
 */
(function (global) {
  'use strict';

  function createImb3dEngine(options) {
    const container = typeof options.container === 'string'
      ? document.getElementById(options.container)
      : options.container;
    const tooltipEl = typeof options.tooltipEl === 'string'
      ? document.getElementById(options.tooltipEl)
      : options.tooltipEl;

    const topImgUrl = options.topImgUrl || '/onas-qc/assets/imb_top.jpg';
    const bottomImgUrl = options.bottomImgUrl || '/onas-qc/assets/imb_bottom.jpg';

    let mode = options.mode || 'inspection'; // 'inspection' | 'maintenance' | 'viewer'
    let defects = Array.isArray(options.defects) ? options.defects : [];
    const onSelectDefect = options.onSelectDefect || function () {};
    const onMarkRepaired = options.onMarkRepaired || function () {};
    const onComponentSelected = options.onComponentSelected || function () {};
    const onOpenDatasheet = options.onOpenDatasheet || function () {};

    const DEFAULT_CAM_POS = [0, 15.8, 12.2];
    const DEFAULT_TARGET = [0, 0, 0];

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1220);

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 120);
    camera.position.set(DEFAULT_CAM_POS[0], DEFAULT_CAM_POS[1], DEFAULT_CAM_POS[2]);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch (_) {
      try {
        renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
      } catch (err) {
        container.innerHTML = '<div style="padding:1.2rem;text-align:center;color:#FCA5A5;font-weight:700;">تعذر تشغيل العرض ثلاثي الأبعاد (WebGL غير متاح)</div>';
        return {
          setMode() {}, setDefects() {}, focusView() {}, resetView() {}, flipSide() {},
          focusComponentById() {}, setXRay() {}, getComponentsInventory() { return []; },
          setOverlay() {}, buildComponentsFromPhoto() { return Promise.resolve({ addedCount: 0 }); },
          clearDynamicComponents() {}, setCustomComponents() {}, clearHighlights() {},
          setBoardModelLabel() {}, getBoardLayoutKind() { return 'empty'; },
          resize() {}, closeTooltip() {}
        };
      }
    }
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.userSelect = 'none';
    renderer.domElement.style.webkitUserSelect = 'none';
    renderer.domElement.style.webkitTouchCallout = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Grounded, predictable OrbitControls (no competing quaternion spin!)
    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.enableDamping = true;
    controls.dampingFactor = 0.14;
    controls.rotateSpeed = 0.65;
    controls.panSpeed = 0.75;
    controls.zoomSpeed = 0.85;
    controls.screenSpacePanning = true;
    controls.minDistance = 4.0;
    controls.maxDistance = 36.0;
    controls.minPolarAngle = 0.08;
    controls.maxPolarAngle = Math.PI - 0.08;
    controls.target.set(DEFAULT_TARGET[0], DEFAULT_TARGET[1], DEFAULT_TARGET[2]);
    controls.update();

    // Lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.78);
    scene.add(ambient);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.92);
    dirLight1.position.set(6, 16, 8);
    dirLight1.castShadow = true;
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x93c5fd, 0.48);
    dirLight2.position.set(-10, -12, -8);
    scene.add(dirLight2);

    const rimLight = new THREE.PointLight(0x34d399, 0.32, 34);
    rimLight.position.set(0, 9, -10);
    scene.add(rimLight);

    const bottomFillLight = new THREE.DirectionalLight(0xe2e8f0, 0.56);
    bottomFillLight.position.set(0, -15, 5);
    scene.add(bottomFillLight);

    const grid = new THREE.GridHelper(36, 36, 0x1e3a5f, 0x132038);
    grid.position.y = -4.2;
    scene.add(grid);

    // Anchored PCB Group (always stays upright at origin; camera orbits around it)
    const pcbGroup = new THREE.Group();
    scene.add(pcbGroup);

    const imbBoardGroup = new THREE.Group();
    const fctBoardGroup = new THREE.Group();
    const dynamicGroup = new THREE.Group();
    pcbGroup.add(imbBoardGroup);
    pcbGroup.add(fctBoardGroup);
    pcbGroup.add(dynamicGroup);

    const BOARD_W = 16.0;
    const BOARD_D = 10.8;
    const BOARD_H = 0.22;

    const FCT_W = 11.38;
    const FCT_D = 11.66;

    let currentBoardLabel = options.boardLabel || 'IMB-142';
    function getBoardLayoutKindForLabel(label) {
      const clean = String(label || '').trim();
      if (/^(IMB|ODC|IOTC)/i.test(clean)) return 'shared_imb';
      if (/^FCT(?:\b|[\s\-_])/i.test(clean)) return 'fct_v28';
      return 'empty_workspace';
    }
    let boardMode = getBoardLayoutKindForLabel(currentBoardLabel);
    let hasMainLayout = boardMode !== 'empty_workspace';

    function makePcbCanvasTexture(isTop) {
      const c = document.createElement('canvas');
      c.width = 1600;
      c.height = 1080;
      const ctx = c.getContext('2d');

      ctx.fillStyle = '#0f6a37';
      ctx.fillRect(0, 0, c.width, c.height);

      ctx.strokeStyle = 'rgba(28, 148, 78, 0.42)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 65; i++) {
        ctx.beginPath();
        const y = 90 + (i * 15) % 920;
        const x1 = 40 + (i * 37) % 600;
        ctx.moveTo(x1, y);
        ctx.lineTo(x1 + 240, y);
        ctx.lineTo(x1 + 290, y + (i % 2 === 0 ? 35 : -35));
        ctx.stroke();
      }

      if (boardMode === 'empty_workspace') {
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 3;
        ctx.strokeRect(24, 24, 1552, 1032);
        // Subtle mounting grid
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1.5;
        for (let gx = 100; gx < 1550; gx += 100) {
          ctx.beginPath(); ctx.moveTo(gx, 40); ctx.lineTo(gx, 1040); ctx.stroke();
        }
        for (let gy = 100; gy < 1040; gy += 100) {
          ctx.beginPath(); ctx.moveTo(40, gy); ctx.lineTo(1560, gy); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.90)';
        ctx.font = 'bold 42px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${currentBoardLabel || 'PCB'} — ${isTop ? 'FRONT WORKSPACE' : 'BACK WORKSPACE'}`, 800, 515);
        ctx.font = 'bold 24px sans-serif';
        ctx.fillStyle = 'rgba(250,204,21,0.88)';
        ctx.fillText('لوحة فارغة جاهزة لإضافة المكونات يدوياً', 800, 570);
        const texEmpty = new THREE.CanvasTexture(c);
        texEmpty.anisotropy = 4;
        return texEmpty;
      }

      // Helper to convert 3D (x, z) to canvas px
      const toPxX = (wx) => ((wx / BOARD_W) + 0.5) * c.width;
      const toPxY = (wz) => ((wz / BOARD_D) + 0.5) * c.height;

      if (isTop) {
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 3;
        ctx.strokeRect(20, 20, 1560, 1040);

        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = 'bold 28px monospace';
        ctx.fillText(currentBoardLabel || 'IMB142V18GB', 1120, 185);
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText('ONAS TECH', 1355, 920);

        ctx.font = 'bold 17px monospace';
        ctx.fillText('AO1 AO2 AO3 AO4 GND AO5 AO6 AO7 AO8', toPxX(-7.25), toPxY(-4.02));
        ctx.fillText('NO1/COM1 ... NO8/COM8', toPxX(-2.95), toPxY(-4.02));
        ctx.fillText('GO   G   E', toPxX(5.90), toPxY(-4.02));
        ctx.fillText('UI01..UI04  GND  UI05..UI08  GND  UI09..UI12  GND', toPxX(-7.20), toPxY(4.12));
        ctx.fillText('A   B  WIFI1 GND WIFI2', toPxX(0.05), toPxY(4.12));
        ctx.fillText('MODE 1 / MODE 2', toPxX(4.15), toPxY(4.12));
        ctx.fillText('ESP32-WROOM (U10)', toPxX(-7.45), toPxY(-0.75));
        ctx.fillText('C49 C53 C33', toPxX(-7.75), toPxY(1.85));
        ctx.fillText('R45', toPxX(-5.65), toPxY(0.45));
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(24, 24, 1552, 1032);

        // Traces running up from the 12 conditioning channels
        ctx.strokeStyle = 'rgba(42, 178, 96, 0.55)';
        ctx.lineWidth = 3;
        for (let ch = 0; ch < 12; ch++) {
          const cx = toPxX(-7.29 + ch * 0.70);
          ctx.beginPath();
          ctx.moveTo(cx, toPxY(4.2));
          ctx.lineTo(cx, toPxY(1.2));
          ctx.lineTo(cx + 65, toPxY(0.3));
          ctx.stroke();
        }

        // Gold test vias
        ctx.fillStyle = '#eab308';
        for (let vx = 140; vx <= 1460; vx += 120) {
          for (let vy = 220; vy <= 560; vy += 130) {
            ctx.beginPath();
            ctx.arc(vx, vy, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 12 Channel Silkscreen Frames at exact X
        ctx.strokeStyle = 'rgba(255,255,255,0.58)';
        ctx.lineWidth = 2;
        for (let ch = 0; ch < 12; ch++) {
          const bx = toPxX(-7.29 + ch * 0.70) - 27;
          ctx.strokeRect(bx, toPxY(1.42), 54, toPxY(3.32) - toPxY(1.42));
        }
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.font = 'bold 16px monospace';
        ctx.fillText('D34  C52  D35  C64  D37  D38  D40  C69  D41  D39  D36  C54', toPxX(-7.50), toPxY(-4.35));
        ctx.fillText('12CH UI / DI / NTC CONDITIONING (R67..R179 / Q1..Q48)', toPxX(-7.45), toPxY(3.45));
        ctx.fillText('C50  C79  C82  C84  C85  C83  C81  C47  C86  C88  C89  C87', toPxX(-7.45), toPxY(4.42));

        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.font = 'bold 22px monospace';
        ctx.fillText(`${currentBoardLabel || 'IMB142V18GB'} • BACK SIDE (B.Cu)`, toPxX(1.6), toPxY(-0.2));
      }

      const tex = new THREE.CanvasTexture(c);
      tex.anisotropy = 4;
      return tex;
    }

    function makeFctCanvasTexture(isTop) {
      const c = document.createElement('canvas');
      c.width = 1200;
      c.height = 1230;
      const ctx = c.getContext('2d');

      ctx.fillStyle = '#116d3a';
      ctx.fillRect(0, 0, c.width, c.height);

      // Subtle copper traces
      ctx.strokeStyle = 'rgba(34, 168, 92, 0.36)';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 48; i++) {
        ctx.beginPath();
        const y = 120 + (i * 21) % 980;
        const x1 = 50 + (i * 47) % 520;
        ctx.moveTo(x1, y);
        ctx.lineTo(x1 + 260, y);
        ctx.lineTo(x1 + 310, y + (i % 2 === 0 ? 36 : -36));
        ctx.stroke();
      }

      const toPxX = (wx) => ((wx / FCT_W) + 0.5) * c.width;
      const toPxY = (wz) => ((wz / FCT_D) + 0.5) * c.height;

      if (isTop) {
        ctx.strokeStyle = 'rgba(255,255,255,0.68)';
        ctx.lineWidth = 3;
        ctx.strokeRect(24, 24, c.width - 48, c.height - 48);

        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.font = 'bold 34px monospace';
        const fctTitleLine = /^FCT$/i.test(String(currentBoardLabel || '').trim()) ? 'FCT-XXX' : String(currentBoardLabel || 'FCT-XXX').trim();
        ctx.fillText(fctTitleLine, toPxX(-5.35), toPxY(-4.75));
        ctx.fillText('v28ONAS', toPxX(-5.35), toPxY(-4.35));

        ctx.font = 'bold 20px monospace';
        ctx.fillText('U22 ESP32-WROOM-32E', toPxX(-4.15), toPxY(-0.95));
        ctx.fillText('J1 FPC-12P', toPxX(-0.45), toPxY(-0.55));
        ctx.fillText('BT1   L1  U6 TPS54202', toPxX(2.45), toPxY(-4.95));
        ctx.fillText('U25 DS1307   U26 24C32', toPxX(2.85), toPxY(-1.25));
        ctx.fillText('U3 SC05B', toPxX(-5.25), toPxY(2.35));
        ctx.fillText('U12 74HC04', toPxX(-1.45), toPxY(2.65));
        ctx.fillText('U20 MAX3485', toPxX(0.45), toPxY(2.65));
        ctx.fillText('U5 LM324', toPxX(3.35), toPxY(0.95));
        ctx.fillText('U2 PCF8574', toPxX(3.95), toPxY(3.45));
        ctx.fillText('R36      R37      R38      R39      R40', toPxX(-4.20), toPxY(4.78));
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.58)';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(24, 24, c.width - 48, c.height - 48);

        // QR Code marker silkscreen on left
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.fillRect(toPxX(4.25), toPxY(-0.85), 96, 96);
        ctx.fillStyle = '#0f5132';
        for (let r = 0; r < 5; r++) {
          for (let col = 0; col < 5; col++) {
            if ((r + col) % 2 === 0) ctx.fillRect(toPxX(4.25) + 10 + col * 16, toPxY(-0.85) + 10 + r * 16, 12, 12);
          }
        }
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = 'bold 20px monospace';
        ctx.fillText('0019', toPxX(4.35), toPxY(0.35));
        ctx.fillText('3.5" LCD SCREEN AREA (U28)', toPxX(-2.85), toPxY(-0.45));
        ctx.fillText('D16       D15       D10       D9        D8', toPxX(-4.25), toPxY(5.30));
      }

      const tex = new THREE.CanvasTexture(c);
      tex.anisotropy = 4;
      return tex;
    }

    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x165b33, roughness: 0.65, transparent: true, opacity: 1.0 });
    const topMat = new THREE.MeshStandardMaterial({ map: makePcbCanvasTexture(true), roughness: 0.48, metalness: 0.08, transparent: true, opacity: 1.0 });
    const botMat = new THREE.MeshStandardMaterial({ map: makePcbCanvasTexture(false), roughness: 0.55, metalness: 0.06, transparent: true, opacity: 1.0 });

    const imbSubstrateGroup = new THREE.Group();
    pcbGroup.add(imbSubstrateGroup);
    const boardGeo = new THREE.BoxGeometry(BOARD_W, BOARD_H, BOARD_D);
    const boardMesh = new THREE.Mesh(boardGeo, [edgeMat, edgeMat, topMat, botMat, edgeMat, edgeMat]);
    boardMesh.receiveShadow = true;
    imbSubstrateGroup.add(boardMesh);

    // Corner mounting holes (gold rings) for IMB / generic workspace
    [
      [-BOARD_W / 2 + 0.35, -BOARD_D / 2 + 0.35],
      [BOARD_W / 2 - 0.35, -BOARD_D / 2 + 0.35],
      [-BOARD_W / 2 + 0.35, BOARD_D / 2 - 0.35],
      [BOARD_W / 2 - 0.35, BOARD_D / 2 - 0.35]
    ].forEach(([hx, hz]) => {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, BOARD_H + 0.02, 20),
        new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.8, roughness: 0.25 })
      );
      ring.position.set(hx, 0, hz);
      imbSubstrateGroup.add(ring);
    });

    // FCT Notched Green PCB Substrate (Y270 exact contour + U-cutout at top)
    const fctTopMat = new THREE.MeshStandardMaterial({ map: makeFctCanvasTexture(true), roughness: 0.48, metalness: 0.08, transparent: true, opacity: 1.0 });
    const fctBotMat = new THREE.MeshStandardMaterial({ map: makeFctCanvasTexture(false), roughness: 0.55, metalness: 0.06, transparent: true, opacity: 1.0 });
    const fctBoardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(FCT_W, BOARD_H, FCT_D),
      [edgeMat, edgeMat, fctTopMat, fctBotMat, edgeMat, edgeMat]
    );
    fctBoardMesh.receiveShadow = true;
    fctBoardGroup.add(fctBoardMesh);

    // Dark cutout mask over the U-notch area in FCT top edge so antenna cutout looks crisp in 3D
    const fctNotchMask = new THREE.Mesh(
      new THREE.BoxGeometry(4.72, BOARD_H + 0.008, 2.12),
      new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.95 })
    );
    fctNotchMask.position.set(-1.42, 0, -FCT_D / 2 + 1.04);
    fctBoardGroup.add(fctNotchMask);

    // FCT Mounting Holes (gold rings)
    [
      [-FCT_W / 2 + 0.45, -FCT_D / 2 + 0.45],
      [FCT_W / 2 - 0.45, -FCT_D / 2 + 0.45],
      [-FCT_W / 2 + 0.45, FCT_D / 2 - 0.55],
      [FCT_W / 2 - 0.45, FCT_D / 2 - 0.55]
    ].forEach(([hx, hz]) => {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, BOARD_H + 0.02, 20),
        new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.8, roughness: 0.25 })
      );
      ring.position.set(hx, 0, hz);
      fctBoardGroup.add(ring);
    });

    // Reference Photo Overlay Planes
    const texLoader = new THREE.TextureLoader();
    const topOverlayMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, visible: false, depthWrite: false });
    const topOverlayPlane = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W - 0.04, BOARD_D - 0.04), topOverlayMat);
    topOverlayPlane.rotation.x = -Math.PI / 2;
    topOverlayPlane.position.y = BOARD_H / 2 + 0.015;
    pcbGroup.add(topOverlayPlane);

    const bottomOverlayMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, visible: false, depthWrite: false });
    const bottomOverlayPlane = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W - 0.04, BOARD_D - 0.04), bottomOverlayMat);
    bottomOverlayPlane.rotation.x = Math.PI / 2;
    bottomOverlayPlane.position.y = -BOARD_H / 2 - 0.015;
    pcbGroup.add(bottomOverlayPlane);

    const overlayTexCache = {
      imbTop: null, imbBot: null,
      fctTop: null, fctBot: null
    };
    try {
      texLoader.load(topImgUrl, (tex) => {
        overlayTexCache.imbTop = tex;
        if (boardMode !== 'fct_v28') { topOverlayMat.map = tex; topOverlayMat.needsUpdate = true; }
      });
      texLoader.load(bottomImgUrl, (tex) => {
        overlayTexCache.imbBot = tex;
        if (boardMode !== 'fct_v28') { bottomOverlayMat.map = tex; bottomOverlayMat.needsUpdate = true; }
      });
      texLoader.load(options.fctTopImgUrl || '/onas-qc/assets/fct_top.jpg', (tex) => {
        overlayTexCache.fctTop = tex;
        if (boardMode === 'fct_v28') { topOverlayMat.map = tex; topOverlayMat.needsUpdate = true; }
      });
      texLoader.load(options.fctBotImgUrl || '/onas-qc/assets/fct_bottom.jpg', (tex) => {
        overlayTexCache.fctBot = tex;
        if (boardMode === 'fct_v28') { bottomOverlayMat.map = tex; bottomOverlayMat.needsUpdate = true; }
      });
    } catch (_) {}

    // Component Registry & Highlight State
    const interactiveComponents = [];
    const meshToComponent = new Map();
    const signalChainLines = new Map();
    let selectedComp = null;
    let hoveredComp = null;
    let activeSectionHighlight = null; // 'ao' | 'relays' | 'esp' | 'ui' | 'power' | 'bottom' | null
    let pulseClock = 0;
    let xRayEnabled = false;

    function registerComponent(meta, groupMesh, targetParent) {
      const baseMaterials = new Map();
      const compObj = {
        id: meta.id,
        name: meta.name,
        code: meta.code || meta.id,
        ref: meta.ref || meta.code || meta.id,
        value: meta.value || '',
        footprint: meta.footprint || '',
        mpn: meta.mpn || '',
        pin1Info: meta.pin1Info || '',
        partType: meta.partType || '',
        section: meta.section || '',
        sectionKey: meta.sectionKey || 'center',
        category: meta.category || 'smd_passive',
        side: meta.side || 'top',
        boardFamily: meta.boardFamily || 'imb',
        chainId: meta.chainId || null,
        channelNum: meta.channelNum || null,
        uiGroup: meta.uiGroup || null,
        aoGroup: meta.aoGroup || null,
        roleSummary: meta.roleSummary || '',
        subParts: Array.isArray(meta.subParts) ? meta.subParts : [],
        isDynamic: !!meta.isDynamic,
        isDefectMarker: !!meta.isDefectMarker,
        group: groupMesh,
        baseMaterials,
        anchorY: meta.anchorY != null ? meta.anchorY : (meta.side === 'bottom' ? -0.55 : 0.65),
        pulseTimer: meta.pulseOnCreate ? 1.0 : 0
      };

      groupMesh.traverse((child) => {
        if (child.isMesh && child.material && !child.userData.isHitBox) {
          child.material = child.material.clone();
          baseMaterials.set(child, {
            color: child.material.color.clone(),
            emissive: child.material.emissive ? child.material.emissive.clone() : new THREE.Color(0x000000),
            emissiveIntensity: child.material.emissiveIntensity || 0
          });
          meshToComponent.set(child, compObj);
        }
      });

      // Add padded invisible hit-box for small SMD / terminal / thin connector meshes so mobile taps always hit
      try {
        groupMesh.updateMatrixWorld(true);
        const bbox = new THREE.Box3().setFromObject(groupMesh);
        if (!bbox.isEmpty()) {
          const bSize = new THREE.Vector3();
          const bCenter = new THREE.Vector3();
          bbox.getSize(bSize);
          bbox.getCenter(bCenter);
          if (bSize.x < 0.60 || bSize.y < 0.36 || bSize.z < 0.60) {
            const hitGeo = new THREE.BoxGeometry(
              Math.max(bSize.x + 0.14, 0.56),
              Math.max(bSize.y + 0.16, 0.36),
              Math.max(bSize.z + 0.14, 0.56)
            );
            const hitMat = new THREE.MeshBasicMaterial({
              transparent: true,
              opacity: 0,
              depthWrite: false,
              colorWrite: false
            });
            const hitMesh = new THREE.Mesh(hitGeo, hitMat);
            hitMesh.userData.isHitBox = true;
            groupMesh.worldToLocal(bCenter);
            hitMesh.position.copy(bCenter);
            groupMesh.add(hitMesh);
            meshToComponent.set(hitMesh, compObj);
          }
        }
      } catch (_) {}

      interactiveComponents.push(compObj);
      (targetParent || imbBoardGroup).add(groupMesh);
      return compObj;
    }

    function makeTextSprite(text, bgColor, textColor, w = 256, h = 96, fontSize = 44) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = bgColor || '#1e293b';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = textColor || '#f8fafc';
      ctx.font = `bold ${fontSize}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2);
      return new THREE.CanvasTexture(c);
    }

    function createTerminalBlock(x, z, colorHex, label, width = 0.42, depth = 0.68, height = 0.56) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, depth),
        new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4, metalness: 0.05 })
      );
      body.position.y = height / 2;
      body.castShadow = true;
      g.add(body);

      const screw = new THREE.Mesh(
        new THREE.CylinderGeometry(0.10, 0.10, 0.05, 14),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 })
      );
      screw.position.set(0, height + 0.015, 0.08);
      g.add(screw);

      const cavity = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.65, height * 0.38, 0.11),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 })
      );
      cavity.position.set(0, height * 0.48, -depth / 2 + 0.04);
      g.add(cavity);
      return g;
    }

    function createIcChip(x, z, w, d, labelText, angleDeg = 0) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      if (angleDeg) g.rotation.y = (angleDeg * Math.PI) / 180;
      const chipBody = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.14, d),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.35, metalness: 0.15 })
      );
      chipBody.position.y = 0.08;
      chipBody.castShadow = true;
      g.add(chipBody);

      const topTex = makeTextSprite(labelText, '#18181b', '#e2e8f0', 256, 128, 36);
      const topLabel = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.88, d * 0.76),
        new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.4 })
      );
      topLabel.rotation.x = -Math.PI / 2;
      topLabel.position.y = 0.155;
      g.add(topLabel);

      const pin1Dot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.02, 12),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0x854d0e, emissiveIntensity: 0.3 })
      );
      pin1Dot.position.set(-w * 0.36, 0.156, -d * 0.32);
      g.add(pin1Dot);

      const pinMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
      const pinCount = Math.max(4, Math.round(w * 6));
      for (let i = 0; i < pinCount; i++) {
        const px = -w * 0.42 + (i * (w * 0.84)) / Math.max(1, pinCount - 1);
        const pinTop = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 0.10), pinMat);
        pinTop.position.set(px, 0.022, -d / 2 - 0.04);
        g.add(pinTop);
        const pinBot = pinTop.clone();
        pinBot.position.z = d / 2 + 0.04;
        g.add(pinBot);
      }
      return g;
    }

    function createBoxCap(x, z, colorHex, w = 0.98, h = 0.54, d = 0.48) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35 })
      );
      box.position.y = h / 2;
      box.castShadow = true;
      g.add(box);
      return g;
    }

    function createBlueDiscCap(x, z) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.23, 0.23, 0.14, 18),
        new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.32 })
      );
      disc.rotation.x = Math.PI / 2;
      disc.position.y = 0.26;
      g.add(disc);
      return g;
    }

    function createElectrolyticCap(x, z) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.38, 0.92, 24),
        new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.42, metalness: 0.1 })
      );
      sleeve.position.y = 0.46;
      sleeve.castShadow = true;
      g.add(sleeve);

      const topAl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.35, 0.03, 24),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 })
      );
      topAl.position.y = 0.925;
      g.add(topAl);
      return g;
    }

    function createInductor470(x, z) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.86, 0.42, 0.86),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.25 })
      );
      body.position.y = 0.21;
      body.castShadow = true;
      g.add(body);
      const lblTex = makeTextSprite('470', '#64748b', '#0f172a', 128, 128, 56);
      const lbl = new THREE.Mesh(
        new THREE.PlaneGeometry(0.74, 0.74),
        new THREE.MeshStandardMaterial({ map: lblTex, roughness: 0.45 })
      );
      lbl.rotation.x = -Math.PI / 2;
      lbl.position.y = 0.425;
      g.add(lbl);
      return g;
    }

    function createPowerRegulator(x, z) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const tab = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.08, 0.88),
        new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.85, roughness: 0.25 })
      );
      tab.position.set(0.16, 0.04, 0);
      g.add(tab);
      const pkg = new THREE.Mesh(
        new THREE.BoxGeometry(0.74, 0.22, 0.66),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35 })
      );
      pkg.position.set(-0.08, 0.14, 0);
      pkg.castShadow = true;
      g.add(pkg);
      return g;
    }

    function createSot223Regulator(x, z, angleDeg = 0) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      if (angleDeg) g.rotation.y = (angleDeg * Math.PI) / 180;
      const tab = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.06, 0.38),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
      );
      tab.position.set(-0.22, 0.035, 0);
      g.add(tab);
      const pkg = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.14, 0.52),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.35 })
      );
      pkg.position.set(0.02, 0.08, 0);
      pkg.castShadow = true;
      g.add(pkg);
      const pinMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
      [-0.16, 0, 0.16].forEach((pz) => {
        const pin = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.04, 0.065), pinMat);
        pin.position.set(0.25, 0.025, pz);
        g.add(pin);
      });
      return g;
    }

    function createMelfDiode(x, z) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const endMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.22, 12),
        new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.22, metalness: 0.1 })
      );
      glass.rotation.x = Math.PI / 2;
      glass.position.y = 0.07;
      g.add(glass);
      [-0.12, 0.12].forEach((dz) => {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.06), endMat);
        cap.position.set(0, 0.045, dz);
        g.add(cap);
      });
      return g;
    }

    function createPtcX010Fuse(x, z) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const padMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.22 });
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, 0.11, 0.36),
        new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.45 })
      );
      body.position.y = 0.06;
      body.castShadow = true;
      g.add(body);
      [-0.20, 0.20].forEach((dz) => {
        const end = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.08), padMat);
        end.position.set(0, 0.05, dz);
        g.add(end);
      });
      const lblTex = makeTextSprite('X010', '#d6d3d1', '#854d0e', 128, 128, 42);
      const lbl = new THREE.Mesh(
        new THREE.PlaneGeometry(0.22, 0.30),
        new THREE.MeshStandardMaterial({ map: lblTex, roughness: 0.45 })
      );
      lbl.rotation.x = -Math.PI / 2;
      lbl.position.y = 0.118;
      g.add(lbl);
      return g;
    }

    function createSmdTvsDiode(x, z, w = 0.42, d = 0.20) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.13, d),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.3 })
      );
      body.position.y = 0.07;
      body.castShadow = true;
      g.add(body);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.135, d + 0.01),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.3 })
      );
      band.position.set(-w * 0.28, 0.07, 0);
      g.add(band);
      [-w * 0.56, w * 0.56].forEach((px) => {
        const lead = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.05, d * 0.72),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
        );
        lead.position.set(px, 0.03, 0);
        g.add(lead);
      });
      return g;
    }

    function createSmdPart(x, z, w, h, d, colorHex, withEndCaps = true, yBase = null) {
      const g = new THREE.Group();
      const base = yBase != null ? yBase : BOARD_H / 2;
      g.position.set(x, base, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.1 })
      );
      body.position.y = h / 2 + 0.004;
      body.castShadow = h > 0.09;
      g.add(body);
      if (withEndCaps) {
        const capMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
        const longX = w >= d;
        if (longX) {
          const capL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h + 0.006, d + 0.004), capMat);
          capL.position.set(-w * 0.42, h / 2 + 0.004, 0);
          g.add(capL);
          const capR = capL.clone();
          capR.position.x = w * 0.42;
          g.add(capR);
        } else {
          const capT = new THREE.Mesh(new THREE.BoxGeometry(w + 0.004, h + 0.006, d * 0.22), capMat);
          capT.position.set(0, h / 2 + 0.004, -d * 0.42);
          g.add(capT);
          const capB = capT.clone();
          capB.position.z = d * 0.42;
          g.add(capB);
        }
      }
      return g;
    }

    function createSot23TransistorFront(x, z) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.08, 0.14),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35 })
      );
      body.position.y = 0.045;
      g.add(body);
      const leadMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
      [-0.065, 0.065].forEach((lx) => {
        const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.03, 0.06), leadMat);
        l1.position.set(lx, 0.02, 0.09);
        g.add(l1);
      });
      const l3 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.06), leadMat);
      l3.position.set(0, 0.02, -0.09);
      g.add(l3);
      return g;
    }

    function createSot23TransistorBack(x, z) {
      const g = new THREE.Group();
      g.position.set(x, -BOARD_H / 2, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.21, 0.075, 0.13),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35 })
      );
      body.position.y = -0.04;
      g.add(body);
      const leadMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
      [-0.06, 0.06].forEach((lx) => {
        const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.055), leadMat);
        l1.position.set(lx, -0.018, 0.082);
        g.add(l1);
      });
      const l3 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.03, 0.055), leadMat);
      l3.position.set(0, -0.018, -0.082);
      g.add(l3);
      return g;
    }

    function createBackSmdComponent(x, z, w, h, d, colorHex, labelStr) {
      const g = new THREE.Group();
      g.position.set(x, -BOARD_H / 2, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.38 })
      );
      body.position.y = -h / 2 - 0.004;
      g.add(body);
      const capMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.22 });
      const longX = w >= d;
      if (longX) {
        const c1 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h + 0.005, d + 0.004), capMat);
        c1.position.set(-w * 0.42, -h / 2 - 0.004, 0);
        g.add(c1);
        const c2 = c1.clone();
        c2.position.x = w * 0.42;
        g.add(c2);
      } else {
        const c1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.004, h + 0.005, d * 0.22), capMat);
        c1.position.set(0, -h / 2 - 0.004, -d * 0.42);
        g.add(c1);
        const c2 = c1.clone();
        c2.position.z = d * 0.42;
        g.add(c2);
      }
      if (labelStr) {
        const lblTex = makeTextSprite(labelStr, '#18181b', '#f8fafc', 96, 48, 28);
        const lbl = new THREE.Mesh(
          new THREE.PlaneGeometry(w * 0.65, d * 0.72),
          new THREE.MeshBasicMaterial({ map: lblTex })
        );
        lbl.rotation.x = Math.PI / 2;
        lbl.position.y = -h - 0.008;
        g.add(lbl);
      }
      return g;
    }

    function createThroughHoleSolderPin(x, z) {
      const g = new THREE.Group();
      g.position.set(x, -BOARD_H / 2, z);
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.10, 0.10, 0.015, 14),
        new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.85, roughness: 0.25 })
      );
      pad.position.y = -0.008;
      g.add(pad);
      const dome = new THREE.Mesh(
        new THREE.ConeGeometry(0.08, 0.13, 14),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.18 })
      );
      dome.rotation.x = Math.PI;
      dome.position.y = -0.07;
      g.add(dome);
      return g;
    }

    function createBackProtectionDiode(x, z) {
      const g = new THREE.Group();
      g.position.set(x, -BOARD_H / 2, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.11, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.3 })
      );
      body.position.y = -0.058;
      g.add(body);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.115, 0.17),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.28 })
      );
      band.position.set(-0.09, -0.058, 0);
      g.add(band);
      [-0.18, 0.18].forEach((px) => {
        const lead = new THREE.Mesh(
          new THREE.BoxGeometry(0.07, 0.04, 0.11),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
        );
        lead.position.set(px, -0.025, 0);
        g.add(lead);
      });
      return g;
    }

    // =========================================================================
    // SHARED IMB / ODC / IOTC 3D MODEL (Aligned to Exact KiCad ODC_4L Pads)
    // =========================================================================
    // A. Top-Left: Analog Output Terminals (U22 pins 1..9) + Op-Amps U13 / U14
    const aoPinStep = 0.446;
    const u22StartX = -7.08;
    [
      { id: 'AO1', label: 'روزيتا 1 (AO1)', idx: 0, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'AO2', label: 'روزيتا 2 (AO2)', idx: 1, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'AO3', label: 'روزيتا 3 (AO3)', idx: 2, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'AO4', label: 'روزيتا 4 (AO4)', idx: 3, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'GND_AO', label: 'GND (أرضي) - Analog Output', idx: 4, color: 0x1e293b, cat: 'gnd_terminal' },
      { id: 'AO5', label: 'روزيتا 5 (AO5)', idx: 5, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'AO6', label: 'روزيتا 6 (AO6)', idx: 6, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'AO7', label: 'روزيتا 7 (AO7)', idx: 7, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'AO8', label: 'روزيتا 8 (AO8)', idx: 8, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'GND_AO_2', label: 'GND (أرضي AO2)', idx: 9, color: 0x1e293b, cat: 'gnd_terminal' }
    ].forEach((item) => {
      registerComponent({
        id: item.id, name: item.label, code: item.id, ref: `U22-${item.id}`,
        value: 'Spring Terminal 5mm', footprint: 'FS1.5-26-500-03', mpn: 'FS1.5-26-500-03',
        pin1Info: 'Top-Left Front Edge (U22)',
        aoGroup: item.cat === 'ao_terminal' ? (item.idx < 4 ? 1 : 2) : null,
        section: 'Analog Output (Top-Left)', sectionKey: 'ao', category: item.cat, side: 'top', anchorY: 0.78
      }, createTerminalBlock(u22StartX + item.idx * aoPinStep, -4.683, item.color, item.id, 0.42, 0.68, 0.56));
    });

    registerComponent({
      id: 'LM_OUT_1', name: 'LM Output 1 (U13 • قنوات AO1 - AO4)', code: 'LM-OUT-1', ref: 'U13',
      value: 'LM324N Quad Op-Amp', footprint: 'SOIC-14', mpn: 'LM324NSRG4',
      pin1Info: 'Pin 1 marked Top-Left gold dot', aoGroup: 1,
      roleSummary: 'مضخم الخرج U13 (LM324N): مسؤول عن مخارج Analog Output (AO1 - AO4).',
      section: 'Analog Output (Top-Left)', sectionKey: 'ao', category: 'lm_output', side: 'top', anchorY: 0.45
    }, createIcChip(-6.583, -2.968, 0.80, 0.56, 'U13 LM324'));

    registerComponent({
      id: 'LM_OUT_2', name: 'LM Output 2 (U14 • قنوات AO5 - AO8)', code: 'LM-OUT-2', ref: 'U14',
      value: 'LM324N Quad Op-Amp', footprint: 'SOIC-14', mpn: 'LM324NSRG4',
      pin1Info: 'Pin 1 marked Top-Left gold dot', aoGroup: 2,
      roleSummary: 'مضخم الخرج U14 (LM324N): مسؤول عن مخارج Analog Output (AO5 - AO8).',
      section: 'Analog Output (Top-Left)', sectionKey: 'ao', category: 'lm_output', side: 'top', anchorY: 0.45
    }, createIcChip(-4.459, -2.975, 0.80, 0.56, 'U14 LM324'));

    // Exact AO SMD Capacitors & Resistors (C17..C30, R23..R114)
    (function buildAoSmdArray() {
      const g = new THREE.Group();
      const aoCaps = [
        [-7.251, -2.749, 0.25, 0.086], [-7.266, -2.984, 0.25, 0.086], [-7.271, -3.159, 0.25, 0.086],
        [-5.950, -3.086, 0.25, 0.086], [-5.951, -2.856, 0.25, 0.086],
        [-5.121, -2.740, 0.25, 0.086], [-5.172, -2.972, 0.25, 0.086], [-5.133, -3.192, 0.25, 0.086],
        [-3.818, -2.859, 0.25, 0.086], [-3.811, -3.097, 0.25, 0.086]
      ];
      aoCaps.forEach(([cx, cz, cw, cd]) => g.add(createSmdPart(cx, cz, cw, 0.075, cd, 0xb48a4e)));
      const aoRes = [
        [-7.290, -3.558], [-6.951, -3.558], [-7.279, -3.324], [-7.267, -2.573], [-7.220, -2.366], [-6.879, -2.366],
        [-6.381, -2.378], [-6.042, -2.378], [-5.935, -2.694], [-5.940, -3.249], [-6.055, -3.568], [-5.718, -3.568],
        [-5.200, -3.567], [-4.859, -3.567], [-5.151, -3.352], [-5.140, -2.576], [-5.187, -2.380], [-4.848, -2.380],
        [-4.269, -2.378], [-3.912, -2.380], [-3.803, -2.700], [-3.932, -3.569], [-3.659, -3.268], [-3.590, -3.570]
      ];
      aoRes.forEach(([rx, rz]) => g.add(createSmdPart(rx, rz, 0.26, 0.065, 0.12, 0x1e293b)));
      registerComponent({
        id: 'AO_SMD_ARRAY', name: 'مقاومات ومكثفات مخرج الأنالوج (R92..R114 / C17..C30)', code: 'AO-RC-NET', ref: 'R92..R114 / C17..C30',
        value: 'Op-Amp Gain & 100nF Filter Array', footprint: '0603 / 0805',
        partType: 'Op-Amp Gain Resistors & Filter Caps', section: 'Analog Output (Top-Left)', sectionKey: 'ao', category: 'smd_passive', side: 'top',
        roleSummary: 'شبكة مقاومات الكسب ومكثفات الترشيح المحيطة بمضخمي U13 و U14 لإخراج إشارة Analog Output 0–10V مستقرة.',
        anchorY: 0.35
      }, g);
    })();

    // B. Top-Middle: Relay Outputs K1..K8 + Terminals + Flyback Diodes + Driver Transistors + Shift Register U7
    const relayData = [
      { idx: 1, kx: -2.844, dx: -2.686, ux: -2.869, dRef: 'D14', uRef: 'U15' },
      { idx: 2, kx: -1.877, dx: -1.725, ux: -2.213, dRef: 'D7',  uRef: 'U16' },
      { idx: 3, kx: -0.910, dx: -0.752, ux: -1.238, dRef: 'D8',  uRef: 'U4'  },
      { idx: 4, kx:  0.058, dx:  0.191, ux: -0.652, dRef: 'D10', uRef: 'U18' },
      { idx: 5, kx:  1.025, dx:  1.164, ux:  0.972, dRef: 'D11', uRef: 'U20' },
      { idx: 6, kx:  1.992, dx:  2.136, ux:  1.641, dRef: 'D12', uRef: 'U19' },
      { idx: 7, kx:  2.960, dx:  3.098, ux:  2.604, dRef: 'D1',  uRef: 'U5'  },
      { idx: 8, kx:  3.927, dx:  3.997, ux:  3.584, dRef: 'D2',  uRef: 'U9'  }
    ];

    relayData.forEach((r) => {
      const i = r.idx - 1;
      const tStart = u22StartX + (10 + i * 2) * aoPinStep;
      const termGroup = new THREE.Group();
      termGroup.add(createTerminalBlock(tStart, -4.683, 0xdc4a2d, `NO${r.idx}`, 0.40, 0.68, 0.56));
      termGroup.add(createTerminalBlock(tStart + aoPinStep, -4.683, 0xdc4a2d, `COM${r.idx}`, 0.40, 0.68, 0.56));
      registerComponent({
        id: `RELAY_TERM_${r.idx}`, name: `روزيتا ريليه ${r.idx} (NO${r.idx}/COM${r.idx})`, code: `NO${r.idx}/COM${r.idx}`,
        ref: `U22-RLY${r.idx}`, value: '2-Pin 5mm Relay Terminal', footprint: 'FS1.5-26-500-03', mpn: 'FS1.5-26-500-03',
        pin1Info: `NO${r.idx} Left / COM${r.idx} Right`,
        section: 'Relay Outputs (Top-Middle)', sectionKey: 'relays', category: 'relay_section', side: 'top', anchorY: 0.78
      }, termGroup);

      const relayGroup = new THREE.Group();
      relayGroup.position.set(r.kx, BOARD_H / 2, -2.799);
      const rBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 0.78, 1.50),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.38, metalness: 0.1 })
      );
      rBody.position.y = 0.39; rBody.castShadow = true; relayGroup.add(rBody);
      const rCap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 12), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 }));
      rCap.position.set(0, 0.79, -0.45); relayGroup.add(rCap);
      const rFace = new THREE.Mesh(
        new THREE.PlaneGeometry(0.72, 0.50),
        new THREE.MeshStandardMaterial({ map: makeTextSprite(`K${r.idx}`, '#18181b', '#94a3b8', 128, 64, 42), roughness: 0.45 })
      );
      rFace.rotation.x = -Math.PI / 2; rFace.position.set(0, 0.79, 0.15); relayGroup.add(rFace);
      registerComponent({
        id: `RELAY_${r.idx}`, name: `ريليه رقم ${r.idx} (Relay K${r.idx})`, code: `K${r.idx}`, ref: `K${r.idx}`,
        value: '932-5VDC-SL-A 10A SPDT Relay', footprint: '932 0.2W Relay', mpn: '932-5VDC-SL-AG',
        pin1Info: 'Coil Pins facing bottom drivers',
        section: 'Relay Outputs (Top-Middle)', sectionKey: 'relays', category: 'relay_section', side: 'top', anchorY: 0.98
      }, relayGroup);

      registerComponent({
        id: `DIODE_RLY_${r.idx}`, name: `دايود حماية ريليه ${r.idx} (${r.dRef})`, code: r.dRef, ref: r.dRef,
        value: 'M7 / 1N4007 Flyback Diode', footprint: 'DO-214AC (SMA)', mpn: '1N4007-M7',
        pin1Info: 'Cathode Band marked silver',
        section: 'Relay Outputs (Top-Middle)', sectionKey: 'relays', category: 'relay_section', side: 'top', anchorY: 0.4
      }, createSmdTvsDiode(r.dx, -1.665, 0.52, 0.14));

      registerComponent({
        id: `TRANS_RLY_${r.idx}`, name: `ترانزستور قيادة ريليه ${r.idx} (${r.uRef} • MMBT2222A)`, code: r.uRef, ref: r.uRef,
        value: 'MMBT2222A NPN Transistor', footprint: 'SOT-23-3', mpn: 'MMBT2222A',
        section: 'Relay Outputs (Top-Middle)', sectionKey: 'relays', category: 'relay_section', side: 'top', anchorY: 0.35
      }, createSot23TransistorFront(r.ux, -1.268));
    });

    registerComponent({
      id: 'RELAY_DRIVER_1', name: 'آي سي شيفت ريجستر الريليهات U7 (74HC164)', code: 'U7/74HC164', ref: 'U7',
      value: '74HC164 8-Bit Shift Register', footprint: 'SOIC-14', mpn: '74HC164',
      pin1Info: 'Pin 1 marked Top-Left',
      section: 'Relay Outputs (Top-Middle)', sectionKey: 'relays', category: 'relay_section', side: 'top', anchorY: 0.45
    }, createIcChip(0.260, -0.196, 0.82, 0.54, 'U7 74HC164', 90));

    registerComponent({
      id: 'RELAY_LDO_U29', name: 'منظم الجهد الأوسط U29 (AMS1117-3.3)', code: 'U29-1117', ref: 'U29',
      value: 'AMS1117-3.3 Linear LDO', footprint: 'SOT-223', mpn: 'AMS1117-3.3',
      section: 'Relay Outputs (Top-Middle)', sectionKey: 'relays', category: 'reg_sot223', side: 'top', anchorY: 0.45
    }, createSot223Regulator(0.198, -1.027, -90));

    // Exact Relay Driver Caps & Resistors (C34..C41, C77, C94, C16, C15, C71, R27..R99)
    (function buildRelayPassives() {
      const g = new THREE.Group();
      [
        [-2.661, -1.003], [-2.303, -0.926], [-1.336, -0.873], [-0.739, -0.840],
        [-0.208, -1.291], [0.614, -0.848], [0.887, -0.828], [1.558, -0.879],
        [2.522, -0.854], [3.329, -0.882]
      ].forEach(([cx, cz]) => g.add(createSmdPart(cx, cz, 0.095, 0.075, 0.24, 0xb48a4e)));
      [[-0.313, -0.479], [-0.246, 0.146], [-0.247, 0.285]].forEach(([cx, cz]) => g.add(createSmdPart(cx, cz, 0.24, 0.075, 0.09, 0xb48a4e)));
      [
        [-2.489, -0.986], [-2.124, -0.906], [-1.166, -0.856], [-0.571, -0.824],
        [-0.247, -0.721], [1.073, -0.816], [1.733, -0.863], [2.717, -0.836], [3.524, -0.863]
      ].forEach(([rx, rz]) => g.add(createSmdPart(rx, rz, 0.11, 0.065, 0.28, 0x1e293b)));
      registerComponent({
        id: 'RELAY_SMD_NET', name: 'مكثفات ومقاومات دائرة الريليه (C34..C41 / R88..R99)', code: 'RLY-SMD', ref: 'C34..C41 / R88..R99',
        value: 'Relay Drive Base Resistors & Bypass Caps', footprint: '0603 / 0805',
        section: 'Relay Outputs (Top-Middle)', sectionKey: 'relays', category: 'smd_passive', side: 'top', anchorY: 0.35
      }, g);
    })();

    // C. Bottom-Left: Universal Inputs U28 (12 Blue + 3 GND) + LM324 U1/U2/U3
    const uiPinStep = 0.446;
    const uiXStart = -6.96;
    let uiCursorX = uiXStart;
    const uiChannelXs = [];
    for (let grp = 0; grp < 3; grp++) {
      const lmRef = grp === 0 ? 'U1' : (grp === 1 ? 'U2' : 'U3');
      for (let ch = 1; ch <= 4; ch++) {
        const uiNum = grp * 4 + ch;
        uiChannelXs.push(uiCursorX);
        const codeStr = `UI${uiNum < 10 ? '0' + uiNum : uiNum}`;
        registerComponent({
          id: codeStr,
          name: `روزيتا إنبوت ${uiNum} (${codeStr})`,
          code: codeStr,
          ref: codeStr,
          value: 'Universal Input Channel (Analog In / Digital In / NTC / Analog Out)',
          footprint: 'FS1.5-22-500-03',
          mpn: 'FS1.5-22-500-03',
          pin1Info: `Linked to ${lmRef} (LM324N • 4 Blue Terminals) & Back CH${uiNum} (DI / NTC)`,
          section: 'Universal Inputs (Bottom-Left)',
          sectionKey: 'ui',
          category: 'ui_terminal',
          side: 'top',
          chainId: `UI_CH_${uiNum}`,
          channelNum: uiNum,
          uiGroup: grp + 1,
          roleSummary: `مدخل Universal قناة ${uiNum} (${codeStr}): وضع Analog Input متصل بـ ${lmRef} (4 أطراف لكل LM)، بينما DI و NTC مرتبطان بدائرة التكييف الخلفية CH${uiNum}.`,
          anchorY: 0.78
        }, createTerminalBlock(uiCursorX, 4.689, 0x2563eb, codeStr, 0.41, 0.68, 0.56));
        uiCursorX += uiPinStep;
      }
      registerComponent({
        id: `GND_UI_${grp + 1}`, name: `GND (أرضي إنبوت مجموعة ${grp + 1})`, code: `GND-${grp + 1}`, ref: `GND_UI${grp + 1}`,
        value: 'Common Ground Terminal', footprint: 'FS1.5-22-500-03', mpn: 'FS1.5-22-500-03',
        uiGroup: grp + 1,
        section: 'Universal Inputs (Bottom-Left)', sectionKey: 'ui', category: 'gnd_terminal', side: 'top', anchorY: 0.78
      }, createTerminalBlock(uiCursorX, 4.689, 0x1e293b, 'GND', 0.41, 0.68, 0.56));
      uiCursorX += uiPinStep;
    }

    [
      { id: 'LM_IN_1', name: 'LM Input 1 (U1 • قنوات UI01 - UI04)', ref: 'U1', x: -6.611, z: 2.218, grp: 1, range: 'UI01 - UI04' },
      { id: 'LM_IN_2', name: 'LM Input 2 (U2 • قنوات UI05 - UI08)', ref: 'U2', x: -4.925, z: 2.242, grp: 2, range: 'UI05 - UI08' },
      { id: 'LM_IN_3', name: 'LM Input 3 (U3 • قنوات UI09 - UI12)', ref: 'U3', x: -2.806, z: 2.120, grp: 3, range: 'UI09 - UI12' }
    ].forEach((ic, idx) => {
      registerComponent({
        id: ic.id, name: ic.name, code: `LM-IN-${idx + 1}`, ref: ic.ref,
        value: 'LM324N Quad Op-Amp (4x Analog In)', footprint: 'SOIC-14', mpn: 'LM324NSRG4',
        pin1Info: `Pin 1 Top-Left • Controls 4 Blue Terminals: ${ic.range}`,
        uiGroup: ic.grp,
        roleSummary: `آي سي مضخم الدخل ${ic.ref} (LM324N) في وضع Analog Input: مسؤول مباشرة عن 4 روزيتات زرقاء أسفله (${ic.range}).`,
        section: 'Universal Inputs / Analog Input', sectionKey: 'ui', category: 'lm_input', side: 'top', anchorY: 0.45
      }, createIcChip(ic.x, ic.z, 0.80, 0.56, `${ic.ref} LM324`));
    });

    // Exact UI Input Zener Clamps & Bypass Caps (D66..D78, C31, C32)
    (function buildUiFrontPassives() {
      const g = new THREE.Group();
      [
        [-6.017, 2.006, 0.06, 0.22], [-6.017, 2.457, 0.06, 0.22], [-5.465, 2.024, 0.06, 0.22],
        [-4.253, 2.132, 0.06, 0.22], [-4.333, 2.470, 0.06, 0.22], [-4.458, 2.935, 0.06, 0.22],
        [-2.693, 2.773, 0.22, 0.06], [-2.247, 2.705, 0.06, 0.22], [-2.024, 2.096, 0.22, 0.06], [-1.837, 2.457, 0.06, 0.22]
      ].forEach(([dx, dz, dw, dd]) => g.add(createSmdPart(dx, dz, dw, 0.075, dd, 0x111827)));
      [[-5.416, 2.319], [-3.299, 2.195]].forEach(([cx, cz]) => g.add(createSmdPart(cx, cz, 0.095, 0.075, 0.24, 0xb48a4e)));
      registerComponent({
        id: 'UI_FRONT_RC_NET', name: 'فلاتر ودايودات مداخل الإشارة (C31/C32 • D66..D78)', code: 'UI-FILTER', ref: 'D66..D78 / C31..C32',
        value: 'BZT52C3V6S Zener Clamps + 100nF MLCC', footprint: 'SOD-323 + 0603', mpn: 'BZT52C3V6S',
        partType: 'Input Zener Clamps + Bypass Caps', section: 'Universal Inputs (Bottom-Left)', sectionKey: 'ui', category: 'smd_passive', side: 'top',
        roleSummary: 'مكثفات C31/C32 ودايودات D66..D78 لتثبيت وحماية إشارات الدخل الداخلة لمضخمات U1/U2/U3.',
        anchorY: 0.35
      }, g);
    })();

    // D. Right Side: Power Input J7, Varistor RV1, Fuse F1, X2/Y Caps, Choke L2, Buck U8/U23, Inductors L1/L4, 4 Electrolytic Caps
    const pwrTermGroup = new THREE.Group();
    pwrTermGroup.add(createTerminalBlock(5.97, -4.667, 0x1e293b, 'GO', 0.43, 0.68, 0.58));
    pwrTermGroup.add(createTerminalBlock(6.42, -4.667, 0xdc2626, 'G', 0.43, 0.68, 0.58));
    pwrTermGroup.add(createTerminalBlock(6.87, -4.667, 0xf1f5f9, 'E', 0.43, 0.68, 0.58));
    registerComponent({
      id: 'CONN_PWR_MAIN', name: 'كونكتور الباور الرئيسي J7 (GO / G / E)', code: 'PWR-J7', ref: 'J7',
      value: '24V AC/DC Main Supply + Earth', footprint: 'FS1.5-03-500-03', mpn: 'FS1.5-03-500-03',
      pin1Info: 'GO (Black 0V) / G (Red +24V) / E (White Earth)',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.8
    }, pwrTermGroup);

    registerComponent({
      id: 'CAP_BLUE_1', name: 'فاريستور حماية الجهد الزائد RV1', code: 'RV1', ref: 'RV1',
      value: 'MOV-10D241KTR Surge Varistor', footprint: 'MOV Disc 10mm', mpn: 'MOV-10D241KTR',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.6
    }, createBlueDiscCap(5.563, -3.492));

    registerComponent({
      id: 'FUSE_F1', name: 'فيوز التغذية الرئيسي F1 (2A 1206)', code: 'F1', ref: 'F1',
      value: '2A Main Input Fuse', footprint: '1206 SMD',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'ptc_fuse', side: 'top', anchorY: 0.4
    }, createSmdPart(6.971, -3.519, 0.39, 0.13, 0.16, 0xe7e5e4));

    registerComponent({
      id: 'CAP_YELLOW_1', name: 'مكثف أمان X2 أصفر C27', code: 'C27', ref: 'C27',
      value: '0.1uF 275VAC X2 Film Capacitor', footprint: 'Box 17.5x6mm', mpn: 'MP2104K27C3X6LC',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.7
    }, createBoxCap(7.122, -3.155, 0xfacc15, 1.00, 0.54, 0.44));

    const chokeG = new THREE.Group();
    chokeG.position.set(6.949, BOARD_H / 2, -2.373);
    const chokeCore = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.48, 0.78), new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.45, metalness: 0.35 }));
    chokeCore.position.y = 0.24; chokeCore.castShadow = true; chokeG.add(chokeCore);
    registerComponent({
      id: 'CHOKE_PWR', name: 'ملف خانق EMI لدائرة الدخل L2 (UU9.8-15mH)', code: 'L2-CHOKE', ref: 'L2',
      value: 'UU9.8-15mH Common-Mode Choke', footprint: 'UU9.8 Through-Hole', mpn: 'UU9.8-15mH',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.7
    }, chokeG);

    registerComponent({
      id: 'CAP_YELLOW_2', name: 'مكثف أمان X2 أصفر C91', code: 'C91', ref: 'C91',
      value: '0.1uF 275VAC X2 Film Capacitor', footprint: 'Box 17.5x6mm', mpn: 'MP2104K27C3X6LC',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.7
    }, createBoxCap(7.130, -1.591, 0xfacc15, 1.06, 0.54, 0.44));

    registerComponent({
      id: 'CAP_BLUE_C93', name: 'مكثف أزرق Y-Cap C93', code: 'C93', ref: 'C93',
      value: '10nF 250VAC Y Capacitor', footprint: 'Disc P5mm', mpn: 'CT714BY5V103M250VACB',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.6
    }, createBlueDiscCap(6.819, -1.193));

    registerComponent({
      id: 'CAP_BLUE_C92', name: 'مكثف أزرق Y-Cap C92', code: 'C92', ref: 'C92',
      value: '10nF 250VAC Y Capacitor', footprint: 'Disc P5mm', mpn: 'CT714BY5V103M250VACB',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.6
    }, createBlueDiscCap(7.445, -1.193));

    // Exact 4 Large Radial Electrolytic Capacitors (C25, C26, C76, C48)
    [
      { id: 'CAP_ELEC_1', name: 'مكثف كيميائي كبير C25 (470µF 50V)', ref: 'C25', val: '470µF 50V Electrolytic', x: 4.813, z: -1.320 },
      { id: 'CAP_ELEC_2', name: 'مكثف كيميائي كبير C26 (470µF 50V)', ref: 'C26', val: '470µF 50V Electrolytic', x: 5.759, z: -1.315 },
      { id: 'CAP_ELEC_3', name: 'مكثف كيميائي كبير C76 (470µF 50V)', ref: 'C76', val: '470µF 50V Electrolytic', x: 4.170, z: -0.016 },
      { id: 'CAP_ELEC_4', name: 'مكثف كيميائي كبير C48 (470µF 50V)', ref: 'C48', val: '470µF 50V Electrolytic', x: 4.357, z: 1.283 }
    ].forEach((cItem) => {
      registerComponent({
        id: cItem.id, name: cItem.name, code: cItem.ref, ref: cItem.ref,
        value: cItem.val, footprint: 'Radial D10mm P5mm', pin1Info: 'Negative stripe marked on sleeve',
        section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 1.15
      }, createElectrolyticCap(cItem.x, cItem.z));
    });

    registerComponent({
      id: 'IND_470_4', name: 'ملف 470 رقم L4 (47µH Buck 5V)', code: 'L4-470', ref: 'L4',
      value: '47µH Shielded Inductor (SMMS1040-470M)', footprint: 'SMD 10x10mm', mpn: 'SMMS1040-470M',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.68
    }, createInductor470(5.133, -0.200));

    registerComponent({
      id: 'IND_470_1', name: 'ملف 470 رقم L1 (47µH Buck 12V)', code: 'L1-470', ref: 'L1',
      value: '47µH Shielded Inductor (SMMS1040-470M)', footprint: 'SMD 10x10mm', mpn: 'SMMS1040-470M',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.68
    }, createInductor470(5.417, 1.312));

    registerComponent({
      id: 'REG_U8', name: 'ريجولاتور باور U8 (LM2596S-5.0)', code: 'U8-5V', ref: 'U8',
      value: 'LM2596S-5.0 Buck Regulator 5V', footprint: 'TO-263-5 (D2PAK)', mpn: 'LM2596S-5.0',
      pin1Info: 'Pin 1 (VIN) / Tab = GND',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.55
    }, createPowerRegulator(7.022, -0.347));

    registerComponent({
      id: 'REG_U23', name: 'ريجولاتور باور رئيسي U23 (LM2596S-12.0)', code: 'U23-12V', ref: 'U23',
      value: 'LM2596S-12.0 Buck Regulator 12V', footprint: 'TO-263-5 (D2PAK)', mpn: 'LM2596S-12.0',
      pin1Info: 'Pin 1 (VIN) / Tab = GND',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.55
    }, createPowerRegulator(7.011, 1.126));

    // Power Schottky / M7 Diodes + Small SMD Caps (D3, D16, D4, C80, C75, J11)
    (function buildPowerPassives() {
      const g = new THREE.Group();
      g.add(createSmdTvsDiode(5.659, -2.079, 0.52, 0.14)); // D3
      g.add(createSmdTvsDiode(5.781, -0.505, 0.22, 0.50)); // D16
      g.add(createSmdTvsDiode(6.080,  0.743, 0.22, 0.50)); // D4
      g.add(createSmdPart(3.747,  0.873, 0.25, 0.08, 0.086, 0xb48a4e)); // C80 (0603!)
      g.add(createSmdPart(3.590,  0.159, 0.095, 0.08, 0.24, 0xb48a4e)); // C75
      g.add(createSmdPart(6.059,  0.152, 0.11, 0.07, 0.28, 0x1e293b)); // R125
      g.add(createSmdPart(6.017,  1.284, 0.11, 0.07, 0.28, 0x1e293b)); // R117
      g.add(createSmdPart(6.018,  1.631, 0.11, 0.07, 0.28, 0x1e293b)); // R124
      g.add(createSmdPart(5.798,  0.069, 0.28, 0.07, 0.12, 0x1e293b)); // R132
      registerComponent({
        id: 'PWR_DIODES_SMD', name: 'دايودات الباور ومكثفات التنعيم (D3 / D4 / D16 / C80 / C75)', code: 'PWR-SMD', ref: 'D3/D4/D16/C80',
        value: 'SS34 Schottky + M7 + 0603 MLCC', footprint: 'SMA + 0603', mpn: 'SS34',
        section: 'Power & Passives (Right)', sectionKey: 'power', category: 'diode_smd', side: 'top', anchorY: 0.42
      }, g);
    })();

    const j11G = new THREE.Group();
    j11G.position.set(6.370, BOARD_H / 2, -1.321);
    const j11Box = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.68), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 }));
    j11Box.position.y = 0.21; j11G.add(j11Box);
    registerComponent({
      id: 'CONN_J11_PWR', name: 'كونكتور جهد الجسر J11 (2-Pin)', code: 'J11', ref: 'J11',
      value: '2-Pin 5mm Terminal', footprint: 'MKDS-1,5-2',
      section: 'Power & Passives (Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.65
    }, j11G);

    // E. Center & Comms: 74HC04 (U17, U6), MAX3485 (U21, U24), AMS1117 (U11), RTC DS1307 (U25), AT24C32 (U26), Y1, J6, J20, RS485 Terminals, SW1..SW21, F2..F5, TVS
    const wifiGroup = new THREE.Group();
    [0.05, 0.50, 0.95, 1.40, 1.85, 2.30].forEach((ox, idx) => {
      wifiGroup.add(createTerminalBlock(ox, 4.689, idx % 2 === 0 ? 0x1e293b : 0xf1f5f9, 'COM', 0.41, 0.68, 0.56));
    });
    registerComponent({
      id: 'CONN_RS485_WIFI', name: 'كونكتور الاتصال Raspberry / RS485 / WIFI (A / B / GND)', code: 'RS485/RPi', ref: 'U28-COM',
      value: '6-Pin RS-485, Raspberry & WiFi Comms Terminal', footprint: 'FS1.5-22-500-03', mpn: 'FS1.5-22-500-03',
      section: 'Raspberry & Comms (Bottom-Center)', sectionKey: 'center', category: 'raspberry_comms', side: 'top',
      roleSummary: 'أطراف توصيل الاتصال التسلسلي RS-485 وراسبيري باي (A / B / WIFI / GND) المتصلة بآي سي MAX3485ESA و74HC04D.',
      anchorY: 0.78
    }, wifiGroup);

    const dipGroup = new THREE.Group();
    [3.558, 3.893, 4.229, 4.563, 4.898, 5.233, 5.568, 5.903, 6.238, 6.573, 6.908, 7.243].forEach((sx) => {
      dipGroup.add(createTerminalBlock(sx, 4.699, 0xdc4a2d, 'SW', 0.24, 0.58, 0.36));
    });
    registerComponent({
      id: 'CONN_MODE_DIP', name: 'سويتشات الأوضاع والعنونة (SW1..SW21)', code: 'SW1..SW21', ref: 'SW1..SW21',
      value: '12x Slide Mode Switches (UI / DI / NTC)', footprint: 'WS-SLTV-10x2.5', mpn: 'CL-SA-12C-02',
      section: 'Mode Switches (Bottom-Right)', sectionKey: 'ui', category: 'ui_terminal', side: 'top', anchorY: 0.6
    }, dipGroup);

    registerComponent({
      id: 'IC_74HC04_1', name: 'آي سي بوابة الاتصال 74HC04D (U17)', code: 'U17-74HC04', ref: 'U17',
      value: '74HC04D Hex Inverter', footprint: 'SOIC-14', mpn: '74HC04D',
      section: 'Raspberry & Comms Logic (Center)', sectionKey: 'center', category: 'ic_74hc04', side: 'top', anchorY: 0.45
    }, createIcChip(-0.896, 1.506, 0.82, 0.52, 'U17 74HC04', -90));

    registerComponent({
      id: 'IC_74HC04_2', name: 'آي سي بوابة الاتصال 74HC04D (U6)', code: 'U6-74HC04', ref: 'U6',
      value: '74HC04D Hex Inverter', footprint: 'SOIC-14', mpn: '74HC04D',
      section: 'Raspberry & Comms Logic (Center)', sectionKey: 'center', category: 'ic_74hc04', side: 'top', anchorY: 0.45
    }, createIcChip(1.089, 1.534, 0.82, 0.52, 'U6 74HC04', -90));

    registerComponent({
      id: 'DIODE_D5', name: 'دايود زجاجي MELF (D5)', code: 'MELF-D5', ref: 'D5',
      value: 'PMLL4148L Switching Diode', footprint: 'SOD80C MiniMELF', mpn: 'PMLL4148L',
      section: 'Raspberry & Comms Logic (Center)', sectionKey: 'center', category: 'diode_smd', side: 'top', anchorY: 0.38
    }, createMelfDiode(-1.394, 1.664));

    registerComponent({
      id: 'DIODE_D18', name: 'دايود زجاجي MELF (D18)', code: 'MELF-D18', ref: 'D18',
      value: 'PMLL4148L Switching Diode', footprint: 'SOD80C MiniMELF', mpn: 'PMLL4148L',
      section: 'Raspberry & Comms Logic (Center)', sectionKey: 'center', category: 'diode_smd', side: 'top', anchorY: 0.38
    }, createMelfDiode(0.601, 1.611));

    registerComponent({
      id: 'IC_RS485_1', name: 'آي سي اتصال MAX3485ESA (U21 • A/B)', code: 'U21/MAX3485', ref: 'U21',
      value: 'MAX3485ESA+T RS-485 Transceiver', footprint: 'SOIC-8', mpn: 'MAX3485ESA+T',
      section: 'Raspberry & Comms Logic (Center)', sectionKey: 'center', category: 'ic_rs485', side: 'top', anchorY: 0.45
    }, createIcChip(-0.901, 2.205, 0.52, 0.48, 'U21 3485', -90));

    registerComponent({
      id: 'IC_RS485_2', name: 'آي سي اتصال MAX3485ESA (U24 • Raspberry/WIFI)', code: 'U24/MAX3485', ref: 'U24',
      value: 'MAX3485ESA+T RS-485 Transceiver', footprint: 'SOIC-8', mpn: 'MAX3485ESA+T',
      section: 'Raspberry & Comms Logic (Center)', sectionKey: 'center', category: 'ic_rs485', side: 'top', anchorY: 0.45
    }, createIcChip(1.041, 2.249, 0.52, 0.48, 'U24 3485', -90));

    registerComponent({
      id: 'REG_TP10', name: 'ريجولاتور جهد منخفض U11 (AMS1117-3.3)', code: 'U11-1117', ref: 'U11',
      value: 'AMS1117-3.3 Linear LDO 3.3V', footprint: 'SOT-223', mpn: 'AMS1117-3.3',
      pin1Info: 'Pin 1 GND / Tab VOUT 3.3V',
      section: 'Raspberry & Comms (Center)', sectionKey: 'center', category: 'reg_sot223', side: 'top', anchorY: 0.45
    }, createSot223Regulator(3.012, 2.840, 180));

    registerComponent({
      id: 'IC_DS1307_RTC', name: 'آي سي الساعة الحقيقية RTC U25 (DS1307Z+)', code: 'U25-DS1307', ref: 'U25',
      value: 'DS1307Z+ Real-Time Clock', footprint: 'SOIC-8', mpn: 'DS1307Z+',
      section: 'Comms & Control (Bottom-Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.45
    }, createIcChip(6.240, 2.815, 0.60, 0.40, 'U25 RTC'));

    registerComponent({
      id: 'IC_U26_COMMS', name: 'آي سي الذاكرة EEPROM U26 (AT24C32)', code: 'U26-AT24C32', ref: 'U26',
      value: 'AT24C32 32Kb I2C EEPROM', footprint: 'SOIC-8', mpn: 'AT24C32',
      section: 'Comms & Control (Bottom-Right)', sectionKey: 'power', category: 'passive_power', side: 'top', anchorY: 0.45
    }, createIcChip(6.128, 3.402, 0.52, 0.48, 'U26 24C32', 90));

    const idcG = new THREE.Group();
    idcG.position.set(2.221, BOARD_H / 2, 0.527);
    const idcWall = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.84), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 }));
    idcWall.position.y = 0.28; idcWall.castShadow = true; idcG.add(idcWall);
    registerComponent({
      id: 'CONN_IDC_10PIN', name: 'كونكتور الراسبيري والاتصال J6 (Raspberry / IDC Header)', code: 'J6-RPi/IDC', ref: 'J6',
      value: 'Raspberry / IDC Shrouded Header', footprint: 'IDC 2.54mm',
      section: 'Raspberry & Comms (Center)', sectionKey: 'center', category: 'raspberry_comms', side: 'top',
      roleSummary: 'سوكيت الاتصال الرئيسي مع لوحة Raspberry / الشاشة والبيانات التسلسلية (J6 IDC Header).',
      anchorY: 0.75
    }, idcG);

    const redHdrG = new THREE.Group();
    redHdrG.position.set(2.925, BOARD_H / 2, 0.771);
    const redHdr = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.42), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 }));
    redHdr.position.y = 0.21; redHdrG.add(redHdr);
    registerComponent({
      id: 'CONN_RED_2PIN', name: 'كونكتور اتصال وتغذية J20 (XH 1X02)', code: 'J20-XH', ref: 'J20',
      value: '2-Pin JST XH 2.54 Header', footprint: 'XH 1X02 2.54', mpn: 'BX-XH2.54-2PZZ-R',
      section: 'Raspberry & Comms (Center)', sectionKey: 'center', category: 'raspberry_comms', side: 'top', anchorY: 0.65
    }, redHdrG);

    // Exact Center Capacitors & Resistors around U17/U6/U21/U24/U11/U25/U26
    (function buildCenterPassives() {
      const g = new THREE.Group();
      const caps = [
        [-1.746, 1.591, 0.095, 0.24], [-0.472, 1.933, 0.25, 0.086], [-0.472, 2.074, 0.25, 0.086],
        [-0.480, 2.405, 0.25, 0.086], [-0.480, 2.544, 0.25, 0.086], [0.255, 1.536, 0.095, 0.24],
        [1.506, 1.935, 0.25, 0.086], [1.504, 2.075, 0.25, 0.086], [1.360, 2.396, 0.095, 0.24],
        [1.499, 2.396, 0.095, 0.24], [2.377, 2.756, 0.095, 0.24], [2.521, 2.758, 0.095, 0.24],
        [3.526, 2.554, 0.095, 0.24], [5.768, 3.072, 0.095, 0.24], [6.383, 2.355, 0.25, 0.086],
        [6.383, 2.495, 0.25, 0.086]
      ];
      caps.forEach(([cx, cz, cw, cd]) => g.add(createSmdPart(cx, cz, cw, 0.075, cd, 0xb48a4e)));
      [
        [-0.900, 0.440], [-0.901, 0.632], [0.280, 0.605], [0.282, 0.783], [-0.471, 1.056],
        [1.111, 1.060], [1.586, 1.192], [-2.414, 1.186], [-1.585, 1.608], [0.418, 1.555],
        [-0.903, 2.705], [1.039, 2.701], [-1.080, 2.890], [-0.714, 2.890], [0.862, 2.880],
        [1.216, 2.879], [3.666, 2.918], [3.877, 2.915], [4.081, 2.917], [4.370, 2.962],
        [5.349, 2.820], [5.609, 2.371], [6.118, 2.400], [6.668, 2.515], [6.861, 2.515], [7.038, 2.515]
      ].forEach(([rx, rz]) => g.add(createSmdPart(rx, rz, 0.24, 0.065, 0.11, 0x1e293b)));
      registerComponent({
        id: 'RS485_MLCC_NET', name: 'مكثفات ومقاومات الوسط وRS485 (C8..C74 / R27..R64)', code: 'RS485-SMD', ref: 'C8..C74 / R27..R64',
        value: '100nF/10uF MLCC + 120Ω/4.7kΩ Termination Array', footprint: '0603 / 0805', mpn: 'CL10B104KB8NNNC',
        section: 'RS-485 & Signal Logic (Center)', sectionKey: 'center', category: 'passive_power', side: 'top', anchorY: 0.38
      }, g);
    })();

    // Exact PTC Fuses F2..F5 and TVS Diodes D13, D6, D33, D32
    [
      { id: 'PTC_X010_2', name: 'فيوز حراري X010 (F3)', code: 'F3-X010', ref: 'F3', x: -1.077 },
      { id: 'PTC_X010_1', name: 'فيوز حراري X010 (F2)', code: 'F2-X010', ref: 'F2', x: -0.703 },
      { id: 'PTC_X010_4', name: 'فيوز حراري X010 (F5)', code: 'F5-X010', ref: 'F5', x:  0.884 },
      { id: 'PTC_X010_3', name: 'فيوز حراري X010 (F4)', code: 'F4-X010', ref: 'F4', x:  1.246 }
    ].forEach((ptc) => {
      registerComponent({
        id: ptc.id, name: ptc.name, code: ptc.code, ref: ptc.ref,
        value: '0.1A Resettable PTC Fuse (X010)', footprint: '1812 SMD', mpn: 'SMD1812P010TF',
        section: 'RS-485 Protection (Bottom-Center)', sectionKey: 'center', category: 'ptc_fuse', side: 'top', anchorY: 0.42
      }, createPtcX010Fuse(ptc.x, 3.587));
    });

    [
      { id: 'TVS_D13', name: 'دايود حماية TVS (D13)', code: 'D13-TVS', ref: 'D13', x: -1.563 },
      { id: 'TVS_D6',  name: 'دايود حماية TVS (D6)',  code: 'D6-TVS',  ref: 'D6',  x: -0.221 },
      { id: 'TVS_D33', name: 'دايود حماية TVS (D33)', code: 'D33-TVS', ref: 'D33', x:  0.398 },
      { id: 'TVS_D32', name: 'دايود حماية TVS (D32)', code: 'D32-TVS', ref: 'D32', x:  1.735 }
    ].forEach((tvs) => {
      registerComponent({
        id: tvs.id, name: tvs.name, code: tvs.code, ref: tvs.ref,
        value: 'SMAJ6.5CA Bidirectional TVS Diode', footprint: 'DO-214AC (SMA)', mpn: 'SMAJ6.5CA',
        section: 'RS-485 Protection (Bottom-Center)', sectionKey: 'center', category: 'diode_smd', side: 'top', anchorY: 0.42
      }, createSmdTvsDiode(tvs.x, 3.386, 0.52, 0.14));
    });

    // F. ESP32-WROOM Module (U10) + Exact Nearby Caps, Resistors & LDO U12
    (function buildEsp32Module() {
      const g = new THREE.Group();
      g.position.set(-6.783, BOARD_H / 2, 0.309);
      const carrier = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.08, 1.48), new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.45 }));
      carrier.position.set(0.08, 0.04, 0); carrier.castShadow = true; g.add(carrier);

      const antBase = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.082, 1.48), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 }));
      antBase.position.set(-1.02, 0.04, 0); g.add(antBase);

      const traceMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.85, roughness: 0.25 });
      for (let m = 0; m < 4; m++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.015, 0.88), traceMat);
        seg.position.set(-1.18 + m * 0.11, 0.085, 0);
        g.add(seg);
      }

      const shield = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.22, 1.24), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.28 }));
      shield.position.set(0.20, 0.18, 0); shield.castShadow = true; g.add(shield);

      const espFace = new THREE.Mesh(
        new THREE.PlaneGeometry(1.08, 0.88),
        new THREE.MeshStandardMaterial({ map: makeTextSprite('ESP32-WROOM', '#cbd5e1', '#1e293b', 256, 128, 30), roughness: 0.35, metalness: 0.4 })
      );
      espFace.rotation.x = -Math.PI / 2; espFace.position.set(0.20, 0.295, 0); g.add(espFace);

      const pinMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.2 });
      for (let i = 0; i < 12; i++) {
        const px = -0.58 + i * 0.125;
        const pTop = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.11), pinMat);
        pTop.position.set(px, 0.03, -0.74); g.add(pTop);
        const pBot = pTop.clone(); pBot.position.z = 0.74; g.add(pBot);
      }
      for (let j = 0; j < 9; j++) {
        const pz = -0.54 + j * 0.135;
        const pRight = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.06), pinMat);
        pRight.position.set(0.95, 0.03, pz); g.add(pRight);
      }

      registerComponent({
        id: 'ESP32_U10', name: 'وحدة ESP32-WROOM-32 الرئيسية (U10)', code: 'ESP32-WROOM', ref: 'U10',
        value: 'ESP32-WROOM-32E (Wi-Fi/BLE)', footprint: 'ESP32-WROOM-32D', mpn: 'ESP32-WROOM-32E-N4',
        pin1Info: 'Pin 1 GND top-left beside PCB meander antenna',
        partType: 'Wi-Fi / BLE Dual-Core MCU Module',
        section: 'ESP32 & Control (Front Left)', sectionKey: 'esp', category: 'esp32_module', side: 'top',
        roleSummary: 'المتحكم الرئيسي للوحة: يقرأ إشارات الـ 12 قناة (UI/DI/NTC) بعد تكييفها، يتحكم بمخارج AO1-AO8 والريليهات الثمانية، ويدير الاتصال اللاسلكي وRS-485.',
        anchorY: 0.55
      }, g);
    })();

    registerComponent({
      id: 'ESP_C49', name: 'مكثف تنعيم C49 (ESP32 VCC)', code: 'C49', ref: 'C49',
      value: '0.1uF 0603 MLCC', footprint: '0603', mpn: 'CL10B104KB8NNNC',
      section: 'ESP32 Decoupling (Front)', sectionKey: 'esp', category: 'smd_passive', side: 'top',
      roleSummary: 'مكثف ترشيح عالي التردد (Bypass 100nF) بجوار وحدة ESP32 لامتصاص الضوضاء اللحظية.',
      anchorY: 0.32
    }, createSmdPart(-7.515, 1.283, 0.25, 0.085, 0.09, 0xb48a4e));

    registerComponent({
      id: 'ESP_C53', name: 'مكثف تنعيم C53 (ESP32 Bulk Decoupling)', code: 'C53', ref: 'C53',
      value: '22µF / 10V MLCC', footprint: '0603', mpn: 'CL10A226MP8NUNE',
      section: 'ESP32 Decoupling (Front)', sectionKey: 'esp', category: 'smd_passive', side: 'top',
      roleSummary: 'مكثف تخزين وتثبيت جهد التغذية (22µF Bulk Cap) لتغطية تيار الإرسال المفاجئ لوحدة الواي فاي في ESP32.',
      anchorY: 0.32
    }, createSmdPart(-7.515, 1.418, 0.25, 0.095, 0.09, 0xb48a4e));

    registerComponent({
      id: 'ESP_C33', name: 'مكثف ترشيح C33 (ESP32 / UI Filter)', code: 'C33', ref: 'C33',
      value: '0.1uF 0603 MLCC', footprint: '0603', mpn: 'CL10B104KB8NNNC',
      section: 'ESP32 Decoupling (Front)', sectionKey: 'esp', category: 'smd_passive', side: 'top',
      roleSummary: 'مكثف ترشيح إشارة وتنعيم جهد مرجعي بين وحدة ESP32 ومضخمات مداخل UI01-UI04.',
      anchorY: 0.32
    }, createSmdPart(-7.301, 2.303, 0.25, 0.085, 0.09, 0xb48a4e));

    registerComponent({
      id: 'ESP_D61', name: 'دايود حماية D61 / D63 (جوار ESP32)', code: 'D61/D63', ref: 'D61',
      value: 'BZT52C3V6S Zener / ESD Protection', footprint: 'SOD-323', mpn: 'BZT52C3V6S',
      section: 'ESP32 Protection (Front)', sectionKey: 'esp', category: 'diode_smd', side: 'top',
      roleSummary: 'دايود حماية من التفريغ الساكن والجهد العكسي على خطوط الإشارة القريبة من ESP32 والـ LM Input.',
      anchorY: 0.35
    }, createSmdPart(-7.283, 2.060, 0.07, 0.08, 0.23, 0x111827));

    registerComponent({
      id: 'RES_R45', name: 'مقاومة سحب ESP32 (Resistor R45)', code: 'R45', ref: 'R45',
      value: '10kΩ 1% 0805', footprint: '0805', mpn: 'AC0805FR-7W10KL',
      section: 'ESP32 Control Pins (Front Left)', sectionKey: 'esp', category: 'smd_passive', side: 'top',
      roleSummary: 'مقاومة سحب (Pull-Up / EN Bootstrap Resistor R45) لضبط حالة الإقلاع والتشغيل المستقر لوحدة ESP32-WROOM.',
      anchorY: 0.35
    }, createSmdPart(-5.431, 0.712, 0.28, 0.08, 0.13, 0x1e293b));

    (function buildFrontEspLdo() {
      const g = new THREE.Group();
      const reg = createSot223Regulator(-4.628, -1.262, 180);
      g.add(reg);
      // C62, C63, C70, C59, D9, R30, J1 at exact coordinates
      g.add(createSmdPart(-5.126, -1.324, 0.095, 0.08, 0.24, 0xb48a4e));
      g.add(createSmdPart(-5.269, -1.324, 0.095, 0.08, 0.24, 0xb48a4e));
      g.add(createSmdPart(-4.128, -1.387, 0.095, 0.08, 0.24, 0xb48a4e));
      g.add(createSmdPart(-3.985, -1.387, 0.095, 0.08, 0.24, 0xb48a4e));
      g.add(createSmdPart(-4.218, -0.755, 0.28, 0.08, 0.12, 0x22c55e)); // D9 LED
      g.add(createSmdPart(-4.565, -0.755, 0.28, 0.07, 0.12, 0x1e293b)); // R30
      const j1 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 0.16), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 }));
      j1.position.set(-5.767, BOARD_H / 2 + 0.13, -0.781);
      g.add(j1);
      registerComponent({
        id: 'REG_3V3_ESP', name: 'ريجولاتور 3.3V لوحدة ESP32 ومكثفاته (U12 • C59/C70/C62/C63/D9/R30)', code: 'U12-LDO-3V3', ref: 'U12',
        value: 'AMS1117-3.3 + Filter Network', footprint: 'SOT-223', mpn: 'AMS1117-3.3',
        section: 'ESP32 Power Regulation (Front Left)', sectionKey: 'esp', category: 'reg_sot223', side: 'top',
        roleSummary: 'منظم جهد SOT-223 (U12 AMS1117-3.3) مع مكثفات الترشيح C59/C70/C62/C63 ودايود D9 ومقاومة R30 لتغذية ESP32 بجهد 3.3 فولت.',
        anchorY: 0.45
      }, g);
    })();

    (function buildCrystalAndStatusLeds() {
      const g = new THREE.Group();
      const xtal = new THREE.Group();
      xtal.position.set(5.683, BOARD_H / 2, 2.700);
      const xtalBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.30, 14), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 }));
      xtalBody.rotation.x = Math.PI / 2; xtalBody.position.y = 0.14; xtal.add(xtalBody); g.add(xtal);
      [
        [3.691, 3.260, 0x22c55e], [3.978, 3.260, 0xfacc15], [4.264, 3.260, 0x38bdf8],
        [4.551, 3.260, 0xef4444], [4.385, 0.595, 0xef4444], [5.318, 0.548, 0x22c55e]
      ].forEach(([lx, lz, ledCol]) => {
        g.add(createSmdPart(lx, lz, 0.13, 0.075, 0.28, ledCol));
      });
      registerComponent({
        id: 'XTAL_Y1_LEDS', name: 'كريستالة التزامن Y1 ولمبات الحالة (TX1 / RX1 / D21 / D64 / LEDR1..2)', code: 'Y1-LEDS', ref: 'Y1/TX1/RX1',
        value: '32.768KHz Crystal + Status LEDs', footprint: 'Radial + 0805 LED',
        section: 'Comms & Control (Front Right-Bottom)', sectionKey: 'center', category: 'smd_passive', side: 'top',
        roleSummary: 'مذبذب كريستال Y1 لتوقيت ساعة RTC، مع مؤشرات الإرسال والاستقبال (TX1/RX1) ولمبات الحالة D21 وD64 وLEDR1/2.',
        anchorY: 0.4
      }, g);
    })();

    // =========================================================================
    // G. BACK SIDE (12 Repeating UI / DI / NTC Channels + Protection + BT1 + TH Pins)
    // =========================================================================
    (function buildBackTopPinsAndDiodes() {
      const topPinsG = new THREE.Group();
      for (let i = 0; i < 26; i++) {
        const px = u22StartX + i * aoPinStep;
        topPinsG.add(createThroughHoleSolderPin(px, -4.54));
        topPinsG.add(createThroughHoleSolderPin(px, -4.84));
      }
      [5.97, 6.42, 6.87].forEach((px) => {
        topPinsG.add(createThroughHoleSolderPin(px, -4.54));
        topPinsG.add(createThroughHoleSolderPin(px, -4.84));
      });
      registerComponent({
        id: 'BACK_TOP_SOLDER_PINS', name: 'أطراف لحام الروزيتات العلوية (Top Edge Through-Hole Pins)', code: 'TH-TOP-PINS', ref: 'TH_TOP',
        value: 'Through-Hole Solder Joints (AO / Relays / Power)', footprint: '5mm THT Pads',
        section: 'Back Side — Top Edge (AO / Relays / Power)', sectionKey: 'bottom', category: 'back_pins', side: 'bottom',
        roleSummary: 'صفّان من أطراف اللحام المخترقة للوحة (Through-Hole Solder Pins) لروزيتات مخارج الأنالوج AO والريليهات والباور الرئيسي.',
        anchorY: -0.45
      }, topPinsG);

      // Exact KiCad Back Top Protection Diodes & Caps (D34..D41 & C52..C69)
      [
        { id: 'BACK_TOP_D34', name: 'دايود ومكثف حماية D34 / C52', code: 'D34/C52', dx: -7.441, dz: -3.697, cx: -7.318, cz: -3.911 },
        { id: 'BACK_TOP_D35', name: 'دايود ومكثف حماية D35 / C64', code: 'D35/C64', dx: -6.817, dz: -3.907, cx: -6.714, cz: -4.119 },
        { id: 'BACK_TOP_D37', name: 'دايود ومكثف حماية D37 / C66', code: 'D37/C66', dx: -6.197, dz: -3.911, cx: -6.304, cz: -4.125 },
        { id: 'BACK_TOP_D38', name: 'دايود ومكثف حماية D38 / C68', code: 'D38/C68', dx: -5.774, dz: -3.627, cx: -5.738, cz: -3.836 },
        { id: 'BACK_TOP_D40', name: 'دايود ومكثف حماية D40 / C69', code: 'D40/C69', dx: -5.106, dz: -3.739, cx: -4.989, cz: -3.944 },
        { id: 'BACK_TOP_D41', name: 'دايود ومكثف حماية D41 / C67', code: 'D41/C67', dx: -4.401, dz: -3.902, cx: -4.507, cz: -4.114 },
        { id: 'BACK_TOP_D39', name: 'دايود ومكثف حماية D39 / C65', code: 'D39/C65', dx: -4.009, dz: -3.618, cx: -3.958, cz: -4.113 },
        { id: 'BACK_TOP_D36', name: 'دايود ومكثف حماية D36 / C54', code: 'D36/C54', dx: -3.673, dz: -3.898, cx: -3.539, cz: -4.110 }
      ].forEach((td) => {
        const g = new THREE.Group();
        g.add(createBackProtectionDiode(td.dx, td.dz));
        g.add(createBackSmdComponent(td.cx, td.cz, 0.24, 0.075, 0.09, 0xb48a4e));
        registerComponent({
          id: td.id, name: td.name, code: td.code, ref: td.code,
          value: 'SMAJ13CA TVS + 100nF MLCC', footprint: 'SOD-123 + 0603', mpn: 'SMAJ13CA',
          section: 'Back Side — Top Protection Row', sectionKey: 'bottom', category: 'back_diode', side: 'bottom',
          roleSummary: `عنصر حماية وتثبيت إشارة (${td.code}) أسفل صف اللحام العلوي لحماية مخارج AO1..AO8 من الارتداد الكهربائي.`,
          anchorY: -0.35
        }, g);
      });
    })();

    // Back Coin Cell Battery BT1 (CR2032) at exact KiCad coordinate (4.572, 2.975)
    (function buildBackBattery() {
      const g = new THREE.Group();
      g.position.set(4.572, -BOARD_H / 2, 2.975);
      const holder = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 0.95, 0.24, 28),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.4 })
      );
      holder.position.y = -0.12;
      g.add(holder);
      const cell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.76, 0.76, 0.06, 28),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.22 })
      );
      cell.position.y = -0.23;
      g.add(cell);
      registerComponent({
        id: 'BACK_BT1_CR2032', name: 'بطارية الساعة الخلفية BT1 (CR2032)', code: 'BT1', ref: 'BT1',
        value: 'CR2032 3V Lithium Coin Cell', footprint: 'CR2032 Holder', mpn: 'CR2032',
        section: 'Back Side — RTC Battery', sectionKey: 'bottom', category: 'passive_power', side: 'bottom',
        roleSummary: 'بطارية الليثيوم الخلفية 3V لتشغيل ساعة الوقت الحقيقي DS1307 (U25) وحفظ التوقيت عند انقطاع الكهرباء.',
        anchorY: -0.45
      }, g);
    })();

    // Exact 12 Back Conditioning Channels (aligned to KiCad Q1..Q48 columns + UI01..UI12 pins)
    const backChannelMeta = [
      { ch: 1,  bx: -7.29, cap: 'C50', res: 'R67',  capX: -7.236, capZ: 3.898, dX: -7.363, dZ: 3.686 },
      { ch: 2,  bx: -6.60, cap: 'C79', res: 'R74',  capX: -6.576, capZ: 4.119, dX: -6.478, dZ: 3.559 },
      { ch: 3,  bx: -5.89, cap: 'C82', res: 'R82',  capX: -6.255, capZ: 4.119, dX: -5.890, dZ: 3.844 },
      { ch: 4,  bx: -5.19, cap: 'C84', res: 'R115', capX: -5.743, capZ: 4.060, dX: -5.272, dZ: 3.844 },
      { ch: 5,  bx: -4.49, cap: 'C85', res: 'R131', capX: -5.155, capZ: 4.056, dX: -4.655, dZ: 3.893 },
      { ch: 6,  bx: -3.78, cap: 'C83', res: 'R139', capX: -4.553, capZ: 4.101, dX: -4.366, dZ: 3.537 },
      { ch: 7,  bx: -3.10, cap: 'C81', res: 'R123', capX: -4.174, capZ: 3.744, dX: -3.078, dZ: 3.866 },
      { ch: 8,  bx: -2.40, cap: 'C47', res: 'R147', capX: -3.590, capZ: 3.961, dX: -2.426, dZ: 3.885 },
      { ch: 9,  bx: -1.71, cap: 'C86', res: 'R155', capX: -3.081, capZ: 4.074, dX: -1.810, dZ: 3.886 },
      { ch: 10, bx: -0.98, cap: 'C88', res: 'R163', capX: -2.296, capZ: 4.094, dX: -1.195, dZ: 3.886 },
      { ch: 11, bx: -0.29, cap: 'C89', res: 'R171', capX: -1.670, capZ: 4.095, dX: -0.580, dZ: 3.886 },
      { ch: 12, bx:  0.40, cap: 'C87', res: 'R179', capX: -1.033, capZ: 4.098, dX:  0.220, dZ: 3.886 }
    ];

    backChannelMeta.forEach((m, idx) => {
      const chNum = m.ch;
      const uiGrp = chNum <= 4 ? 1 : (chNum <= 8 ? 2 : 3);
      const pinX = uiChannelXs[idx];
      const chX = m.bx;
      const uiCode = `UI${chNum < 10 ? '0' + chNum : chNum}`;
      const chainId = `UI_CH_${chNum}`;

      const subList = [
        { id: `BACK_CH${chNum}_PINS`, label: `أطراف اللحام المخترقة (${uiCode} Solder Pins)` },
        { id: `BACK_CH${chNum}_DIODE`, label: `دايود الحماية ومكثف ${m.cap}` },
        { id: `BACK_CH${chNum}_R4701`, label: `مقاومة 4701 / 4.7kΩ (${m.res})` },
        { id: `BACK_CH${chNum}_QA`, label: `ترانزستور سفلي S8550/MMBT2222A` },
        { id: `BACK_CH${chNum}_R2001`, label: `مقاومات مقسم الجهد 20kΩ / 4.7kΩ (${uiCode})` },
        { id: `BACK_CH${chNum}_QB`, label: `ترانزستور علوي S8550/MMBT2222A` },
        { id: `BACK_CH${chNum}_R1001`, label: `مقاومات 1kΩ و 10kΩ ودايودات SD103AWS` }
      ];

      const pinsG = new THREE.Group();
      pinsG.add(createThroughHoleSolderPin(pinX, 4.54));
      pinsG.add(createThroughHoleSolderPin(pinX, 4.84));
      registerComponent({
        id: `BACK_CH${chNum}_PINS`, name: `أطراف لحام القناة ${chNum} (${uiCode} Solder Pins)`, code: `${uiCode}-PINS`, ref: `${uiCode}_TH`,
        value: '2x THT Terminal Solder Pads', footprint: '5mm THT', partType: 'Through-Hole Solder Pins',
        section: `Back Channel ${chNum} (UI / DI / NTC)`, sectionKey: 'bottom', category: 'back_pins', side: 'bottom',
        chainId, channelNum: chNum, uiGroup: uiGrp, subParts: subList,
        roleSummary: `نقطتا اللحام المخترقتان لروزيتا ${uiCode} على الحافة السفلية؛ تنقلان الإشارة مباشرة إلى دائرة التكييف الخلفية CH${chNum}.`,
        anchorY: -0.45
      }, pinsG);

      const diodeRowG = new THREE.Group();
      diodeRowG.add(createBackProtectionDiode(m.dX, m.dZ));
      diodeRowG.add(createBackSmdComponent(m.capX, m.capZ, 0.24, 0.075, 0.09, 0xb48a4e));
      registerComponent({
        id: `BACK_CH${chNum}_DIODE`, name: `دايود الحماية ومكثف ${m.cap} (قناة ${chNum})`, code: `D-${m.cap}`, ref: m.cap,
        value: 'SMAJ13CA TVS + 100nF MLCC', footprint: 'SMA + 0603', mpn: 'SMAJ13CA',
        section: `Back Channel ${chNum} (UI / DI / NTC)`, sectionKey: 'bottom', category: 'back_diode', side: 'bottom',
        chainId, channelNum: chNum, uiGroup: uiGrp, subParts: subList,
        roleSummary: `دايود حماية من الجهد العكسي/ESD ومكثف ترشيح ${m.cap} عند مدخل القناة ${chNum}.`,
        anchorY: -0.35
      }, diodeRowG);

      registerComponent({
        id: `BACK_CH${chNum}_R4701`, name: `مقاومة 4701 القناة ${chNum} (${m.res} • 4.7kΩ)`, code: `${m.res}-4701`, ref: m.res,
        value: '4.7kΩ 1% (Code: 4701)', footprint: '0805 SMD', mpn: 'AC0805FR-7W4K7L',
        section: `Back Channel ${chNum} (UI / DI / NTC)`, sectionKey: 'bottom', category: 'back_resistor_net', side: 'bottom',
        chainId, channelNum: chNum, uiGroup: uiGrp, subParts: subList,
        roleSummary: `مقاومة التحيز والحماية السفلية 4701 (${m.res}) عند مدخل القناة ${chNum} لوضع UI/DI/NTC.`,
        anchorY: -0.35
      }, createBackSmdComponent(chX, 3.16, 0.26, 0.075, 0.12, 0x18181b, '4701'));

      const qaG = new THREE.Group();
      qaG.add(createSot23TransistorBack(chX - 0.15, 2.90));
      qaG.add(createSot23TransistorBack(chX + 0.15, 2.90));
      registerComponent({
        id: `BACK_CH${chNum}_QA`, name: `ترانزستورات التبديل السفلية قناة ${chNum} (S8550 + MMBT2222A)`, code: `Q_BOT_${chNum}`, ref: `Q_CH${chNum}_A`,
        value: 'S8550 PNP + MMBT2222A NPN', footprint: 'SOT-23', mpn: 'S8550 / MMBT2222A',
        section: `Back Channel ${chNum} (UI / DI / NTC)`, sectionKey: 'bottom', category: 'back_transistor', side: 'bottom',
        chainId, channelNum: chNum, uiGroup: uiGrp, subParts: subList,
        roleSummary: `الزوج السفلي من ترانزستورات SOT-23 في القناة ${chNum} (${uiCode}) لتبديل مسار إشارة Digital Input وفصل جهد السحب في وضع Analog 0-10V.`,
        anchorY: -0.35
      }, qaG);

      const midRcG = new THREE.Group();
      midRcG.add(createBackSmdComponent(chX - 0.16, 2.60, 0.22, 0.07, 0.11, 0x18181b, '4701'));
      midRcG.add(createBackSmdComponent(chX + 0.16, 2.57, 0.11, 0.07, 0.26, 0x18181b, '2002'));
      midRcG.add(createBackSmdComponent(chX - 0.06, 2.34, 0.22, 0.07, 0.11, 0x18181b, '1002'));
      registerComponent({
        id: `BACK_CH${chNum}_R2001`, name: `مقاومات مقسم الجهد 2002/4701/1002 (وسط القناة ${chNum})`, code: `${uiCode}-MID-R`, ref: `${uiCode}_DIV`,
        value: '20kΩ (2002) + 10kΩ + 4.7kΩ (4701)', footprint: '0805 SMD', mpn: 'RT0805FRE0720KL',
        section: `Back Channel ${chNum} (UI / DI / NTC)`, sectionKey: 'bottom', category: 'back_resistor_net', side: 'bottom',
        chainId, channelNum: chNum, uiGroup: uiGrp, subParts: subList,
        roleSummary: `مقسم الجهد الوسطي (20kΩ و 10kΩ و 4.7kΩ) لتنعيم وتكييف إشارة حساس الحرارة NTC و0-10V في القناة ${chNum}.`,
        anchorY: -0.35
      }, midRcG);

      const qbG = new THREE.Group();
      qbG.add(createSot23TransistorBack(chX - 0.15, 2.02));
      qbG.add(createSot23TransistorBack(chX + 0.15, 2.02));
      registerComponent({
        id: `BACK_CH${chNum}_QB`, name: `ترانزستورات السحب العلوية قناة ${chNum} (S8550 + MMBT2222A)`, code: `Q_TOP_${chNum}`, ref: `Q_CH${chNum}_B`,
        value: 'S8550 PNP + MMBT2222A NPN', footprint: 'SOT-23', mpn: 'S8550 / MMBT2222A',
        section: `Back Channel ${chNum} (UI / DI / NTC)`, sectionKey: 'bottom', category: 'back_transistor', side: 'bottom',
        chainId, channelNum: chNum, uiGroup: uiGrp, subParts: subList,
        roleSummary: `الزوج العلوي المتراص من ترانزستورات SOT-23 في القناة ${chNum} (${uiCode}): يتحكم بتوصيل مقاومة السحب المرجعية أثناء قراءة NTC أو DI.`,
        anchorY: -0.35
      }, qbG);

      const topResG = new THREE.Group();
      topResG.add(createBackSmdComponent(chX - 0.10, 1.74, 0.24, 0.07, 0.11, 0x18181b, '1002'));
      topResG.add(createBackSmdComponent(chX - 0.10, 1.56, 0.24, 0.07, 0.11, 0x18181b, '1001'));
      topResG.add(createBackSmdComponent(chX + 0.16, 1.64, 0.20, 0.065, 0.07, 0x111827)); // SD103AWS
      registerComponent({
        id: `BACK_CH${chNum}_R1001`, name: `مقاومات 1001/1002 ودايودات SD103AWS (قناة ${chNum})`, code: `${uiCode}-1001/SD`, ref: `${uiCode}_PU`,
        value: '1kΩ (1001) + 10kΩ + SD103AWS Schottky', footprint: '0805 + SOD-323', mpn: 'RC0805FR-071KL',
        section: `Back Channel ${chNum} (UI / DI / NTC)`, sectionKey: 'bottom', category: 'back_resistor_net', side: 'bottom',
        chainId, channelNum: chNum, uiGroup: uiGrp, subParts: subList,
        roleSummary: `مقاومات التهيئة العلوية (1kΩ [1001] و 10kΩ) ودايودات الشوتكي SD103AWS لحماية وتثبيت المرجع قبل مضخم LM Input.`,
        anchorY: -0.35
      }, topResG);

      const lmTargetX = chNum <= 4 ? -6.611 : (chNum <= 8 ? -4.925 : -2.806);
      const pts = [
        new THREE.Vector3(pinX, BOARD_H / 2 + 0.16, 4.689),
        new THREE.Vector3(pinX, -BOARD_H / 2 - 0.10, 4.689),
        new THREE.Vector3(chX, -BOARD_H / 2 - 0.12, 3.85),
        new THREE.Vector3(chX, -BOARD_H / 2 - 0.12, 2.55),
        new THREE.Vector3(chX, -BOARD_H / 2 - 0.10, 1.65),
        new THREE.Vector3(lmTargetX, BOARD_H / 2 + 0.12, 2.20)
      ];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.0 });
      const sigLine = new THREE.Line(lineGeo, lineMat);
      sigLine.visible = false;
      imbBoardGroup.add(sigLine);
      signalChainLines.set(chainId, sigLine);
    });

    (function buildBackGndAndCommsPins() {
      const g = new THREE.Group();
      [-5.176, -2.946, -0.716, 0.05, 0.50, 0.95, 1.40, 1.85, 2.30, 3.558, 4.229, 4.898, 5.568, 6.238, 6.908].forEach((px) => {
        g.add(createThroughHoleSolderPin(px, 4.54));
        g.add(createThroughHoleSolderPin(px, 4.84));
      });
      registerComponent({
        id: 'BACK_BOTTOM_GND_COMMS_PINS', name: 'أطراف لحام GND والاتصال الخلفية (Bottom Edge Pins)', code: 'TH-BOT-GND', ref: 'TH_BOT',
        value: 'Through-Hole GND & RS485 Solder Pads', footprint: '5mm THT',
        section: 'Back Side — Bottom Edge', sectionKey: 'bottom', category: 'back_pins', side: 'bottom',
        roleSummary: 'أطراف اللحام الخلفية لقنوات الأرضي (GND) ومنافذ RS485 / WIFI وسويتشات الأوضاع.',
        anchorY: -0.45
      }, g);
    })();

    // =========================================================================
    // H. FCT (FCT-XXX v28ONAS / TFT_THERMO V20 LOWER BOARD) 3D PCB MODEL
    // =========================================================================
    (function buildFctBoard() {
      const FCT_KX0 = 167.07;
      const FCT_KY0 = 117.365;
      const FCT_SCALE = 0.142;
      const fx = (kx) => -(kx - FCT_KX0) * FCT_SCALE;
      const fz = (ky) => (ky - FCT_KY0) * FCT_SCALE;

      function regFct(meta, groupMesh) {
        return registerComponent({ ...meta, boardFamily: 'fct' }, groupMesh, fctBoardGroup);
      }

      // 1. U22: ESP32-WROOM-32E Main MCU
      (function buildFctEsp32() {
        const g = new THREE.Group();
        g.position.set(fx(184.46), BOARD_H / 2, fz(100.70));
        const carrier = new THREE.Mesh(
          new THREE.BoxGeometry(2.55, 0.08, 3.35),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 })
        );
        carrier.position.y = 0.04; carrier.castShadow = true; g.add(carrier);
        const shield = new THREE.Mesh(
          new THREE.BoxGeometry(2.35, 0.24, 2.25),
          new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 })
        );
        shield.position.set(0, 0.19, 0.45); shield.castShadow = true; g.add(shield);
        const espFace = new THREE.Mesh(
          new THREE.PlaneGeometry(2.05, 1.45),
          new THREE.MeshStandardMaterial({ map: makeTextSprite('ESP32-WROOM-32E', '#cbd5e1', '#1e293b', 256, 128, 24), roughness: 0.35 })
        );
        espFace.rotation.x = -Math.PI / 2; espFace.position.set(0, 0.315, 0.45); g.add(espFace);
        const traceMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.85, roughness: 0.25 });
        for (let m = 0; m < 5; m++) {
          const seg = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.015, 0.06), traceMat);
          seg.position.set(0, 0.088, -1.45 + m * 0.14);
          g.add(seg);
        }
        regFct({
          id: 'FCT_U22', name: 'وحدة المعالج الرئيسية ESP32-WROOM-32E (U22)', code: 'U22-ESP32', ref: 'U22',
          value: 'ESP32-WROOM-32E-N4 (Wi-Fi / BLE MCU)', footprint: 'ESP32-WROOM-32D', mpn: 'ESP32-WROOM-32E-N4',
          section: 'FCT MCU & Control', sectionKey: 'esp', category: 'esp32_module', side: 'top',
          roleSummary: 'المعالج الرئيسي لبوردة FCT-XXX v28ONAS؛ يدير الشاشة واللمس والـ ICs والاتصال والـ RTC.',
          anchorY: 0.65
        }, g);
      })();

      // 2. U2, U3, U5, U12, U20 Logic / Expander / Op-Amp / Transceiver ICs
      regFct({
        id: 'FCT_U2', name: 'آي سي توسيع المخارج PCF8574DWR (U2)', code: 'U2-PCF8574', ref: 'U2',
        value: 'PCF8574DWR I2C 8-Bit I/O Expander', footprint: 'SOIC-16W', mpn: 'PCF8574DWR(UMW)',
        section: 'FCT ICs (Expander / Logic)', sectionKey: 'center', category: 'fct_ic', side: 'top',
        roleSummary: 'آي سي I/O Expander PCF8574 (U2) لتوسيع خطوط التحكم والإشارات مع ESP32.',
        anchorY: 0.45
      }, createIcChip(fx(132.96), fz(135.10), 1.45, 0.92, 'U2 PCF8574', 90));

      regFct({
        id: 'FCT_U3', name: 'آي سي الحساس والمنطق SC05B (U3)', code: 'U3-SC05B', ref: 'U3',
        value: 'SC05B Capacitive Touch / Logic IC', footprint: 'SOIC-16', mpn: 'SC05B',
        section: 'FCT ICs (Touch / Logic)', sectionKey: 'center', category: 'fct_ic', side: 'top',
        roleSummary: 'آي سي استشعار اللمس والمنطق SC05B (U3) المتصل بمقاومات R12..R14 وR43..R44.',
        anchorY: 0.45
      }, createIcChip(fx(199.97), fz(128.96), 1.35, 0.68, 'U3 SC05B'));

      regFct({
        id: 'FCT_U5', name: 'آي سي مضخم العمليات LM324BDTR (U5)', code: 'U5-LM324', ref: 'U5',
        value: 'LM324BDTR Quad Op-Amp', footprint: 'SOIC-14', mpn: 'LM324BDTR(XBLW)',
        section: 'FCT ICs (Op-Amp)', sectionKey: 'ao', category: 'fct_ic', side: 'top',
        roleSummary: 'مضخم عمليات رباعي LM324 (U5) لمعالجة وتكييف الإشارات التناظرية.',
        anchorY: 0.45
      }, createIcChip(fx(138.41), fz(119.40), 1.15, 0.68, 'U5 LM324', 90));

      regFct({
        id: 'FCT_U12', name: 'آي سي البوابات العاكسة 74HC04D (U12)', code: 'U12-74HC04', ref: 'U12',
        value: '74HC04D Hex Inverter Logic IC', footprint: 'SOIC-14', mpn: '74HC04D',
        section: 'FCT ICs (Logic)', sectionKey: 'center', category: 'ic_74hc04', side: 'top',
        roleSummary: 'آي سي البوابات المنطقية العاكسة 74HC04 (U12) لعكس وتنقية إشارات المنطق والاتصال.',
        anchorY: 0.45
      }, createIcChip(fx(172.66), fz(130.78), 1.15, 0.66, 'U12 74HC04', 90));

      regFct({
        id: 'FCT_U20', name: 'آي سي الاتصال MAX3485EBDTR (U20)', code: 'U20-MAX3485', ref: 'U20',
        value: 'MAX3485EBDTR RS-485 Transceiver', footprint: 'SOIC-8', mpn: 'MAX3485EBDTR(XBLW)',
        section: 'FCT ICs (RS-485 Transceiver)', sectionKey: 'center', category: 'ic_rs485', side: 'top',
        roleSummary: 'ناقل اتصال RS-485 صناعي MAX3485 (U20) لإرسال واستقبال البيانات التسلسلية.',
        anchorY: 0.45
      }, createIcChip(fx(158.57), fz(131.25), 0.78, 0.56, 'U20 3485'));

      // 3. L1 & Power Section (TPS54202 Buck U6, L1 Inductor, U4/U27 AMS1117, D23, Power Passives)
      regFct({
        id: 'FCT_U6', name: 'منظم تحويل الجهد TPS54202 Buck Converter (U6)', code: 'U6-TPS54202', ref: 'U6',
        value: 'TPS54202HDDCR Step-Down Buck Converter', footprint: 'SOT-23-6', mpn: 'TPS54202HDDCR',
        section: 'FCT Power Section', sectionKey: 'power', category: 'fct_power', side: 'top',
        roleSummary: 'منظم الباور الخافض TPS54202 (U6) لتوليد جهد 5V المستقر مع ملف الطاقة L1.',
        anchorY: 0.42
      }, createIcChip(fx(144.13), fz(91.98), 0.50, 0.42, 'U6 54202'));

      (function buildFctL1() {
        const g = new THREE.Group();
        g.position.set(fx(146.23), BOARD_H / 2, fz(99.70));
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(0.68, 0.36, 0.68),
          new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.25 })
        );
        body.position.y = 0.18; body.castShadow = true; g.add(body);
        const lbl = new THREE.Mesh(
          new THREE.PlaneGeometry(0.56, 0.56),
          new THREE.MeshStandardMaterial({ map: makeTextSprite('150 L1', '#334155', '#e2e8f0', 128, 128, 36), roughness: 0.45 })
        );
        lbl.rotation.x = -Math.PI / 2; lbl.position.y = 0.365; g.add(lbl);
        regFct({
          id: 'FCT_L1', name: 'ملف الباور L1 (15µH ZETC303020D150MBT)', code: 'L1-15uH', ref: 'L1',
          value: '15µH Power Inductor (Buck Output)', footprint: '3.0x3.0mm Shielded', mpn: 'ZETC303020D150MBT-LF',
          section: 'FCT Power Section', sectionKey: 'power', category: 'fct_power', side: 'top',
          roleSummary: 'ملف الطاقة الرئيسي L1 في دائرة TPS54202 Buck Converter (U6).',
          anchorY: 0.6
        }, g);
      })();

      regFct({
        id: 'FCT_U4', name: 'منظم جهد 3.3V AMS1117 (U4)', code: 'U4-1117', ref: 'U4',
        value: 'AMS1117-3.3 Voltage Regulator', footprint: 'SOT-223', mpn: 'AMS1117-3.3',
        section: 'FCT Power Section', sectionKey: 'power', category: 'fct_power', side: 'top',
        roleSummary: 'منظم الجهد الخطي AMS1117-3.3 (U4) لتغذية دوائر التحكم بجهد 3.3 فولت.',
        anchorY: 0.45
      }, createSot223Regulator(fx(185.33), fz(133.42), 0));

      regFct({
        id: 'FCT_U27', name: 'منظم جهد 3.3V AMS1117 (U27)', code: 'U27-1117', ref: 'U27',
        value: 'AMS1117-3.3 Voltage Regulator', footprint: 'SOT-223', mpn: 'AMS1117-3.3',
        section: 'FCT Power Section', sectionKey: 'power', category: 'fct_power', side: 'top',
        roleSummary: 'منظم الجهد الخطي AMS1117-3.3 (U27) لتغذية الواجهة والشاشة بجهد 3.3 فولت.',
        anchorY: 0.45
      }, createSot223Regulator(fx(181.28), fz(122.25), 180));

      regFct({
        id: 'FCT_D23', name: 'دايود الباور والبطارية 1N5819WS (D23)', code: 'D23-1N5819', ref: 'D23',
        value: '1N5819WS Schottky Diode', footprint: 'SOD-323', mpn: '1N5819WS',
        section: 'FCT Power Section', sectionKey: 'power', category: 'diode_smd', side: 'top',
        roleSummary: 'دايود شوتكي 1N5819WS (D23) لحماية مسار التغذية والبطارية.',
        anchorY: 0.4
      }, createSmdTvsDiode(fx(128.98), fz(86.19), 0.34, 0.16));

      (function buildFctPowerPassives() {
        const g = new THREE.Group();
        [
          [150.39, 88.58], [141.29, 92.20], [146.12, 88.62], [142.19, 88.62], [129.04, 90.38]
        ].forEach(([rx, rz]) => g.add(createSmdPart(fx(rx), fz(rz), 0.28, 0.08, 0.14, 0x1e293b)));
        [
          [142.10, 96.71], [142.10, 95.10], [146.57, 91.28], [148.41, 94.93], [149.99, 94.83], [146.01, 86.78]
        ].forEach(([cx, cz]) => g.add(createSmdPart(fx(cx), fz(cz), 0.24, 0.08, 0.12, 0xb48a4e)));
        regFct({
          id: 'FCT_PWR_PASSIVES', name: 'مقاومات ومكثفات دائرة الباور (R15/R16/R41/R42 • C65..C71)', code: 'PWR-RC', ref: 'R15..R42 / C65..C71',
          value: 'Power Buck Feedback & Filter Network', footprint: '0603 / 0805',
          section: 'FCT Power Section', sectionKey: 'power', category: 'fct_power', side: 'top',
          roleSummary: 'مكثفات التنعيم C65..C71 ومقاومات الضبط R15/R16/R41/R42 حول TPS54202 وL1.',
          anchorY: 0.38
        }, g);
      })();

      // 4. FPC Connector J1 & Protection (PTC1, F1, F2, Diodes, Transistors)
      (function buildFctFpc() {
        const g = new THREE.Group();
        g.position.set(fx(162.13), BOARD_H / 2, fz(117.52));
        const base = new THREE.Mesh(
          new THREE.BoxGeometry(2.85, 0.32, 0.72),
          new THREE.MeshStandardMaterial({ color: 0xf5f0dc, roughness: 0.38 })
        );
        base.position.y = 0.16; base.castShadow = true; g.add(base);
        const latch = new THREE.Mesh(
          new THREE.BoxGeometry(2.55, 0.12, 0.22),
          new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 })
        );
        latch.position.set(0, 0.30, 0.14); g.add(latch);
        const pinMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
        for (let p = 0; p < 12; p++) {
          const px = -1.1 + p * 0.20;
          const pin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.14), pinMat);
          pin.position.set(px, 0.03, -0.40); g.add(pin);
        }
        regFct({
          id: 'FCT_J1', name: 'كونكتور الشريط المرن FPC Connector (J1 • 12-Pin)', code: 'FPC-J1', ref: 'J1',
          value: '12PIN SMD FPC Ribbon Connector MX1.25mm-12P-WT', footprint: 'MX1.25mm-12P-WT', mpn: 'MX1.25mm-12P-WT',
          section: 'FCT FPC Connector & Protection', sectionKey: 'relays', category: 'fct_fpc', side: 'top',
          roleSummary: 'الكونكتور الرئيسي J1 لكابل الفلاتة (Ribbon Cable FPC) الواصل بالشاشة/الواجهة.',
          anchorY: 0.62
        }, g);
      })();

      regFct({
        id: 'FCT_PTC1', name: 'فيوز حراري PTC (PTC1)', code: 'PTC1', ref: 'PTC1',
        value: 'Resettable PTC Protection Fuse', footprint: 'SMD PTC',
        section: 'FCT FPC Connector & Protection', sectionKey: 'relays', category: 'ptc_fuse', side: 'top',
        anchorY: 0.45
      }, createPtcX010Fuse(fx(173.92), fz(117.24)));

      regFct({
        id: 'FCT_F1', name: 'فيوز حماية F1 (SMD1812P010TF)', code: 'F1-X010', ref: 'F1',
        value: '0.1A Resettable PTC Fuse', footprint: '1812 SMD', mpn: 'SMD1812P010TF',
        section: 'FCT FPC Connector & Protection', sectionKey: 'relays', category: 'ptc_fuse', side: 'top',
        anchorY: 0.45
      }, createPtcX010Fuse(fx(147.97), fz(129.18)));

      regFct({
        id: 'FCT_F2', name: 'فيوز حماية F2 (SMD1812P010TF)', code: 'F2-X010', ref: 'F2',
        value: '0.1A Resettable PTC Fuse', footprint: '1812 SMD', mpn: 'SMD1812P010TF',
        section: 'FCT FPC Connector & Protection', sectionKey: 'relays', category: 'ptc_fuse', side: 'top',
        anchorY: 0.45
      }, createPtcX010Fuse(fx(147.97), fz(133.24)));

      (function buildFctProtectionAndTransistors() {
        const g = new THREE.Group();
        [
          [165.58, 109.04], [154.22, 109.82], [159.01, 109.25], [152.92, 127.94], [152.92, 134.81]
        ].forEach(([dx, dz]) => g.add(createSmdTvsDiode(fx(dx), fz(dz), 0.24, 0.50)));
        [
          [180.62, 113.30], [149.47, 116.51], [188.39, 121.48], [187.28, 127.80],
          [142.49, 130.33], [142.59, 133.66], [142.49, 137.04], [131.65, 145.32]
        ].forEach(([qx, qz]) => g.add(createSot23TransistorFront(fx(qx), fz(qz))));
        regFct({
          id: 'FCT_PROT_TRANS', name: 'دايودات الحماية والترانزستورات (D1..D45 / Q1..Q8)', code: 'D/Q-FCT', ref: 'D2/D3/D12/D13/Q1..Q8',
          value: 'SMAJ6.5CA / SD103AWS + S8550 / AO3401A / MMBT2222A', footprint: 'SMA / SOT-23',
          section: 'FCT FPC Connector & Protection', sectionKey: 'relays', category: 'diode_smd', side: 'top',
          roleSummary: 'مجموعة دايودات الحماية TVS حول كونكتور J1 والترانزستورات Q1..Q8 لتبديل الإشارات.',
          anchorY: 0.4
        }, g);
      })();

      // 5. RTC & Battery Section (BT1 Battery Holder, Y1 Crystal Oscillator, U25 DS1307Z+, U26 AT24C32)
      (function buildFctBattery() {
        const g = new THREE.Group();
        g.position.set(fx(134.54), BOARD_H / 2, fz(89.79));
        const holder = new THREE.Mesh(
          new THREE.CylinderGeometry(0.86, 0.86, 0.26, 26),
          new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.4 })
        );
        holder.position.y = 0.13; holder.castShadow = true; g.add(holder);
        const clip = new THREE.Mesh(
          new THREE.BoxGeometry(0.50, 0.08, 1.38),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
        );
        clip.position.y = 0.27; g.add(clip);
        regFct({
          id: 'FCT_BT1', name: 'قاعدة بطارية الساعة BT1 (BS-621-B4AA001)', code: 'BT1', ref: 'BT1',
          value: 'Battery Holder (CR/LIR Coin Cell)', footprint: 'BS-621-B4AA001', mpn: 'BS-621-B4AA001',
          section: 'FCT RTC & Battery', sectionKey: 'power', category: 'fct_rtc', side: 'top',
          roleSummary: 'قاعدة بطارية الـ RTC لحفظ التوقيت والتاريخ على بوردة FCT.',
          anchorY: 0.55
        }, g);
      })();

      (function buildFctCrystal() {
        const g = new THREE.Group();
        g.position.set(fx(144.95), BOARD_H / 2, fz(102.75));
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 0.65, 16),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.18 })
        );
        body.rotation.z = Math.PI / 2; body.position.set(-0.22, 0.14, 0); body.castShadow = true; g.add(body);
        regFct({
          id: 'FCT_Y1', name: 'كريستالة التزامن Y1 (32.768 KHZ Crystal Oscillator)', code: 'Y1-32K', ref: 'Y1',
          value: '32.768 KHz Crystal Oscillator', footprint: 'Cylinder 3x8mm', mpn: '32.768 KHZ',
          section: 'FCT RTC & Battery', sectionKey: 'power', category: 'fct_rtc', side: 'top',
          roleSummary: 'مذبذب كريستال Y1 (32.768 KHz) لتشغيل شريحة الساعة الحقيقية DS1307 (U25).',
          anchorY: 0.42
        }, g);
      })();

      regFct({
        id: 'FCT_U25', name: 'آي سي الساعة الحقيقية DS1307Z+ (U25)', code: 'U25-DS1307', ref: 'U25',
        value: 'DS1307Z+ I2C Real-Time Clock', footprint: 'SOIC-8', mpn: 'DS1307Z+',
        section: 'FCT RTC & Battery', sectionKey: 'power', category: 'fct_rtc', side: 'top',
        roleSummary: 'شريحة الوقت والتاريخ RTC DS1307Z+ (U25) المتصلة بالبطارية BT1 وكريستالة Y1.',
        anchorY: 0.45
      }, createIcChip(fx(138.81), fz(103.50), 0.72, 0.54, 'U25 DS1307'));

      regFct({
        id: 'FCT_U26', name: 'آي سي الذاكرة AT24C32 (U26)', code: 'U26-AT24C32', ref: 'U26',
        value: 'AT24C32M/TR I2C EEPROM Memory', footprint: 'SOIC-8', mpn: 'AT24C32M/TR',
        section: 'FCT RTC & Battery', sectionKey: 'power', category: 'fct_rtc', side: 'top',
        roleSummary: 'ذاكرة EEPROM AT24C32 (U26) لحفظ الإعدادات ومعايرة بوردة FCT.',
        anchorY: 0.45
      }, createIcChip(fx(132.20), fz(104.08), 0.56, 0.72, 'U26 AT24C32', 90));

      // 6. Touch Resistors R36..R40 + Status LED LEDR1 (Top side B.Cu)
      [
        { ref: 'R36', kx: 194.12, ky: 147.34 },
        { ref: 'R37', kx: 180.60, ky: 147.46 },
        { ref: 'R38', kx: 167.20, ky: 147.27 },
        { ref: 'R39', kx: 153.60, ky: 147.37 },
        { ref: 'R40', kx: 140.12, ky: 147.29 }
      ].forEach((r) => {
        regFct({
          id: `FCT_${r.ref}`, name: `مقاومة اللمس والحالة ${r.ref} (2kΩ)`, code: r.ref, ref: r.ref,
          value: '2kΩ 1% 0805 (RT0805FRE072KL)', footprint: '0805 SMD', mpn: 'RT0805FRE072KL',
          section: 'FCT Touch & LEDs', sectionKey: 'ui', category: 'fct_touch_led', side: 'top',
          roleSummary: `مقاومة ${r.ref} لتغذية وتحديد تيار لمبة اللمس السفلية على بوردة FCT.`,
          anchorY: 0.35
        }, createSmdPart(fx(r.kx), fz(r.ky), 0.18, 0.08, 0.36, 0x1e293b));
      });

      regFct({
        id: 'FCT_LEDR1', name: 'لمبة الحالة الخلفية LEDR1 / R12..R44', code: 'LEDR1', ref: 'LEDR1',
        value: 'Status LED (D-R080508L3-KS2)', footprint: '0805 LED', mpn: 'D-R080508L3-KS2',
        section: 'FCT Touch & LEDs', sectionKey: 'ui', category: 'fct_touch_led', side: 'top',
        anchorY: 0.38
      }, createSmdPart(fx(153.50), fz(89.58), 0.18, 0.09, 0.34, 0xef4444));

      // 7. Front LCD & Capacitive Touch / LEDs Side (Layer 'F' -> Three.js 'bottom')
      const fctTouchPads = [
        { touchRef: 'U10', ledRef: 'D16', kx: 140.14, ky: 147.40, idx: 1 },
        { touchRef: 'U23', ledRef: 'D15', kx: 153.62, ky: 147.38, idx: 2 },
        { touchRef: 'U19', ledRef: 'D10', kx: 167.09, ky: 147.38, idx: 3 },
        { touchRef: 'U24', ledRef: 'D9',  kx: 180.59, ky: 147.43, idx: 4 },
        { touchRef: 'U8',  ledRef: 'D8',  kx: 194.10, ky: 147.35, idx: 5 }
      ];
      fctTouchPads.forEach((tp) => {
        const padG = new THREE.Group();
        padG.position.set(fx(tp.kx), -BOARD_H / 2, fz(tp.ky));
        const copperPad = new THREE.Mesh(
          new THREE.BoxGeometry(1.18, 0.03, 0.92),
          new THREE.MeshStandardMaterial({ color: 0xd99b66, metalness: 0.72, roughness: 0.28 })
        );
        copperPad.position.y = -0.018; padG.add(copperPad);
        const ledBody = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.09, 0.32),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.35 })
        );
        ledBody.position.y = -0.06; padG.add(ledBody);
        regFct({
          id: `FCT_${tp.ledRef}`, name: `زر اللمس ${tp.idx} (${tp.touchRef}) ولمبة ${tp.ledRef}`,
          code: `${tp.ledRef}/${tp.touchRef}`, ref: `${tp.ledRef}`,
          value: 'Capacitive Touch Pad + Status LED (D-R080508L3-KS2)', footprint: 'Touch Pad + 0805 LED', mpn: 'D-R080508L3-KS2',
          section: 'FCT Front — Touch & Status LEDs', sectionKey: 'bottom', category: 'fct_touch_led', side: 'bottom',
          roleSummary: `زر اللمس الأمامي رقم ${tp.idx} (${tp.touchRef}) ولمبة الإضاءة ${tp.ledRef} مع مقاومة التحديد R${41 - tp.idx}.`,
          anchorY: -0.35
        }, padG);
      });

      (function buildFctLcdArea() {
        const g = new THREE.Group();
        g.position.set(fx(166.40), -BOARD_H / 2, fz(109.70));
        const slot = new THREE.Mesh(
          new THREE.BoxGeometry(1.05, 0.22, 3.65),
          new THREE.MeshStandardMaterial({ color: 0xe2d9c2, roughness: 0.4 })
        );
        slot.position.set(fx(162.4) - fx(166.4), -0.11, fz(112.0) - fz(109.7));
        g.add(slot);
        const lcdFrame = new THREE.Mesh(
          new THREE.BoxGeometry(7.2, 0.025, 5.4),
          new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.5, transparent: true, opacity: 0.55 })
        );
        lcdFrame.position.y = -0.015; g.add(lcdFrame);
        regFct({
          id: 'FCT_U28', name: 'واجهة الشاشة الأمامية 3.5 بوصة (U28 LCD & Slot)', code: 'U28-LCD', ref: 'U28',
          value: '3.5 INCH SCREEN + Display FPC Slot + TP3..TP24', footprint: 'LCD Interface', mpn: '3.5 INCH SCREEN',
          section: 'FCT Front — 3.5" LCD & Touch', sectionKey: 'bottom', category: 'fct_fpc', side: 'bottom',
          roleSummary: 'منطقة تثبيت وتوصيل شاشة 3.5 بوصة الأمامية (U28) ونقاط الاختبار TP3..TP24.',
          anchorY: -0.45
        }, g);
      })();
    })();

    function applyBoardVisibility() {
      boardMode = getBoardLayoutKindForLabel(currentBoardLabel);
      hasMainLayout = boardMode !== 'empty_workspace';

      imbSubstrateGroup.visible = boardMode !== 'fct_v28';
      imbBoardGroup.visible = boardMode === 'shared_imb';
      fctBoardGroup.visible = boardMode === 'fct_v28';

      // Resize and re-orient photo overlays per board geometry
      if (boardMode === 'fct_v28') {
        topOverlayPlane.scale.set((FCT_W - 0.04) / (BOARD_W - 0.04), (FCT_D - 0.04) / (BOARD_D - 0.04), 1);
        bottomOverlayPlane.scale.set((FCT_W - 0.04) / (BOARD_W - 0.04), (FCT_D - 0.04) / (BOARD_D - 0.04), 1);
        bottomOverlayPlane.rotation.set(Math.PI / 2, 0, Math.PI);
        if (overlayTexCache.fctTop) { topOverlayMat.map = overlayTexCache.fctTop; topOverlayMat.needsUpdate = true; }
        if (overlayTexCache.fctBot) { bottomOverlayMat.map = overlayTexCache.fctBot; bottomOverlayMat.needsUpdate = true; }
      } else {
        topOverlayPlane.scale.set(1, 1, 1);
        bottomOverlayPlane.scale.set(1, 1, 1);
        bottomOverlayPlane.rotation.set(Math.PI / 2, 0, 0);
        if (overlayTexCache.imbTop) { topOverlayMat.map = overlayTexCache.imbTop; topOverlayMat.needsUpdate = true; }
        if (overlayTexCache.imbBot) { bottomOverlayMat.map = overlayTexCache.imbBot; bottomOverlayMat.needsUpdate = true; }
      }

      if (selectedComp && !selectedComp.isDynamic) {
        const sameBoard = (boardMode === 'shared_imb' && selectedComp.boardFamily === 'imb') || (boardMode === 'fct_v28' && selectedComp.boardFamily === 'fct');
        if (!sameBoard) closeTooltip();
      }
      topMat.map = makePcbCanvasTexture(true); topMat.needsUpdate = true;
      botMat.map = makePcbCanvasTexture(false); botMat.needsUpdate = true;
      fctTopMat.map = makeFctCanvasTexture(true); fctTopMat.needsUpdate = true;
      fctBotMat.map = makeFctCanvasTexture(false); fctBotMat.needsUpdate = true;
      refreshHighlights();
    }

    function isCompActiveOnCurrentBoard(comp) {
      if (!comp) return false;
      if (comp.isDynamic) return true;
      if (boardMode === 'shared_imb') return comp.boardFamily === 'imb';
      if (boardMode === 'fct_v28') return comp.boardFamily === 'fct';
      return false;
    }

    // =========================================================================
    // DEFECT STATE + SECTION & SIGNAL-CHAIN HIGHLIGHTING
    // =========================================================================
    function getActiveDefectsForComp(compId) {
      return defects.filter((d) => d.componentId === compId && d.status !== 'تم الإصلاح');
    }

    function matchesSectionHighlight(comp, secKey) {
      if (!secKey) return false;
      if (secKey === 'bottom') return comp.side === 'bottom';
      if (boardMode === 'fct_v28' && secKey === 'center') {
        return comp.sectionKey === 'center' || comp.sectionKey === 'ao';
      }
      if (secKey === 'ui') {
        return comp.sectionKey === 'ui' || (comp.channelNum != null);
      }
      return comp.sectionKey === secKey;
    }

    function refreshHighlights() {
      const activeChainId = selectedComp && selectedComp.chainId ? selectedComp.chainId : null;
      const activeUiGroup = selectedComp && selectedComp.uiGroup ? selectedComp.uiGroup : null;
      const activeAoGroup = selectedComp && selectedComp.aoGroup ? selectedComp.aoGroup : null;

      interactiveComponents.forEach((comp) => {
        if (!isCompActiveOnCurrentBoard(comp)) return;
        const active = getActiveDefectsForComp(comp.id);
        const isDefective = active.length > 0;
        const isSelected = selectedComp && selectedComp.id === comp.id;
        const isHovered = hoveredComp && hoveredComp.id === comp.id;

        const sameUiLm = activeChainId && activeUiGroup && comp.category === 'lm_input' && comp.uiGroup === activeUiGroup;
        const sameLmTerminals = selectedComp && selectedComp.category === 'lm_input' && activeUiGroup && comp.uiGroup === activeUiGroup && (comp.category === 'ui_terminal' || comp.side === 'bottom');
        const sameAoLink = activeAoGroup && comp.aoGroup === activeAoGroup;
        const inSelectedChain = !isSelected && ((activeChainId && comp.chainId === activeChainId) || sameUiLm || sameLmTerminals || sameAoLink);
        const inSection = !isSelected && !inSelectedChain && matchesSectionHighlight(comp, activeSectionHighlight);

        comp.baseMaterials.forEach((base, mesh) => {
          if (isDefective) {
            mesh.material.color.setHex(0xef4444);
            mesh.material.emissive.setHex(0xdc2626);
            mesh.material.emissiveIntensity = 0.62;
          } else if (isSelected) {
            mesh.material.color.copy(base.color);
            mesh.material.emissive.setHex(0xfacc15);
            mesh.material.emissiveIntensity = 0.72;
          } else if (inSelectedChain) {
            mesh.material.color.copy(base.color);
            mesh.material.emissive.setHex(0x38bdf8);
            mesh.material.emissiveIntensity = 0.54;
          } else if (inSection) {
            mesh.material.color.copy(base.color);
            mesh.material.emissive.setHex(0x10b981);
            mesh.material.emissiveIntensity = 0.44;
          } else if (isHovered) {
            mesh.material.color.copy(base.color);
            mesh.material.emissive.setHex(0x7dd3fc);
            mesh.material.emissiveIntensity = 0.38;
          } else {
            mesh.material.color.copy(base.color);
            mesh.material.emissive.copy(base.emissive);
            mesh.material.emissiveIntensity = base.emissiveIntensity;
          }
        });
      });

      signalChainLines.forEach((line, cId) => {
        if (boardMode !== 'shared_imb') { line.visible = false; return; }
        let isThisChain = activeChainId && cId === activeChainId;
        if (!isThisChain && selectedComp && selectedComp.category === 'lm_input' && activeUiGroup) {
          const minCh = (activeUiGroup - 1) * 4 + 1;
          const maxCh = activeUiGroup * 4;
          for (let k = minCh; k <= maxCh; k++) {
            if (cId === `UI_CH_${k}`) isThisChain = true;
          }
        }
        if (isThisChain || xRayEnabled) {
          line.visible = true;
          line.material.color.setHex(isThisChain ? 0xfacc15 : 0x38bdf8);
          line.material.opacity = isThisChain ? 0.95 : 0.45;
        } else {
          line.visible = false;
        }
      });
    }

    function getDefectActionsForComponent(comp) {
      const cat = comp.category || '';
      const sec = comp.sectionKey || '';
      const isFct = comp.boardFamily === 'fct' || String(comp.id || '').startsWith('FCT_');

      // 0. FCT-specific sections
      if (cat === 'fct_fpc') {
        return [
          'فحص مسار الشاشة والفلاتة (FPC / LCD Check)',
          'تغيير كونكتور FPC (J1)',
          'إعادة لحام (Re-solder)',
          'استبدال مكون (Replace Component)',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }
      if (cat === 'fct_power') {
        return [
          'فحص جهود الباور 5V / 3.3V (Power Rail Check)',
          'تغيير آي سي (Replace IC - TPS54202 / AMS1117)',
          'تغيير ملف الطاقة L1 (Replace L1)',
          'استبدال مكون (Replace Component)',
          'إعادة لحام (Re-solder)',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }
      if (cat === 'fct_rtc') {
        return [
          'فحص دائرة RTC والبطارية (BT1 / Y1 Check)',
          'تغيير آي سي (Replace IC - DS1307 / AT24C32)',
          'تغيير قاعدة البطارية BT1 / كريستالة Y1',
          'استبدال مكون (Replace Component)',
          'إعادة لحام (Re-solder)',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }
      if (cat === 'fct_touch_led') {
        return [
          'فحص استجابة اللمس والإضاءة (Touch & LED Check)',
          'تغيير لمبة LED (D8..D16)',
          'تغيير مقاومة 2kΩ (R36..R40)',
          'استبدال مكون (Replace Component)',
          'إعادة لحام (Re-solder)',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }
      if (cat === 'fct_ic') {
        return [
          'تغيير آي سي (Replace IC - PCF8574 / LM324 / SC05B)',
          'استبدال مكون (Replace Component)',
          'إعادة لحام (Re-solder)',
          'فحص المسار والمقاومات المحيطة',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }

      // 1. Relay Section / Points (IMB / ODC / IOTC) — linked to ODC-4L BOM
      if (cat === 'relay_section' || (!isFct && sec === 'relays')) {
        return [
          'تغيير Relay (932-5VDC-SL-A 10A/0.2W)',
          'تغيير Transistor (MMBT2222A / U4..U20 / Q*)',
          'تغيير Resistor (0805 SMD — R*)',
          'تغيير Capacitor (0.1uF — C*)',
          'تغيير IC (U7 — 74HC164 Shift Register)',
          'تغيير Diode (M7 / SS34)',
          'إعادة لحام (Re-solder)',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }

      // 2. Analog Output Section / Points — linked to ODC-4L BOM (U13 / U14 LM324NSRG4)
      if (cat === 'ao_terminal' || cat === 'lm_output' || (!isFct && sec === 'ao')) {
        return [
          'تغيير IC / Op-Amp (U13 / U14 — LM324NSRG4)',
          'تغيير Resistor (0805 SMD — R*)',
          'تغيير Capacitor (0.1uF / 4.7uF — C*)',
          'إعادة لحام (Re-solder)',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }

      // 3. Analog Input LM Chips (U1 / U2 / U3 — LM324NSRG4)
      if (cat === 'lm_input') {
        const lmRef = comp.ref || 'U1/U2/U3';
        return [
          `تغيير LM (${lmRef} — LM324NSRG4)`,
          'تغيير Capacitor (0.1uF — C*)',
          'تغيير [Placeholder: SB — غير موجود في BOM الحالي، يرجى التأكيد]',
          'إعادة لحام (Re-solder)',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }

      // 4. Universal Input Terminals (AI / DI / NTC) — linked to ODC-4L BOM
      if (cat === 'ui_terminal' || cat === 'universal_point') {
        const grpNum = comp.uiGroup || (comp.channelNum ? Math.ceil(comp.channelNum / 4) : 1);
        const lmRef = grpNum === 1 ? 'U1' : (grpNum === 2 ? 'U2' : 'U3');
        return [
          `تغيير LM (${lmRef} — LM324NSRG4)`,
          'تغيير Capacitor (0.1uF — C*)',
          'تغيير [Placeholder: SB — غير موجود في BOM الحالي، يرجى التأكيد]',
          'تغيير Transistor (S8550 / MMBT2222A)',
          'تغيير Resistor (10K / 20K / 4.7K / 1K)',
          'تغيير Diode (BZT52C3V6S / M7 / SS34)',
          'إعادة لحام (Re-solder)',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }

      // 5. Back Conditioning 12CH (DI & NTC & Protection) — linked to ODC-4L BOM
      if (cat === 'back_transistor' || cat === 'back_resistor_net' || cat === 'back_diode' || cat === 'back_pins') {
        return [
          'تغيير Transistor (S8550 / MMBT2222A)',
          'تغيير Resistor (10K / 20K / 4.7K / 1K)',
          'تغيير Capacitors (0.1uF — C*)',
          'تغيير Diode (BZT52C3V6S / M7 / SS34)',
          'إعادة لحام (Re-solder)',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }

      // 6. Raspberry / Communication / Logic ICs (74HC04, MAX3485, Connectors)
      if (cat === 'ic_74hc04' || cat === 'ic_rs485') {
        return [
          'تغيير آي سي (Replace IC - MAX3485 / 74HC04)',
          'فحص / إصلاح مسار الاتصال (Check / Fix Comms Path)',
          'استبدال مكون (Replace Component)',
          'إعادة لحام (Re-solder)',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }
      if (cat === 'raspberry_comms' || (!isFct && sec === 'center')) {
        return [
          'تغيير كونكتور الراسبيري / الاتصال (Replace Connector)',
          'فحص / إصلاح مسار الاتصال (Check / Fix Comms Path)',
          'استبدال مكون (Replace Component)',
          'إعادة لحام (Re-solder)',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }

      // 7. ESP32 Module & Voltage Regulators
      if (cat === 'esp32_module' || cat === 'reg_sot223' || (!isFct && sec === 'esp')) {
        return [
          'تغيير آي سي (Replace IC / ESP / Regulator)',
          'استبدال مكون (Replace Component)',
          'إعادة لحام (Re-solder)',
          'فحص تغذية 3.3V / 5V',
          'إرسال للصيانة (Send to Maintenance)'
        ];
      }

      // 8. SMD Passives / Fuses / Diodes / Any other component on board
      return [
        'استبدال مكون (Replace Component)',
        'إعادة لحام (Re-solder)',
        'تغيير آي سي (Replace IC)',
        'تغيير مكثف / مقاومة / دايود (Replace SMD Part)',
        'مكون مفقود / محروق (Missing / Burnt)',
        'إرسال للصيانة (Send to Maintenance)'
      ];
    }

    function openTooltipForComponent(comp) {
      selectedComp = comp;
      comp.pulseTimer = 1.0;
      refreshHighlights();
      // Always hide small floating bubble when host handles interactive Action Modal
      if (tooltipEl) tooltipEl.style.display = 'none';
      const activeDefs = getActiveDefectsForComp(comp.id);
      let chainComps = [];
      if (comp.chainId) {
        chainComps = interactiveComponents
          .filter((c) => c.chainId === comp.chainId || (comp.uiGroup && c.category === 'lm_input' && c.uiGroup === comp.uiGroup))
          .map((c) => ({ id: c.id, code: c.code, name: c.name, side: c.side }));
      } else if (comp.category === 'lm_input' && comp.uiGroup) {
        chainComps = interactiveComponents
          .filter((c) => c.id === comp.id || (c.category === 'ui_terminal' && c.uiGroup === comp.uiGroup))
          .map((c) => ({ id: c.id, code: c.code, name: c.name, side: c.side }));
      } else if (comp.aoGroup) {
        chainComps = interactiveComponents
          .filter((c) => c.aoGroup === comp.aoGroup)
          .map((c) => ({ id: c.id, code: c.code, name: c.name, side: c.side }));
      }
      onComponentSelected(comp, activeDefs, getDefectActionsForComponent(comp), chainComps);
    }

    function closeTooltip() {
      selectedComp = null;
      if (tooltipEl) tooltipEl.style.display = 'none';
      refreshHighlights();
      if (typeof options.onCloseTooltip === 'function') {
        options.onCloseTooltip();
      }
    }

    // =========================================================================
    // SMOOTH CAMERA TWEENING & GROUNDED POINTER INTERACTION
    // =========================================================================
    let camAnim = null;
    let currentSideView = 'top';

    function startCameraTween(endPosArr, endTargetArr, durationMs = 420) {
      camAnim = {
        startPos: camera.position.clone(),
        endPos: new THREE.Vector3(endPosArr[0], endPosArr[1], endPosArr[2]),
        startTarget: controls.target.clone(),
        endTarget: new THREE.Vector3(endTargetArr[0], endTargetArr[1], endTargetArr[2]),
        startTime: performance.now(),
        duration: durationMs
      };
    }

    controls.addEventListener('start', () => {
      camAnim = null;
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const activePointers = new Map(); // pointerId -> { x, y, time }
    let tapStart = null;
    let touchTapStart = null;
    let lastTapHandledAt = 0;

    function getVisibleRaycastTargets() {
      return Array.from(meshToComponent.keys()).filter((m) => {
        let p = m;
        while (p) { if (p.visible === false) return false; p = p.parent; }
        return true;
      });
    }

    function pickBestHit(hits) {
      if (!hits || hits.length === 0) return null;
      const solid = hits.find((h) => !h.object.userData || !h.object.userData.isHitBox);
      return solid || hits[0];
    }

    function handleCanvasTapAt(clientX, clientY, sourceEvent) {
      const now = performance.now();
      if (now - lastTapHandledAt < 220) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;

      // Ensure camera projection matches latest canvas aspect
      if (container.clientWidth > 0 && container.clientHeight > 0 &&
          Math.abs(camera.aspect - (container.clientWidth / container.clientHeight)) > 0.02) {
        handleResize();
      }

      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(getVisibleRaycastTargets(), false);
      const bestHit = pickBestHit(hits);

      if (bestHit) {
        const comp = meshToComponent.get(bestHit.object);
        if (comp) {
          lastTapHandledAt = now;
          if (sourceEvent && typeof sourceEvent.stopPropagation === 'function') sourceEvent.stopPropagation();
          openTooltipForComponent(comp);
          return;
        }
      }

      const activeBoardMesh = boardMode === 'fct_v28' ? fctBoardMesh : boardMesh;
      const boardHits = raycaster.intersectObject(activeBoardMesh, false);
      if (boardHits.length > 0) {
        lastTapHandledAt = now;
        if (sourceEvent && typeof sourceEvent.stopPropagation === 'function') sourceEvent.stopPropagation();
        const localPt = pcbGroup.worldToLocal(boardHits[0].point.clone());
        if (boardMode === 'shared_imb' && localPt.y < 0 && localPt.z > 1.2 && localPt.z < 4.5 && localPt.x <= 0.9) {
          let bestIdx = 0;
          let bestDist = Infinity;
          backChannelMeta.forEach((m, idx) => {
            const d = Math.abs(localPt.x - m.bx);
            if (d < bestDist) { bestDist = d; bestIdx = idx; }
          });
          if (bestDist <= 0.55) {
            const chComp = interactiveComponents.find((c) => c.id === `BACK_CH${bestIdx + 1}_QA`);
            if (chComp) {
              openTooltipForComponent(chComp);
              return;
            }
          }
        }

        // General board point fallback so clicking ANY point on the PCB opens the contextual inspection/repair modal
        const side = localPt.y < 0 ? 'bottom' : 'top';
        const rx = localPt.x.toFixed(1);
        const rz = localPt.z.toFixed(1);
        let zSec = 'center', zName = 'نقطة فحص عامة على البوردة', zCat = 'general_point';
        if (boardMode === 'shared_imb') {
          if (side === 'bottom') {
            zSec = 'bottom'; zName = 'نقطة فحص بالخلف (Back PCB Point)'; zCat = 'universal_point';
          } else if (localPt.x < -3.3 && localPt.z < -1.5) {
            zSec = 'ao'; zName = 'نقطة فحص في قسم Analog Output'; zCat = 'ao_terminal';
          } else if (localPt.x >= -3.3 && localPt.x <= 4.3 && localPt.z < -0.5) {
            zSec = 'relays'; zName = 'نقطة فحص في قسم Relays'; zCat = 'relay_section';
          } else if (localPt.x < -3.3 && localPt.z >= -1.5 && localPt.z < 1.6) {
            zSec = 'esp'; zName = 'نقطة فحص جوار ESP32'; zCat = 'esp32_module';
          } else if (localPt.x < -0.6 && localPt.z >= 1.6) {
            zSec = 'ui'; zName = 'نقطة فحص في قسم Universal / Analog Input'; zCat = 'ui_terminal';
          } else if (localPt.x >= -0.6 && localPt.x <= 3.3 && localPt.z >= -0.5) {
            zSec = 'center'; zName = 'نقطة فحص في قسم Raspberry / الاتصال'; zCat = 'raspberry_comms';
          } else {
            zSec = 'power'; zName = 'نقطة فحص في قسم Power / RTC'; zCat = 'passive_power';
          }
        } else if (boardMode === 'fct_v28') {
          if (side === 'bottom') {
            zSec = 'bottom'; zName = 'نقطة فحص بالوجه الأمامي للشاشة واللمس (FCT Front)'; zCat = 'fct_touch_led';
          } else if (localPt.x > 1.8 && localPt.z < -0.5) {
            zSec = 'power'; zName = 'نقطة فحص في قسم الباور والبطارية (FCT Power/RTC)'; zCat = 'fct_power';
          } else if (localPt.z > 3.8) {
            zSec = 'ui'; zName = 'نقطة فحص في صف مقاومات اللمس R36..R40'; zCat = 'fct_touch_led';
          } else if (localPt.x < -1.2 && localPt.z < 0.2) {
            zSec = 'esp'; zName = 'نقطة فحص جوار U22 ESP32'; zCat = 'esp32_module';
          } else if (Math.abs(localPt.x - 0.7) < 1.8 && Math.abs(localPt.z) < 0.9) {
            zSec = 'relays'; zName = 'نقطة فحص في منطقة كونكتور J1 FPC'; zCat = 'fct_fpc';
          } else {
            zSec = 'center'; zName = 'نقطة فحص في قسم الآيسيهات (FCT ICs)'; zCat = 'fct_ic';
          }
        }
        const synthComp = {
          id: `PCB_PT_${side.toUpperCase()}_${rx}_${rz}`,
          name: `${zName} (${rx}, ${rz})`,
          code: `PT(${rx},${rz})`,
          ref: `PT(${rx},${rz})`,
          value: side === 'bottom' ? 'Back Side Surface Point' : 'Front Side Surface Point',
          footprint: 'PCB Point',
          section: zName,
          sectionKey: zSec,
          category: zCat,
          side,
          roleSummary: 'نقطة مخصصة على سطح اللوحة: اختر الإجراء أو العطل المطلوب (تغيير الكومبوننت، إعادة لحام، أو إجراء القسم) وسيتم حفظها وربطها بسجل الصيانة.'
        };
        selectedComp = null;
        refreshHighlights();
        const activeDefs = getActiveDefectsForComp(synthComp.id);
        onComponentSelected(synthComp, activeDefs, getDefectActionsForComponent(synthComp), []);
        return;
      }
      closeTooltip();
    }

    renderer.domElement.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      const now = performance.now();
      activePointers.forEach((v, k) => { if (now - v.time > 4500) activePointers.delete(k); });
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, time: now });
      if (activePointers.size === 1) {
        tapStart = { id: e.pointerId, x: e.clientX, y: e.clientY, time: now, multi: false };
      } else if (tapStart) {
        tapStart.multi = true;
      }
    }, { capture: true });

    const onGlobalPointerEnd = (e) => {
      const wasTracked = activePointers.has(e.pointerId);
      activePointers.delete(e.pointerId);
      if (!tapStart || e.pointerId !== tapStart.id) return;
      const start = tapStart;
      tapStart = null;
      if (!wasTracked || start.multi || e.type === 'pointercancel') return;
      const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      const elapsed = performance.now() - start.time;
      if (dist <= 20 && elapsed <= 900) {
        handleCanvasTapAt(e.clientX, e.clientY, e);
      }
    };
    window.addEventListener('pointerup', onGlobalPointerEnd, { capture: true });
    window.addEventListener('pointercancel', onGlobalPointerEnd, { capture: true });

    renderer.domElement.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length === 1) {
        touchTapStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: performance.now(), multi: false };
      } else if (touchTapStart) {
        touchTapStart.multi = true;
      }
    }, { capture: true, passive: true });

    renderer.domElement.addEventListener('touchend', (e) => {
      if (!touchTapStart) return;
      const start = touchTapStart;
      touchTapStart = null;
      if (start.multi || !e.changedTouches || e.changedTouches.length === 0) return;
      const t = e.changedTouches[0];
      const dist = Math.hypot(t.clientX - start.x, t.clientY - start.y);
      if (dist <= 20 && performance.now() - start.time <= 900) {
        handleCanvasTapAt(t.clientX, t.clientY, e);
      }
    }, { capture: true, passive: true });

    renderer.domElement.addEventListener('click', (e) => {
      if (!tapStart && activePointers.size === 0) {
        handleCanvasTapAt(e.clientX, e.clientY, e);
      }
    }, { capture: true });

    renderer.domElement.addEventListener('pointermove', (e) => {
      if (e.buttons > 0) {
        renderer.domElement.style.cursor = 'grabbing';
        return;
      }
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const targets = Array.from(meshToComponent.keys()).filter((m) => {
        let p = m;
        while (p) { if (p.visible === false) return false; p = p.parent; }
        return true;
      });
      const hits = raycaster.intersectObjects(targets, false);
      const nextHover = hits.length > 0 ? meshToComponent.get(hits[0].object) : null;
      if (nextHover !== hoveredComp) {
        hoveredComp = nextHover;
        refreshHighlights();
      }
      renderer.domElement.style.cursor = hoveredComp ? 'pointer' : 'grab';
    });

    function resetView() {
      closeTooltip();
      activeSectionHighlight = null;
      refreshHighlights();
      currentSideView = 'top';
      startCameraTween(DEFAULT_CAM_POS, DEFAULT_TARGET, 400);
    }

    function focusView(preset) {
      closeTooltip();
      const isFct = boardMode === 'fct_v28';
      const presets = isFct ? {
        all:    { pos: [0, 15.8, 11.2],      target: [0, 0, 0],          side: 'top',    hl: null },
        front:  { pos: [0, 16.5, 6.2],       target: [0, 0, 0],          side: 'top',    hl: null },
        ao:     { pos: [2.2, 9.2, 4.6],      target: [2.0, 0, 1.4],      side: 'top',    hl: 'center' },
        ics:    { pos: [0.8, 9.2, 5.4],      target: [0.8, 0, 1.6],      side: 'top',    hl: 'center' },
        fpc:    { pos: [0.5, 8.8, 4.0],      target: [0.5, 0, 0.2],      side: 'top',    hl: 'relays' },
        relays: { pos: [0.5, 8.8, 4.0],      target: [0.5, 0, 0.2],      side: 'top',    hl: 'relays' },
        touch:  { pos: [0, 8.6, 8.4],        target: [0, 0, 4.4],        side: 'top',    hl: 'ui' },
        ui:     { pos: [0, 8.6, 8.4],        target: [0, 0, 4.4],        side: 'top',    hl: 'ui' },
        esp:    { pos: [-2.4, 8.4, 1.8],     target: [-2.4, 0, -2.0],    side: 'top',    hl: 'esp' },
        comms:  { pos: [0.5, 8.8, 5.4],      target: [0.5, 0, 1.8],      side: 'top',    hl: 'center' },
        power:  { pos: [3.8, 8.8, 1.2],      target: [3.6, 0, -2.4],     side: 'top',    hl: 'power' },
        rtc:    { pos: [3.8, 8.8, 1.2],      target: [3.6, 0, -2.4],     side: 'top',    hl: 'power' },
        bottom: { pos: [0, -16.8, -10.6],    target: [0, 0, 0],          side: 'bottom', hl: 'bottom' }
      } : {
        all:    { pos: DEFAULT_CAM_POS,      target: DEFAULT_TARGET,     side: 'top',    hl: null },
        front:  { pos: [0, 17.0, 7.2],       target: [0, 0, 0],          side: 'top',    hl: null },
        ao:     { pos: [-5.5, 8.6, -1.2],    target: [-5.4, 0, -3.5],    side: 'top',    hl: 'ao' },
        relays: { pos: [0.4, 9.2, -0.2],     target: [0.4, 0, -2.7],     side: 'top',    hl: 'relays' },
        ui:     { pos: [-3.9, 8.8, 8.6],     target: [-3.9, 0, 3.6],     side: 'top',    hl: 'ui' },
        esp:    { pos: [-5.6, 7.4, 3.8],     target: [-5.8, 0, 0.4],     side: 'top',    hl: 'esp' },
        comms:  { pos: [0.5, 8.8, 5.4],      target: [0.5, 0, 2.0],      side: 'top',    hl: 'center' },
        power:  { pos: [5.9, 8.8, 3.2],      target: [5.8, 0, -0.6],     side: 'top',    hl: 'power' },
        bottom: { pos: [0, -16.8, 10.6],     target: [0, 0, 0],          side: 'bottom', hl: 'bottom' }
      };
      const p = presets[preset] || presets.all;
      currentSideView = p.side || 'top';
      activeSectionHighlight = p.hl;
      refreshHighlights();
      startCameraTween(p.pos, p.target, 420);
    }

    function flipSide() {
      const targetSide = camera.position.y >= 0 ? 'bottom' : 'front';
      focusView(targetSide);
      return targetSide === 'bottom' ? 'bottom' : 'top';
    }

    function clearHighlights() {
      activeSectionHighlight = null;
      selectedComp = null;
      refreshHighlights();
    }

    function setXRay(enabled) {
      xRayEnabled = !!enabled;
      const op = xRayEnabled ? 0.34 : 1.0;
      [topMat, botMat, edgeMat, fctTopMat, fctBotMat].forEach((m) => {
        m.opacity = op;
        m.depthWrite = !xRayEnabled;
        m.needsUpdate = true;
      });
      refreshHighlights();
      return xRayEnabled;
    }

    function setOverlay(side, visible, opacity, customDataUrl) {
      const mat = side === 'bottom' ? bottomOverlayMat : topOverlayMat;
      if (customDataUrl) {
        texLoader.load(customDataUrl, (tex) => {
          mat.map = tex;
          mat.visible = true;
          mat.opacity = opacity != null ? opacity : 0.78;
          mat.needsUpdate = true;
        });
        return;
      }
      mat.visible = !!visible;
      if (opacity != null) mat.opacity = opacity;
      mat.needsUpdate = true;
    }

    function focusComponentById(compId) {
      const pool = interactiveComponents.filter((c) => isCompActiveOnCurrentBoard(c));
      let comp = pool.find((c) => c.id === compId || c.ref === compId || c.code === compId);
      if (!comp) {
        const up = String(compId || '').toUpperCase();
        comp = pool.find((c) => (c.ref || '').toUpperCase() === up || (c.id || '').toUpperCase() === ('FCT_' + up));
      }
      if (!comp) return false;

      const wp = new THREE.Vector3();
      comp.group.getWorldPosition(wp);
      if (wp.lengthSq() < 0.01) {
        const box = new THREE.Box3().setFromObject(comp.group);
        box.getCenter(wp);
      }

      if (comp.side === 'bottom') {
        currentSideView = 'bottom';
        const dz = boardMode === 'fct_v28' ? -4.2 : 4.2;
        startCameraTween([wp.x, wp.y - 6.2, wp.z + dz], [wp.x, wp.y, wp.z], 400);
      } else {
        currentSideView = 'top';
        startCameraTween([wp.x, wp.y + 6.2, wp.z + 4.2], [wp.x, wp.y, wp.z], 400);
      }
      openTooltipForComponent(comp);
      return true;
    }

    function getComponentsInventory(sideFilter) {
      return interactiveComponents
        .filter((c) => isCompActiveOnCurrentBoard(c) && (!sideFilter || c.side === sideFilter))
        .map((c) => ({
          id: c.id, name: c.name, code: c.code, ref: c.ref, value: c.value, footprint: c.footprint, mpn: c.mpn,
          pin1Info: c.pin1Info, partType: c.partType, section: c.section, category: c.category, side: c.side,
          channelNum: c.channelNum, roleSummary: c.roleSummary
        }));
    }

    function handleResize() {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    }
    window.addEventListener('resize', handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => handleResize()).observe(container);
    }

    function animate() {
      requestAnimationFrame(animate);
      if (!container || container.clientWidth === 0 || container.clientHeight === 0 || container.offsetParent === null) {
        return;
      }

      if (camAnim) {
        const elapsed = performance.now() - camAnim.startTime;
        const p = Math.min(1, elapsed / camAnim.duration);
        const ease = 1 - Math.pow(1 - p, 3);
        camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
        controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
        if (p >= 1) camAnim = null;
      }

      controls.update();
      controls.target.x = Math.max(-9.0, Math.min(9.0, controls.target.x));
      controls.target.y = Math.max(-2.5, Math.min(2.5, controls.target.y));
      controls.target.z = Math.max(-6.5, Math.min(6.5, controls.target.z));

      pulseClock += 0.06;
      interactiveComponents.forEach((comp) => {
        if (!isCompActiveOnCurrentBoard(comp)) return;
        if (comp.pulseTimer > 0) {
          comp.pulseTimer = Math.max(0, comp.pulseTimer - 0.04);
          const s = 1 + Math.sin(comp.pulseTimer * Math.PI) * 0.14;
          comp.group.scale.set(s, s, s);
        } else {
          comp.group.scale.set(1, 1, 1);
        }

        const active = getActiveDefectsForComp(comp.id);
        if (active.length > 0) {
          const glow = 0.45 + Math.sin(pulseClock * 1.4) * 0.25;
          comp.baseMaterials.forEach((_, mesh) => {
            mesh.material.emissiveIntensity = glow;
          });
        }
      });

      renderer.render(scene, camera);
    }
    animate();

    function clearDynamicComponents() {
      for (let i = interactiveComponents.length - 1; i >= 0; i--) {
        if (interactiveComponents[i].isDynamic) {
          const comp = interactiveComponents[i];
          comp.group.traverse((child) => {
            if (child.isMesh) meshToComponent.delete(child);
          });
          dynamicGroup.remove(comp.group);
          interactiveComponents.splice(i, 1);
        }
      }
      if (selectedComp && selectedComp.isDynamic) closeTooltip();
      refreshHighlights();
    }

    function addCustomComponent(spec) {
      if (!spec || !spec.id) return null;
      const wx = Math.max(-BOARD_W / 2 + 0.5, Math.min(BOARD_W / 2 - 0.5, parseFloat(spec.x) || 0));
      const wz = Math.max(-BOARD_D / 2 + 0.5, Math.min(BOARD_D / 2 - 0.5, parseFloat(spec.z) || 0));
      const side = spec.side === 'bottom' ? 'bottom' : 'top';
      let meshGroup = null;
      const colHex = parseInt((spec.color || '0x1e293b').replace('#', ''), 16) || 0x1e293b;

      if (spec.shape === 'terminal') {
        meshGroup = createTerminalBlock(wx, wz, colHex || 0x2563eb, spec.code || spec.name, 0.46, 0.68, 0.56);
      } else if (spec.shape === 'relay') {
        meshGroup = createBoxCap(wx, wz, 0x18181b, 0.84, 0.76, 1.42);
      } else if (spec.shape === 'cap_elec') {
        meshGroup = createElectrolyticCap(wx, wz);
      } else if (spec.shape === 'cap_box') {
        meshGroup = createBoxCap(wx, wz, colHex || 0xfacc15, 0.85, 0.48, 0.44);
      } else if (spec.shape === 'smd') {
        meshGroup = createSmdPart(wx, wz, 0.28, 0.09, 0.14, colHex || 0xb48a4e);
      } else {
        meshGroup = createIcChip(wx, wz, 0.86, 0.56, spec.code || spec.ref || 'IC');
      }

      if (side === 'bottom') {
        meshGroup.position.y = -BOARD_H / 2;
        meshGroup.scale.y *= -1;
      }

      const comp = registerComponent({
        id: spec.id,
        name: spec.name || spec.code || 'مكون مخصص',
        code: spec.code || spec.ref || spec.id,
        ref: spec.ref || spec.code || spec.id,
        value: spec.value || '',
        footprint: spec.footprint || 'Custom 3D',
        mpn: spec.mpn || '',
        section: `مكون مخصص (${side === 'bottom' ? 'الخلف' : 'الوجه'})`,
        sectionKey: side === 'bottom' ? 'bottom' : 'center',
        category: spec.category || 'custom_part',
        side,
        boardFamily: 'shared',
        isDynamic: true,
        pulseOnCreate: true,
        anchorY: side === 'bottom' ? -0.55 : 0.65
      }, meshGroup, dynamicGroup);
      refreshHighlights();
      return comp;
    }

    function setCustomComponents(list) {
      clearDynamicComponents();
      (Array.isArray(list) ? list : []).forEach((spec) => addCustomComponent(spec));
      refreshHighlights();
    }

    function buildComponentsFromPhoto(dataUrl, side) {
      const targetSide = side === 'bottom' ? 'bottom' : 'top';
      return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          setOverlay(targetSide, true, 0.45, dataUrl);
          const W = 120, H = 80;
          const off = document.createElement('canvas');
          off.width = W; off.height = H;
          const ctx = off.getContext('2d');
          ctx.drawImage(img, 0, 0, W, H);
          const pixels = ctx.getImageData(0, 0, W, H).data;
          clearDynamicComponents();

          const cols = 16, rows = 10;
          const cellW = Math.floor(W / cols);
          const cellH = Math.floor(H / rows);
          let addedCount = 0;

          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              let sumR = 0, sumG = 0, sumB = 0, darkPx = 0, brightPx = 0, warmPx = 0, bluePx = 0, n = 0;
              for (let py = r * cellH; py < (r + 1) * cellH; py++) {
                for (let px = c * cellW; px < (c + 1) * cellW; px++) {
                  const idx = (py * W + px) * 4;
                  const R = pixels[idx], G = pixels[idx + 1], B = pixels[idx + 2];
                  sumR += R; sumG += G; sumB += B; n++;
                  const lum = 0.299 * R + 0.587 * G + 0.114 * B;
                  if (lum < 58 && G < 78) darkPx++;
                  if (lum > 188 && Math.abs(R - B) < 35) brightPx++;
                  if (R > 165 && G > 110 && B < 95) warmPx++;
                  if (B > 150 && B > G + 20 && B > R + 35) bluePx++;
                }
              }
              const avgR = sumR / n, avgG = sumG / n, avgB = sumB / n;
              if (avgG > avgR * 1.22 && avgG > avgB * 1.18 && darkPx < n * 0.28 && brightPx < n * 0.25) continue;

              const wx = -BOARD_W / 2 + ((c + 0.5) / cols) * (BOARD_W - 0.8) + 0.4;
              const wz = -BOARD_D / 2 + ((r + 0.5) / rows) * (BOARD_D - 0.8) + 0.4;
              const isFlip = targetSide === 'bottom';
              let meshGroup = null, label = '', code = `SCAN-${r + 1}-${c + 1}`, anchorH = 0.55;

              if (bluePx > n * 0.22) {
                meshGroup = createTerminalBlock(wx, wz, 0x2563eb, code, 0.45, 0.65, 0.52);
                label = `روزيتا / مكثف أزرق مكتشف (${code})`; anchorH = 0.72;
              } else if (warmPx > n * 0.22) {
                meshGroup = createBoxCap(wx, wz, 0xeab308, 0.62, 0.44, 0.42);
                label = `مكثف / عنصر أصفر مكتشف (${code})`; anchorH = 0.62;
              } else if (brightPx > n * 0.30) {
                meshGroup = createElectrolyticCap(wx, wz);
                meshGroup.scale.set(0.68, 0.68, 0.68);
                label = `مكثف / ملف معدني مكتشف (${code})`; anchorH = 0.85;
              } else if (darkPx > n * 0.32) {
                meshGroup = createIcChip(wx, wz, 0.72, 0.52, code);
                label = `آي سي / ريليه مكتشف (${code})`; anchorH = 0.45;
              }

              if (meshGroup && addedCount < 32) {
                if (isFlip) {
                  meshGroup.position.y = -BOARD_H / 2;
                  meshGroup.scale.y *= -1;
                  anchorH = -Math.abs(anchorH);
                }
                registerComponent({
                  id: `DYN_${targetSide.toUpperCase()}_${r}_${c}`, name: label, code, ref: code,
                  section: `مكون مضاف من الصورة (${targetSide === 'bottom' ? 'الخلف' : 'الوجه'})`,
                  sectionKey: targetSide === 'bottom' ? 'bottom' : 'center',
                  category: 'scanned_part', side: targetSide, boardFamily: 'shared',
                  isDynamic: true, pulseOnCreate: true, anchorY: anchorH
                }, meshGroup, dynamicGroup);
                addedCount++;
              }
            }
          }
          refreshHighlights();
          resolve({ addedCount, side: targetSide });
        };
        img.onerror = () => resolve({ addedCount: 0, side: targetSide });
        img.src = dataUrl;
      });
    }

    const defectPinGroup = new THREE.Group();
    pcbGroup.add(defectPinGroup);

    function clearDefectPins() {
      for (let i = interactiveComponents.length - 1; i >= 0; i--) {
        if (interactiveComponents[i].isDefectMarker) {
          const comp = interactiveComponents[i];
          comp.group.traverse((child) => {
            if (child.isMesh) meshToComponent.delete(child);
          });
          defectPinGroup.remove(comp.group);
          interactiveComponents.splice(i, 1);
        }
      }
    }

    function syncDefectPins() {
      clearDefectPins();
      const seen = new Set();
      defects.forEach((d) => {
        if (!d || d.status === 'تم الإصلاح' || !d.componentId) return;
        if (seen.has(d.componentId)) return;
        const exists = interactiveComponents.some((c) => c.id === d.componentId);
        if (exists) return;
        const m = /^PCB_PT_(TOP|BOTTOM)_(-?\d+(?:\.\d+)?)_(-?\d+(?:\.\d+)?)$/.exec(d.componentId);
        if (!m) return;
        seen.add(d.componentId);
        const side = m[1] === 'BOTTOM' ? 'bottom' : 'top';
        const px = parseFloat(m[2]) || 0;
        const pz = parseFloat(m[3]) || 0;
        const markerG = new THREE.Group();
        markerG.position.set(px, side === 'bottom' ? -BOARD_H / 2 - 0.12 : BOARD_H / 2 + 0.12, pz);
        const sphere = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 16, 16),
          new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.75, roughness: 0.25 })
        );
        markerG.add(sphere);
        registerComponent({
          id: d.componentId,
          name: d.componentName || `نقطة فحص (${px}, ${pz})`,
          code: `PT(${px},${pz})`,
          ref: `PT(${px},${pz})`,
          section: d.section || 'نقطة فحص على البوردة',
          sectionKey: side === 'bottom' ? 'bottom' : 'center',
          category: side === 'bottom' ? 'universal_point' : 'general_point',
          side,
          isDynamic: true,
          isDefectMarker: true,
          anchorY: side === 'bottom' ? -0.45 : 0.45
        }, markerG, defectPinGroup);
      });
    }

    function setBoardModelLabel(label) {
      const prevMode = boardMode;
      currentBoardLabel = label || 'IMB-142';
      applyBoardVisibility();
      if (prevMode !== boardMode) {
        resetView();
      }
    }

    applyBoardVisibility();

    return {
      setMode(newMode) { mode = newMode; closeTooltip(); },
      setDefects(newDefects) {
        defects = Array.isArray(newDefects) ? newDefects : [];
        syncDefectPins();
        refreshHighlights();
      },
      focusView,
      resetView,
      flipSide,
      clearHighlights,
      focusComponentById,
      setXRay,
      getComponentsInventory,
      setOverlay,
      buildComponentsFromPhoto,
      clearDynamicComponents,
      addCustomComponent,
      setCustomComponents,
      setBoardModelLabel,
      getBoardLayoutKind() { return boardMode; },
      resize: handleResize,
      closeTooltip
    };
  }

  global.Imb3dEngine = { create: createImb3dEngine };
})(window);
