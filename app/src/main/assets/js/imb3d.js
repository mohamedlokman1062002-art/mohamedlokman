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

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 12.5, 10.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 4.2;
    controls.maxDistance = 28;
    controls.maxPolarAngle = Math.PI * 0.98;
    controls.enablePan = true;

    // Lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.72);
    scene.add(ambient);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.95);
    dirLight1.position.set(6, 14, 8);
    dirLight1.castShadow = true;
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x93c5fd, 0.45);
    dirLight2.position.set(-10, -8, -8);
    scene.add(dirLight2);

    const rimLight = new THREE.PointLight(0x34d399, 0.35, 30);
    rimLight.position.set(0, 8, -9);
    scene.add(rimLight);

    // Subtle engineering grid floor below board
    const grid = new THREE.GridHelper(32, 32, 0x1e3a5f, 0x132038);
    grid.position.y = -1.6;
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
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = 'bold 28px monospace';
        ctx.fillText('ONAS TECH • BOTTOM SOLDER MASK', 480, 540);
      }

      const tex = new THREE.CanvasTexture(c);
      tex.anisotropy = 4;
      return tex;
    }

    let currentBoardLabel = options.boardLabel || 'IMB-142';
    const topCanvasTex = makePcbCanvasTexture(true);
    const botTex = makePcbCanvasTexture(false);
    const topTex = topCanvasTex;
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x165b33, roughness: 0.65 });
    const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.48, metalness: 0.08 });
    const botMat = new THREE.MeshStandardMaterial({ map: botTex, roughness: 0.55, metalness: 0.06 });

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

    // Component Registry for Raycasting & Defect Highlighting
    const interactiveComponents = [];
    const meshToComponent = new Map();
    let selectedComp = null;
    let hoveredComp = null;
    let pulseClock = 0;

    function registerComponent(meta, groupMesh, targetParent) {
      const baseMaterials = new Map();
      const compObj = {
        id: meta.id,
        name: meta.name,
        code: meta.code || meta.id,
        section: meta.section,
        category: meta.category,
        channelDefault: meta.channelDefault || null,
        isDynamic: !!meta.isDynamic,
        group: groupMesh,
        baseMaterials,
        anchorY: meta.anchorY || 0.7,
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
    for (let grp = 0; grp < 3; grp++) {
      for (let ch = 1; ch <= 4; ch++) {
        const uiNum = grp * 4 + ch;
        const codeStr = `UI${uiNum < 10 ? '0' + uiNum : uiNum}`;
        const m = createTerminalBlock(cursorX, 4.85, 0x2563eb, codeStr, 0.43, 0.72, 0.56);
        registerComponent({
          id: codeStr,
          name: `روزيتا إنبوت ${uiNum} (${codeStr})`,
          code: codeStr,
          section: 'Universal Inputs (Bottom-Left)',
          category: 'ui_terminal',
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

    // Dynamic Component Layer rebuilt from uploaded board photos
    const dynamicGroup = new THREE.Group();
    pcbGroup.add(dynamicGroup);

    // =========================================================================
    // DEFECT STATE HIGHLIGHTING
    // =========================================================================
    function getActiveDefectsForComp(compId) {
      return defects.filter((d) => d.componentId === compId && d.status !== 'تم الإصلاح');
    }

    function refreshHighlights() {
      interactiveComponents.forEach((comp) => {
        const active = getActiveDefectsForComp(comp.id);
        const isDefective = active.length > 0;
        const isSelected = selectedComp && selectedComp.id === comp.id;

        comp.baseMaterials.forEach((base, mesh) => {
          if (isDefective) {
            mesh.material.color.setHex(0xef4444);
            mesh.material.emissive.setHex(0xdc2626);
            mesh.material.emissiveIntensity = 0.58;
          } else if (isSelected) {
            mesh.material.color.copy(base.color);
            mesh.material.emissive.setHex(0xfacc15);
            mesh.material.emissiveIntensity = 0.55;
          } else {
            mesh.material.color.copy(base.color);
            mesh.material.emissive.copy(base.emissive);
            mesh.material.emissiveIntensity = base.emissiveIntensity;
          }
        });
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

      let html = `
        <div class="pcb-bubble-header">
          <div>
            <div class="pcb-bubble-title">${comp.name}</div>
            <div class="pcb-bubble-sub">${comp.section} • <span dir="ltr">${comp.code}</span></div>
          </div>
          <button type="button" class="pcb-bubble-close" onclick="${regCall}.closeBubble()">✕</button>
        </div>
      `;

      if (mode === 'maintenance') {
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
      worldPos.y += selectedComp.anchorY;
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
    // RAYCASTING (Pointer tap / click & drag distinction)
    // =========================================================================
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0, downY = 0;

    renderer.domElement.addEventListener('pointerdown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
    });

    renderer.domElement.addEventListener('pointerup', (e) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 8) return; // Was orbiting/panning, not a tap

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
        }
      } else {
        closeTooltip();
      }
    });

    renderer.domElement.addEventListener('pointermove', (e) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const targets = Array.from(meshToComponent.keys());
      const hits = raycaster.intersectObjects(targets, false);
      hoveredComp = hits.length > 0 ? meshToComponent.get(hits[0].object) : null;
      renderer.domElement.style.cursor = hoveredComp ? 'pointer' : 'grab';
    });

    // =========================================================================
    // CAMERA PRESETS & OVERLAY CONTROLS
    // =========================================================================
    function focusView(preset) {
      closeTooltip();
      const presets = {
        all: { pos: [0, 12.5, 10.5], target: [0, 0, 0] },
        ao: { pos: [-5.5, 6.2, -0.5], target: [-5.5, 0, -4.1] },
        relays: { pos: [0.4, 6.8, 0.5], target: [0.4, 0, -3.2] },
        ui: { pos: [-4.0, 6.5, 8.8], target: [-4.0, 0, 4.1] },
        power: { pos: [6.2, 6.5, 3.8], target: [5.5, 0, -1.0] },
        bottom: { pos: [0, -12.5, 7.5], target: [0, 0, 0] }
      };
      const p = presets[preset] || presets.all;
      camera.position.set(p.pos[0], p.pos[1], p.pos[2]);
      controls.target.set(p.target[0], p.target[1], p.target[2]);
      controls.update();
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
      const wp = new THREE.Vector3();
      comp.group.getWorldPosition(wp);
      if (wp.lengthSq() < 0.01) {
        const box = new THREE.Box3().setFromObject(comp.group);
        box.getCenter(wp);
      }
      controls.target.copy(wp);
      camera.position.set(wp.x, wp.y + 5.2, wp.z + 4.0);
      controls.update();
      openTooltipForComponent(comp);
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

    // Animation loop (pulse/glow on clicked & defective components)
    function animate() {
      requestAnimationFrame(animate);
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
      focusComponentById,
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
