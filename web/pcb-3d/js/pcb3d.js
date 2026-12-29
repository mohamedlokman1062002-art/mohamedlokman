/**
 * ONAS TECH - Interactive 3D IMB-142 PCB Engine (Three.js + OrbitControls)
 * Maps all IMB-142 sections:
 *  A. Top-Left: 8 Green Analog Output Terminals + Black GND + 2 LM Output ICs
 *  B. Top-Middle: 8 Red/Orange Terminals + 8 Black Relays + 8 Diodes + Transistors/Resistors/Driver ICs
 *  C. Bottom-Left: 12 Blue Universal Inputs (3x4 + 3 Black GND) + 3 LM Input ICs
 *  D. Right & Center: Regulators, Large Electrolytic Caps, Inductors 470, Yellow/Blue Caps, Connectors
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

    const topImgUrl = options.topImgUrl || 'assets/imb_top.jpg';
    const bottomImgUrl = options.bottomImgUrl || 'assets/imb_bottom.jpg';

    let mode = options.mode || 'inspection'; // 'inspection' | 'maintenance'
    let defects = Array.isArray(options.defects) ? options.defects : [];
    const onSelectDefect = options.onSelectDefect || function () {};
    const onMarkRepaired = options.onMarkRepaired || function () {};

    // Scene, Camera, Renderer
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1220);

    const DEFAULT_CAM_POS = [0, 16.5, 13.8];
    const DEFAULT_TARGET = [0, 0, 0];

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 120);
    camera.position.set(DEFAULT_CAM_POS[0], DEFAULT_CAM_POS[1], DEFAULT_CAM_POS[2]);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // OrbitControls handles Pan & Zoom; single-finger / left-drag rotates pcbGroup freely on X & Y without polar gimbal lock
    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.enableRotate = false;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.minDistance = 3.5;
    controls.maxDistance = 38;

    // Lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.76);
    scene.add(ambient);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.92);
    dirLight1.position.set(6, 15, 8);
    dirLight1.castShadow = true;
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x93c5fd, 0.48);
    dirLight2.position.set(-10, -10, -8);
    scene.add(dirLight2);

    const rimLight = new THREE.PointLight(0x34d399, 0.35, 34);
    rimLight.position.set(0, 9, -10);
    scene.add(rimLight);

    const bottomFillLight = new THREE.DirectionalLight(0xe2e8f0, 0.42);
    bottomFillLight.position.set(0, -14, 4);
    scene.add(bottomFillLight);

    // Subtle engineering grid floor below board with generous clearance
    const grid = new THREE.GridHelper(36, 36, 0x1e3a5f, 0x132038);
    grid.position.y = -4.2;
    scene.add(grid);

    // PCB Root Group
    const pcbGroup = new THREE.Group();
    scene.add(pcbGroup);

    const BOARD_W = 16.0;
    const BOARD_D = 10.8;
    const BOARD_H = 0.22;

    // Generate procedural PCB top silkscreen texture
    function makePcbCanvasTexture(isTop) {
      const c = document.createElement('canvas');
      c.width = 1600;
      c.height = 1080;
      const ctx = c.getContext('2d');

      // Base solder mask green
      ctx.fillStyle = '#0f6a37';
      ctx.fillRect(0, 0, c.width, c.height);

      // Copper traces pattern
      ctx.strokeStyle = 'rgba(28, 148, 78, 0.45)';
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

      if (isTop) {
        // White silkscreen outlines & branding
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 3;
        ctx.strokeRect(20, 20, 1560, 1040);

        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = 'bold 28px monospace';
        ctx.fillText(currentBoardLabel || 'IMB142V18GB', 1120, 195);
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText('ONAS TECH', 1360, 880);

        ctx.font = 'bold 18px monospace';
        ctx.fillText('AO1  AO2  AO3  AO4  GND  AO5  AO6  AO7  AO8', 65, 130);
        ctx.fillText('NO1 COM1 NO2 COM2 NO3 COM3 NO4 COM4 NO5 COM5 NO6 COM6 NO7 COM7 NO8 COM8', 460, 130);
        ctx.fillText('UI01 UI02 UI03 UI04 GND UI05 UI06 UI07 UI08 GND UI09 UI10 UI11 UI12 GND', 55, 955);
        ctx.fillText('A   B  WIFI1 GND WIFI2 GND GND', 785, 955);
        ctx.fillText('GO   G   E', 1345, 130);
        ctx.fillText('MODE 1 / MODE 2', 1140, 955);
        ctx.fillText('ESP32-WROOM (U10)', 65, 520);
        ctx.fillText('C49 C53 C33  R45', 220, 680);
      } else {
        // Back solder mask with 12-channel UI/DI/NTC silkscreen frames & copper trace routing
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(24, 24, 1552, 1032);

        // Copper traces running upward from 12 UI/DI/NTC channels
        ctx.strokeStyle = 'rgba(42, 178, 96, 0.55)';
        ctx.lineWidth = 3;
        for (let ch = 0; ch < 12; ch++) {
          const cx = 92 + ch * 54;
          ctx.beginPath();
          ctx.moveTo(cx, 690);
          ctx.lineTo(cx, 480 - (ch % 4) * 28);
          ctx.lineTo(cx + 80, 390 - (ch % 4) * 22);
          ctx.stroke();
        }

        // Gold test pads across upper-mid area
        ctx.fillStyle = '#eab308';
        for (let vx = 140; vx <= 1460; vx += 120) {
          for (let vy = 220; vy <= 560; vy += 130) {
            ctx.beginPath();
            ctx.arc(vx, vy, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Silkscreen outlines for 12 UI/DI/NTC repeating blocks
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 2;
        for (let ch = 0; ch < 12; ch++) {
          const bx = 50 + ch * 54;
          ctx.strokeRect(bx, 680, 46, 235);
        }

        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.font = 'bold 17px monospace';
        ctx.fillText('D36 D39 D41  C67 C69 D40  C68 D38  D37 C66  D35 C64  D34 C52', 180, 175);
        ctx.fillText('R123   R139   R131   R115   R82    R74    R67   [12CH UI / DI / NTC]', 60, 938);
        ctx.fillText('C86    C47    C81    C83    C85    C84    C82    C79    C50', 60, 995);
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.font = 'bold 22px monospace';
        ctx.fillText('ONAS TECH • BACK PCB (12CH UI / DI / NTC CONDITIONING)', 580, 520);
      }

      const tex = new THREE.CanvasTexture(c);
      tex.anisotropy = 4;
      return tex;
    }

    let currentBoardLabel = options.boardLabel || 'IMB-142';
    const topCanvasTex = makePcbCanvasTexture(true);
    const botTex = makePcbCanvasTexture(false);
    const topTex = topCanvasTex;
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x165b33, roughness: 0.65, transparent: true, opacity: 1.0 });
    const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.48, metalness: 0.08, transparent: true, opacity: 1.0 });
    const botMat = new THREE.MeshStandardMaterial({ map: botTex, roughness: 0.55, metalness: 0.06, transparent: true, opacity: 1.0 });

    const boardGeo = new THREE.BoxGeometry(BOARD_W, BOARD_H, BOARD_D);
    const boardMesh = new THREE.Mesh(boardGeo, [edgeMat, edgeMat, topMat, botMat, edgeMat, edgeMat]);
    boardMesh.receiveShadow = true;
    pcbGroup.add(boardMesh);

    // Corner mounting holes (gold rings)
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
      pcbGroup.add(ring);
    });

    // Reference Photo Overlay Planes (Top & Bottom)
    const texLoader = new THREE.TextureLoader();
    const topOverlayMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.0,
      visible: false,
      depthWrite: false
    });
    const topOverlayPlane = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W - 0.04, BOARD_D - 0.04), topOverlayMat);
    topOverlayPlane.rotation.x = -Math.PI / 2;
    topOverlayPlane.position.y = BOARD_H / 2 + 0.015;
    pcbGroup.add(topOverlayPlane);

    const bottomOverlayMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.0,
      visible: false,
      depthWrite: false
    });
    const bottomOverlayPlane = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W - 0.04, BOARD_D - 0.04), bottomOverlayMat);
    bottomOverlayPlane.rotation.x = Math.PI / 2;
    bottomOverlayPlane.position.y = -BOARD_H / 2 - 0.015;
    pcbGroup.add(bottomOverlayPlane);

    // Preload bundled reference images if available
    try {
      texLoader.load(topImgUrl, (tex) => { topOverlayMat.map = tex; topOverlayMat.needsUpdate = true; });
      texLoader.load(bottomImgUrl, (tex) => { bottomOverlayMat.map = tex; bottomOverlayMat.needsUpdate = true; });
    } catch (_) {}

    // Component Registry for Raycasting, Signal-Chain Highlighting & Defect Highlighting
    const interactiveComponents = [];
    const meshToComponent = new Map();
    const signalChainLines = new Map(); // chainId -> THREE.Line
    let selectedComp = null;
    let hoveredComp = null;
    let pulseClock = 0;
    let xRayEnabled = false;
    const onComponentSelected = options.onComponentSelected || function () {};

    function registerComponent(meta, groupMesh, targetParent) {
      const baseMaterials = new Map();
      const compObj = {
        id: meta.id,
        name: meta.name,
        code: meta.code || meta.id,
        partType: meta.partType || '',
        section: meta.section,
        category: meta.category,
        side: meta.side || 'top', // 'top' | 'bottom'
        chainId: meta.chainId || null,
        channelNum: meta.channelNum || null,
        roleSummary: meta.roleSummary || '',
        subParts: Array.isArray(meta.subParts) ? meta.subParts : [],
        channelDefault: meta.channelDefault || null,
        isDynamic: !!meta.isDynamic,
        group: groupMesh,
        baseMaterials,
        anchorY: meta.anchorY != null ? meta.anchorY : (meta.side === 'bottom' ? -0.6 : 0.7),
        pulseTimer: meta.pulseOnCreate ? 1.0 : 0
      };

      groupMesh.traverse((child) => {
        if (child.isMesh && child.material) {
          // Clone material per component so color/emissive changes stay isolated
          child.material = child.material.clone();
          baseMaterials.set(child, {
            color: child.material.color.clone(),
            emissive: child.material.emissive ? child.material.emissive.clone() : new THREE.Color(0x000000),
            emissiveIntensity: child.material.emissiveIntensity || 0
          });
          meshToComponent.set(child, compObj);
        }
      });

      interactiveComponents.push(compObj);
      (targetParent || pcbGroup).add(groupMesh);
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
      const tex = new THREE.CanvasTexture(c);
      return tex;
    }

    function createTerminalBlock(x, z, colorHex, label, width = 0.44, depth = 0.72, height = 0.56) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, depth),
        new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4, metalness: 0.05 })
      );
      body.position.y = height / 2;
      body.castShadow = true;
      g.add(body);

      // Screw slot top
      const screw = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.05, 14),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 })
      );
      screw.position.set(0, height + 0.015, 0.08);
      g.add(screw);

      // Wire entry cavity
      const cavity = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.65, height * 0.4, 0.12),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 })
      );
      cavity.position.set(0, height * 0.48, -depth / 2 + 0.04);
      g.add(cavity);

      return g;
    }

    function createIcChip(x, z, w, d, labelText) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);

      const chipBody = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.14, d),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.35, metalness: 0.15 })
      );
      chipBody.position.y = 0.08;
      chipBody.castShadow = true;
      g.add(chipBody);

      // Label plate on top
      const topTex = makeTextSprite(labelText, '#18181b', '#e2e8f0', 256, 128, 38);
      const topLabel = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.9, d * 0.78),
        new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.4 })
      );
      topLabel.rotation.x = -Math.PI / 2;
      topLabel.position.y = 0.155;
      g.add(topLabel);

      // Silver SMD pins on both sides
      const pinMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
      const pinCount = Math.max(4, Math.round(w * 6));
      for (let i = 0; i < pinCount; i++) {
        const px = -w * 0.42 + (i * (w * 0.84)) / Math.max(1, pinCount - 1);
        const pinTop = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.12), pinMat);
        pinTop.position.set(px, 0.025, -d / 2 - 0.04);
        g.add(pinTop);
        const pinBot = pinTop.clone();
        pinBot.position.z = d / 2 + 0.04;
        g.add(pinBot);
      }
      return g;
    }

    // =========================================================================
    // A. TOP-LEFT: Analog Output (8 Green Terminals + Black GND + 2 LM Output)
    // =========================================================================
    const aoPositions = [
      { id: 'AO1', label: 'روزيتا 1 (AO1)', x: -7.45, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'AO2', label: 'روزيتا 2 (AO2)', x: -6.97, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'AO3', label: 'روزيتا 3 (AO3)', x: -6.49, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'AO4', label: 'روزيتا 4 (AO4)', x: -6.01, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'GND_AO', label: 'GND (أرضي) - Analog Output', x: -5.51, color: 0x1e293b, cat: 'gnd_terminal' },
      { id: 'AO5', label: 'روزيتا 5 (AO5)', x: -5.01, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'AO6', label: 'روزيتا 6 (AO6)', x: -4.53, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'AO7', label: 'روزيتا 7 (AO7)', x: -4.05, color: 0x22c55e, cat: 'ao_terminal' },
      { id: 'AO8', label: 'روزيتا 8 (AO8)', x: -3.57, color: 0x22c55e, cat: 'ao_terminal' }
    ];
    aoPositions.forEach((item) => {
      const m = createTerminalBlock(item.x, -4.85, item.color, item.id, 0.44, 0.72, 0.56);
      registerComponent({
        id: item.id,
        name: item.label,
        code: item.id,
        section: 'Analog Output (Top-Left)',
        category: item.cat,
        anchorY: 0.78
      }, m);
    });

    // 2 LM Output ICs below Green terminals
    registerComponent({
      id: 'LM_OUT_1',
      name: 'LM Output 1 (قنوات AO1 - AO4)',
      code: 'LM-OUT-1',
      section: 'Analog Output (Top-Left)',
      category: 'lm_output',
      anchorY: 0.45
    }, createIcChip(-6.6, -3.45, 1.05, 0.58, 'LM OUT 1'));

    registerComponent({
      id: 'LM_OUT_2',
      name: 'LM Output 2 (قنوات AO5 - AO8)',
      code: 'LM-OUT-2',
      section: 'Analog Output (Top-Left)',
      category: 'lm_output',
      anchorY: 0.45
    }, createIcChip(-4.4, -3.45, 1.05, 0.58, 'LM OUT 2'));

    // =========================================================================
    // B. TOP-MIDDLE: Relay Outputs (Red/Orange Terminals + 8 Black Relays + 8 Diodes + Drivers/Transistors)
    // =========================================================================
    for (let i = 0; i < 8; i++) {
      const rx = -2.45 + i * 0.82;

      // Pair of Red/Orange relay output terminals (NO + COM)
      const termGroup = new THREE.Group();
      const tNo = createTerminalBlock(rx - 0.19, -4.85, 0xdc4a2d, `NO${i + 1}`, 0.36, 0.72, 0.56);
      const tCom = createTerminalBlock(rx + 0.19, -4.85, 0xdc4a2d, `COM${i + 1}`, 0.36, 0.72, 0.56);
      termGroup.add(tNo);
      termGroup.add(tCom);
      registerComponent({
        id: `RELAY_TERM_${i + 1}`,
        name: `روزيتا ريليه ${i + 1} (NO${i + 1}/COM${i + 1})`,
        code: `NO${i + 1}/COM${i + 1}`,
        section: 'Relay Outputs (Top-Middle)',
        category: 'relay_section',
        anchorY: 0.78
      }, termGroup);

      // Black Relay cube directly below terminals
      const relayGroup = new THREE.Group();
      relayGroup.position.set(rx, BOARD_H / 2, -3.45);
      const rBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.76, 0.96),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.38, metalness: 0.1 })
      );
      rBody.position.y = 0.38;
      rBody.castShadow = true;
      relayGroup.add(rBody);
      const rCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 0.03, 12),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 })
      );
      rCap.position.set(0, 0.77, -0.25);
      relayGroup.add(rCap);
      const rTex = makeTextSprite(`RLY ${i + 1}`, '#18181b', '#94a3b8', 128, 64, 34);
      const rFace = new THREE.Mesh(
        new THREE.PlaneGeometry(0.62, 0.38),
        new THREE.MeshStandardMaterial({ map: rTex, roughness: 0.45 })
      );
      rFace.rotation.x = -Math.PI / 2;
      rFace.position.set(0, 0.77, 0.12);
      relayGroup.add(rFace);
      registerComponent({
        id: `RELAY_${i + 1}`,
        name: `ريليه رقم ${i + 1} (Relay ${i + 1})`,
        code: `RELAY-${i + 1}`,
        section: 'Relay Outputs (Top-Middle)',
        category: 'relay_section',
        anchorY: 0.98
      }, relayGroup);

      // Protection Diode directly below Relay
      const diodeGroup = new THREE.Group();
      diodeGroup.position.set(rx, BOARD_H / 2, -2.55);
      const dBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.11, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3 })
      );
      dBody.position.y = 0.06;
      diodeGroup.add(dBody);
      const dBand = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.12, 0.17),
        new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.7, roughness: 0.3 })
      );
      dBand.position.set(0.08, 0.06, 0);
      diodeGroup.add(dBand);
      registerComponent({
        id: `DIODE_RLY_${i + 1}`,
        name: `دايود حماية ريليه ${i + 1} (Diode D${i + 1})`,
        code: `D-RLY-${i + 1}`,
        section: 'Relay Outputs (Top-Middle)',
        category: 'relay_section',
        anchorY: 0.4
      }, diodeGroup);
    }

    // Relay Driver ICs + Transistors + Resistors below diodes
    registerComponent({
      id: 'RELAY_DRIVER_1',
      name: 'آي سي ريليه 1 (Relay Driver IC U15/U16)',
      code: 'DRV-IC-1',
      section: 'Relay Outputs (Top-Middle)',
      category: 'relay_section',
      anchorY: 0.45
    }, createIcChip(-1.4, -1.75, 1.1, 0.54, 'DRV IC1'));

    registerComponent({
      id: 'RELAY_DRIVER_2',
      name: 'آي سي ريليه 2 (Relay Driver IC U18/U20)',
      code: 'DRV-IC-2',
      section: 'Relay Outputs (Top-Middle)',
      category: 'relay_section',
      anchorY: 0.45
    }, createIcChip(1.75, -1.75, 1.1, 0.54, 'DRV IC2'));

    // Transistors Cluster
    const transGroup = new THREE.Group();
    transGroup.position.set(0.15, BOARD_H / 2, -1.75);
    for (let t = 0; t < 4; t++) {
      const qMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.11, 0.2),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
      );
      qMesh.position.set(-0.55 + t * 0.36, 0.06, 0);
      transGroup.add(qMesh);
    }
    registerComponent({
      id: 'RELAY_TRANSISTORS',
      name: 'مصفوفة الترانزستورات والمقاومات (Relays Q/R)',
      code: 'Q-ARRAY',
      section: 'Relay Outputs (Top-Middle)',
      category: 'relay_section',
      anchorY: 0.4
    }, transGroup);

    // =========================================================================
    // C. BOTTOM-LEFT: Universal Inputs (12 Blue Terminals + 3 Black GND + 3 LM Input)
    // =========================================================================
    const uiXStart = -7.52;
    const uiStep = 0.47;
    let cursorX = uiXStart;
    const uiChannelXs = [];
    for (let grp = 0; grp < 3; grp++) {
      for (let ch = 1; ch <= 4; ch++) {
        const uiNum = grp * 4 + ch;
        uiChannelXs.push(cursorX);
        const codeStr = `UI${uiNum < 10 ? '0' + uiNum : uiNum}`;
        const m = createTerminalBlock(cursorX, 4.85, 0x2563eb, codeStr, 0.43, 0.72, 0.56);
        registerComponent({
          id: codeStr,
          name: `روزيتا إنبوت ${uiNum} (${codeStr} • UI / DI / NTC)`,
          code: codeStr,
          section: 'Universal Inputs (Front Bottom-Left)',
          category: 'ui_terminal',
          side: 'top',
          chainId: `UI_CH_${uiNum}`,
          channelNum: uiNum,
          roleSummary: `مدخل القناة ${uiNum} متعدد الاستخدامات (Analog 0-10V / Digital Input / حساس حرارة NTC 10K) مرتبط مباشرة بدائرة التكييف الخلفية CH${uiNum}.`,
          anchorY: 0.78
        }, m);
        cursorX += uiStep;
      }
      // Black GND after every 4 Blue terminals
      const gndId = `GND_UI_${grp + 1}`;
      const gndM = createTerminalBlock(cursorX, 4.85, 0x1e293b, 'GND', 0.43, 0.72, 0.56);
      registerComponent({
        id: gndId,
        name: `GND (أرضي إنبوت مجموعة ${grp + 1})`,
        code: `GND-${grp + 1}`,
        section: 'Universal Inputs (Bottom-Left)',
        category: 'gnd_terminal',
        anchorY: 0.78
      }, gndM);
      cursorX += uiStep;
    }

    // 3 LM Input ICs in front of the 3 Universal Input groups
    [
      { id: 'LM_IN_1', name: 'LM Input 1 (قنوات UI01 - UI04)', x: -6.55 },
      { id: 'LM_IN_2', name: 'LM Input 2 (قنوات UI05 - UI08)', x: -4.25 },
      { id: 'LM_IN_3', name: 'LM Input 3 (قنوات UI09 - UI12)', x: -1.95 }
    ].forEach((ic, idx) => {
      registerComponent({
        id: ic.id,
        name: ic.name,
        code: `LM-IN-${idx + 1}`,
        section: 'Universal Inputs (Bottom-Left)',
        category: 'lm_input',
        anchorY: 0.45
      }, createIcChip(ic.x, 3.25, 1.05, 0.56, `LM IN ${idx + 1}`));
    });

    // =========================================================================
    // D. RIGHT & CENTER: Power Supply, Caps, Inductors 470, Regulators, Connectors
    // =========================================================================
    // 1. Top-Right 3-Pin Power Terminal (Black/Red/White)
    const pwrTermGroup = new THREE.Group();
    pwrTermGroup.add(createTerminalBlock(5.35, -4.85, 0x1e293b, 'GO', 0.46, 0.75, 0.6));
    pwrTermGroup.add(createTerminalBlock(5.83, -4.85, 0xdc2626, 'G', 0.46, 0.75, 0.6));
    pwrTermGroup.add(createTerminalBlock(6.31, -4.85, 0xf1f5f9, 'E', 0.46, 0.75, 0.6));
    registerComponent({
      id: 'CONN_PWR_MAIN',
      name: 'كونكتور الباور الرئيسي (GO / G / E)',
      code: 'PWR-CONN',
      section: 'Power & Passives (Right)',
      category: 'passive_power',
      anchorY: 0.8
    }, pwrTermGroup);

    // 2. Two Yellow Film Capacitors + Common-Mode Inductor + Blue Ceramic Capacitors
    function createBoxCap(x, z, colorHex, w = 0.72, h = 0.54, d = 0.44) {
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
        new THREE.CylinderGeometry(0.24, 0.24, 0.14, 18),
        new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.32 })
      );
      disc.rotation.x = Math.PI / 2;
      disc.position.y = 0.26;
      g.add(disc);
      return g;
    }

    registerComponent({
      id: 'CAP_YELLOW_1',
      name: 'مكثف فيلم أصفر 1 (Yellow Film Cap)',
      code: 'CAP-Y1',
      section: 'Power & Passives (Right)',
      category: 'passive_power',
      anchorY: 0.7
    }, createBoxCap(6.55, -3.55, 0xfacc15));

    registerComponent({
      id: 'CAP_YELLOW_2',
      name: 'مكثف فيلم أصفر 2 (Yellow Film Cap)',
      code: 'CAP-Y2',
      section: 'Power & Passives (Right)',
      category: 'passive_power',
      anchorY: 0.7
    }, createBoxCap(6.55, -1.95, 0xfacc15));

    registerComponent({
      id: 'CAP_BLUE_1',
      name: 'مكثف سيراميك أزرق 1 (Blue Varistor/Cap)',
      code: 'CAP-B1',
      section: 'Power & Passives (Right)',
      category: 'passive_power',
      anchorY: 0.6
    }, createBlueDiscCap(5.1, -3.7));

    registerComponent({
      id: 'CAP_BLUE_2',
      name: 'مكثف سيراميك أزرق 2 (C92/C93)',
      code: 'CAP-B2',
      section: 'Power & Passives (Right)',
      category: 'passive_power',
      anchorY: 0.6
    }, createBlueDiscCap(6.75, -1.35));

    // Common-Mode Choke between Yellow Caps
    const chokeG = new THREE.Group();
    chokeG.position.set(6.55, BOARD_H / 2, -2.75);
    const chokeCore = new THREE.Mesh(
      new THREE.BoxGeometry(0.82, 0.48, 0.56),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.45, metalness: 0.35 })
    );
    chokeCore.position.y = 0.24;
    chokeG.add(chokeCore);
    registerComponent({
      id: 'CHOKE_PWR',
      name: 'ملف خانق لدائرة الدخل (Power Choke)',
      code: 'PWR-CHOKE',
      section: 'Power & Passives (Right)',
      category: 'passive_power',
      anchorY: 0.7
    }, chokeG);

    // 3. Four Large Electrolytic Capacitors (Brown + Silver Top)
    function createElectrolyticCap(x, z) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.96, 24),
        new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.42, metalness: 0.1 })
      );
      sleeve.position.y = 0.48;
      sleeve.castShadow = true;
      g.add(sleeve);

      const topAl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.39, 0.39, 0.03, 24),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 })
      );
      topAl.position.y = 0.965;
      g.add(topAl);
      return g;
    }

    [
      { id: 'CAP_ELEC_1', name: 'مكثف كيميائي كبير 1 (C25)', x: 4.55, z: -2.25 },
      { id: 'CAP_ELEC_2', name: 'مكثف كيميائي كبير 2 (C26)', x: 5.55, z: -2.15 },
      { id: 'CAP_ELEC_3', name: 'مكثف كيميائي كبير 3 (C48)', x: 4.35, z: -0.95 },
      { id: 'CAP_ELEC_4', name: 'مكثف كيميائي كبير 4 (C80)', x: 4.45, z: 0.65 }
    ].forEach((cItem) => {
      registerComponent({
        id: cItem.id,
        name: cItem.name,
        code: cItem.id,
        section: 'Power & Passives (Right)',
        category: 'passive_power',
        anchorY: 1.15
      }, createElectrolyticCap(cItem.x, cItem.z));
    });

    // 4. Two Inductors "470"
    function createInductor470(x, z) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.88, 0.44, 0.88),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.25 })
      );
      body.position.y = 0.22;
      body.castShadow = true;
      g.add(body);

      const lblTex = makeTextSprite('470', '#64748b', '#0f172a', 128, 128, 56);
      const lbl = new THREE.Mesh(
        new THREE.PlaneGeometry(0.76, 0.76),
        new THREE.MeshStandardMaterial({ map: lblTex, roughness: 0.45 })
      );
      lbl.rotation.x = -Math.PI / 2;
      lbl.position.y = 0.445;
      g.add(lbl);
      return g;
    }

    registerComponent({
      id: 'IND_470_1',
      name: 'ملف 470 رقم 1 (Inductor 470 L1)',
      code: 'L1-470',
      section: 'Power & Passives (Right)',
      category: 'passive_power',
      anchorY: 0.68
    }, createInductor470(5.55, -0.7));

    registerComponent({
      id: 'IND_470_2',
      name: 'ملف 470 رقم 2 (Inductor 470 L2)',
      code: 'L2-470',
      section: 'Power & Passives (Right)',
      category: 'passive_power',
      anchorY: 0.68
    }, createInductor470(5.55, 0.65));

    // 5. Voltage Regulators (U23, U24 Buck Regulators + TP10 Linear Reg)
    function createPowerRegulator(x, z, labelText) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const tab = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.08, 0.92),
        new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.85, roughness: 0.25 })
      );
      tab.position.y = 0.04;
      g.add(tab);

      const pkg = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.22, 0.68),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35 })
      );
      pkg.position.set(-0.04, 0.14, 0);
      pkg.castShadow = true;
      g.add(pkg);
      return g;
    }

    registerComponent({
      id: 'REG_U23',
      name: 'ريجولاتور باور رئيسي 1 (Regulator U23)',
      code: 'REG-U23',
      section: 'Power & Passives (Right)',
      category: 'passive_power',
      anchorY: 0.55
    }, createPowerRegulator(6.8, -0.35, 'U23'));

    registerComponent({
      id: 'REG_U24',
      name: 'ريجولاتور باور رئيسي 2 (Regulator U24)',
      code: 'REG-U24',
      section: 'Power & Passives (Right)',
      category: 'passive_power',
      anchorY: 0.55
    }, createPowerRegulator(6.8, 0.85, 'U24'));

    // 5b. SOT-223 LDO Regulator (TP10 / AMS1117 3.3V) with C56 & C58
    function createSot223Regulator(x, z, labelText) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const tab = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.06, 0.44),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
      );
      tab.position.set(-0.24, 0.035, 0);
      g.add(tab);

      const pkg = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.14, 0.56),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.35 })
      );
      pkg.position.set(0.02, 0.08, 0);
      pkg.castShadow = true;
      g.add(pkg);

      const pinMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
      [-0.18, 0, 0.18].forEach((pz) => {
        const pin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.07), pinMat);
        pin.position.set(0.27, 0.025, pz);
        g.add(pin);
      });

      // Adjacent MLCC capacitors C56 & C58
      [-0.10, 0.10].forEach((cz) => {
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.07, 0.08),
          new THREE.MeshStandardMaterial({ color: 0xb48a4e, roughness: 0.4 })
        );
        cap.position.set(-0.48, 0.04, cz);
        g.add(cap);
      });
      return g;
    }

    registerComponent({
      id: 'REG_TP10',
      name: 'ريجولاتور جهد منخفض SOT-223 (AMS1117 / TP10)',
      code: 'TP10-REG',
      section: 'Power & Comms Protection (Center)',
      category: 'reg_sot223',
      anchorY: 0.45
    }, createSot223Regulator(2.88, 2.55, 'AMS1117'));

    // 6. Center Connectors & Pin Headers (10-pin Black IDC + 2-pin Red Header)
    const idcG = new THREE.Group();
    idcG.position.set(2.8, BOARD_H / 2, -0.65);
    const idcWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.65, 1.35),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 })
    );
    idcWall.position.y = 0.325;
    idcWall.castShadow = true;
    idcG.add(idcWall);
    registerComponent({
      id: 'CONN_IDC_10PIN',
      name: 'كونكتور 10-Pin IDC (توصيل الراسبيري)',
      code: 'IDC-10P',
      section: 'Connectors & Headers (Center)',
      category: 'passive_power',
      anchorY: 0.85
    }, idcG);

    const redHdrG = new THREE.Group();
    redHdrG.position.set(3.45, BOARD_H / 2, -0.25);
    const redHdr = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.44, 0.52),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 })
    );
    redHdr.position.y = 0.22;
    redHdrG.add(redHdr);
    registerComponent({
      id: 'CONN_RED_2PIN',
      name: 'كونكتور تغذية 2-Pin أحمر (Power Header)',
      code: 'HDR-RED',
      section: 'Connectors & Headers (Center)',
      category: 'passive_power',
      anchorY: 0.65
    }, redHdrG);

    // 7. Bottom-Right Connectors (RS485/WiFi Terminals + Orange Mode DIPs)
    const wifiGroup = new THREE.Group();
    [0.05, 0.52, 0.99, 1.46, 1.93, 2.40].forEach((ox, idx) => {
      const col = idx === 0 || idx === 2 || idx === 4 ? 0x1e293b : 0xf1f5f9;
      wifiGroup.add(createTerminalBlock(ox, 4.85, col, 'COM', 0.43, 0.72, 0.56));
    });
    registerComponent({
      id: 'CONN_RS485_WIFI',
      name: 'كونكتور الاتصال RS485 / WIFI (A / B / GND)',
      code: 'RS485/WIFI',
      section: 'Connectors & Headers (Bottom)',
      category: 'passive_power',
      anchorY: 0.78
    }, wifiGroup);

    const dipGroup = new THREE.Group();
    for (let d = 0; d < 9; d++) {
      const sw = createTerminalBlock(3.4 + d * 0.44, 4.85, 0xdc4a2d, 'SW', 0.32, 0.54, 0.38);
      dipGroup.add(sw);
    }
    registerComponent({
      id: 'CONN_MODE_DIP',
      name: 'كونكتور وسويتشات الأوضاع (MODE 1 / MODE 2)',
      code: 'MODE-SW',
      section: 'Connectors & Headers (Bottom-Right)',
      category: 'passive_power',
      anchorY: 0.6
    }, dipGroup);

    // 8. Center Comms IC (U26) & Close-Up Photo RS-485 / 74HC04 / Polyfuse Block
    registerComponent({
      id: 'IC_U26_COMMS',
      name: 'آي سي الاتصالات (U26 RS485)',
      code: 'IC-U26',
      section: 'Comms & Control (Right-Bottom)',
      category: 'passive_power',
      anchorY: 0.45
    }, createIcChip(5.85, 3.0, 0.75, 0.52, 'U26'));

    // Close-up photo helper builders: MELF Diode, X010 Polyfuse, DO-214 TVS Diode, RS485 MLCC Network
    function createMelfDiode(x, z) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const endMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.065, 0.22, 12),
        new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.22, metalness: 0.1 })
      );
      glass.position.y = 0.07;
      g.add(glass);
      [-0.12, 0.12].forEach((dz) => {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.06), endMat);
        cap.position.set(0, 0.045, dz);
        g.add(cap);
      });
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068, 0.068, 0.045, 12),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
      );
      band.position.set(0, 0.07, -0.06);
      g.add(band);
      return g;
    }

    function createPtcX010Fuse(x, z) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const padMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.22 });
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.11, 0.34),
        new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.45 })
      );
      body.position.y = 0.06;
      body.castShadow = true;
      g.add(body);

      [-0.19, 0.19].forEach((dz) => {
        const end = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.08), padMat);
        end.position.set(0, 0.05, dz);
        g.add(end);
      });

      const lblTex = makeTextSprite('X010', '#d6d3d1', '#854d0e', 128, 128, 42);
      const lbl = new THREE.Mesh(
        new THREE.PlaneGeometry(0.24, 0.28),
        new THREE.MeshStandardMaterial({ map: lblTex, roughness: 0.45 })
      );
      lbl.rotation.x = -Math.PI / 2;
      lbl.position.y = 0.118;
      g.add(lbl);
      return g;
    }

    function createSmdTvsDiode(x, z, labelText) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.13, 0.24),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.3 })
      );
      body.position.y = 0.07;
      body.castShadow = true;
      g.add(body);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.135, 0.25),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.3 })
      );
      band.position.set(-0.11, 0.07, 0);
      g.add(band);
      [-0.22, 0.22].forEach((px) => {
        const lead = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.05, 0.15),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
        );
        lead.position.set(px, 0.03, 0);
        g.add(lead);
      });
      return g;
    }

    // Left Input Conditioning IC (LM324 / C31)
    registerComponent({
      id: 'IC_LM324_UI',
      name: 'آي سي مداخل الأنالوج (LM324 / C31)',
      code: 'LM324-UI',
      section: 'RS-485 & Signal Logic (Center)',
      category: 'ic_74hc04',
      anchorY: 0.45
    }, createIcChip(-1.62, 1.45, 0.56, 0.88, 'LM324'));

    // 2x 74HC04 SOIC-14 Hex Inverter ICs + MELF Glass Diodes D5 & D18
    registerComponent({
      id: 'IC_74HC04_1',
      name: 'آي سي بوابة 74HC04 (قناة 1)',
      code: '74HC04-1',
      section: 'RS-485 & Signal Logic (Center)',
      category: 'ic_74hc04',
      anchorY: 0.45
    }, createIcChip(-0.22, 0.65, 0.92, 0.46, '74HC04'));

    registerComponent({
      id: 'IC_74HC04_2',
      name: 'آي سي بوابة 74HC04 (قناة 2 / WiFi)',
      code: '74HC04-2',
      section: 'RS-485 & Signal Logic (Center)',
      category: 'ic_74hc04',
      anchorY: 0.45
    }, createIcChip(1.48, 0.65, 0.92, 0.46, '74HC04'));

    registerComponent({
      id: 'DIODE_D5',
      name: 'دايود زجاجي MELF (D5)',
      code: 'MELF-D5',
      section: 'RS-485 & Signal Logic (Center)',
      category: 'diode_smd',
      anchorY: 0.38
    }, createMelfDiode(-0.88, 0.65));

    registerComponent({
      id: 'DIODE_D18',
      name: 'دايود زجاجي MELF (D18)',
      code: 'MELF-D18',
      section: 'RS-485 & Signal Logic (Center)',
      category: 'diode_smd',
      anchorY: 0.38
    }, createMelfDiode(0.82, 0.65));

    // 2x MAX485 / SP485 SOIC-8 RS-485 Transceiver ICs
    registerComponent({
      id: 'IC_RS485_1',
      name: 'آي سي اتصال MAX485 (A / B)',
      code: 'MAX485-1',
      section: 'RS-485 & Signal Logic (Center)',
      category: 'ic_rs485',
      anchorY: 0.45
    }, createIcChip(-0.22, 1.85, 0.56, 0.44, 'MAX485'));

    registerComponent({
      id: 'IC_RS485_2',
      name: 'آي سي اتصال MAX485 (WIFI 1 / 2)',
      code: 'MAX485-2',
      section: 'RS-485 & Signal Logic (Center)',
      category: 'ic_rs485',
      anchorY: 0.45
    }, createIcChip(1.48, 1.85, 0.56, 0.44, 'MAX485'));

    // SMD MLCC & Resistor cluster (C46/C72/C42/C44 & C8/C74/C57/C73 & R39..R47)
    const mlccNetGroup = new THREE.Group();
    [
      [0.24, 1.55], [0.24, 1.75], [0.24, 1.98], [0.24, 2.18],
      [1.94, 1.55], [1.94, 1.75], [1.94, 1.98], [1.94, 2.18]
    ].forEach(([cx, cz]) => {
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.08, 0.09),
        new THREE.MeshStandardMaterial({ color: 0xb48a4e, roughness: 0.38 })
      );
      cap.position.set(cx, BOARD_H / 2 + 0.045, cz);
      mlccNetGroup.add(cap);
    });
    registerComponent({
      id: 'RS485_MLCC_NET',
      name: 'مصفوفة مكثفات ومقاومات RS485 (C46..C74 / R39..R47)',
      code: 'RS485-SMD',
      section: 'RS-485 & Signal Logic (Center)',
      category: 'passive_power',
      anchorY: 0.38
    }, mlccNetGroup);

    // 4x PTC Resettable Fuses ("X 010" 1812) protecting A/B and WIFI1/WIFI2
    [
      { id: 'PTC_X010_1', name: 'فيوز حراري X010 قناة A (Polyfuse 1)', code: 'PTC-X010-1', x: -0.14 },
      { id: 'PTC_X010_2', name: 'فيوز حراري X010 قناة B (Polyfuse 2)', code: 'PTC-X010-2', x: 0.26 },
      { id: 'PTC_X010_3', name: 'فيوز حراري X010 قناة WIFI1 (Polyfuse 3)', code: 'PTC-X010-3', x: 1.38 },
      { id: 'PTC_X010_4', name: 'فيوز حراري X010 قناة WIFI2 (Polyfuse 4)', code: 'PTC-X010-4', x: 1.78 }
    ].forEach((ptc) => {
      registerComponent({
        id: ptc.id,
        name: ptc.name,
        code: ptc.code,
        section: 'RS-485 Protection (Bottom-Center)',
        category: 'ptc_fuse',
        anchorY: 0.42
      }, createPtcX010Fuse(ptc.x, 3.72));
    });

    // 4x DO-214AC TVS / Schottky Protection Diodes (D13, D6, D33, D32)
    [
      { id: 'TVS_D13', name: 'دايود حماية TVS (D13)', code: 'D13-TVS', x: -0.68 },
      { id: 'TVS_D6', name: 'دايود حماية TVS (D6)', code: 'D6-TVS', x: 0.68 },
      { id: 'TVS_D33', name: 'دايود حماية TVS (D33)', code: 'D33-TVS', x: 1.02 },
      { id: 'TVS_D32', name: 'دايود حماية TVS (D32)', code: 'D32-TVS', x: 2.34 }
    ].forEach((tvs) => {
      registerComponent({
        id: tvs.id,
        name: tvs.name,
        code: tvs.code,
        section: 'RS-485 Protection (Bottom-Center)',
        category: 'diode_smd',
        anchorY: 0.42
      }, createSmdTvsDiode(tvs.x, 3.72, tvs.code));
    });

    // =========================================================================
    // E. FRONT SIDE COMPLETION (ESP32-WROOM, C49/C53/C33, R45, AO/UI SMD Arrays, Y1)
    // =========================================================================
    // 1. ESP32-WROOM-32 Module on Left-Center Footprint (U10) with Antenna & Pins
    (function buildEsp32Module() {
      const g = new THREE.Group();
      g.position.set(-6.55, BOARD_H / 2, 0.92);

      // Carrier PCB
      const carrier = new THREE.Mesh(
        new THREE.BoxGeometry(1.78, 0.08, 1.34),
        new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.45 })
      );
      carrier.position.set(0.08, 0.04, 0);
      carrier.castShadow = true;
      g.add(carrier);

      // Black RF trace antenna extending toward left PCB edge
      const antBase = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.082, 1.34),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 })
      );
      antBase.position.set(-1.08, 0.04, 0);
      g.add(antBase);

      // Gold PCB meander trace inside antenna area
      const traceMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.85, roughness: 0.25 });
      for (let m = 0; m < 4; m++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.85), traceMat);
        seg.position.set(-1.25 + m * 0.12, 0.085, 0);
        g.add(seg);
      }

      // Metallic RF Shield Can
      const shield = new THREE.Mesh(
        new THREE.BoxGeometry(1.26, 0.22, 1.18),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.28 })
      );
      shield.position.set(0.22, 0.18, 0);
      shield.castShadow = true;
      g.add(shield);

      const espLabelTex = makeTextSprite('ESP32-WROOM', '#cbd5e1', '#1e293b', 256, 128, 30);
      const espFace = new THREE.Mesh(
        new THREE.PlaneGeometry(1.12, 0.86),
        new THREE.MeshStandardMaterial({ map: espLabelTex, roughness: 0.35, metalness: 0.4 })
      );
      espFace.rotation.x = -Math.PI / 2;
      espFace.position.set(0.22, 0.295, 0);
      g.add(espFace);

      // Castellated solder pads along Top, Bottom, and Right edges
      const pinMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.2 });
      for (let i = 0; i < 12; i++) {
        const px = -0.62 + i * 0.132;
        const pTop = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.05, 0.12), pinMat);
        pTop.position.set(px, 0.03, -0.69);
        g.add(pTop);
        const pBot = pTop.clone();
        pBot.position.z = 0.69;
        g.add(pBot);
      }
      for (let j = 0; j < 9; j++) {
        const pz = -0.52 + j * 0.13;
        const pRight = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.065), pinMat);
        pRight.position.set(0.99, 0.03, pz);
        g.add(pRight);
      }

      registerComponent({
        id: 'ESP32_U10',
        name: 'وحدة ESP32-WROOM-32 الرئيسية (U10)',
        code: 'ESP32-WROOM',
        partType: 'Wi-Fi / BLE Dual-Core MCU Module (Shielded RF + PCB Antenna)',
        section: 'Main Control & Wi-Fi (Front Bottom-Center)',
        category: 'esp32_module',
        side: 'top',
        roleSummary: 'المتحكم الرئيسي للوحة: يقرأ إشارات الـ 12 قناة (UI/DI/NTC) بعد تكييفها، يتحكم بمخارج AO1-AO8 والريليهات الثمانية، ويدير الاتصال اللاسلكي وRS-485.',
        anchorY: 0.55
      }, g);
    })();

    // Helper for Front SMD resistor / ceramic cap / diode
    function createSmdPart(x, z, w, h, d, colorHex, withEndCaps = true) {
      const g = new THREE.Group();
      g.position.set(x, BOARD_H / 2, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.1 })
      );
      body.position.y = h / 2 + 0.005;
      body.castShadow = true;
      g.add(body);
      if (withEndCaps) {
        const capMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
        const capL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h + 0.006, d + 0.004), capMat);
        capL.position.set(-w * 0.44, h / 2 + 0.005, 0);
        g.add(capL);
        const capR = capL.clone();
        capR.position.x = w * 0.44;
        g.add(capR);
      }
      return g;
    }

    // 2. ESP32 Surrounding Individual Capacitors (C49, C53, C33) & Diode D61
    registerComponent({
      id: 'ESP_C49',
      name: 'مكثف تنعيم C49 (ESP32 VCC)',
      code: 'C49',
      partType: 'MLCC Ceramic Capacitor (0603 • 100nF)',
      section: 'ESP32 Decoupling (Front)',
      category: 'smd_passive',
      side: 'top',
      roleSummary: 'مكثف ترشيح عالي التردد (Bypass 100nF) بجوار رجل تغذية 3.3V لوحدة ESP32 لامتصاص الضوضاء اللحظية.',
      anchorY: 0.32
    }, createSmdPart(-5.74, 1.92, 0.22, 0.09, 0.12, 0xb48a4e));

    registerComponent({
      id: 'ESP_C53',
      name: 'مكثف تنعيم C53 (ESP32 Bulk Decoupling)',
      code: 'C53',
      partType: 'MLCC Ceramic Capacitor (0805 • 10µF)',
      section: 'ESP32 Decoupling (Front)',
      category: 'smd_passive',
      side: 'top',
      roleSummary: 'مكثف تخزين وتثبيت جهد التغذية (10µF Bulk Cap) لتغطية تيار الإرسال المفاجئ لوحدة الواي فاي في ESP32.',
      anchorY: 0.32
    }, createSmdPart(-5.74, 2.16, 0.24, 0.10, 0.13, 0xb48a4e));

    registerComponent({
      id: 'ESP_C33',
      name: 'مكثف ترشيح C33 (ESP32 / UI Filter)',
      code: 'C33',
      partType: 'MLCC Ceramic Capacitor (0603)',
      section: 'ESP32 Decoupling (Front)',
      category: 'smd_passive',
      side: 'top',
      roleSummary: 'مكثف ترشيح إشارة وتنعيم جهد مرجعي بين وحدة ESP32 ومضخمات مداخل UI01-UI04.',
      anchorY: 0.32
    }, createSmdPart(-6.12, 2.48, 0.22, 0.09, 0.12, 0xb48a4e));

    registerComponent({
      id: 'ESP_D61',
      name: 'دايود حماية D61 (جوار ESP32)',
      code: 'D61',
      partType: 'SMD Protection Diode (SOD-123)',
      section: 'ESP32 Protection (Front)',
      category: 'diode_smd',
      side: 'top',
      roleSummary: 'دايود حماية من التفريغ الساكن والجهد العكسي على خطوط الإشارة القريبة من ESP32 والـ LM Input.',
      anchorY: 0.35
    }, createSmdPart(-6.48, 2.42, 0.28, 0.10, 0.15, 0x111827));

    // 3. R45 Pull-Up / Bootstrap Resistor beside ESP32
    registerComponent({
      id: 'RES_R45',
      name: 'مقاومة سحب ESP32 (Resistor R45)',
      code: 'R45',
      partType: 'SMD Thick Film Resistor (0805 • 10kΩ)',
      section: 'ESP32 Control Pins (Front Left)',
      category: 'smd_passive',
      side: 'top',
      roleSummary: 'مقاومة سحب (Pull-Up / EN Bootstrap Resistor R45) لضبط حالة الإقلاع والتشغيل المستقر لوحدة ESP32-WROOM.',
      anchorY: 0.35
    }, createSmdPart(-4.95, 1.15, 0.26, 0.09, 0.14, 0x1e293b));

    // 4. Front 3.3V LDO Regulator (AMS1117) + C59, C70, C62, C63, D9, R30 (between AO & ESP32)
    (function buildFrontEspLdo() {
      const g = createSot223Regulator(-4.35, -1.65, '3.3V');
      g.add((() => { const p = createSmdPart(-0.55, -0.35, 0.18, 0.08, 0.10, 0xb48a4e); p.position.y = 0; return p; })());
      g.add((() => { const p = createSmdPart(-0.55, 0.35, 0.18, 0.08, 0.10, 0xb48a4e); p.position.y = 0; return p; })());
      g.add((() => { const p = createSmdPart(0.55, -0.22, 0.22, 0.08, 0.12, 0x111827); p.position.y = 0; return p; })());
      g.add((() => { const p = createSmdPart(0.55, 0.22, 0.20, 0.07, 0.11, 0x1e293b); p.position.y = 0; return p; })());
      registerComponent({
        id: 'REG_3V3_ESP',
        name: 'ريجولاتور 3.3V لوحدة ESP32 ومكثفاته (C59/C70/C62/C63/D9/R30)',
        code: 'LDO-3V3',
        section: 'ESP32 Power Regulation (Front Left)',
        category: 'reg_sot223',
        side: 'top',
        roleSummary: 'منظم جهد SOT-223 (AMS1117 3.3V) مع مكثفات الترشيح C59/C70/C62/C63 ودايود D9 ومقاومة R30 لتغذية ESP32 بجهد مستقر 3.3 فولت.',
        anchorY: 0.45
      }, g);
    })();

    // 5. Analog Output SMD Resistors & Capacitors (R92-R114 / C17-C30 around LM_OUT_1 & LM_OUT_2)
    (function buildAoSmdArray() {
      const g = new THREE.Group();
      for (let col = 0; col < 8; col++) {
        const ax = -7.3 + col * 0.52;
        g.add(createSmdPart(ax, -4.08, 0.16, 0.06, 0.09, 0x1e293b));
        g.add(createSmdPart(ax, -2.85, 0.16, 0.06, 0.09, 0xb48a4e));
      }
      registerComponent({
        id: 'AO_SMD_ARRAY',
        name: 'مقاومات ومكثفات مخرج الأنالوج (R92..R114 / C17..C30)',
        code: 'AO-RC-NET',
        section: 'Analog Output (Front Top-Left)',
        category: 'smd_passive',
        side: 'top',
        roleSummary: 'شبكة مقاومات الكسب والترشيح (Op-Amp RC Filter & Gain Network) المسؤولة عن تحويل PWM إلى إشارة Analog Output 0–10V مستقرة.',
        anchorY: 0.35
      }, g);
    })();

    // 6. Universal Input Front SMD Protection & Filter Network (C32 / D66..D78)
    (function buildUiFrontPassives() {
      const g = new THREE.Group();
      [-6.55, -4.25, -1.95].forEach((ix) => {
        g.add(createSmdPart(ix - 0.58, 2.72, 0.16, 0.06, 0.09, 0xb48a4e));
        g.add(createSmdPart(ix + 0.58, 2.72, 0.22, 0.07, 0.12, 0x111827));
        g.add(createSmdPart(ix, 3.85, 0.16, 0.06, 0.09, 0x1e293b));
      });
      registerComponent({
        id: 'UI_FRONT_RC_NET',
        name: 'فلاتر ودايودات مداخل الإشارة (C32 / D66..D78)',
        code: 'UI-FILTER',
        section: 'Universal Inputs (Front Bottom-Left)',
        category: 'smd_passive',
        side: 'top',
        roleSummary: 'مكثفات ودايودات تصفية الإشارات الداخلة لمقارنات/مضخمات LM Input لحماية الدوائر المنطقية من التذبذب.',
        anchorY: 0.35
      }, g);
    })();

    // 7. Crystal Oscillator Y1 & Status LEDs (TX1 / RX1 / D21 / D64) near U26
    (function buildCrystalAndStatusLeds() {
      const g = new THREE.Group();
      const xtal = new THREE.Group();
      xtal.position.set(5.15, BOARD_H / 2, 2.55);
      const xtalBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.12, 0.22),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
      );
      xtalBody.position.y = 0.06;
      xtal.add(xtalBody);
      g.add(xtal);

      // Status LEDs (D21, D64, TX1, RX1)
      [0x22c55e, 0xfacc15, 0x38bdf8, 0xef4444].forEach((ledCol, idx) => {
        g.add(createSmdPart(3.85 + idx * 0.28, 3.32, 0.14, 0.07, 0.09, ledCol));
      });

      registerComponent({
        id: 'XTAL_Y1_LEDS',
        name: 'كريستالة التزامن Y1 ولمبات الحالة (TX1 / RX1 / D21 / D64)',
        code: 'Y1-LEDS',
        section: 'Comms & Control (Front Right-Bottom)',
        category: 'smd_passive',
        side: 'top',
        roleSummary: 'مذبذب كريستال Y1 لتوقيت الاتصالات بدقة، مع مؤشرات الإرسال والاستقبال (TX1/RX1) ولمبات الحالة D21 وD64.',
        anchorY: 0.4
      }, g);
    })();

    // =========================================================================
    // F. BACK SIDE (12 Repeating UI / DI / NTC Channels + Protection + Through-Hole Pins)
    // =========================================================================
    function createSot23TransistorBack(x, z) {
      const g = new THREE.Group();
      g.position.set(x, -BOARD_H / 2, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.075, 0.13),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35 })
      );
      body.position.y = -0.04;
      g.add(body);

      const leadMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
      // 2 leads on one side, 1 lead on opposite side
      [-0.065, 0.065].forEach((lx) => {
        const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.03, 0.06), leadMat);
        l1.position.set(lx, -0.018, 0.085);
        g.add(l1);
      });
      const l3 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.06), leadMat);
      l3.position.set(0, -0.018, -0.085);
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
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h + 0.005, d + 0.004), capMat);
      c1.position.set(-w * 0.44, -h / 2 - 0.004, 0);
      g.add(c1);
      const c2 = c1.clone();
      c2.position.x = w * 0.44;
      g.add(c2);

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
        new THREE.CylinderGeometry(0.11, 0.11, 0.015, 14),
        new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.85, roughness: 0.25 })
      );
      pad.position.y = -0.008;
      g.add(pad);

      const dome = new THREE.Mesh(
        new THREE.ConeGeometry(0.085, 0.14, 14),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.18 })
      );
      dome.rotation.x = Math.PI;
      dome.position.y = -0.075;
      g.add(dome);
      return g;
    }

    function createBackProtectionDiode(x, z) {
      const g = new THREE.Group();
      g.position.set(x, -BOARD_H / 2, z);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.11, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.3 })
      );
      body.position.y = -0.058;
      g.add(body);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.115, 0.19),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.28 })
      );
      band.position.set(-0.09, -0.058, 0);
      g.add(band);
      [-0.18, 0.18].forEach((px) => {
        const lead = new THREE.Mesh(
          new THREE.BoxGeometry(0.07, 0.04, 0.12),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
        );
        lead.position.set(px, -0.025, 0);
        g.add(lead);
      });
      return g;
    }

    // Back Top-Edge Through-Hole Pins (behind AO, Relays, Power)
    (function buildBackTopPinsAndDiodes() {
      const topPinsG = new THREE.Group();
      for (let px = -7.45; px <= 6.40; px += 0.48) {
        topPinsG.add(createThroughHoleSolderPin(px, -4.68));
        topPinsG.add(createThroughHoleSolderPin(px, -5.02));
      }
      registerComponent({
        id: 'BACK_TOP_SOLDER_PINS',
        name: 'أطراف لحام الروزيتات العلوية (Top Edge Through-Hole Pins)',
        code: 'TH-TOP-PINS',
        section: 'Back Side — Top Edge (AO / Relays / Power)',
        category: 'back_pins',
        side: 'bottom',
        roleSummary: 'صفّان من أطراف اللحام المخترقة للوحة (Through-Hole Solder Pins) لروزيتات مخارج الأنالوج AO والريليهات والباور الرئيسي.',
        anchorY: -0.45
      }, topPinsG);

      // Top-edge Back Protection Diodes & Caps (D34..D41 & C52..C69)
      const topDiodes = [
        { id: 'BACK_TOP_D36', name: 'دايود ومكثف حماية D36 / C54', code: 'D36/C54', x: -5.85 },
        { id: 'BACK_TOP_D39', name: 'دايود حماية علوي D39', code: 'D39', x: -4.90 },
        { id: 'BACK_TOP_D41', name: 'دايود ومكثف حماية D41 / C55', code: 'D41/C55', x: -3.95 },
        { id: 'BACK_TOP_D40', name: 'دايود ومكثفات حماية D40 / C67 / C69', code: 'D40/C67', x: -2.85 },
        { id: 'BACK_TOP_D38', name: 'دايود ومكثف حماية D38 / C68', code: 'D38/C68', x: -1.75 },
        { id: 'BACK_TOP_D37', name: 'دايود ومكثف حماية D37 / C66', code: 'D37/C66', x: -0.65 },
        { id: 'BACK_TOP_D35', name: 'دايود ومكثف حماية D35 / C64', code: 'D35/C64', x: 0.45 },
        { id: 'BACK_TOP_D34', name: 'دايود ومكثف حماية D34 / C52', code: 'D34/C52', x: 1.55 }
      ];
      topDiodes.forEach((td, idx) => {
        const g = new THREE.Group();
        const zOff = idx % 2 === 0 ? -4.08 : -4.24;
        g.add(createBackProtectionDiode(td.x, zOff));
        g.add(createBackSmdComponent(td.x - 0.25, zOff - 0.08, 0.16, 0.07, 0.09, 0xb48a4e));
        registerComponent({
          id: td.id,
          name: td.name,
          code: td.code,
          section: 'Back Side — Top Protection Row',
          category: 'back_diode',
          side: 'bottom',
          roleSummary: `عنصر حماية وتثبيت إشارة (${td.code}) أسفل صف اللحام العلوي لحماية المخارج/ملفات التغذية من الارتداد الكهربائي.`,
          anchorY: -0.35
        }, g);
      });
    })();

    // Back Side 12 Repeating UI / DI / NTC Channel Blocks (aligned behind UI01..UI12!)
    const backBottomCapNames = ['C86', 'C47', 'C81', 'C83', 'C85', 'C84', 'C82', 'C79', 'C50', 'C87', 'C88', 'C89'];
    const backBottomResNames = ['R123', 'R127', 'R139', 'R135', 'R131', 'R115', 'R82', 'R78', 'R74', 'R70', 'R67', 'R65'];

    uiChannelXs.forEach((chX, idx) => {
      const chNum = idx + 1;
      const uiCode = `UI${chNum < 10 ? '0' + chNum : chNum}`;
      const chainId = `UI_CH_${chNum}`;
      const capLbl = backBottomCapNames[idx] || `C_B${chNum}`;
      const resLbl = backBottomResNames[idx] || `R_B${chNum}`;

      const subList = [
        { id: `BACK_CH${chNum}_PINS`, label: `أطراف اللحام المخترقة (${uiCode} Solder Pins)` },
        { id: `BACK_CH${chNum}_DIODE`, label: `دايود الحماية ومكثف ${capLbl} (Protection)` },
        { id: `BACK_CH${chNum}_R4701`, label: `مقاومة 4701 / 4.7kΩ (${resLbl})` },
        { id: `BACK_CH${chNum}_QA`, label: `ترانزستور سفلي Q${chNum}A (SOT-23)` },
        { id: `BACK_CH${chNum}_R2001`, label: `مقاومة 2001 / 4701 ومكثف سيراميك (${uiCode})` },
        { id: `BACK_CH${chNum}_QB`, label: `ترانزستور علوي Q${chNum}B (SOT-23)` },
        { id: `BACK_CH${chNum}_R1001`, label: `مقاومات 1001 (1kΩ) و 2001 (2kΩ) العلوية` }
      ];

      // 1) Through-hole solder pins at bottom edge (2 rows)
      const pinsG = new THREE.Group();
      pinsG.add(createThroughHoleSolderPin(chX, 4.68));
      pinsG.add(createThroughHoleSolderPin(chX, 5.02));
      registerComponent({
        id: `BACK_CH${chNum}_PINS`,
        name: `أطراف لحام القناة ${chNum} (${uiCode} Solder Pins)`,
        code: `${uiCode}-PINS`,
        partType: 'Through-Hole Solder Pins (2-Row Header)',
        section: `Back Channel ${chNum} (UI / DI / NTC)`,
        category: 'back_pins',
        side: 'bottom',
        chainId,
        channelNum: chNum,
        subParts: subList,
        roleSummary: `نقطتا اللحام المخترقتان لروزيتا ${uiCode} على الحافة السفلية؛ تنقلان الإشارة مباشرة من طرف التوصيل إلى دائرة الحماية والتكييف الخلفية.`,
        anchorY: -0.45
      }, pinsG);

      // 2) Lower protection diode + bypass ceramic capacitor (C86..C50 row)
      const diodeRowG = new THREE.Group();
      diodeRowG.add(createBackProtectionDiode(chX, 4.18));
      diodeRowG.add(createBackSmdComponent(chX + 0.17, 4.35, 0.16, 0.07, 0.09, 0xb48a4e));
      registerComponent({
        id: `BACK_CH${chNum}_DIODE`,
        name: `دايود الحماية ومكثف ${capLbl} (قناة ${chNum})`,
        code: `D-${capLbl}`,
        partType: 'Protection Diode (SMA/SOD) + Bypass MLCC',
        section: `Back Channel ${chNum} (UI / DI / NTC)`,
        category: 'back_diode',
        side: 'bottom',
        chainId,
        channelNum: chNum,
        subParts: subList,
        roleSummary: `دايود حماية من الجهد العكسي/ESD ومكثف ترشيح ${capLbl} عند مدخل القناة ${chNum} لحماية الترانزستورات ومدخلات المعالج.`,
        anchorY: -0.35
      }, diodeRowG);

      // 3) Lower 4701 (4.7kΩ) Bias Resistor (R123..R67 row)
      const r4701G = createBackSmdComponent(chX, 3.68, 0.24, 0.075, 0.12, 0x18181b, '4701');
      registerComponent({
        id: `BACK_CH${chNum}_R4701`,
        name: `مقاومة 4701 القناة ${chNum} (${resLbl} • 4.7kΩ)`,
        code: `${resLbl}-4701`,
        partType: 'SMD Resistor 4701 (4.7kΩ 1%)',
        section: `Back Channel ${chNum} (UI / DI / NTC)`,
        category: 'back_resistor_net',
        side: 'bottom',
        chainId,
        channelNum: chNum,
        subParts: subList,
        roleSummary: `مقاومة التحيز والحماية السفلية 4701 (4.7kΩ - ${resLbl}) عند مدخل القناة ${chNum} لضبط تيار الحساس وحماية دائرة التبديل في وضع UI/DI/NTC.`,
        anchorY: -0.35
      }, r4701G);

      // 4) Lower SOT-23 Transistor (Q_A)
      const qaG = createSot23TransistorBack(chX, 3.24);
      registerComponent({
        id: `BACK_CH${chNum}_QA`,
        name: `ترانزستور سفلي Q${chNum}A (قناة ${chNum} • ${uiCode})`,
        code: `Q${chNum}A`,
        partType: 'SOT-23 SMD Transistor (Mode Switch A)',
        section: `Back Channel ${chNum} (UI / DI / NTC)`,
        category: 'back_transistor',
        side: 'bottom',
        chainId,
        channelNum: chNum,
        subParts: subList,
        roleSummary: `الترانزستور السفلي (SOT-23) في القناة ${chNum} (${uiCode}): يعمل كمفتاح إلكتروني لتمرير أو تأريض مسار إشارة Digital Input (DI) وفصل جهد السحب عند وضع Analog 0-10V.`,
        anchorY: -0.35
      }, qaG);

      // 5) Middle signal-path resistor pair (2001 & 4701) + tan MLCC ceramic cap
      const midRcG = new THREE.Group();
      midRcG.add(createBackSmdComponent(chX - 0.12, 2.76, 0.19, 0.07, 0.11, 0x18181b, '4701'));
      midRcG.add(createBackSmdComponent(chX + 0.12, 2.76, 0.19, 0.07, 0.11, 0x18181b, '2001'));
      midRcG.add(createBackSmdComponent(chX, 2.50, 0.17, 0.07, 0.10, 0xb48a4e));
      registerComponent({
        id: `BACK_CH${chNum}_R2001`,
        name: `مقاومات 2001/4701 ومكثف سيراميك (وسط القناة ${chNum})`,
        code: `${uiCode}-MID-RC`,
        partType: 'SMD Divider Resistors (2001 / 4701) + Ceramic Cap',
        section: `Back Channel ${chNum} (UI / DI / NTC)`,
        category: 'back_resistor_net',
        side: 'bottom',
        chainId,
        channelNum: chNum,
        subParts: subList,
        roleSummary: `مقسم الجهد الوسطي (2kΩ [2001] و 4.7kΩ [4701]) مع مكثف سيراميك لتنعيم إشارة حساس الحرارة NTC وتثبيت قراءة الـ ADC.`,
        anchorY: -0.35
      }, midRcG);

      // 6) Upper SOT-23 Transistor (Q_B)
      const qbG = createSot23TransistorBack(chX, 2.16);
      registerComponent({
        id: `BACK_CH${chNum}_QB`,
        name: `ترانزستور علوي Q${chNum}B (قناة ${chNum} • ${uiCode})`,
        code: `Q${chNum}B`,
        partType: 'SOT-23 SMD Transistor (Mode Switch B)',
        section: `Back Channel ${chNum} (UI / DI / NTC)`,
        category: 'back_transistor',
        side: 'bottom',
        chainId,
        channelNum: chNum,
        subParts: subList,
        roleSummary: `الترانزستور العلوي (SOT-23) المتراص عمودياً في القناة ${chNum} (${uiCode}): يتحكم بتوصيل مقاومة السحب المرجعية (NTC Pull-up) أثناء قراءة حساسات الحرارة أو حالة DI.`,
        anchorY: -0.35
      }, qbG);

      // 7) Upper pull-up / divider resistors (1001 & 2001) + bypass MLCC
      const topResG = new THREE.Group();
      topResG.add(createBackSmdComponent(chX - 0.11, 1.76, 0.19, 0.07, 0.11, 0x18181b, '1001'));
      topResG.add(createBackSmdComponent(chX + 0.11, 1.76, 0.19, 0.07, 0.11, 0x18181b, '2001'));
      topResG.add(createBackSmdComponent(chX, 1.54, 0.16, 0.065, 0.09, 0xb48a4e));
      registerComponent({
        id: `BACK_CH${chNum}_R1001`,
        name: `مقاومات 1001 / 2001 العلوية (قناة ${chNum} • ${uiCode})`,
        code: `${uiCode}-1001/2001`,
        partType: 'SMD Precision Resistors (1001 [1kΩ] & 2001 [2kΩ]) + MLCC',
        section: `Back Channel ${chNum} (UI / DI / NTC)`,
        category: 'back_resistor_net',
        side: 'bottom',
        chainId,
        channelNum: chNum,
        subParts: subList,
        roleSummary: `مقاومات التهيئة العلوية (1kΩ [1001] و 2kΩ [2001]) ومكثف الترشيح؛ تحدد جهد المرجع عند التحويل إلى وضع NTC أو DI وتمنع التذبذب قبل وصول الإشارة لمضخم LM Input.`,
        anchorY: -0.35
      }, topResG);

      // 5) 3D X-Ray Signal Path Line connecting Front UI terminal -> Through-hole Pins -> Back Chain -> LM Input
      const lmTargetX = chNum <= 4 ? -6.55 : (chNum <= 8 ? -4.25 : -1.95);
      const pts = [
        new THREE.Vector3(chX, BOARD_H / 2 + 0.16, 4.85),   // Front UI terminal
        new THREE.Vector3(chX, -BOARD_H / 2 - 0.10, 4.85),  // Back Solder pins
        new THREE.Vector3(chX, -BOARD_H / 2 - 0.12, 4.18),  // Protection diode
        new THREE.Vector3(chX, -BOARD_H / 2 - 0.12, 2.75),  // Transistors & Resistors
        new THREE.Vector3(chX, -BOARD_H / 2 - 0.10, 1.78),  // Upper divider
        new THREE.Vector3(lmTargetX, BOARD_H / 2 + 0.12, 3.25) // Front LM Input IC
      ];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.0 });
      const sigLine = new THREE.Line(lineGeo, lineMat);
      sigLine.visible = false;
      pcbGroup.add(sigLine);
      signalChainLines.set(chainId, sigLine);
    });

    // GND Through-Hole Solder Pins on Back Bottom Edge
    (function buildBackGndAndCommsPins() {
      const g = new THREE.Group();
      [-5.64, -3.29, -0.94, 0.05, 0.52, 0.99, 1.46, 1.93, 2.40].forEach((px) => {
        g.add(createThroughHoleSolderPin(px, 4.68));
        g.add(createThroughHoleSolderPin(px, 5.02));
      });
      registerComponent({
        id: 'BACK_BOTTOM_GND_COMMS_PINS',
        name: 'أطراف لحام GND والاتصال الخلفية (Bottom Edge Pins)',
        code: 'TH-BOT-GND',
        section: 'Back Side — Bottom Edge',
        category: 'back_pins',
        side: 'bottom',
        roleSummary: 'أطراف اللحام الخلفية لقنوات الأرضي (GND) ومنافذ RS485 / WIFI.',
        anchorY: -0.45
      }, g);
    })();

    // Dynamic Component Layer rebuilt from uploaded board photos
    const dynamicGroup = new THREE.Group();
    pcbGroup.add(dynamicGroup);

    // =========================================================================
    // DEFECT STATE + SIGNAL-CHAIN HIGHLIGHTING
    // =========================================================================
    function getActiveDefectsForComp(compId) {
      return defects.filter((d) => d.componentId === compId && d.status !== 'تم الإصلاح');
    }

    function refreshHighlights() {
      const activeChainId = selectedComp && selectedComp.chainId ? selectedComp.chainId : null;

      interactiveComponents.forEach((comp) => {
        const active = getActiveDefectsForComp(comp.id);
        const isDefective = active.length > 0;
        const isSelected = selectedComp && selectedComp.id === comp.id;
        const isHovered = hoveredComp && hoveredComp.id === comp.id;
        const inSelectedChain = activeChainId && comp.chainId === activeChainId && !isSelected;

        comp.baseMaterials.forEach((base, mesh) => {
          if (isDefective) {
            mesh.material.color.setHex(0xef4444);
            mesh.material.emissive.setHex(0xdc2626);
            mesh.material.emissiveIntensity = 0.58;
          } else if (isSelected) {
            mesh.material.color.copy(base.color);
            mesh.material.emissive.setHex(0xfacc15);
            mesh.material.emissiveIntensity = 0.62;
          } else if (inSelectedChain) {
            mesh.material.color.copy(base.color);
            mesh.material.emissive.setHex(0x38bdf8);
            mesh.material.emissiveIntensity = 0.48;
          } else if (isHovered) {
            mesh.material.color.copy(base.color);
            mesh.material.emissive.setHex(0x7dd3fc);
            mesh.material.emissiveIntensity = 0.36;
          } else {
            mesh.material.color.copy(base.color);
            mesh.material.emissive.copy(base.emissive);
            mesh.material.emissiveIntensity = base.emissiveIntensity;
          }
        });
      });

      signalChainLines.forEach((line, cId) => {
        const isThisChain = activeChainId && cId === activeChainId;
        if (isThisChain || xRayEnabled) {
          line.visible = true;
          line.material.color.setHex(isThisChain ? 0xfacc15 : 0x38bdf8);
          line.material.opacity = isThisChain ? 0.95 : 0.45;
        } else {
          line.visible = false;
        }
      });
    }

    // =========================================================================
    // FLOATING GLASSMORPHIC TOOLTIP BUBBLE
    // =========================================================================
    let pendingChannelType = null;

    function getDefectActionsForComponent(comp) {
      switch (comp.category) {
        case 'ao_terminal':
          return [
            'تغيير الأوب أمب (Change Op-Amp)',
            'تغيير الـ LM (Change LM IC)',
            'إعادة لحام (Re-soldering)',
            'تغيير آي سي (Change IC)',
            'تغيير مقاومة (Change Resistor)'
          ];
        case 'lm_output':
          return [
            'تغيير الآي سي (Change IC)',
            'إعادة لحام قاعدة (Re-solder pins)'
          ];
        case 'relay_section':
          return [
            'تغيير الريليه (Change Relay)',
            'تغيير آي سي ريليه (Change Relay Driver IC)',
            'تغيير ترانزستور (Change Transistor)',
            'تغيير دايود (Change Diode)',
            'إعادة لحام (Re-soldering)'
          ];
        case 'ui_terminal':
          return [
            'تغيير آي سي LM (Change LM IC)',
            'إعادة لحام (Re-soldering)',
            'تغيير مقاومة (Change Resistor)'
          ];
        case 'lm_input':
          return [
            'تغيير الآي سي (Change IC)',
            'إعادة لحام (Re-soldering)'
          ];
        case 'gnd_terminal':
          return [
            'إعادة لحام (Re-soldering)',
            'فحص مسار الأرضي (Check GND Trace)'
          ];
        case 'ic_74hc04':
          return [
            'تغيير آي سي 74HC04 / LM324 (Change IC)',
            'إعادة لحام الأرجل (Re-solder SMD Pins)',
            'تغيير مقاومة محيطة (Change Resistor R42/R53)'
          ];
        case 'ic_rs485':
          return [
            'تغيير آي سي MAX485 (Change RS485 Transceiver)',
            'فحص قصر/شورت خطوط A-B',
            'إعادة لحام (Re-soldering)'
          ];
        case 'ptc_fuse':
          return [
            'تغيير الفيوز الحراري X010 (Change Polyfuse)',
            'قياس مقاومة الفيوز (Open / Tripped)',
            'إعادة لحام أطراف الفيوز (Re-soldering)'
          ];
        case 'diode_smd':
          return [
            'تغيير دايود الحماية (Change TVS / MELF Diode)',
            'فحص الشورت والقطبية (Short / Reverse)',
            'إعادة لحام (Re-soldering)'
          ];
        case 'reg_sot223':
          return [
            'تغيير ريجولاتور AMS1117 3.3V (Change Regulator)',
            'تغيير مكثفات التنعيم C56/C58',
            'إعادة لحام (Re-soldering)'
          ];
        case 'esp32_module':
          return [
            'تغيير وحدة ESP32-WROOM (Replace ESP32)',
            'إعادة لحام أطراف ESP32 (Re-solder Pins)',
            'فحص تغذية 3.3V وتوصيل الهوائي'
          ];
        case 'smd_passive':
          return [
            'تغيير المكثف / المقاومة (Replace SMD)',
            'إعادة لحام (Re-soldering)',
            'فحص قصر / انقطاع (Short / Open)'
          ];
        case 'back_transistor':
          return [
            'تغيير ترانزستور SOT-23 (Replace Transistor)',
            'إعادة لحام أرجل الترانزستور (Re-solder SOT-23)',
            'فحص تبديل القناة (UI / DI / NTC)'
          ];
        case 'back_resistor_net':
          return [
            'تغيير مقاومة 1001 / 2001 / 4701 (Replace Resistor)',
            'تغيير مكثف سيراميك (Replace MLCC)',
            'إعادة لحام (Re-soldering)'
          ];
        case 'back_diode':
          return [
            'تغيير دايود الحماية (Replace Diode)',
            'تغيير مكثف الحماية (Replace Cap)',
            'إعادة لحام (Re-soldering)'
          ];
        case 'back_pins':
          return [
            'إعادة لحام الأرجل المخترقة (Re-solder Thru-Hole Pins)',
            'فحص تلامس المسار (Check Trace Continuity)'
          ];
        case 'scanned_part':
          return [
            'تغيير المكون (Replace Component)',
            'إعادة لحام (Re-soldering)',
            'تلف / كسر / احتراق ظاهري',
            'شورت / تلامس مسارات (Short)'
          ];
        case 'passive_power':
        default:
          return [
            `تغيير ${comp.name.split('(')[0].trim()} (Replace)`,
            'إعادة لحام (Re-soldering)'
          ];
      }
    }

    function openTooltipForComponent(comp) {
      selectedComp = comp;
      comp.pulseTimer = 1.0;
      pendingChannelType = null;
      refreshHighlights();
      renderTooltipContent();
      updateTooltipScreenPosition();
      onComponentSelected(comp);
    }

    function closeTooltip() {
      selectedComp = null;
      pendingChannelType = null;
      if (tooltipEl) tooltipEl.style.display = 'none';
      refreshHighlights();
    }

    const engineId = 'eng_' + Math.random().toString(36).slice(2, 9);
    global.__imb3dRegistry = global.__imb3dRegistry || {};
    let currentActionsList = [];

    function renderTooltipContent() {
      if (!tooltipEl || !selectedComp) return;

      const comp = selectedComp;
      const activeDefects = getActiveDefectsForComp(comp.id);
      const regCall = `window.__imb3dRegistry['${engineId}']`;
      const sideBadge = comp.side === 'bottom' ? '🔄 الخلف (Back Side)' : '🟢 الوجه (Front Side)';

      let html = `
        <div class="pcb-bubble-header">
          <div>
            <div class="pcb-bubble-title">${comp.name}</div>
            <div class="pcb-bubble-sub">${sideBadge} • ${comp.section} • <span dir="ltr">${comp.code}</span></div>
            ${comp.partType ? `<div style="font-size:0.68rem; color:#FACC15; font-weight:700; margin-top:2px;" dir="ltr">Type: ${comp.partType}</div>` : ''}
          </div>
          <button type="button" class="pcb-bubble-close" onclick="${regCall}.closeBubble()">✕</button>
        </div>
      `;

      if (comp.roleSummary) {
        html += `
          <div style="font-size:0.75rem; line-height:1.55; color:#E2E8F0; background:rgba(30,41,59,0.72); border:1px solid rgba(56,189,248,0.28); border-radius:9px; padding:0.48rem 0.6rem; margin-bottom:0.5rem;">
            <strong style="color:#38BDF8;">📌 الوظيفة الهندسية:</strong> ${comp.roleSummary}
          </div>
        `;
      }

      if (comp.chainId) {
        const chainComps = interactiveComponents.filter((c) => c.chainId === comp.chainId);
        if (chainComps.length > 1) {
          html += `
            <div style="margin-bottom:0.5rem;">
              <div class="pcb-bubble-section-label" style="color:#FACC15;">🔗 سلسلة إشارة القناة ${comp.channelNum || ''} (اضغط لفحص كل مكون):</div>
              <div style="display:flex; flex-wrap:wrap; gap:4px;">
                ${chainComps.map((cc) => `
                  <button type="button" class="chip-btn ${cc.id === comp.id ? 'active' : ''}" style="font-size:0.68rem; min-height:26px; padding:2px 6px;" onclick="${regCall}.inspectComp('${cc.id}')">
                    ${cc.code}
                  </button>
                `).join('')}
              </div>
            </div>
          `;
        }
      }

      if (mode === 'viewer') {
        const defaultRole = comp.roleSummary || (
          comp.side === 'bottom'
            ? 'عنصر تكييف وحماية إشارة على الجهة الخلفية للوحة (Back Side).'
            : 'عنصر أساسي على الجهة الأمامية للوحة (Front Side).'
        );
        if (!comp.roleSummary) {
          html += `
            <div style="font-size:0.76rem; line-height:1.55; color:#E2E8F0; background:rgba(30,41,59,0.72); border:1px solid rgba(56,189,248,0.28); border-radius:9px; padding:0.48rem 0.6rem; margin-bottom:0.5rem;">
              <strong style="color:#38BDF8;">📌 الوصف الهندسي:</strong> ${defaultRole}
            </div>
          `;
        }
        if (comp.subParts && comp.subParts.length > 0) {
          html += `
            <div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.24); border-radius:9px; padding:0.5rem 0.65rem; margin-bottom:0.5rem;">
              <div style="font-size:0.74rem; font-weight:800; color:#86EFAC; margin-bottom:0.35rem;">🧩 مكونات مسار الإشارة (اضغط للتفاصيل):</div>
              <div style="display:flex; flex-direction:column; gap:3px;">
                ${comp.subParts.map((sp) => `
                  <button type="button" style="text-align:right; background:${sp.id === comp.id ? 'rgba(56,189,248,0.22)' : 'rgba(30,41,59,0.65)'}; color:${sp.id === comp.id ? '#FEF08A' : '#CBD5E1'}; border:1px solid ${sp.id === comp.id ? '#38BDF8' : 'rgba(148,163,184,0.2)'}; border-radius:6px; padding:4px 7px; font-size:0.7rem; font-weight:700; cursor:pointer;" onclick="${regCall}.inspectComp('${sp.id}')">
                    ${sp.id === comp.id ? '◀ ' : '• '}${sp.label}
                  </button>
                `).join('')}
              </div>
            </div>
          `;
        }
        html += `
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px;">
            <button type="button" class="pcb-btn-mode" style="flex:1; text-align:center;" onclick="${regCall}.inspectComp('${comp.id}')">
              🔍 تركيز الكاميرا
            </button>
          </div>
        `;
      } else if (mode === 'maintenance') {
        if (activeDefects.length === 0) {
          html += `
            <div class="pcb-bubble-ok">
              ✅ هذا المكون سليم ولا توجد عليه أعطال مسجلة حالياً.
            </div>
          `;
        } else {
          html += `<div class="pcb-bubble-section-label">الأعطال المسجلة على هذا المكون:</div>`;
          activeDefects.forEach((def) => {
            const safeId = String(def.id).replace(/'/g, "\\'");
            html += `
              <div class="pcb-defect-card">
                <div class="pcb-defect-action">⚠️ ${def.defectAction}</div>
                ${def.channelType ? `<div class="pcb-defect-meta">الوضع: <strong>${def.channelType}</strong></div>` : ''}
                <div class="pcb-defect-meta">سجلها: ${def.loggedBy || '-'} • ${def.loggedAt || ''}</div>
                <button type="button" class="pcb-btn-repair" onclick="${regCall}.repairDefect('${safeId}')">
                  🔧 إصلاح (Mark as Repaired)
                </button>
              </div>
            `;
          });
        }
      } else {
        // Inspection Mode
        if (activeDefects.length > 0) {
          html += `<div class="pcb-active-alert">🔴 مسجل ${activeDefects.length} عطل نشط على هذا المكون</div>`;
        }

        if (comp.category === 'ui_terminal' && !pendingChannelType) {
          html += `
            <div class="pcb-bubble-section-label">1. حدد نوع الإشارة للقناة أولاً (Channel Mode):</div>
            <div class="pcb-btn-stack">
              <button type="button" class="pcb-btn-mode" onclick="${regCall}.pickChannel('Analog Input (أنالوج إنبوت)')">
                📊 Analog Input (أنالوج إنبوت)
              </button>
              <button type="button" class="pcb-btn-mode" onclick="${regCall}.pickChannel('Digital Input (ديجيتال إنبوت 0/1)')">
                🔌 Digital Input (ديجيتال إنبوت 0/1)
              </button>
              <button type="button" class="pcb-btn-mode" onclick="${regCall}.pickChannel('NTC (درجة الحرارة)')">
                🌡️ NTC (درجة الحرارة)
              </button>
            </div>
          `;
        } else {
          if (pendingChannelType) {
            html += `
              <div class="pcb-channel-pill">
                النوع المختار: <strong>${pendingChannelType}</strong>
                <span class="pcb-change-link" onclick="${regCall}.pickChannel(null)">تغيير</span>
              </div>
            `;
          }
          html += `<div class="pcb-bubble-section-label">${pendingChannelType ? '2. اختر إجراء العطل / التعديل:' : 'اختر إجراء العطل / الصيانة:'}</div>`;
          html += `<div class="pcb-btn-stack">`;
          currentActionsList = getDefectActionsForComponent(comp);
          currentActionsList.forEach((actionStr, idx) => {
            html += `
              <button type="button" class="pcb-btn-defect" onclick="${regCall}.logDefectIdx(${idx})">
                ⚡ ${actionStr}
              </button>
            `;
          });
          html += `</div>`;
        }
      }

      tooltipEl.innerHTML = html;
      tooltipEl.style.display = 'block';
    }

    function updateTooltipScreenPosition() {
      if (!tooltipEl || !selectedComp || tooltipEl.style.display === 'none') return;
      const worldPos = new THREE.Vector3();
      selectedComp.group.getWorldPosition(worldPos);
      const localOffset = new THREE.Vector3(0, selectedComp.anchorY, 0).applyQuaternion(pcbGroup.quaternion);
      worldPos.add(localOffset);
      worldPos.project(camera);

      const cw = container.clientWidth || 800;
      const ch = container.clientHeight || 500;

      // Clamp inside viewport so floating bubble stays readable on mobile
      let x = (worldPos.x * 0.5 + 0.5) * cw;
      let y = (-worldPos.y * 0.5 + 0.5) * ch;
      if (worldPos.z > 1) {
        x = cw / 2;
        y = ch - 24;
      }

      const bw = tooltipEl.offsetWidth || 250;
      const bh = tooltipEl.offsetHeight || 180;

      x = Math.max(bw / 2 + 12, Math.min(cw - bw / 2 - 12, x));
      y = Math.max(bh + 14, Math.min(ch - 14, y));

      tooltipEl.style.left = `${x}px`;
      tooltipEl.style.top = `${y}px`;
    }

    // Bind instance-scoped hooks for inline HTML buttons inside bubble
    global.__imb3dRegistry[engineId] = {
      closeBubble: closeTooltip,
      inspectComp: function (compId) {
        focusComponentById(compId);
      },
      pickChannel: function (ch) {
        pendingChannelType = ch;
        renderTooltipContent();
        updateTooltipScreenPosition();
      },
      logDefectIdx: function (idx) {
        if (!selectedComp) return;
        const defectAction = currentActionsList[idx];
        if (!defectAction) return;
        onSelectDefect({
          componentId: selectedComp.id,
          componentName: selectedComp.name,
          section: selectedComp.section,
          channelType: pendingChannelType || '',
          defectAction: defectAction
        });
        closeTooltip();
      },
      repairDefect: function (defectId) {
        onMarkRepaired(defectId);
        renderTooltipContent();
        updateTooltipScreenPosition();
      }
    };

    // =========================================================================
    // UNRESTRICTED 360° FREE QUATERNION ROTATION (X & Y AXES) + RAYCASTING
    // =========================================================================
    const Y_AXIS = new THREE.Vector3(0, 1, 0);
    const X_AXIS = new THREE.Vector3(1, 0, 0);
    let isFreeRotating = false;
    let rotLastX = 0, rotLastY = 0;
    let rotVelY = 0, rotVelX = 0;
    const activeTouchPointers = new Set();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0, downY = 0;

    function applyQuaternionSpin(dx, dy) {
      const sensitivity = 0.0068;
      const qYaw = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, dx * sensitivity);
      const qPitch = new THREE.Quaternion().setFromAxisAngle(X_AXIS, dy * sensitivity);
      pcbGroup.quaternion.premultiply(qYaw).premultiply(qPitch).normalize();
    }

    renderer.domElement.addEventListener('pointerdown', (e) => {
      activeTouchPointers.add(e.pointerId);
      downX = e.clientX;
      downY = e.clientY;
      const isPanGesture = e.button === 2 || e.button === 1 || e.ctrlKey || e.shiftKey || e.metaKey || activeTouchPointers.size > 1;
      if (!isPanGesture && e.button === 0) {
        isFreeRotating = true;
        rotLastX = e.clientX;
        rotLastY = e.clientY;
        rotVelX = 0;
        rotVelY = 0;
      } else {
        isFreeRotating = false;
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!isFreeRotating || activeTouchPointers.size > 1) return;
      const dx = e.clientX - rotLastX;
      const dy = e.clientY - rotLastY;
      rotLastX = e.clientX;
      rotLastY = e.clientY;
      rotVelX = dx;
      rotVelY = dy;
      applyQuaternionSpin(dx, dy);
    });

    function endRotatePointer(e) {
      activeTouchPointers.delete(e.pointerId);
      isFreeRotating = false;
    }
    window.addEventListener('pointerup', endRotatePointer);
    window.addEventListener('pointercancel', endRotatePointer);

    renderer.domElement.addEventListener('pointerup', (e) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 9) return; // Was orbiting/panning, not a tap

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const targets = Array.from(meshToComponent.keys());
      const hits = raycaster.intersectObjects(targets, false);

      if (hits.length > 0) {
        const comp = meshToComponent.get(hits[0].object);
        if (comp) {
          openTooltipForComponent(comp);
          return;
        }
      }

      // Clicking bare Back Side PCB auto-selects nearest of the 12 UI/DI/NTC channels
      const boardHits = raycaster.intersectObject(boardMesh, false);
      if (boardHits.length > 0) {
        const localPt = pcbGroup.worldToLocal(boardHits[0].point.clone());
        if (localPt.y < 0) {
          let bestIdx = 0;
          let bestDist = Infinity;
          uiChannelXs.forEach((cx, idx) => {
            const d = Math.abs(localPt.x - cx);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = idx;
            }
          });
          const targetId = `BACK_CH${bestIdx + 1}_QA`;
          const chComp = interactiveComponents.find((c) => c.id === targetId);
          if (chComp) {
            openTooltipForComponent(chComp);
            return;
          }
        }
      }
      closeTooltip();
    });

    renderer.domElement.addEventListener('pointermove', (e) => {
      if (isFreeRotating) {
        renderer.domElement.style.cursor = 'grabbing';
        return;
      }
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const targets = Array.from(meshToComponent.keys());
      const hits = raycaster.intersectObjects(targets, false);
      const nextHover = hits.length > 0 ? meshToComponent.get(hits[0].object) : null;
      if (nextHover !== hoveredComp) {
        hoveredComp = nextHover;
        refreshHighlights();
      }
      renderer.domElement.style.cursor = hoveredComp ? 'pointer' : 'grab';
    });

    // =========================================================================
    // CAMERA PRESETS, RESET VIEW, FLIP SIDE, X-RAY SIGNAL PATH & OVERLAY CONTROLS
    // =========================================================================
    let currentSideView = 'top';

    function resetView() {
      closeTooltip();
      rotVelX = 0;
      rotVelY = 0;
      pcbGroup.quaternion.set(0, 0, 0, 1);
      camera.position.set(DEFAULT_CAM_POS[0], DEFAULT_CAM_POS[1], DEFAULT_CAM_POS[2]);
      controls.target.set(DEFAULT_TARGET[0], DEFAULT_TARGET[1], DEFAULT_TARGET[2]);
      controls.update();
      currentSideView = 'top';
    }

    function focusView(preset) {
      closeTooltip();
      rotVelX = 0;
      rotVelY = 0;
      if (preset === 'bottom') {
        pcbGroup.quaternion.setFromAxisAngle(X_AXIS, Math.PI);
        camera.position.set(0, 16.5, 11.5);
        controls.target.set(0, 0, 0);
        currentSideView = 'bottom';
        controls.update();
        return;
      }

      pcbGroup.quaternion.set(0, 0, 0, 1);
      const presets = {
        all: { pos: DEFAULT_CAM_POS, target: DEFAULT_TARGET, side: 'top' },
        front: { pos: [0, 17.2, 7.5], target: [0, 0, 0], side: 'top' },
        ao: { pos: [-5.5, 7.8, 0.2], target: [-5.5, 0, -4.1], side: 'top' },
        relays: { pos: [0.4, 8.2, 1.2], target: [0.4, 0, -3.2], side: 'top' },
        ui: { pos: [-4.0, 7.8, 9.6], target: [-4.0, 0, 4.1], side: 'top' },
        esp: { pos: [-5.6, 6.8, 4.8], target: [-5.9, 0, 1.0], side: 'top' },
        power: { pos: [6.2, 7.8, 4.5], target: [5.5, 0, -1.0], side: 'top' }
      };
      const p = presets[preset] || presets.all;
      currentSideView = p.side || 'top';
      camera.position.set(p.pos[0], p.pos[1], p.pos[2]);
      controls.target.set(p.target[0], p.target[1], p.target[2]);
      controls.update();
    }

    function flipSide() {
      const targetSide = currentSideView === 'top' ? 'bottom' : 'front';
      focusView(targetSide);
      return currentSideView;
    }

    function setXRay(enabled) {
      xRayEnabled = !!enabled;
      const op = xRayEnabled ? 0.34 : 1.0;
      [topMat, botMat, edgeMat].forEach((m) => {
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
      const comp = interactiveComponents.find((c) => c.id === compId);
      if (!comp) return;
      rotVelX = 0;
      rotVelY = 0;
      if (comp.side === 'bottom') {
        pcbGroup.quaternion.setFromAxisAngle(X_AXIS, Math.PI);
        currentSideView = 'bottom';
      } else {
        pcbGroup.quaternion.set(0, 0, 0, 1);
        currentSideView = 'top';
      }
      pcbGroup.updateMatrixWorld(true);
      const wp = new THREE.Vector3();
      comp.group.getWorldPosition(wp);
      if (wp.lengthSq() < 0.01) {
        const box = new THREE.Box3().setFromObject(comp.group);
        box.getCenter(wp);
      }
      controls.target.copy(wp);
      camera.position.set(wp.x, wp.y + 5.8, wp.z + 4.4);
      controls.update();
      openTooltipForComponent(comp);
    }

    function getComponentsInventory(sideFilter) {
      return interactiveComponents
        .filter((c) => !sideFilter || c.side === sideFilter)
        .map((c) => ({
          id: c.id,
          name: c.name,
          code: c.code,
          partType: c.partType,
          section: c.section,
          category: c.category,
          side: c.side,
          channelNum: c.channelNum,
          roleSummary: c.roleSummary
        }));
    }

    // Resize handling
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

    // Animation loop (Inertia spin + pulse/glow on clicked & defective components)
    function animate() {
      requestAnimationFrame(animate);
      if (!isFreeRotating && (Math.abs(rotVelX) > 0.08 || Math.abs(rotVelY) > 0.08)) {
        applyQuaternionSpin(rotVelX, rotVelY);
        rotVelX *= 0.88;
        rotVelY *= 0.88;
      }
      pulseClock += 0.06;

      interactiveComponents.forEach((comp) => {
        // Click pulse scale animation
        if (comp.pulseTimer > 0) {
          comp.pulseTimer = Math.max(0, comp.pulseTimer - 0.04);
          const s = 1 + Math.sin(comp.pulseTimer * Math.PI) * 0.16;
          comp.group.scale.set(s, s, s);
        } else {
          comp.group.scale.set(1, 1, 1);
        }

        // Red alert breathing glow on defective components
        const active = getActiveDefectsForComp(comp.id);
        if (active.length > 0) {
          const glow = 0.45 + Math.sin(pulseClock * 1.4) * 0.25;
          comp.baseMaterials.forEach((_, mesh) => {
            mesh.material.emissiveIntensity = glow;
          });
        }
      });

      controls.update();
      renderer.render(scene, camera);
      updateTooltipScreenPosition();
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

    function buildComponentsFromPhoto(dataUrl, side) {
      const targetSide = side === 'bottom' ? 'bottom' : 'top';
      return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          // Project uploaded photo subtly onto board surface to align traces with new 3D components
          setOverlay(targetSide, true, 0.45, dataUrl);

          const W = 120, H = 80;
          const off = document.createElement('canvas');
          off.width = W;
          off.height = H;
          const ctx = off.getContext('2d');
          ctx.drawImage(img, 0, 0, W, H);
          const pixels = ctx.getImageData(0, 0, W, H).data;

          // Clear previous scanned components on same build pass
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
              const isDominantGreenPcb = avgG > avgR * 1.22 && avgG > avgB * 1.18 && darkPx < n * 0.28 && brightPx < n * 0.25;
              if (isDominantGreenPcb) continue;

              const wx = -BOARD_W / 2 + ((c + 0.5) / cols) * (BOARD_W - 0.8) + 0.4;
              const wz = -BOARD_D / 2 + ((r + 0.5) / rows) * (BOARD_D - 0.8) + 0.4;
              const isFlip = targetSide === 'bottom';
              const yBase = isFlip ? -BOARD_H / 2 : BOARD_H / 2;

              let meshGroup = null;
              let label = '';
              let code = `SCAN-${r + 1}-${c + 1}`;
              let anchorH = 0.55;

              if (bluePx > n * 0.22) {
                meshGroup = createTerminalBlock(wx, wz, 0x2563eb, code, 0.45, 0.65, 0.52);
                label = `روزيتا / مكثف أزرق مكتشف (${code})`;
                anchorH = 0.72;
              } else if (warmPx > n * 0.22) {
                meshGroup = createBoxCap(wx, wz, 0xeab308, 0.62, 0.44, 0.42);
                label = `مكثف / عنصر أصفر مكتشف (${code})`;
                anchorH = 0.62;
              } else if (brightPx > n * 0.30) {
                meshGroup = createElectrolyticCap(wx, wz);
                meshGroup.scale.set(0.68, 0.68, 0.68);
                label = `مكثف / ملف معدني مكتشف (${code})`;
                anchorH = 0.85;
              } else if (darkPx > n * 0.32) {
                meshGroup = createIcChip(wx, wz, 0.72, 0.52, code);
                label = `آي سي / ريليه مكتشف (${code})`;
                anchorH = 0.45;
              }

              if (meshGroup && addedCount < 32) {
                if (isFlip) {
                  meshGroup.position.y = yBase;
                  meshGroup.scale.y *= -1;
                  anchorH = -Math.abs(anchorH);
                }
                registerComponent({
                  id: `DYN_${targetSide.toUpperCase()}_${r}_${c}`,
                  name: label,
                  code,
                  section: `مكون مضاف من الصورة (${targetSide === 'bottom' ? 'الخلف' : 'الوجه'})`,
                  category: 'scanned_part',
                  isDynamic: true,
                  pulseOnCreate: true,
                  anchorY: anchorH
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

    function setBoardModelLabel(label) {
      currentBoardLabel = label || 'IMB-142';
      const newTop = makePcbCanvasTexture(true);
      topMat.map = newTop;
      topMat.needsUpdate = true;
    }

    return {
      setMode(newMode) {
        mode = newMode;
        closeTooltip();
      },
      setDefects(newDefects) {
        defects = Array.isArray(newDefects) ? newDefects : [];
        refreshHighlights();
        if (selectedComp) {
          renderTooltipContent();
          updateTooltipScreenPosition();
        }
      },
      focusView,
      resetView,
      flipSide,
      focusComponentById,
      setXRay,
      getComponentsInventory,
      setOverlay,
      buildComponentsFromPhoto,
      clearDynamicComponents,
      setBoardModelLabel,
      resize: handleResize,
      closeTooltip
    };
  }

  global.Imb3dEngine = { create: createImb3dEngine };
})(window);
