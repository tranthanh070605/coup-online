(() => {
  'use strict';

  const PIGEON_MODEL_URL = '/assets/models/city-pigeon.glb';
  const PIGEON_TARGET_HEIGHT = 0.56;
  const MAX_BIRD_INSTANCES = 64;
  const MAX_CRUMB_INSTANCES = 64;

  // Physics constants mirrored from game/pigeonAgents/rules.js
  const WALK_SPEED = 4.2;
  const BACK_SPEED = 2.8;
  const SPRINT_SPEED = 7.4;
  const FLY_SPEED = 6.4;
  const MAX_HEAD_YAW = 1.31;
  const MAX_HEAD_PITCH = 0.70;
  const BODY_FOLLOW_SPEED = 9.5;
  const BODY_AIM_SPEED = 16.0;
  const HEAD_MOVE_SPEED = 14.0;
  const HEAD_TRACK_SPEED = 15.0;
  const NECK_PIVOT = [0.0, 0.385, 0.145];
  const NECK_Y_START = 0.355;
  const NECK_Y_END = 0.445;

  function detectMobile() {
    if (typeof window === 'undefined') return false;
    try {
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
    } catch {}
    return typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  }

  function createPigeonAgents3D(containerEl) {
    let THREE = null;
    let GLTFLoader = null;
    let renderer = null;
    let scene = null;
    let camera = null;
    let mapGroup = null;
    let missionGroup = null;
    let fxGroup = null;
    let birdGroup = null;
    let safeZoneGroup = null;
    let safeZoneCyl = null;
    let safeZoneRing = null;
    let safeZoneBeacon = null;

    // UAV, Mystery Crates & Smoke Clouds
    let uavGroup = null;
    let uavScanGroup = null;
    let uavRotors = [];
    let uavTarget = { active: false, x: 0, z: 0, yaw: 0, r: 8.5 };
    let uavCur = { x: 0, z: 0, yaw: 0 };
    let crateGroup = null;
    let smokeGroup = null;
    const crateMeshes = new Map();
    const smokeMeshes = new Map();

    // Instanced rendering assets
    let birdInstancedMesh = null;
    let birdHeadAnglesAttr = null;
    let birdFallbackGeo = null;
    let birdFallbackMat = null;
    let birdGlbGeo = null;
    let birdGlbMat = null;
    let instanceSlotToEid = [];
    let myInstanceSlot = -1;

    let crumbBodyInstanced = null;
    let crumbHaloInstanced = null;
    const crumbPositions = new Map(); // id -> { x, y, z }

    // Shared geometries/materials (zero per-entity allocations)
    let shared = null;
    let modelReady = false;
    let modelLoadPromise = null;
    let currentMapId = null;
    let currentMapDef = null;
    let fountainJetMesh = null;

    const birdRigs = new Map(); // eid -> lightweight rig (wings, weapons, alert, shadow)
    const missionMeshes = new Map(); // id -> mesh
    const particles = [];
    const tracers = [];
    const sonarPulses = [];
    const seenFxIds = new Set();
    const localHiddenCrumbs = new Set();

    // Reusable scratch objects (zero GC in animate loop)
    let tmpObj = null;
    let tmpMatrix = null;
    let tmpZeroMatrix = null;
    let tmpVecA = null;
    let tmpVecB = null;
    let tmpVecC = null;

    let mounted = false;
    let rafId = 0;
    let lastTime = 0;
    let latestFrame = null;
    let lastFrameArrivalMs = 0;
    let myPredicted = null; // { yaw, pitch, scoping, drawn, weaponId }
    let localInput = { moveX: 0, moveZ: 0, sprint: false, fly: false, turbo: false };
    let localSim = {
      initialized: false,
      eid: null,
      x: 0,
      y: 0,
      z: 0,
      vy: 0,
      bodyYaw: 0,
      headYaw: 0,
      headPitch: 0,
      headTrackingCamera: true,
      lastCamYaw: 0,
      lastCamPitch: 0,
      grounded: true,
    };
    let spectateIdx = 0;
    let onFrameTick = null;

    function initSharedAssets() {
      if (shared || !THREE) return;

      const buildWingGeo = (s) => {
        const geo = new THREE.BufferGeometry();
        const verts = new Float32Array([
          0, 0.02, 0.14,
          s * 0.42, 0.04, 0.02,
          0, 0, -0.14,

          s * 0.42, 0.04, 0.02,
          s * 0.62, -0.02, -0.18,
          0, 0, -0.14,
        ]);
        geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
        geo.computeVertexNormals();
        return geo;
      };

      const alertCanvas = document.createElement('canvas');
      alertCanvas.width = 64;
      alertCanvas.height = 64;
      const aCtx = alertCanvas.getContext('2d');
      aCtx.fillStyle = '#e53935';
      aCtx.beginPath();
      aCtx.arc(32, 32, 26, 0, Math.PI * 2);
      aCtx.fill();
      aCtx.strokeStyle = '#ffffff';
      aCtx.lineWidth = 4;
      aCtx.stroke();
      aCtx.fillStyle = '#ffffff';
      aCtx.font = 'bold 40px sans-serif';
      aCtx.textAlign = 'center';
      aCtx.textBaseline = 'middle';
      aCtx.fillText('!', 32, 34);
      const alertTex = new THREE.CanvasTexture(alertCanvas);
      alertTex.colorSpace = THREE.SRGBColorSpace;

      const shadowGeo = new THREE.CircleGeometry(0.26, 12);
      shadowGeo.rotateX(-Math.PI / 2);

      const landingRingGeo = new THREE.RingGeometry(0.24, 0.31, 24);
      landingRingGeo.rotateX(-Math.PI / 2);

      const haloGeo = new THREE.RingGeometry(0.095, 0.145, 14);
      haloGeo.rotateX(-Math.PI / 2);

      // Mystery crate '?' texture
      const crateCanvas = document.createElement('canvas');
      crateCanvas.width = 64;
      crateCanvas.height = 64;
      const cCtx = crateCanvas.getContext('2d');
      cCtx.fillStyle = '#4c1d95';
      cCtx.fillRect(0, 0, 64, 64);
      cCtx.strokeStyle = '#c4b5fd';
      cCtx.lineWidth = 6;
      cCtx.strokeRect(3, 3, 58, 58);
      cCtx.fillStyle = '#fef08a';
      cCtx.font = 'bold 40px sans-serif';
      cCtx.textAlign = 'center';
      cCtx.textBaseline = 'middle';
      cCtx.fillText('?', 32, 35);
      const crateTex = new THREE.CanvasTexture(crateCanvas);
      crateTex.colorSpace = THREE.SRGBColorSpace;

      shared = {
        wingGeoL: buildWingGeo(1),
        wingGeoR: buildWingGeo(-1),
        wingMat: new THREE.MeshStandardMaterial({
          color: 0x6f7a87,
          roughness: 0.72,
          metalness: 0.08,
          side: THREE.DoubleSide,
        }),
        shadowGeo,
        shadowMat: new THREE.MeshBasicMaterial({
          color: 0x000000,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
        landingRingGeo,
        landingRingMat: new THREE.MeshBasicMaterial({
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        }),
        alertMat: new THREE.SpriteMaterial({ map: alertTex, depthTest: true }),
        steelMat: new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.4, metalness: 0.7 }),
        woodMat: new THREE.MeshStandardMaterial({ color: 0x6d4729, roughness: 0.75 }),
        accentMat: new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.3, metalness: 0.8 }),
        // Weapon shared geometries
        sgStockGeo: new THREE.BoxGeometry(0.06, 0.08, 0.22),
        sgBodyGeo: new THREE.BoxGeometry(0.07, 0.08, 0.24),
        sgBarrelGeo: new THREE.CylinderGeometry(0.02, 0.02, 0.42, 8),
        snBodyGeo: new THREE.BoxGeometry(0.055, 0.075, 0.38),
        snBarrelGeo: new THREE.CylinderGeometry(0.014, 0.018, 0.66, 8),
        snScopeGeo: new THREE.CylinderGeometry(0.024, 0.024, 0.18, 10),
        piGripGeo: new THREE.BoxGeometry(0.04, 0.09, 0.055),
        piSlideGeo: new THREE.BoxGeometry(0.045, 0.05, 0.18),
        piSilencerGeo: new THREE.CylinderGeometry(0.016, 0.016, 0.16, 8),
        // Particles
        featherGeo: new THREE.PlaneGeometry(0.14, 0.06),
        featherMats: [0x9aa4b0, 0x6f7b89, 0xdbe1e8, 0x3b605c].map(
          (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
        ),
        crumbPopGeo: new THREE.DodecahedronGeometry(0.032, 0),
        crumbPopMats: [0xd99b4e, 0xe8b972, 0xc47e35].map(
          (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.95 }),
        ),
        // Mission spots
        missionStarGeo: new THREE.OctahedronGeometry(0.28, 0),
        missionStarMat: new THREE.MeshStandardMaterial({
          color: 0xffd54f,
          emissive: 0xff9800,
          emissiveIntensity: 0.75,
          roughness: 0.25,
        }),
        missionBeamGeo: new THREE.CylinderGeometry(0.18, 0.45, 5.5, 12, 1, true),
        missionBeamMat: new THREE.MeshBasicMaterial({
          color: 0xffd54f,
          transparent: true,
          opacity: 0.16,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
        // Instanced crumbs
        crumbBodyGeo: new THREE.DodecahedronGeometry(0.055, 0),
        crumbBodyMat: new THREE.MeshStandardMaterial({ color: 0xe3a854, roughness: 0.82, emissive: 0x3e2609 }),
        crumbHaloGeo: haloGeo,
        crumbHaloMat: new THREE.MeshBasicMaterial({
          color: 0xf7d070,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
        // Mystery crates (box only, no tall purple beam)
        crateBoxGeo: new THREE.BoxGeometry(0.62, 0.62, 0.62),
        crateBoxMat: new THREE.MeshStandardMaterial({
          map: crateTex,
          emissive: 0x3b0764,
          emissiveIntensity: 0.45,
          roughness: 0.35,
          metalness: 0.25,
        }),
        // Smoke clouds
        smokePuffGeo: new THREE.IcosahedronGeometry(1.0, 1),
        smokePuffMat: new THREE.MeshStandardMaterial({
          color: 0xcbd5e1,
          roughness: 0.96,
          metalness: 0,
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
        // Shield break shards
        shieldShardGeo: new THREE.OctahedronGeometry(0.09, 0),
        shieldShardMat: new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.95,
        }),
      };

      shared.sgBarrelGeo.rotateX(Math.PI / 2);
      shared.snBarrelGeo.rotateX(Math.PI / 2);
      shared.snScopeGeo.rotateX(Math.PI / 2);
      shared.piSilencerGeo.rotateX(Math.PI / 2);
      shared.crumbBodyGeo.scale(1.25, 0.72, 1.0);
      shared.crumbBodyGeo.translate(0, 0.04, 0);

      tmpObj = new THREE.Object3D();
      tmpMatrix = new THREE.Matrix4();
      tmpZeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
      tmpVecA = new THREE.Vector3();
      tmpVecB = new THREE.Vector3();
      tmpVecC = new THREE.Vector3();
    }

    function createSkyDome(topHex, midHex, bottomHex, hasSun = false) {
      const geo = new THREE.SphereGeometry(125, 24, 16);
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, '#' + topHex.toString(16).padStart(6, '0'));
      g.addColorStop(0.45, '#' + midHex.toString(16).padStart(6, '0'));
      g.addColorStop(0.62, '#' + bottomHex.toString(16).padStart(6, '0'));
      g.addColorStop(1, '#' + bottomHex.toString(16).padStart(6, '0'));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 128);

      // Soft painted cloud wisps
      for (let i = 0; i < 16; i += 1) {
        const cx = (i * 43 + 18) % 256;
        const cy = 24 + (i % 5) * 8;
        const rw = 18 + (i % 4) * 10;
        const rh = 4 + (i % 3) * 2;
        ctx.fillStyle = hasSun ? 'rgba(255,232,202,0.22)' : 'rgba(255,255,255,0.28)';
        ctx.beginPath();
        ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      if (hasSun) {
        const sg = ctx.createRadialGradient(180, 56, 2, 180, 56, 28);
        sg.addColorStop(0, 'rgba(255,248,214,0.95)');
        sg.addColorStop(0.35, 'rgba(255,198,125,0.5)');
        sg.addColorStop(1, 'rgba(255,160,90,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(148, 24, 64, 64);
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.isSkyDome = true;
      return mesh;
    }

    function createFallbackBirdGeometry() {
      // Compact capsule-like silhouette merged as a single BufferGeometry
      const geo = new THREE.SphereGeometry(0.18, 10, 8);
      geo.scale(0.85, 0.85, 1.3);
      geo.translate(0, 0.28, 0);
      return geo;
    }

    function applyNeckArticulationShader(mat) {
      if (!mat || (mat.userData && mat.userData.hasNeckShader)) return mat;
      mat.userData = mat.userData || {};
      mat.userData.hasNeckShader = true;
      mat.customProgramCacheKey = () => 'pigeon-neck-v1';
      mat.onBeforeCompile = (shader) => {
        const neckHelpers = `
attribute vec2 aHeadAngles;
vec3 rotatePigeonNeck(vec3 v, float hYaw, float hPitch) {
  // Pitch around X first (-hPitch so positive pitch tilts +Z beak up to +Y)
  float cp = cos(-hPitch);
  float sp = sin(-hPitch);
  vec3 p = vec3(v.x, v.y * cp - v.z * sp, v.y * sp + v.z * cp);
  // Yaw around Y (+hYaw rotates +Z toward +X matching sin(yaw), cos(yaw))
  float cy = cos(hYaw);
  float sy = sin(hYaw);
  return vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
}
`;
        shader.vertexShader = shader.vertexShader.replace('void main() {', `${neckHelpers}\nvoid main() {`);
        shader.vertexShader = shader.vertexShader.replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
float neckNormalW = smoothstep(${NECK_Y_START.toFixed(3)}, ${NECK_Y_END.toFixed(3)}, position.y);
if (neckNormalW > 0.001) {
  objectNormal = normalize(rotatePigeonNeck(objectNormal, aHeadAngles.x * neckNormalW, aHeadAngles.y * neckNormalW));
}`,
        );
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float neckPosW = smoothstep(${NECK_Y_START.toFixed(3)}, ${NECK_Y_END.toFixed(3)}, position.y);
if (neckPosW > 0.001) {
  vec3 neckPivot = vec3(${NECK_PIVOT[0].toFixed(3)}, ${NECK_PIVOT[1].toFixed(3)}, ${NECK_PIVOT[2].toFixed(3)});
  transformed = rotatePigeonNeck(transformed - neckPivot, aHeadAngles.x * neckPosW, aHeadAngles.y * neckPosW) + neckPivot;
}`,
        );
      };
      return mat;
    }

    function ensureBirdInstancedMesh() {
      if (birdInstancedMesh) return birdInstancedMesh;
      const geo = birdGlbGeo || birdFallbackGeo || (birdFallbackGeo = createFallbackBirdGeometry());
      const mat =
        birdGlbMat ||
        birdFallbackMat ||
        (birdFallbackMat = applyNeckArticulationShader(
          new THREE.MeshStandardMaterial({ color: 0x8b95a1, roughness: 0.7, metalness: 0.08 }),
        ));
      if (!birdHeadAnglesAttr) {
        birdHeadAnglesAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BIRD_INSTANCES * 2), 2);
        if (THREE.DynamicDrawUsage && typeof birdHeadAnglesAttr.setUsage === 'function') {
          birdHeadAnglesAttr.setUsage(THREE.DynamicDrawUsage);
        }
      }
      geo.setAttribute('aHeadAngles', birdHeadAnglesAttr);
      birdInstancedMesh = new THREE.InstancedMesh(geo, mat, MAX_BIRD_INSTANCES);
      birdInstancedMesh.count = 0;
      birdInstancedMesh.castShadow = false;
      birdInstancedMesh.receiveShadow = false;
      birdInstancedMesh.frustumCulled = false;
      birdGroup.add(birdInstancedMesh);
      return birdInstancedMesh;
    }

    function ensureCrumbInstancedMeshes() {
      if (crumbBodyInstanced && crumbHaloInstanced) return;
      crumbBodyInstanced = new THREE.InstancedMesh(shared.crumbBodyGeo, shared.crumbBodyMat, MAX_CRUMB_INSTANCES);
      crumbBodyInstanced.count = 0;
      crumbBodyInstanced.castShadow = false;
      crumbBodyInstanced.receiveShadow = false;
      crumbBodyInstanced.frustumCulled = false;

      crumbHaloInstanced = new THREE.InstancedMesh(shared.crumbHaloGeo, shared.crumbHaloMat, MAX_CRUMB_INSTANCES);
      crumbHaloInstanced.count = 0;
      crumbHaloInstanced.castShadow = false;
      crumbHaloInstanced.receiveShadow = false;
      crumbHaloInstanced.frustumCulled = false;

      scene.add(crumbBodyInstanced, crumbHaloInstanced);
    }

    function updateCrumbInstances() {
      if (!crumbBodyInstanced || !crumbHaloInstanced) return;
      let idx = 0;
      for (const pos of crumbPositions.values()) {
        if (idx >= MAX_CRUMB_INSTANCES) break;
        tmpObj.position.set(pos.x, pos.y, pos.z);
        tmpObj.rotation.set(0, idx * 1.13, 0);
        tmpObj.scale.set(1, 1, 1);
        tmpObj.updateMatrix();
        crumbBodyInstanced.setMatrixAt(idx, tmpObj.matrix);

        tmpObj.position.set(pos.x, pos.y + 0.018, pos.z);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.set(1, 1, 1);
        tmpObj.updateMatrix();
        crumbHaloInstanced.setMatrixAt(idx, tmpObj.matrix);
        idx += 1;
      }
      crumbBodyInstanced.count = idx;
      crumbHaloInstanced.count = idx;
      crumbBodyInstanced.instanceMatrix.needsUpdate = true;
      crumbHaloInstanced.instanceMatrix.needsUpdate = true;
    }

    function createWeaponMesh(weaponId) {
      const g = new THREE.Group();
      if (weaponId === 'shotgun') {
        const stock = new THREE.Mesh(shared.sgStockGeo, shared.woodMat);
        stock.position.set(0, -0.02, -0.12);
        const body = new THREE.Mesh(shared.sgBodyGeo, shared.steelMat);
        body.position.set(0, 0.01, 0.08);
        const barrel1 = new THREE.Mesh(shared.sgBarrelGeo, shared.steelMat);
        barrel1.position.set(-0.018, 0.02, 0.34);
        const barrel2 = new THREE.Mesh(shared.sgBarrelGeo, shared.steelMat);
        barrel2.position.set(0.018, 0.02, 0.34);
        g.add(stock, body, barrel1, barrel2);
      } else if (weaponId === 'sniper') {
        const body = new THREE.Mesh(shared.snBodyGeo, shared.woodMat);
        body.position.set(0, 0, -0.04);
        const barrel = new THREE.Mesh(shared.snBarrelGeo, shared.steelMat);
        barrel.position.set(0, 0.025, 0.36);
        const scope = new THREE.Mesh(shared.snScopeGeo, shared.accentMat);
        scope.position.set(0, 0.08, 0.08);
        g.add(body, barrel, scope);
      } else {
        const grip = new THREE.Mesh(shared.piGripGeo, shared.accentMat);
        grip.position.set(0, -0.04, -0.02);
        grip.rotation.x = 0.2;
        const slide = new THREE.Mesh(shared.piSlideGeo, shared.steelMat);
        slide.position.set(0, 0.02, 0.04);
        const silencer = new THREE.Mesh(shared.piSilencerGeo, shared.accentMat);
        silencer.position.set(0, 0.02, 0.2);
        g.add(grip, slide, silencer);
      }
      g.position.set(-0.19, 0.32, 0.12);
      return g;
    }

    function createBirdRig(eid) {
      const root = new THREE.Group();
      const bodyPivot = new THREE.Group();
      root.add(bodyPivot);

      // Articulated wings (visible when flapping/flying)
      const wingL = new THREE.Mesh(shared.wingGeoL, shared.wingMat);
      wingL.position.set(0.12, 0.32, 0.02);
      const wingR = new THREE.Mesh(shared.wingGeoR, shared.wingMat);
      wingR.position.set(-0.12, 0.32, 0.02);
      wingL.visible = false;
      wingR.visible = false;
      bodyPivot.add(wingL, wingR);

      // Weapons (hidden unless drawn)
      const weapons = {
        pistol: createWeaponMesh('pistol'),
        shotgun: createWeaponMesh('shotgun'),
        sniper: createWeaponMesh('sniper'),
      };
      Object.values(weapons).forEach((w) => {
        w.visible = false;
        bodyPivot.add(w);
      });

      const alertSprite = new THREE.Sprite(shared.alertMat);
      alertSprite.scale.set(0.28, 0.28, 0.28);
      alertSprite.position.set(0, 0.86, 0);
      alertSprite.renderOrder = 10;
      alertSprite.visible = false;
      root.add(alertSprite);

      // Ground contact shadow disc (polygonOffset prevents ground Z-fighting)
      const blobShadow = new THREE.Mesh(shared.shadowGeo, shared.shadowMat);
      blobShadow.position.y = 0.015;
      root.add(blobShadow);

      // Subtle landing target ring (shown only to local player while airborne)
      const landingRing = new THREE.Mesh(shared.landingRingGeo, shared.landingRingMat);
      landingRing.position.y = 0.022;
      landingRing.visible = false;
      root.add(landingRing);

      birdGroup.add(root);

      const rig = {
        eid,
        root,
        bodyPivot,
        wingL,
        wingR,
        weapons,
        alertSprite,
        blobShadow,
        landingRing,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        bodyYaw: 0,
        pitch: 0,
        headLookYaw: 0,
        headLookPitch: 0,
        headYaw: 0,
        headPitch: 0,
        tx: 0,
        ty: 0,
        tz: 0,
        vx: 0,
        vz: 0,
        tyaw: 0,
        tbodyYaw: 0,
        tpitch: 0,
        anim: 'idle',
        fl: false,
        wp: null,
        al: false,
        phase: Math.random() * Math.PI * 2,
      };
      birdRigs.set(eid, rig);
      return rig;
    }

    function disposeObjectTree(group) {
      if (!group) return;
      const seenGeos = new Set();
      const seenMats = new Set();
      const seenTexs = new Set();
      group.traverse((obj) => {
        if (obj.geometry && !seenGeos.has(obj.geometry)) {
          seenGeos.add(obj.geometry);
          obj.geometry.dispose?.();
        }
        const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
        for (const m of mats) {
          if (seenMats.has(m)) continue;
          seenMats.add(m);
          if (m.map && !seenTexs.has(m.map)) {
            seenTexs.add(m.map);
            m.map.dispose?.();
          }
          m.dispose?.();
        }
      });
      while (group.children.length > 0) {
        group.remove(group.children[0]);
      }
    }

    function addCornerPillars(parent, hw, hd, height, mat, capMat) {
      const pSize = 1.24;
      const pGeo = new THREE.BoxGeometry(pSize, height + 0.34, pSize);
      const cGeo = new THREE.BoxGeometry(pSize + 0.22, 0.22, pSize + 0.22);
      const corners = [
        [-hw + 0.5, -hd + 0.5],
        [hw - 0.5, -hd + 0.5],
        [-hw + 0.5, hd - 0.5],
        [hw - 0.5, hd - 0.5],
      ];
      for (const [cx, cz] of corners) {
        const pillar = new THREE.Mesh(pGeo, mat);
        pillar.position.set(cx, (height + 0.34) / 2, cz);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        const cap = new THREE.Mesh(cGeo, capMat);
        cap.position.set(cx, height + 0.45, cz);
        cap.castShadow = true;
        parent.add(pillar, cap);
      }
    }

    function addBenchMesh(g, c, woodMat, ironMat) {
      const isAlongZ = c.d > c.w;
      const len = isAlongZ ? c.d : c.w;
      const wid = isAlongZ ? c.w : c.d;
      const seatY = c.baseY + c.h - 0.035;

      const benchLocal = new THREE.Group();
      benchLocal.position.set(c.x, 0, c.z);
      if (isAlongZ) benchLocal.rotation.y = Math.PI / 2;

      // Slatted wooden seat (top flush with c.baseY + c.h)
      const slatGeo = new THREE.BoxGeometry(len, 0.07, wid * 0.30);
      [-wid * 0.34, 0, wid * 0.34].forEach((oz) => {
        const slat = new THREE.Mesh(slatGeo, woodMat);
        slat.position.set(0, seatY, oz);
        slat.castShadow = true;
        slat.receiveShadow = true;
        benchLocal.add(slat);
      });

      // Iron leg frames
      const legGeo = new THREE.BoxGeometry(0.12, c.h - 0.07, wid * 0.82);
      [-len * 0.38, len * 0.38].forEach((ox) => {
        const leg = new THREE.Mesh(legGeo, ironMat);
        leg.position.set(ox, c.baseY + (c.h - 0.07) / 2, 0);
        leg.castShadow = true;
        benchLocal.add(leg);
      });

      g.add(benchLocal);
    }

    function buildMapMesh(mapDef) {
      if (!mapGroup) return;
      disposeObjectTree(mapGroup);
      fountainJetMesh = null;

      const textures = window.PigeonAgentsMaps.createTextures(THREE, mapDef.id);
      scene.background = new THREE.Color(mapDef.fogColor);
      scene.fog = new THREE.Fog(mapDef.fogColor, mapDef.fogNear, mapDef.fogFar);

      const hw = mapDef.width / 2;
      const hd = mapDef.depth / 2;

      // Sky dome
      if (mapDef.id === 'rooftop') {
        mapGroup.add(createSkyDome(0x284369, 0xd88b6d, mapDef.skyBottom, true));
      } else if (mapDef.id === 'station') {
        mapGroup.add(createSkyDome(0x4b6b84, 0x8fa7ba, mapDef.skyBottom, false));
      } else {
        mapGroup.add(createSkyDome(0x3f8bd6, 0x9ecbf2, mapDef.skyBottom, false));
      }

      // Ground plane
      const groundMat = new THREE.MeshStandardMaterial({
        map: textures.ground,
        roughness: mapDef.id === 'rooftop' ? 0.92 : 0.86,
        metalness: 0.03,
      });
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(mapDef.width + 6, mapDef.depth + 6), groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      mapGroup.add(ground);

      // Shared map materials to keep draw setup tidy
      const ironDark = new THREE.MeshStandardMaterial({ color: 0x262b32, metalness: 0.65, roughness: 0.42 });
      const stoneTrim = new THREE.MeshStandardMaterial({
        map: textures.stone || null,
        color: 0xd9d3c8,
        roughness: 0.78,
      });
      const woodTexMat = new THREE.MeshStandardMaterial({
        map: textures.wood || null,
        color: textures.wood ? 0xffffff : 0x8a5b35,
        roughness: 0.82,
      });

      // --- PARK UNIQUE DETAILS (ZERO OVERLAP!) ---
      if (mapDef.id === 'park') {
        // Disjoint lawn strips: N/S span full 44m, W/E trimmed cleanly between N/S (29.2m)
        if (textures.grass) {
          const grassMat = new THREE.MeshStandardMaterial({
            map: textures.grass,
            roughness: 0.96,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          });
          const stripN = new THREE.Mesh(new THREE.PlaneGeometry(44.0, 7.4), grassMat);
          stripN.rotation.x = -Math.PI / 2;
          stripN.position.set(0, 0.004, -18.3);
          stripN.receiveShadow = true;

          const stripS = new THREE.Mesh(new THREE.PlaneGeometry(44.0, 7.4), grassMat);
          stripS.rotation.x = -Math.PI / 2;
          stripS.position.set(0, 0.004, 18.3);
          stripS.receiveShadow = true;

          const stripW = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 29.2), grassMat);
          stripW.rotation.x = -Math.PI / 2;
          stripW.position.set(-18.3, 0.004, 0);
          stripW.receiveShadow = true;

          const stripE = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 29.2), grassMat);
          stripE.rotation.x = -Math.PI / 2;
          stripE.position.set(18.3, 0.004, 0);
          stripE.receiveShadow = true;

          mapGroup.add(stripN, stripS, stripW, stripE);

          // Flush inlaid stone lawn border strips (zero step clipping)
          const curbMat = new THREE.MeshStandardMaterial({
            color: 0xc4beb2,
            roughness: 0.85,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          });
          const curbN = new THREE.Mesh(new THREE.BoxGeometry(29.2, 0.01, 0.28), curbMat);
          curbN.position.set(0, 0.005, -14.6);
          const curbS = curbN.clone();
          curbS.position.z = 14.6;
          const curbW = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.01, 29.0), curbMat);
          curbW.position.set(-14.6, 0.005, 0);
          const curbE = curbW.clone();
          curbE.position.x = 14.6;
          mapGroup.add(curbN, curbS, curbW, curbE);
        }

        // Decorative central circular stone medallion around fountain
        const medMat = new THREE.MeshStandardMaterial({
          color: 0xc4b59d,
          roughness: 0.8,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const medallion = new THREE.Mesh(new THREE.RingGeometry(4.4, 7.2, 32), medMat);
        medallion.rotation.x = -Math.PI / 2;
        medallion.position.y = 0.006;
        medallion.receiveShadow = true;
        mapGroup.add(medallion);

        addCornerPillars(mapGroup, hw, hd, 4.5, stoneTrim, new THREE.MeshStandardMaterial({ color: 0xbcb5a8, roughness: 0.72 }));
      }

      // --- ROOFTOP UNIQUE DETAILS ---
      if (mapDef.id === 'rooftop') {
        const skylineMat = new THREE.MeshStandardMaterial({
          map: textures.skyline || null,
          color: textures.skyline ? 0xffffff : 0x3b475a,
          roughness: 0.88,
        });
        for (let i = 0; i < 20; i += 1) {
          const ang = (i / 20) * Math.PI * 2;
          const dist = 42 + (i % 3) * 11;
          const bw = 9 + (i % 4) * 4;
          const bh = 18 + (i % 5) * 9;
          const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw), skylineMat);
          b.position.set(Math.cos(ang) * dist, bh / 2 - 12, Math.sin(ang) * dist);
          mapGroup.add(b);
        }
        const parapetCap = new THREE.MeshStandardMaterial({ color: 0x86837e, roughness: 0.78 });
        const parapetMat = new THREE.MeshStandardMaterial({
          map: textures.parapet || null,
          color: textures.parapet ? 0xffffff : 0x5c5b59,
          roughness: 0.86,
        });
        addCornerPillars(mapGroup, hw, hd, 3.8, parapetMat, parapetCap);
      }

      // --- STATION UNIQUE DETAILS ---
      if (mapDef.id === 'station') {
        const railMat = new THREE.MeshStandardMaterial({ color: 0x9aa6b0, metalness: 0.85, roughness: 0.32 });
        const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.9 });
        [-1.1, 1.1].forEach((rz) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(mapDef.width - 2.0, 0.032, 0.14), railMat);
          rail.position.set(0, 0.026, rz);
          rail.receiveShadow = true;
          mapGroup.add(rail);
        });
        for (let x = -22.5; x <= 22.5; x += 1.4) {
          const sl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.024, 3.2), sleeperMat);
          sl.position.set(x, 0.012, 0);
          sl.receiveShadow = true;
          mapGroup.add(sl);
        }
        // Overhead steel canopy trusses & warm suspended station lamps
        const beamMat = new THREE.MeshStandardMaterial({ color: 0x3b4652, metalness: 0.65, roughness: 0.45 });
        const ledMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6 });
        [-13, 13].forEach((cz) => {
          const girder = new THREE.Mesh(new THREE.BoxGeometry(46, 0.36, 0.46), beamMat);
          girder.position.set(0, 7.1, cz);
          mapGroup.add(girder);
          for (let lx = -16; lx <= 16; lx += 8) {
            const led = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.28), ledMat);
            led.position.set(lx, 6.86, cz);
            mapGroup.add(led);
          }
        });
        const wallCap = new THREE.MeshStandardMaterial({ color: 0x3b4652, roughness: 0.65, metalness: 0.4 });
        addCornerPillars(mapGroup, hw, hd, 5.5, ironDark, wallCap);
      }

      // Build collider props with ZERO overlapping corner/coplanar faces
      for (const c of mapDef.colliders) {
        const kind = (c.visual && c.visual.kind) || c.type;
        if (kind === 'none') continue;
        const g = new THREE.Group();
        const cy = c.baseY + c.h / 2;

        // Perimeter walls: trim east/west walls by 2.02m so they butt cleanly inside north/south walls
        const isEWPerimeter =
          c.type === 'wall' && (c.id.endsWith('-w') || c.id.endsWith('-e'));
        const visW = c.w;
        const visD = isEWPerimeter ? Math.max(0.5, c.d - 2.02) : c.d;

        if (kind === 'hedge') {
          const baseH = 0.95;
          const baseWall = new THREE.Mesh(
            new THREE.BoxGeometry(visW, baseH, visD),
            stoneTrim,
          );
          baseWall.position.set(c.x, baseH / 2, c.z);
          baseWall.castShadow = true;
          baseWall.receiveShadow = true;

          const bushH = Math.max(0.5, c.h - baseH);
          const bushMat = new THREE.MeshStandardMaterial({
            map: textures.hedge || null,
            color: textures.hedge ? 0xffffff : 0x3f6a3b,
            roughness: 0.96,
          });
          const bush = new THREE.Mesh(new THREE.BoxGeometry(visW - 0.08, bushH, visD - 0.08), bushMat);
          bush.position.set(c.x, baseH + bushH / 2, c.z);
          bush.castShadow = true;
          bush.receiveShadow = true;

          const copingW = isEWPerimeter ? visW + 0.12 : Math.max(1, visW - 1.24);
          const copingD = isEWPerimeter ? Math.max(1, visD - 0.2) : visD + 0.12;
          const coping = new THREE.Mesh(
            new THREE.BoxGeometry(copingW, 0.14, copingD),
            stoneTrim,
          );
          coping.position.set(c.x, baseH + 0.02, c.z);
          g.add(baseWall, bush, coping);
        } else if (kind === 'parapet') {
          const pMat = new THREE.MeshStandardMaterial({
            map: textures.parapet || null,
            color: textures.parapet ? 0xffffff : 0x5c5b59,
            roughness: 0.88,
          });
          const wall = new THREE.Mesh(new THREE.BoxGeometry(visW, c.h, visD), pMat);
          wall.position.set(c.x, cy, c.z);
          wall.castShadow = true;
          wall.receiveShadow = true;
          const capW = isEWPerimeter ? visW + 0.14 : Math.max(1, visW - 1.24);
          const capD = isEWPerimeter ? Math.max(1, visD - 0.1) : visD + 0.14;
          const cap = new THREE.Mesh(
            new THREE.BoxGeometry(capW, 0.2, capD),
            new THREE.MeshStandardMaterial({ color: 0x908c86, roughness: 0.78 }),
          );
          cap.position.set(c.x, c.baseY + c.h + 0.1, c.z);
          g.add(wall, cap);
        } else if (kind === 'station_wall') {
          const wMat = new THREE.MeshStandardMaterial({
            map: textures.stationWall || null,
            color: textures.stationWall ? 0xffffff : 0x586674,
            roughness: 0.78,
          });
          const wall = new THREE.Mesh(new THREE.BoxGeometry(visW, c.h, visD), wMat);
          wall.position.set(c.x, cy, c.z);
          wall.castShadow = true;
          wall.receiveShadow = true;
          const trim = new THREE.Mesh(
            new THREE.BoxGeometry(
              isEWPerimeter ? visW + 0.12 : Math.max(1, visW - 1.24),
              0.24,
              isEWPerimeter ? Math.max(1, visD - 0.1) : visD + 0.12,
            ),
            ironDark,
          );
          trim.position.set(c.x, c.baseY + c.h + 0.12, c.z);
          g.add(wall, trim);
        } else if (kind === 'fountain_rim_part') {
          const trimD = c.id.endsWith('-w') || c.id.endsWith('-e') ? Math.max(0.1, c.d - 0.004) : c.d;
          const rim = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, trimD), stoneTrim);
          rim.position.set(c.x, cy, c.z);
          rim.castShadow = true;
          rim.receiveShadow = true;
          g.add(rim);
        } else if (kind === 'fountain_water') {
          const floor = new THREE.Mesh(
            new THREE.PlaneGeometry(c.w - 0.02, c.d - 0.02),
            new THREE.MeshStandardMaterial({ color: 0x1e5c84, roughness: 0.9 }),
          );
          floor.rotation.x = -Math.PI / 2;
          floor.position.set(c.x, c.baseY + 0.02, c.z);
          const water = new THREE.Mesh(
            new THREE.PlaneGeometry(c.w - 0.02, c.d - 0.02),
            new THREE.MeshStandardMaterial({
              color: 0x359cd6,
              roughness: 0.14,
              metalness: 0.28,
              transparent: true,
              opacity: 0.9,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
            }),
          );
          water.rotation.x = -Math.PI / 2;
          water.position.set(c.x, c.baseY + c.h, c.z);
          const ripple = new THREE.Mesh(
            new THREE.RingGeometry(1.15, 1.4, 24),
            new THREE.MeshBasicMaterial({
              color: 0xbce6fc,
              transparent: true,
              opacity: 0.55,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -2,
              polygonOffsetUnits: -2,
            }),
          );
          ripple.rotation.x = -Math.PI / 2;
          ripple.position.set(c.x, c.baseY + c.h + 0.004, c.z);
          g.add(floor, water, ripple);
        } else if (kind === 'fountain_pedestal') {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.05, c.h - 0.2, 16), stoneTrim);
          col.position.set(c.x, c.baseY + (c.h - 0.2) / 2, c.z);
          col.castShadow = true;
          const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 0.78, 0.34, 16), stoneTrim);
          bowl.position.set(c.x, c.baseY + c.h - 0.17, c.z);
          bowl.castShadow = true;
          bowl.receiveShadow = true;
          const jet = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.32, 0.52, 12),
            new THREE.MeshBasicMaterial({ color: 0x9ce0ff, transparent: true, opacity: 0.65 }),
          );
          jet.position.set(c.x, c.baseY + c.h + 0.26, c.z);
          fountainJetMesh = jet;
          g.add(col, bowl, jet);
        } else if (kind === 'bench') {
          addBenchMesh(g, c, woodTexMat, ironDark);
        } else if (kind === 'kiosk') {
          const bodyMat = new THREE.MeshStandardMaterial({ color: c.visual.color || 0x3b6e5c, roughness: 0.68 });
          const roofMat = new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.58, metalness: 0.2 });
          const body = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h - 0.28, c.d), bodyMat);
          body.position.set(c.x, c.baseY + (c.h - 0.28) / 2, c.z);
          body.castShadow = true;
          body.receiveShadow = true;

          // Recessed-style dark window & warm counter ledge (offset cleanly outside body face)
          const win = new THREE.Mesh(
            new THREE.BoxGeometry(c.w * 0.72, 0.95, 0.08),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x4b3b1f, emissiveIntensity: 0.55, roughness: 0.2 }),
          );
          win.position.set(c.x, c.baseY + 1.5, c.z + c.d / 2 + 0.042);

          const awning = new THREE.Mesh(
            new THREE.BoxGeometry(c.w + 0.04, 0.12, 0.36),
            new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.75 }),
          );
          awning.position.set(c.x, c.baseY + 2.15, c.z + c.d / 2 + 0.18);
          awning.rotation.x = 0.28;

          const roof = new THREE.Mesh(new THREE.BoxGeometry(c.w + 0.04, 0.28, c.d + 0.04), roofMat);
          roof.position.set(c.x, c.baseY + c.h - 0.14, c.z);
          roof.castShadow = true;
          roof.receiveShadow = true;
          g.add(body, win, awning, roof);
        } else if (kind === 'planter') {
          const brickMat = new THREE.MeshStandardMaterial({
            map: textures.brick || null,
            color: textures.brick ? 0xffffff : 0xa6634b,
            roughness: 0.88,
          });
          const box = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h - 0.04, c.d), brickMat);
          box.position.set(c.x, c.baseY + (c.h - 0.04) / 2, c.z);
          box.castShadow = true;
          box.receiveShadow = true;
          const rimCap = new THREE.Mesh(
            new THREE.BoxGeometry(c.w + 0.04, 0.09, c.d + 0.04),
            stoneTrim,
          );
          rimCap.position.set(c.x, c.baseY + c.h - 0.045, c.z);
          rimCap.receiveShadow = true;
          // Flush lawn bed & low flower buds (no foot clipping)
          const soil = new THREE.Mesh(
            new THREE.PlaneGeometry(c.w - 0.28, c.d - 0.28),
            new THREE.MeshStandardMaterial({
              color: 0x3e7e38,
              roughness: 0.94,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
            }),
          );
          soil.rotation.x = -Math.PI / 2;
          soil.position.set(c.x, c.baseY + c.h + 0.002, c.z);
          const flowerColors = [0xf43f5e, 0xfacc15, 0xc084fc];
          for (let i = -1; i <= 1; i += 1) {
            const fl = new THREE.Mesh(
              new THREE.SphereGeometry(0.045, 6, 6),
              new THREE.MeshBasicMaterial({ color: flowerColors[(i + 1) % 3] }),
            );
            fl.position.set(c.x + i * 0.95 + 0.2, c.baseY + c.h + 0.015, c.z + 0.15);
            g.add(fl);
          }
          g.add(box, rimCap, soil);
        } else if (kind === 'tree') {
          const trunkMat = new THREE.MeshStandardMaterial({ color: 0x614229, roughness: 0.95 });
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.56, 3.8, 10), trunkMat);
          trunk.position.set(c.x, 1.9, c.z);
          trunk.castShadow = true;
          const fol1 = new THREE.Mesh(
            new THREE.DodecahedronGeometry(2.35, 1),
            new THREE.MeshStandardMaterial({ color: 0x366f32, roughness: 0.9 }),
          );
          fol1.position.set(c.x, 4.85, c.z);
          fol1.castShadow = true;
          const fol2 = new THREE.Mesh(
            new THREE.DodecahedronGeometry(1.7, 1),
            new THREE.MeshStandardMaterial({ color: 0x4f8e42, roughness: 0.9 }),
          );
          fol2.position.set(c.x + 1.05, 5.65, c.z - 0.55);
          fol2.castShadow = true;
          const fol3 = new THREE.Mesh(
            new THREE.DodecahedronGeometry(1.45, 1),
            new THREE.MeshStandardMaterial({ color: 0x64a34f, roughness: 0.88 }),
          );
          fol3.position.set(c.x - 0.95, 5.4, c.z + 0.7);
          g.add(trunk, fol1, fol2, fol3);
        } else if (kind === 'lamp') {
          const basePed = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.55, 8), ironDark);
          basePed.position.set(c.x, 0.275, c.z);
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, c.h, 8), ironDark);
          pole.position.set(c.x, cy, c.z);
          pole.castShadow = true;
          const globe = new THREE.Mesh(
            new THREE.SphereGeometry(0.3, 12, 10),
            new THREE.MeshBasicMaterial({ color: 0xfff3bf }),
          );
          globe.position.set(c.x, c.h + 0.25, c.z);
          const hat = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.22, 8), ironDark);
          hat.position.set(c.x, c.h + 0.54, c.z);
          g.add(basePed, pole, globe, hat);
        } else if (kind === 'roof_deck') {
          const deckMat = new THREE.MeshStandardMaterial({
            map: textures.concrete || null,
            color: c.visual.color || 0x8a8f96,
            roughness: 0.88,
          });
          const slab = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), deckMat);
          slab.position.set(c.x, cy, c.z);
          slab.castShadow = true;
          slab.receiveShadow = true;
          // Crisp dark fascia rim inset slightly below top to prevent Z-fighting
          const fascia = new THREE.Mesh(
            new THREE.BoxGeometry(c.w + 0.12, 0.2, c.d + 0.12),
            ironDark,
          );
          fascia.position.set(c.x, c.baseY + c.h - 0.11, c.z);
          g.add(slab, fascia);
        } else if (kind === 'wood_bridge') {
          const bw = Math.max(0.2, c.w - 0.04);
          const deckY = c.baseY + c.h;
          const catwalk = new THREE.Mesh(new THREE.BoxGeometry(bw, c.h, c.d), woodTexMat);
          catwalk.position.set(c.x, deckY - c.h / 2, c.z);
          catwalk.castShadow = true;
          catwalk.receiveShadow = true;

          // Steel underside girder + flush timber/steel side curbs
          const girder = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.04, 0.18, c.d * 0.72), ironDark);
          girder.position.set(c.x, c.baseY - 0.09, c.z);
          const curb1 = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.14, 0.14), ironDark);
          curb1.position.set(c.x, deckY - 0.07, c.z - c.d / 2 + 0.07);
          const curb2 = curb1.clone();
          curb2.position.z = c.z + c.d / 2 - 0.07;

          // Support legs down to alley floor for mid bridge
          if (c.id === 'bridge-mid') {
            [-4.2, 4.2].forEach((lx) => {
              const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, c.baseY, 0.28), ironDark);
              post.position.set(lx, c.baseY / 2, c.z);
              g.add(post);
            });
          }
          g.add(catwalk, girder, curb1, curb2);
        } else if (kind === 'crate') {
          const box = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), woodTexMat);
          box.position.set(c.x, cy, c.z);
          box.castShadow = true;
          box.receiveShadow = true;
          const strap = new THREE.Mesh(new THREE.BoxGeometry(c.w + 0.04, 0.12, c.d + 0.04), ironDark);
          strap.position.set(c.x, c.baseY + c.h * 0.5, c.z);
          g.add(box, strap);
        } else if (kind === 'water_tower') {
          const tank = new THREE.Mesh(
            new THREE.CylinderGeometry(1.75, 1.85, c.h - 0.79, 16),
            woodTexMat,
          );
          tank.position.set(c.x, c.baseY + 0.65 + (c.h - 0.79) / 2, c.z);
          tank.castShadow = true;
          tank.receiveShadow = true;
          // Iron hoops around barrel
          [-0.55, 0.05, 0.6].forEach((oy) => {
            const hoop = new THREE.Mesh(new THREE.CylinderGeometry(1.86, 1.86, 0.08, 16), ironDark);
            hoop.position.set(c.x, c.baseY + 0.65 + (c.h - 0.79) / 2 + oy, c.z);
            g.add(hoop);
          });
          // Flat walkable roof deck flush with c.baseY + c.h (4.8)
          const flatRoof = new THREE.Mesh(
            new THREE.CylinderGeometry(1.9, 1.9, 0.14, 16),
            ironDark,
          );
          flatRoof.position.set(c.x, c.baseY + c.h - 0.07, c.z);
          flatRoof.castShadow = true;
          flatRoof.receiveShadow = true;
          const roofRim = new THREE.Mesh(
            new THREE.CylinderGeometry(1.94, 1.94, 0.08, 16),
            new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, metalness: 0.4 }),
          );
          roofRim.position.set(c.x, c.baseY + c.h - 0.04, c.z);
          // 4 steel support legs
          [-1, 1].forEach((sx) => {
            [-1, 1].forEach((sz) => {
              const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.65, 0.24), ironDark);
              leg.position.set(c.x + sx * 1.1, c.baseY + 0.325, c.z + sz * 1.1);
              g.add(leg);
            });
          });
          g.add(tank, flatRoof, roofRim);
        } else if (kind === 'ac_unit' || kind === 'vent') {
          const acMat = new THREE.MeshStandardMaterial({
            map: textures.metal || null,
            color: textures.metal ? 0xffffff : 0xaab2ba,
            roughness: 0.55,
            metalness: 0.45,
          });
          const m = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), acMat);
          m.position.set(c.x, cy, c.z);
          m.castShadow = true;
          m.receiveShadow = true;
          const shroud = new THREE.Mesh(
            new THREE.CylinderGeometry(0.54, 0.54, 0.04, 14),
            ironDark,
          );
          shroud.position.set(c.x, c.baseY + c.h - 0.018, c.z);
          g.add(m, shroud);
        } else if (kind === 'skylight') {
          const frame = new THREE.Mesh(new THREE.BoxGeometry(c.w, 0.16, c.d), ironDark);
          frame.position.set(c.x, c.baseY + 0.08, c.z);
          const glass = new THREE.Mesh(
            new THREE.BoxGeometry(c.w - 0.24, c.h - 0.16, c.d - 0.24),
            new THREE.MeshStandardMaterial({ color: 0x7cb9e8, roughness: 0.12, metalness: 0.45, transparent: true, opacity: 0.78 }),
          );
          glass.position.set(c.x, c.baseY + 0.16 + (c.h - 0.16) / 2, c.z);
          g.add(frame, glass);
          for (let mx = -c.w / 2 + 1.6; mx < c.w / 2 - 0.5; mx += 1.6) {
            const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, c.d - 0.2), ironDark);
            mullion.position.set(c.x + mx, c.baseY + c.h - 0.014, c.z);
            g.add(mullion);
          }
        } else if (kind === 'train') {
          const trainColor = c.visual.color || 0x2b5f8f;
          const body = new THREE.Mesh(
            new THREE.BoxGeometry(c.w, c.h - 0.45, c.d),
            new THREE.MeshStandardMaterial({ color: trainColor, roughness: 0.36, metalness: 0.35 }),
          );
          body.position.set(c.x, c.baseY + 0.24 + (c.h - 0.45) / 2, c.z);
          body.castShadow = true;
          body.receiveShadow = true;

          const bogie = new THREE.Mesh(new THREE.BoxGeometry(c.w - 0.6, 0.26, c.d - 0.5), ironDark);
          bogie.position.set(c.x, c.baseY + 0.13, c.z);

          const roof = new THREE.Mesh(
            new THREE.BoxGeometry(c.w - 0.12, 0.24, c.d - 0.12),
            new THREE.MeshStandardMaterial({ color: 0xd4dae0, roughness: 0.5, metalness: 0.4 }),
          );
          roof.position.set(c.x, c.baseY + c.h - 0.12, c.z);
          roof.receiveShadow = true;

          // Offset yellow livery stripe cleanly outside body (ZERO coplanar overlap!)
          const stripe = new THREE.Mesh(
            new THREE.BoxGeometry(c.w + 0.05, 0.18, c.d + 0.05),
            new THREE.MeshBasicMaterial({ color: 0xf5c842 }),
          );
          stripe.position.set(c.x, c.baseY + 1.05, c.z);

          // Recessed-style dark windows cleanly above stripe
          const winMat = new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.12, metalness: 0.85 });
          for (let wx = -c.w / 2 + 1.5; wx <= c.w / 2 - 1.5; wx += 2.2) {
            const win = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.68, c.d + 0.07), winMat);
            win.position.set(c.x + wx, c.baseY + 1.85, c.z);
            g.add(win);
          }

          // Twin warm headlights on ends
          const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
          [-c.w / 2 - 0.03, c.w / 2 + 0.03].forEach((hx) => {
            [-0.9, 0.9].forEach((hz) => {
              const hl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.34), hlMat);
              hl.position.set(c.x + hx, c.baseY + 0.85, c.z + hz);
              g.add(hl);
            });
          });
          g.add(bogie, body, roof, stripe);
        } else if (kind === 'platform') {
          const platMat = new THREE.MeshStandardMaterial({
            map: textures.platform || null,
            color: 0xd0d4d8,
            roughness: 0.82,
          });
          const plat = new THREE.Mesh(new THREE.BoxGeometry(Math.max(1, c.w - 0.04), c.h, c.d), platMat);
          plat.position.set(c.x, cy, c.z);
          plat.receiveShadow = true;

          // Tactile yellow warning strip flush with platform top (polygonOffset avoids Z-fighting)
          const lineZ = c.z < 0 ? c.z + c.d / 2 - 0.48 : c.z - c.d / 2 + 0.48;
          const safety = new THREE.Mesh(
            new THREE.BoxGeometry(c.w - 0.12, 0.008, 0.38),
            new THREE.MeshBasicMaterial({
              color: 0xfbc02d,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
            }),
          );
          safety.position.set(c.x, c.baseY + c.h + 0.004, lineZ);
          g.add(plat, safety);
        } else if (kind === 'step_block') {
          const stepMesh = new THREE.Mesh(
            new THREE.BoxGeometry(c.w, c.h, c.d - 0.008),
            new THREE.MeshStandardMaterial({ color: 0x8f98a2, roughness: 0.8 }),
          );
          stepMesh.position.set(c.x, c.baseY + c.h / 2, c.z);
          stepMesh.castShadow = true;
          stepMesh.receiveShadow = true;
          g.add(stepMesh);
        } else if (kind === 'overpass') {
          const deck = new THREE.Mesh(
            new THREE.BoxGeometry(c.w, c.h, c.d - 0.12),
            new THREE.MeshStandardMaterial({
              map: textures.metal || null,
              color: 0x626e78,
              roughness: 0.65,
              metalness: 0.35,
            }),
          );
          deck.position.set(c.x, cy, c.z);
          deck.castShadow = true;
          deck.receiveShadow = true;

          // Glass/steel side railings
          const railGlassMat = new THREE.MeshStandardMaterial({
            color: 0x9ec5e6,
            transparent: true,
            opacity: 0.32,
            roughness: 0.15,
            side: THREE.DoubleSide,
          });
          [-c.w / 2 + 0.08, c.w / 2 - 0.08].forEach((rx) => {
            const glass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, c.d - 0.2), railGlassMat);
            glass.position.set(c.x + rx, c.baseY + c.h + 0.45, c.z);
            const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, c.d - 0.12), ironDark);
            topRail.position.set(c.x + rx, c.baseY + c.h + 0.94, c.z);
            g.add(glass, topRail);
          });
          g.add(deck);
        } else if (kind === 'column') {
          const col = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), ironDark);
          col.position.set(c.x, cy, c.z);
          col.castShadow = true;
          const band = new THREE.Mesh(
            new THREE.BoxGeometry(c.w + 0.08, 0.25, c.d + 0.08),
            new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 }),
          );
          band.position.set(c.x, c.baseY + 1.2, c.z);
          g.add(col, band);
        } else {
          const color = (c.visual && c.visual.color) || 0x727880;
          const m = new THREE.Mesh(
            new THREE.BoxGeometry(c.w, c.h, c.d),
            new THREE.MeshStandardMaterial({ color, roughness: 0.82 }),
          );
          m.position.set(c.x, cy, c.z);
          m.castShadow = true;
          m.receiveShadow = true;
          g.add(m);
        }

        mapGroup.add(g);
      }

      // Bake static shadows ONCE for the whole map (huge mobile FPS win!)
      if (renderer && renderer.shadowMap) {
        renderer.shadowMap.needsUpdate = true;
      }
    }

    function spawnFeatherBurst(x, y, z, big = true) {
      const count = big ? 20 : 10;
      for (let i = 0; i < count; i += 1) {
        const mesh = new THREE.Mesh(shared.featherGeo, shared.featherMats[i % shared.featherMats.length]);
        mesh.position.set(x, y + 0.25, z);
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.4 + Math.random() * 3.8;
        fxGroup.add(mesh);
        particles.push({
          mesh,
          vx: Math.cos(ang) * spd,
          vy: 1.5 + Math.random() * 3.6,
          vz: Math.sin(ang) * spd,
          rx: Math.random() * 6,
          ry: Math.random() * 6,
          life: 1.0 + Math.random() * 0.6,
          maxLife: 1.6,
        });
      }
    }

    function spawnTracer(fx) {
      const start = new THREE.Vector3(fx.sx, fx.sy, fx.sz);
      const end = new THREE.Vector3(fx.ex, fx.ey, fx.ez);
      const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
      const mat = new THREE.LineBasicMaterial({
        color: fx.color || 0xffe082,
        transparent: true,
        opacity: 0.9,
      });
      const line = new THREE.Line(geo, mat);
      fxGroup.add(line);
      tracers.push({
        line,
        life: (fx.durationMs || 220) / 1000,
        maxLife: (fx.durationMs || 220) / 1000,
      });
    }

    function spawnCrumbPop(x, y, z) {
      if (!fxGroup || !THREE || !shared) return;
      for (let i = 0; i < 6; i += 1) {
        const mesh = new THREE.Mesh(shared.crumbPopGeo, shared.crumbPopMats[i % shared.crumbPopMats.length]);
        mesh.position.set(x, y + 0.06, z);
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.6 + Math.random() * 1.4;
        fxGroup.add(mesh);
        particles.push({
          mesh,
          vx: Math.cos(ang) * spd,
          vy: 1.0 + Math.random() * 1.6,
          vz: Math.sin(ang) * spd,
          rx: Math.random() * 8,
          ry: Math.random() * 8,
          life: 0.4 + Math.random() * 0.25,
          maxLife: 0.65,
        });
      }
    }

    function spawnShieldBreak(x, y, z) {
      if (!fxGroup || !THREE || !shared) return;
      for (let i = 0; i < 14; i += 1) {
        const mesh = new THREE.Mesh(shared.shieldShardGeo, shared.shieldShardMat);
        mesh.position.set(x, y, z);
        const ang = (i / 14) * Math.PI * 2 + Math.random() * 0.25;
        const spd = 2.0 + Math.random() * 2.8;
        fxGroup.add(mesh);
        particles.push({
          mesh,
          vx: Math.cos(ang) * spd,
          vy: 1.2 + Math.random() * 2.8,
          vz: Math.sin(ang) * spd,
          rx: Math.random() * 10,
          ry: Math.random() * 10,
          life: 0.6 + Math.random() * 0.35,
          maxLife: 0.95,
        });
      }
    }

    function spawnSonarRing(x, y, z, maxR, color, duration, delay = 0) {
      if (!fxGroup || !THREE) return;
      const geo = new THREE.RingGeometry(0.92, 1.0, 40);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y + 0.08, z);
      mesh.scale.setScalar(0.5);
      mesh.visible = delay <= 0;
      fxGroup.add(mesh);
      sonarPulses.push({ mesh, elapsed: -delay, duration, maxR });
    }

    function spawnRadarPulse(x, y, z, maxR = 14) {
      spawnSonarRing(x, y, z, maxR, 0x34d399, 1.3, 0);
      spawnSonarRing(x, y, z, maxR, 0x2dd4bf, 1.3, 0.4);
    }

    function spawnDecoyPulse(x, y, z) {
      spawnSonarRing(x, y, z, 2.6, 0xc084fc, 0.9, 0);
      spawnSonarRing(x, y, z, 1.8, 0xf43f5e, 0.75, 0.2);
    }

    function ensureUavMeshes() {
      if (uavGroup && uavScanGroup) return;
      uavGroup = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.65 });
      const armMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.7 });
      const rotorMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
      const ledMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

      const hub = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 1.15), bodyMat);
      const camDome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), ledMat);
      camDome.position.y = -0.18;
      uavGroup.add(hub, camDome);

      const arm1 = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.1, 0.18), armMat);
      arm1.rotation.y = Math.PI / 4;
      const arm2 = arm1.clone();
      arm2.rotation.y = -Math.PI / 4;
      uavGroup.add(arm1, arm2);

      uavRotors = [];
      [[-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]].forEach(([rx, rz]) => {
        const rotor = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.52, 12), rotorMat);
        rotor.rotation.x = -Math.PI / 2;
        rotor.position.set(rx, 0.16, rz);
        uavGroup.add(rotor);
        uavRotors.push(rotor);
      });

      uavGroup.position.y = 9.5;
      uavGroup.visible = false;

      uavScanGroup = new THREE.Group();
      const ringGeo = new THREE.RingGeometry(0.94, 1.0, 40);
      ringGeo.rotateX(-Math.PI / 2);
      const scanRing = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        }),
      );
      scanRing.position.y = 0.06;

      const scanCone = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 1.0, 9.4, 28, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x0ea5e9,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      scanCone.position.y = 4.75;
      uavScanGroup.add(scanRing, scanCone);
      uavScanGroup.visible = false;

      scene.add(uavGroup, uavScanGroup);
    }

    function syncUav(uav) {
      if (!uav || uav.ph !== 'sweep') {
        uavTarget.active = false;
        if (uavGroup) uavGroup.visible = false;
        if (uavScanGroup) uavScanGroup.visible = false;
        return;
      }
      ensureUavMeshes();
      if (!uavTarget.active) {
        uavCur.x = uav.x;
        uavCur.z = uav.z;
        uavCur.yaw = uav.yaw || 0;
      }
      uavTarget.active = true;
      uavTarget.x = uav.x;
      uavTarget.z = uav.z;
      uavTarget.yaw = uav.yaw || 0;
      uavTarget.r = uav.r || 8.5;
      uavGroup.visible = true;
      uavScanGroup.visible = true;
      uavScanGroup.scale.set(uavTarget.r, 1, uavTarget.r);
    }

    function syncCrates(crates) {
      if (!crateGroup || !shared) return;
      const activeIds = new Set();
      for (const raw of crates || []) {
        const c = Array.isArray(raw) ? { id: raw[0], x: raw[1], y: raw[2], z: raw[3] } : raw;
        activeIds.add(c.id);
        let g = crateMeshes.get(c.id);
        if (!g) {
          g = new THREE.Group();
          const box = new THREE.Mesh(shared.crateBoxGeo, shared.crateBoxMat);
          box.position.y = 0.48;
          g.add(box);
          crateGroup.add(g);
          crateMeshes.set(c.id, g);
        }
        g.position.set(c.x, c.y, c.z);
        g.visible = true;
      }
      for (const [id, g] of crateMeshes.entries()) {
        if (!activeIds.has(id)) {
          crateGroup.remove(g);
          crateMeshes.delete(id);
        }
      }
    }

    function syncSmokes(smokes) {
      if (!smokeGroup || !shared) return;
      const activeIds = new Set();
      for (const raw of smokes || []) {
        const s = Array.isArray(raw) ? { id: raw[0], x: raw[1], y: raw[2], z: raw[3], r: raw[4] } : raw;
        activeIds.add(s.id);
        let g = smokeMeshes.get(s.id);
        if (!g) {
          g = new THREE.Group();
          const r = s.r || 5;
          const offsets = [
            [0, 1.35, 0, r * 0.56],
            [r * 0.44, 1.0, r * 0.25, r * 0.42],
            [-r * 0.42, 1.1, r * 0.28, r * 0.4],
            [r * 0.22, 1.15, -r * 0.45, r * 0.4],
            [-r * 0.26, 0.95, -r * 0.42, r * 0.38],
          ];
          for (const [ox, oy, oz, rad] of offsets) {
            const puff = new THREE.Mesh(shared.smokePuffGeo, shared.smokePuffMat);
            puff.position.set(ox, oy, oz);
            puff.scale.set(rad, rad * 0.65, rad);
            g.add(puff);
          }
          smokeGroup.add(g);
          smokeMeshes.set(s.id, g);
        }
        g.position.set(s.x, s.y, s.z);
        g.visible = true;
      }
      for (const [id, g] of smokeMeshes.entries()) {
        if (!activeIds.has(id)) {
          smokeGroup.remove(g);
          smokeMeshes.delete(id);
        }
      }
    }

    function removeCrumbImmediate(id) {
      if (!id) return;
      localHiddenCrumbs.add(id);
      const pos = crumbPositions.get(id);
      if (pos) {
        spawnCrumbPop(pos.x, pos.y, pos.z);
        crumbPositions.delete(id);
        updateCrumbInstances();
      }
    }

    function syncCrumbs(crumbs) {
      ensureCrumbInstancedMeshes();
      crumbPositions.clear();
      for (const raw of crumbs || []) {
        const c = Array.isArray(raw) ? { id: raw[0], x: raw[1], y: raw[2], z: raw[3] } : raw;
        if (localHiddenCrumbs.has(c.id)) continue;
        crumbPositions.set(c.id, { x: c.x, y: c.y, z: c.z });
      }
      updateCrumbInstances();
    }

    function syncMissionSpots(spots) {
      const activeIds = new Set();
      for (const m of spots || []) {
        if (m.done) continue;
        activeIds.add(m.id);
        let g = missionMeshes.get(m.id);
        if (!g) {
          g = new THREE.Group();
          const star = new THREE.Mesh(shared.missionStarGeo, shared.missionStarMat);
          star.position.y = 0.36;
          const beam = new THREE.Mesh(shared.missionBeamGeo, shared.missionBeamMat);
          beam.position.y = 2.75;
          g.add(star, beam);
          missionGroup.add(g);
          missionMeshes.set(m.id, g);
        }
        g.position.set(m.x, m.y, m.z);
        g.visible = true;
      }
      for (const [id, g] of missionMeshes.entries()) {
        if (!activeIds.has(id)) {
          missionGroup.remove(g);
          missionMeshes.delete(id);
        }
      }
    }

    function ensureSafeZoneMeshes() {
      if (safeZoneGroup) return;
      safeZoneGroup = new THREE.Group();
      safeZoneCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(1, 1, 11, 48, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff4444,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      safeZoneCyl.position.y = 5.5;

      const ringGeo = new THREE.RingGeometry(0.96, 1.0, 48);
      ringGeo.rotateX(-Math.PI / 2);
      safeZoneRing = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff6b6b,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        }),
      );
      safeZoneRing.position.y = 0.06;

      safeZoneBeacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.38, 12, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff2222,
          transparent: true,
          opacity: 0.52,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      safeZoneBeacon.position.y = 6.0;
      safeZoneBeacon.visible = false;

      safeZoneGroup.add(safeZoneCyl, safeZoneRing, safeZoneBeacon);
      safeZoneGroup.visible = false;
      scene.add(safeZoneGroup);
    }

    function syncSafeZone(zone) {
      if (!zone || !zone.active) {
        if (safeZoneGroup) safeZoneGroup.visible = false;
        return;
      }
      ensureSafeZoneMeshes();
      safeZoneGroup.visible = true;
      safeZoneGroup.position.x = zone.x || 0;
      safeZoneGroup.position.z = zone.z || 0;
      const r = Math.max(0, Number(zone.radius) || 0);
      if (r <= 0.15) {
        safeZoneCyl.visible = false;
        safeZoneRing.visible = false;
        safeZoneBeacon.visible = true;
      } else {
        safeZoneCyl.visible = true;
        safeZoneRing.visible = true;
        safeZoneBeacon.visible = false;
        safeZoneCyl.scale.set(r, 1, r);
        safeZoneRing.scale.set(r, 1, r);
      }
    }

    function loadPigeonModel() {
      if (modelLoadPromise) return modelLoadPromise;
      modelLoadPromise = new Promise((resolve) => {
        if (!GLTFLoader) {
          resolve(false);
          return;
        }
        const loader = new GLTFLoader();
        loader.load(
          PIGEON_MODEL_URL,
          (gltf) => {
            gltf.scene.updateMatrixWorld(true);
            let sourceMesh = null;
            gltf.scene.traverse((obj) => {
              if (!sourceMesh && obj.isMesh && obj.geometry) {
                sourceMesh = obj;
              }
            });
            if (!sourceMesh) {
              resolve(false);
              return;
            }

            // Bake node transform + normalization offset/scale into a single shared BufferGeometry
            const geo = sourceMesh.geometry.clone();
            geo.applyMatrix4(sourceMesh.matrixWorld);
            geo.computeBoundingBox();
            const box = geo.boundingBox;
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            box.getSize(size);
            box.getCenter(center);
            const scale = size.y > 0.01 ? PIGEON_TARGET_HEIGHT / size.y : 0.35;
            geo.translate(-center.x, -box.min.y, -center.z);
            geo.scale(scale, scale, scale);
            geo.computeBoundingSphere();

            const mat = Array.isArray(sourceMesh.material)
              ? sourceMesh.material[0].clone()
              : sourceMesh.material.clone();
            mat.roughness = Math.min(0.92, Math.max(0.48, mat.roughness || 0.72));
            mat.metalness = Math.min(0.2, mat.metalness || 0.05);
            applyNeckArticulationShader(mat);

            birdGlbGeo = geo;
            birdGlbMat = mat;
            modelReady = true;

            // Hot-swap InstancedMesh from fallback to real GLB pigeon
            if (birdInstancedMesh) {
              birdGroup.remove(birdInstancedMesh);
              birdInstancedMesh.dispose?.();
              birdInstancedMesh = null;
            }
            birdHeadAnglesAttr = null;
            ensureBirdInstancedMesh();
            resolve(true);
          },
          undefined,
          (err) => {
            console.warn('[PigeonAgents3D] Failed to load GLB, using fallback:', err);
            resolve(false);
          },
        );
      });
      return modelLoadPromise;
    }

    async function mount(mapId, callbacks = {}) {
      onFrameTick = callbacks.onFrameTick || null;
      if (!containerEl) return false;
      if (mounted && currentMapId === mapId) return true;

      if (!THREE) {
        const [threeMod, loaderMod] = await Promise.all([
          import('three'),
          import('three/addons/loaders/GLTFLoader.js'),
        ]);
        THREE = threeMod;
        GLTFLoader = loaderMod.GLTFLoader;
      }

      initSharedAssets();

      if (!renderer) {
        const mobile = detectMobile();
        renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: 'high-performance' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.75));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.1;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        renderer.shadowMap.autoUpdate = false;
        renderer.domElement.className = 'pa-canvas';
        containerEl.innerHTML = '';
        containerEl.appendChild(renderer.domElement);

        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(
          62,
          Math.max(1, containerEl.clientWidth) / Math.max(1, containerEl.clientHeight),
          0.22,
          220,
        );

        // Rich balanced outdoor lighting
        const hemi = new THREE.HemisphereLight(0xebf4ff, 0x6f6858, 1.2);
        scene.add(hemi);
        const sun = new THREE.DirectionalLight(0xfff4df, 1.75);
        sun.position.set(22, 34, 18);
        sun.castShadow = true;
        sun.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
        sun.shadow.camera.near = 4;
        sun.shadow.camera.far = 90;
        const d = 28;
        sun.shadow.camera.left = -d;
        sun.shadow.camera.right = d;
        sun.shadow.camera.top = d;
        sun.shadow.camera.bottom = -d;
        sun.shadow.bias = -0.0006;
        scene.add(sun);

        mapGroup = new THREE.Group();
        missionGroup = new THREE.Group();
        crateGroup = new THREE.Group();
        smokeGroup = new THREE.Group();
        birdGroup = new THREE.Group();
        fxGroup = new THREE.Group();
        scene.add(mapGroup, missionGroup, crateGroup, smokeGroup, birdGroup, fxGroup);

        ensureBirdInstancedMesh();
        ensureCrumbInstancedMeshes();

        window.addEventListener('resize', handleResize);
      }

      handleResize();
      currentMapId = mapId || 'park';
      currentMapDef = window.PigeonAgentsMaps.getMap(currentMapId);
      buildMapMesh(currentMapDef);
      loadPigeonModel();

      if (!mounted) {
        mounted = true;
        lastTime = performance.now();
        rafId = requestAnimationFrame(animate);
      }
      return true;
    }

    function handleResize() {
      if (!renderer || !camera || !containerEl) return;
      const w = Math.max(1, containerEl.clientWidth || window.innerWidth);
      const h = Math.max(1, containerEl.clientHeight || window.innerHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    function clearDynamicEntities() {
      for (const rig of birdRigs.values()) {
        birdGroup.remove(rig.root);
      }
      birdRigs.clear();
      if (birdInstancedMesh) {
        birdInstancedMesh.count = 0;
        birdInstancedMesh.instanceMatrix.needsUpdate = true;
      }
      crumbPositions.clear();
      updateCrumbInstances();
      if (missionGroup) {
        while (missionGroup.children.length > 0) missionGroup.remove(missionGroup.children[0]);
      }
      missionMeshes.clear();
      if (crateGroup) {
        while (crateGroup.children.length > 0) crateGroup.remove(crateGroup.children[0]);
      }
      crateMeshes.clear();
      if (smokeGroup) {
        while (smokeGroup.children.length > 0) smokeGroup.remove(smokeGroup.children[0]);
      }
      smokeMeshes.clear();
      if (uavGroup) uavGroup.visible = false;
      if (uavScanGroup) uavScanGroup.visible = false;
      uavTarget.active = false;
      for (const sp of sonarPulses) {
        if (fxGroup) fxGroup.remove(sp.mesh);
        sp.mesh.geometry?.dispose?.();
        sp.mesh.material?.dispose?.();
      }
      sonarPulses.length = 0;
      if (safeZoneGroup) safeZoneGroup.visible = false;
      seenFxIds.clear();
      localHiddenCrumbs.clear();
      myPredicted = null;
      localInput = { moveX: 0, moveZ: 0, sprint: false, fly: false, turbo: false };
      localSim = { initialized: false, eid: null, x: 0, y: 0, z: 0, vy: 0, grounded: true };
      latestFrame = null;
      lastFrameArrivalMs = 0;
      instanceSlotToEid = [];
      myInstanceSlot = -1;
    }

    function unmount() {
      mounted = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      clearDynamicEntities();
      currentMapId = null;
    }

    function applyRealtimeFrame(frame) {
      if (!frame || !THREE) return;
      if (frame.mapId && frame.mapId !== currentMapId) {
        currentMapId = frame.mapId;
        currentMapDef = window.PigeonAgentsMaps.getMap(currentMapId);
        buildMapMesh(currentMapDef);
      }

      const nowMs = performance.now();
      const frameDt = lastFrameArrivalMs > 0 ? Math.min(0.25, Math.max(0.02, (nowMs - lastFrameArrivalMs) / 1000)) : 0.066;
      lastFrameArrivalMs = nowMs;
      latestFrame = frame;

      const ANIM_DECODE = ['idle', 'walk', 'run', 'peck', 'fly'];
      const WP_DECODE = [null, 'pistol', 'shotgun', 'sniper'];
      const aliveIds = new Set();
      for (const raw of frame.birds || []) {
        const b = Array.isArray(raw)
          ? {
              id: raw[0],
              x: raw[1],
              y: raw[2],
              z: raw[3],
              yaw: raw[4],
              pitch: raw[5] || 0,
              anim: ANIM_DECODE[raw[6]] || 'idle',
              wp: WP_DECODE[raw[7]] || null,
              fl: Boolean(raw[8] & 1),
              al: Boolean(raw[8] & 2),
              bodyYaw: typeof raw[9] === 'number' ? raw[9] : raw[4],
            }
          : raw;
        aliveIds.add(b.id);
        let rig = birdRigs.get(b.id);
        if (!rig) {
          rig = createBirdRig(b.id);
          rig.x = b.x;
          rig.y = b.y;
          rig.z = b.z;
          rig.tx = b.x;
          rig.ty = b.y;
          rig.tz = b.z;
          rig.yaw = b.yaw;
          rig.bodyYaw = typeof b.bodyYaw === 'number' ? b.bodyYaw : b.yaw;
          rig.tbodyYaw = rig.bodyYaw;
          rig.pitch = b.pitch || 0;
          rig.headLookYaw = b.yaw;
          rig.headLookPitch = b.pitch || 0;
        } else {
          // Velocity estimate for smooth remote extrapolation between 15 Hz server ticks
          const evx = (b.x - rig.tx) / frameDt;
          const evz = (b.z - rig.tz) / frameDt;
          rig.vx = Math.max(-8, Math.min(8, evx));
          rig.vz = Math.max(-8, Math.min(8, evz));
        }
        rig.tx = b.x;
        rig.ty = b.y;
        rig.tz = b.z;
        rig.tyaw = b.yaw;
        rig.tbodyYaw = typeof b.bodyYaw === 'number' ? b.bodyYaw : b.yaw;
        rig.tpitch = b.pitch || 0;
        rig.anim = b.anim || 'idle';
        rig.fl = Boolean(b.fl);
        rig.wp = b.wp || null;
        rig.al = Boolean(b.al);
      }
      for (const [id, rig] of birdRigs.entries()) {
        if (!aliveIds.has(id)) {
          birdGroup.remove(rig.root);
          birdRigs.delete(id);
        }
      }

      if (Array.isArray(frame.crumbs)) {
        syncCrumbs(frame.crumbs);
      }
      if (Array.isArray(frame.crates)) {
        syncCrates(frame.crates);
      }
      syncSmokes(frame.smokes || []);
      syncUav(frame.uav || null);
      if (frame.me) {
        syncMissionSpots(frame.me.missionSpots);
      }
      syncSafeZone(frame.safeZone);

      // Process new FX events once each
      for (const f of frame.fx || []) {
        if (seenFxIds.has(f.id)) continue;
        seenFxIds.add(f.id);
        if (f.type === 'feather_burst') {
          spawnFeatherBurst(f.x, f.y, f.z, f.big);
          if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playFeatherBurst();
        } else if (f.type === 'tracer') {
          spawnTracer(f);
          if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playShot(f.weaponId);
        } else if (f.type === 'flock_panic') {
          if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playPanic();
        } else if (f.type === 'crumb_eat') {
          if (f.crumbId) removeCrumbImmediate(f.crumbId);
          else spawnCrumbPop(f.x, f.y, f.z);
          if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playCrumbEat();
        } else if (f.type === 'mission_done') {
          if (window.PigeonAgentsAudio) window.PigeonAgentsAudio.playMissionDone();
        } else if (f.type === 'uav_warn') {
          if (window.PigeonAgentsAudio && window.PigeonAgentsAudio.playUavWarn) window.PigeonAgentsAudio.playUavWarn();
        } else if (f.type === 'shield_break') {
          spawnShieldBreak(f.x, f.y, f.z);
          if (window.PigeonAgentsAudio && window.PigeonAgentsAudio.playShieldBreak) window.PigeonAgentsAudio.playShieldBreak();
        } else if (f.type === 'smoke_deploy') {
          if (window.PigeonAgentsAudio && window.PigeonAgentsAudio.playSmoke) window.PigeonAgentsAudio.playSmoke();
        } else if (f.type === 'radar_pulse') {
          if (typeof f.x === 'number' && typeof f.z === 'number') {
            spawnRadarPulse(f.x, f.y || 0, f.z, f.r || 14);
          }
          if (window.PigeonAgentsAudio && window.PigeonAgentsAudio.playRadar) window.PigeonAgentsAudio.playRadar();
        } else if (f.type === 'decoy_deploy') {
          if (typeof f.x === 'number' && typeof f.z === 'number') {
            spawnDecoyPulse(f.x, f.y || 0, f.z);
          }
          if (window.PigeonAgentsAudio && window.PigeonAgentsAudio.playCratePickup) window.PigeonAgentsAudio.playCratePickup();
        }
      }
      if (seenFxIds.size > 200) {
        const arr = Array.from(seenFxIds);
        seenFxIds.clear();
        arr.slice(-80).forEach((k) => seenFxIds.add(k));
      }
    }

    function setLocalYawPitch(yaw, pitch) {
      if (!myPredicted) myPredicted = { yaw, pitch, scoping: false, drawn: false, weaponId: 'pistol' };
      myPredicted.yaw = yaw;
      myPredicted.pitch = pitch;
    }

    function setLocalViewState(patch = {}) {
      if (!myPredicted) myPredicted = { yaw: 0, pitch: 0, scoping: false, drawn: false, weaponId: 'pistol' };
      if (typeof patch.yaw === 'number') myPredicted.yaw = patch.yaw;
      if (typeof patch.pitch === 'number') myPredicted.pitch = patch.pitch;
      if (typeof patch.scoping === 'boolean') myPredicted.scoping = patch.scoping;
      if (typeof patch.drawn === 'boolean') myPredicted.drawn = patch.drawn;
      if (typeof patch.weaponId === 'string') myPredicted.weaponId = patch.weaponId;
    }

    function setLocalInput(inp = {}) {
      localInput.moveX = Number(inp.moveX) || 0;
      localInput.moveZ = Number(inp.moveZ) || 0;
      localInput.sprint = Boolean(inp.sprint);
      localInput.fly = Boolean(inp.fly);
      localInput.turbo = Boolean(inp.turbo);
    }

    function getAimAnglesFromCrosshair() {
      const myEid = latestFrame && latestFrame.me ? latestFrame.me.eid : null;
      const fallbackYaw = myPredicted ? myPredicted.yaw : 0;
      const fallbackPitch = myPredicted ? myPredicted.pitch : 0;
      if (!THREE || !camera || !myEid) return { yaw: fallbackYaw, pitch: fallbackPitch };
      const targetRig = birdRigs.get(myEid);
      if (!targetRig) return { yaw: fallbackYaw, pitch: fallbackPitch };

      const scoping = myPredicted ? Boolean(myPredicted.scoping) : Boolean(latestFrame.me && latestFrame.me.scoping);
      if (scoping) {
        return { yaw: fallbackYaw, pitch: fallbackPitch };
      }

      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);

      const candidates = [];
      if (birdInstancedMesh && birdInstancedMesh.count > 0) candidates.push(birdInstancedMesh);
      if (mapGroup) {
        for (const ch of mapGroup.children) {
          if (!ch.userData || !ch.userData.isSkyDome) candidates.push(ch);
        }
      }

      const hits = raycaster.intersectObjects(candidates, true);
      let targetPoint = null;
      for (const hit of hits) {
        if (hit.object === birdInstancedMesh && hit.instanceId === myInstanceSlot) {
          continue; // Never aim at the back of your own pigeon!
        }
        if (hit.distance > 0.6) {
          targetPoint = hit.point;
          break;
        }
      }
      if (!targetPoint) {
        targetPoint = new THREE.Vector3();
        raycaster.ray.at(45, targetPoint);
      }

      const eyeX = targetRig.x;
      const eyeY = targetRig.y + 0.42;
      const eyeZ = targetRig.z;
      const dx = targetPoint.x - eyeX;
      const dy = targetPoint.y - eyeY;
      const dz = targetPoint.z - eyeZ;
      const horiz = Math.hypot(dx, dz);
      if (horiz < 0.05) return { yaw: fallbackYaw, pitch: fallbackPitch };
      const yaw = Math.atan2(dx, dz);
      const pitch = Math.max(-0.75, Math.min(0.85, Math.atan2(dy, horiz)));
      return { yaw, pitch };
    }

    function nextSpectate() {
      spectateIdx += 1;
    }

    function normalizeAngle(a) {
      let out = a;
      while (out > Math.PI) out -= Math.PI * 2;
      while (out < -Math.PI) out += Math.PI * 2;
      return out;
    }

    function steerYaw(currentYaw, targetYaw, maxDelta) {
      const diff = normalizeAngle(targetYaw - currentYaw);
      if (Math.abs(diff) <= maxDelta) return targetYaw;
      return normalizeAngle(currentYaw + Math.sign(diff) * maxDelta);
    }

    function steerValue(current, target, maxDelta) {
      const diff = target - current;
      if (Math.abs(diff) <= maxDelta) return target;
      return current + Math.sign(diff) * maxDelta;
    }

    function lerpAngle(a, b, t) {
      let diff = b - a;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return a + diff * t;
    }

    function animate(nowMs) {
      if (!mounted) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTime) / 1000));
      lastTime = nowMs;

      if (typeof onFrameTick === 'function') {
        onFrameTick(dt);
      }

      const myEid = latestFrame && latestFrame.me ? latestFrame.me.eid : null;
      const myAlive = latestFrame && latestFrame.me ? latestFrame.me.alive : false;
      const myStamina = latestFrame && latestFrame.me ? latestFrame.me.stamina : 0;
      const scoping = Boolean(
        myPredicted && typeof myPredicted.scoping === 'boolean'
          ? myPredicted.scoping
          : latestFrame && latestFrame.me && latestFrame.me.scoping,
      );

      const remoteBlend = 1 - Math.exp(-13 * dt);
      const errBlend = 1 - Math.exp(-8 * dt);
      const sec = nowMs * 0.001;

      const inst = ensureBirdInstancedMesh();
      let slot = 0;
      instanceSlotToEid.length = 0;
      myInstanceSlot = -1;

      for (const rig of birdRigs.values()) {
        const isMe = rig.eid === myEid;

        if (isMe && myAlive && currentMapDef && window.PigeonAgentsMaps.resolveMovementClient) {
          // 60 FPS Client-side Movement Prediction + gentle server reconciliation
          if (!localSim.initialized || localSim.eid !== myEid) {
            localSim.initialized = true;
            localSim.eid = myEid;
            localSim.x = rig.tx;
            localSim.y = rig.ty;
            localSim.z = rig.tz;
            localSim.vy = 0;
            localSim.bodyYaw = rig.tbodyYaw;
            localSim.headYaw = rig.tyaw;
            localSim.headPitch = rig.tpitch || 0;
            localSim.headTrackingCamera = true;
            localSim.lastCamYaw = myPredicted && typeof myPredicted.yaw === 'number' ? myPredicted.yaw : rig.tyaw;
            localSim.lastCamPitch = myPredicted && typeof myPredicted.pitch === 'number' ? myPredicted.pitch : (rig.tpitch || 0);
            localSim.grounded = true;
          }

          const yaw = myPredicted && typeof myPredicted.yaw === 'number' ? myPredicted.yaw : rig.tyaw;
          const camPitch = myPredicted && typeof myPredicted.pitch === 'number' ? myPredicted.pitch : 0;
          const clampedCamPitch = Math.max(-MAX_HEAD_PITCH, Math.min(MAX_HEAD_PITCH, camPitch));
          const camMoved =
            Math.abs(normalizeAngle(yaw - localSim.lastCamYaw)) > 0.015 ||
            Math.abs(camPitch - localSim.lastCamPitch) > 0.015;
          const drawnLocal = myPredicted && typeof myPredicted.drawn === 'boolean' ? myPredicted.drawn : Boolean(rig.wp);
          const forward = Math.max(-1, Math.min(1, localInput.moveZ));
          const strafe = Math.max(-1, Math.min(1, localInput.moveX));
          const mag = Math.hypot(forward, strafe);
          const moving = mag > 0.08;
          const hasTurbo = Boolean(localInput.turbo);
          const isFlying = localInput.fly && (hasTurbo || myStamina > 0.5);
          const wantsSprint = localInput.sprint && moving && !isFlying && (hasTurbo || myStamina > 0.5) && !scoping;

          let speed = 0;
          if (moving) {
            if (isFlying || !localSim.grounded) speed = FLY_SPEED;
            else if (wantsSprint) speed = SPRINT_SPEED;
            else speed = forward < -0.1 ? BACK_SPEED : WALK_SPEED;
            if (hasTurbo) speed *= 1.35;
          }
          const nFwd = mag > 1 ? forward / mag : forward;
          const nStr = mag > 1 ? strafe / mag : strafe;
          const fwdX = Math.sin(yaw);
          const fwdZ = Math.cos(yaw);
          const rightX = -Math.cos(yaw);
          const rightZ = Math.sin(yaw);
          const vx = (fwdX * nFwd + rightX * nStr) * speed;
          const vz = (fwdZ * nFwd + rightZ * nStr) * speed;

          window.PigeonAgentsMaps.resolveMovementClient(currentMapDef, localSim, vx, vz, dt, isFlying);

          // Predict bodyYaw, headYaw, headPitch locally using the exact same rules as server
          if (drawnLocal || scoping) {
            localSim.headTrackingCamera = true;
            localSim.headYaw = steerYaw(localSim.headYaw, yaw, BODY_AIM_SPEED * dt);
            localSim.headPitch = steerValue(localSim.headPitch, clampedCamPitch, 10.0 * dt);
            localSim.bodyYaw = steerYaw(localSim.bodyYaw, yaw, BODY_AIM_SPEED * dt);
          } else if (moving && Math.hypot(vx, vz) > 0.15) {
            localSim.headTrackingCamera = false;
            const moveYaw = Math.atan2(vx, vz);
            localSim.headYaw = steerYaw(localSim.headYaw, moveYaw, HEAD_MOVE_SPEED * dt);
            localSim.bodyYaw = steerYaw(localSim.bodyYaw, moveYaw, BODY_FOLLOW_SPEED * dt);
            const targetMovePitch = isFlying || !localSim.grounded ? 0.10 : 0;
            localSim.headPitch = steerValue(localSim.headPitch, targetMovePitch, 6.0 * dt);
          } else {
            if (!localSim.headTrackingCamera && camMoved) {
              localSim.headTrackingCamera = true;
            }
            if (localSim.headTrackingCamera) {
              localSim.headYaw = steerYaw(localSim.headYaw, yaw, HEAD_TRACK_SPEED * dt);
              localSim.headPitch = steerValue(localSim.headPitch, clampedCamPitch, 8.0 * dt);
            } else {
              localSim.headYaw = steerYaw(localSim.headYaw, localSim.bodyYaw, 8.0 * dt);
              localSim.headPitch = steerValue(localSim.headPitch, 0, 6.0 * dt);
            }
          }
          const localHeadDiff = normalizeAngle(localSim.headYaw - localSim.bodyYaw);
          if (localHeadDiff > MAX_HEAD_YAW) {
            localSim.bodyYaw = normalizeAngle(localSim.headYaw - MAX_HEAD_YAW);
          } else if (localHeadDiff < -MAX_HEAD_YAW) {
            localSim.bodyYaw = normalizeAngle(localSim.headYaw + MAX_HEAD_YAW);
          }
          localSim.lastCamYaw = yaw;
          localSim.lastCamPitch = camPitch;

          const horizErr = Math.hypot(rig.tx - localSim.x, rig.tz - localSim.z);
          const vertErr = Math.abs(rig.ty - localSim.y);
          if (horizErr > 2.5 || vertErr > 2.2) {
            localSim.x = rig.tx;
            localSim.y = rig.ty;
            localSim.z = rig.tz;
            localSim.vy = 0;
            const snapG = window.PigeonAgentsMaps.getGroundHeightClient(
              currentMapDef,
              localSim.x,
              localSim.z,
              localSim.y,
              undefined,
              localSim.y,
              true,
            );
            localSim.grounded = localSim.y <= snapG + 0.04;
          } else {
            localSim.x += (rig.tx - localSim.x) * errBlend;
            localSim.z += (rig.tz - localSim.z) * errBlend;
            const safeRec = window.PigeonAgentsMaps.resolveHorizontalClient(
              currentMapDef,
              localSim,
              localSim.x,
              localSim.z,
            );
            localSim.x = safeRec.x;
            localSim.z = safeRec.z;

            const gYLocal = window.PigeonAgentsMaps.getGroundHeightClient(
              currentMapDef,
              localSim.x,
              localSim.z,
              localSim.y,
              undefined,
              localSim.y,
              localSim.grounded,
            );
            if (localSim.grounded && Math.abs(rig.ty - gYLocal) < 0.08) {
              localSim.y = gYLocal;
              localSim.vy = 0;
            } else {
              const yBlend = 1 - Math.exp(-5 * dt);
              localSim.y += (rig.ty - localSim.y) * yBlend;
              if (localSim.y < gYLocal) {
                localSim.y = gYLocal;
                localSim.vy = 0;
                localSim.grounded = true;
              }
            }
          }

          rig.x = localSim.x;
          rig.y = localSim.y;
          rig.z = localSim.z;
          rig.yaw = lerpAngle(rig.yaw, yaw, Math.min(1, dt * 26));
          rig.bodyYaw = localSim.bodyYaw;
          rig.pitch = camPitch;
          rig.headLookYaw = localSim.headYaw;
          rig.headLookPitch = localSim.headPitch;
          rig.fl = isFlying || !localSim.grounded;
          if (rig.anim !== 'peck') {
            rig.anim = rig.fl ? 'fly' : moving ? (wantsSprint ? 'run' : 'walk') : 'idle';
          }
        } else {
          // Smooth remote interpolation + gentle dead-reckoning extrapolation
          const predX = rig.tx + rig.vx * Math.min(0.05, Math.max(0, (nowMs - lastFrameArrivalMs) / 1000));
          const predZ = rig.tz + rig.vz * Math.min(0.05, Math.max(0, (nowMs - lastFrameArrivalMs) / 1000));
          rig.x += (predX - rig.x) * remoteBlend;
          rig.y += (rig.ty - rig.y) * remoteBlend;
          rig.z += (predZ - rig.z) * remoteBlend;
          rig.yaw = lerpAngle(rig.yaw, rig.tyaw, remoteBlend);
          rig.bodyYaw = lerpAngle(rig.bodyYaw, rig.tbodyYaw, remoteBlend);
          rig.pitch += (rig.tpitch - rig.pitch) * remoteBlend;
          rig.headLookYaw = rig.yaw;
          rig.headLookPitch = rig.pitch;
        }

        rig.root.position.set(rig.x, rig.y, rig.z);
        rig.root.rotation.y = rig.bodyYaw;

        // Ground shadow projection stays on nearest perchable surface below bird
        const gY = currentMapDef
          ? window.PigeonAgentsMaps.getGroundHeightClient(currentMapDef, rig.x, rig.z, rig.y, undefined, rig.y, false)
          : 0;
        const heightAbove = Math.max(0, rig.y - gY);
        rig.blobShadow.position.y = -heightAbove + 0.015;
        const shadowScale = Math.max(0.35, 1 - heightAbove * 0.12);
        rig.blobShadow.scale.setScalar(shadowScale);

        if (rig.landingRing) {
          const showLanding = isMe && myAlive && !scoping && heightAbove > 0.25;
          rig.landingRing.visible = showLanding;
          if (showLanding) {
            rig.landingRing.position.y = -heightAbove + 0.022;
            rig.landingRing.scale.setScalar(0.95 + Math.sin(sec * 7) * 0.06);
          }
        }

        // Procedural bird animation
        let pRotX = 0;
        let pRotZ = 0;
        let pPosY = 0;
        let bobPitch = 0;
        if (rig.fl || heightAbove > 0.16) {
          rig.wingL.visible = true;
          rig.wingR.visible = true;
          const flap = Math.sin(sec * 24 + rig.phase) * 0.85;
          rig.wingL.rotation.z = flap + 0.15;
          rig.wingR.rotation.z = -flap - 0.15;
          pRotX = 0.08 + Math.sin(sec * 12 + rig.phase) * 0.06;
          pRotZ = Math.sin(sec * 6 + rig.phase) * 0.06;
          pPosY = Math.sin(sec * 12 + rig.phase) * 0.03;
        } else {
          rig.wingL.visible = false;
          rig.wingR.visible = false;
          if (rig.anim === 'peck') {
            pRotX = 0.42 + Math.max(0, Math.sin(sec * 16 + rig.phase)) * 0.34;
            pPosY = 0;
          } else if (rig.anim === 'walk' || rig.anim === 'run') {
            const spd = rig.anim === 'run' ? 18 : 11;
            pRotZ = Math.sin(sec * spd + rig.phase) * (rig.anim === 'run' ? 0.14 : 0.085);
            pRotX = Math.sin(sec * spd * 2 + rig.phase) * 0.06 + (rig.anim === 'run' ? 0.12 : 0.02);
            pPosY = Math.abs(Math.sin(sec * spd + rig.phase)) * 0.035;
            bobPitch = Math.sin(sec * spd * 2 + rig.phase) * (rig.anim === 'run' ? 0.13 : 0.095);
          } else {
            pRotX = Math.sin(sec * 1.8 + rig.phase) * 0.025;
          }
        }
        rig.bodyPivot.rotation.set(pRotX, 0, pRotZ);
        rig.bodyPivot.position.y = pPosY;

        const targetHeadYaw = Math.max(-MAX_HEAD_YAW, Math.min(MAX_HEAD_YAW, normalizeAngle(rig.headLookYaw - rig.bodyYaw)));
        const targetHeadPitch = Math.max(-MAX_HEAD_PITCH, Math.min(MAX_HEAD_PITCH, (rig.headLookPitch || 0) + bobPitch));
        const headBlend = Math.min(1, 1 - Math.exp(-22 * dt));
        rig.headYaw += (targetHeadYaw - rig.headYaw) * headBlend;
        rig.headPitch += (targetHeadPitch - rig.headPitch) * headBlend;

        // Hide own mesh while scoping
        const hideSelf = isMe && scoping;
        rig.root.visible = !hideSelf;

        // Populate single InstancedMesh transform matrix for this bird body
        if (!hideSelf && slot < MAX_BIRD_INSTANCES) {
          rig.root.updateMatrixWorld(true);
          rig.bodyPivot.updateMatrixWorld(true);
          inst.setMatrixAt(slot, rig.bodyPivot.matrixWorld);
          if (birdHeadAnglesAttr) {
            birdHeadAnglesAttr.setXY(slot, rig.headYaw, rig.headPitch);
          }
          instanceSlotToEid[slot] = rig.eid;
          if (isMe) myInstanceSlot = slot;
          slot += 1;
        }

        // Toggle weapon visibility
        const drawnLocal = isMe && myPredicted && typeof myPredicted.drawn === 'boolean' ? myPredicted.drawn : Boolean(rig.wp);
        const activeWp = isMe && drawnLocal && myPredicted && myPredicted.weaponId ? myPredicted.weaponId : rig.wp;
        rig.weapons.pistol.visible = activeWp === 'pistol';
        rig.weapons.shotgun.visible = activeWp === 'shotgun';
        rig.weapons.sniper.visible = activeWp === 'sniper';

        rig.alertSprite.visible = !isMe && Boolean(rig.al);
        if (rig.alertSprite.visible) {
          rig.alertSprite.position.y = 0.86 + Math.sin(sec * 9) * 0.05;
        }
      }

      inst.count = slot;
      inst.instanceMatrix.needsUpdate = true;
      if (birdHeadAnglesAttr) birdHeadAnglesAttr.needsUpdate = true;

      // Subtle fountain jet shimmer
      if (fountainJetMesh) {
        fountainJetMesh.scale.y = 0.9 + Math.sin(sec * 9) * 0.12;
      }

      // Spin golden mission spots gently
      for (const mg of missionMeshes.values()) {
        if (mg.children[0]) {
          mg.children[0].rotation.y = sec * 2.2;
          mg.children[0].position.y = 0.38 + Math.sin(sec * 3.5) * 0.08;
        }
      }

      // Spin mystery crates gently
      for (const cg of crateMeshes.values()) {
        if (cg.children[0]) {
          cg.children[0].rotation.y = sec * 1.9;
          cg.children[0].position.y = 0.48 + Math.sin(sec * 3.2) * 0.08;
        }
      }

      // Drift smoke clouds slightly
      for (const sg of smokeMeshes.values()) {
        sg.rotation.y = sec * 0.25;
      }

      // Smoothly move UAV drone & spin rotors
      if (uavTarget.active && uavGroup && uavScanGroup) {
        uavCur.x += (uavTarget.x - uavCur.x) * remoteBlend;
        uavCur.z += (uavTarget.z - uavCur.z) * remoteBlend;
        uavCur.yaw = lerpAngle(uavCur.yaw, uavTarget.yaw, remoteBlend);
        uavGroup.position.set(uavCur.x, 9.5 + Math.sin(sec * 3.5) * 0.14, uavCur.z);
        uavGroup.rotation.y = uavCur.yaw;
        uavScanGroup.position.set(uavCur.x, 0, uavCur.z);
        for (let i = 0; i < uavRotors.length; i += 1) {
          uavRotors[i].rotation.z = sec * 28 * (i % 2 === 0 ? 1 : -1);
        }
      }

      // Pulse beacon in final overtime
      if (safeZoneBeacon && safeZoneBeacon.visible) {
        safeZoneBeacon.material.opacity = 0.38 + Math.sin(sec * 8) * 0.18;
      }

      // Animate feathers & crumb pops
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          fxGroup.remove(p.mesh);
          particles.splice(i, 1);
          continue;
        }
        p.vy -= 4.2 * dt;
        p.vx *= 0.97;
        p.vz *= 0.97;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max(0.03, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += p.rx * dt;
        p.mesh.rotation.y += p.ry * dt;
      }

      for (let i = tracers.length - 1; i >= 0; i -= 1) {
        const t = tracers[i];
        t.life -= dt;
        if (t.life <= 0) {
          fxGroup.remove(t.line);
          t.line.geometry?.dispose?.();
          t.line.material?.dispose?.();
          tracers.splice(i, 1);
          continue;
        }
        t.line.material.opacity = Math.max(0, t.life / t.maxLife);
      }

      // Animate expanding 3D radar & decoy sonar rings
      for (let i = sonarPulses.length - 1; i >= 0; i -= 1) {
        const sp = sonarPulses[i];
        sp.elapsed += dt;
        if (sp.elapsed < 0) continue;
        sp.mesh.visible = true;
        const t = sp.elapsed / sp.duration;
        if (t >= 1) {
          fxGroup.remove(sp.mesh);
          sp.mesh.geometry?.dispose?.();
          sp.mesh.material?.dispose?.();
          sonarPulses.splice(i, 1);
          continue;
        }
        const radius = 0.5 + (sp.maxR - 0.5) * t;
        sp.mesh.scale.setScalar(radius);
        sp.mesh.material.opacity = (1 - t) * 0.85;
      }

      // Camera behind pigeon (third-person) or exact eye-level (binoculars / sniper scope)
      const targetRig = myAlive && myEid ? birdRigs.get(myEid) : null;
      if (targetRig) {
        const me = latestFrame.me;
        const drawnLocal = myPredicted && typeof myPredicted.drawn === 'boolean' ? myPredicted.drawn : Boolean(me.drawn);
        const wId = (myPredicted && myPredicted.weaponId) || me.weaponId;
        const sniperZoom = scoping && drawnLocal && wId === 'sniper';
        const wantFov = sniperZoom ? 20 : scoping ? 26 : 62;
        if (Math.abs(camera.fov - wantFov) > 0.2) {
          camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 15);
          camera.updateProjectionMatrix();
        }

        const camYaw = targetRig.yaw;
        const camPitch = targetRig.pitch || 0;
        const dirX = Math.sin(camYaw);
        const dirZ = Math.cos(camYaw);

        if (scoping) {
          camera.position.set(targetRig.x, targetRig.y + 0.42, targetRig.z);
          const lookDist = 25;
          camera.lookAt(
            targetRig.x + dirX * Math.cos(camPitch) * lookDist,
            targetRig.y + 0.42 + Math.sin(camPitch) * lookDist,
            targetRig.z + dirZ * Math.cos(camPitch) * lookDist,
          );
        } else {
          const backDist = 3.1;
          const heightOffset = 1.25;
          const desiredX = targetRig.x - dirX * backDist;
          const desiredZ = targetRig.z - dirZ * backDist;
          const desiredY = targetRig.y + heightOffset - Math.sin(camPitch) * 1.15;

          const hw = (currentMapDef ? currentMapDef.width / 2 : 22) - 1.4;
          const hd = (currentMapDef ? currentMapDef.depth / 2 : 22) - 1.4;
          camera.position.set(
            Math.max(-hw, Math.min(hw, desiredX)),
            Math.max(0.45, desiredY),
            Math.max(-hd, Math.min(hd, desiredZ)),
          );

          const lookDist = 18;
          camera.lookAt(
            targetRig.x + dirX * Math.cos(camPitch) * lookDist,
            targetRig.y + 0.48 + Math.sin(camPitch) * lookDist,
            targetRig.z + dirZ * Math.cos(camPitch) * lookDist,
          );
        }
      } else {
        const list = Array.from(birdRigs.values());
        if (list.length > 0) {
          const rig = list[spectateIdx % list.length];
          const ang = sec * 0.35;
          camera.position.set(rig.x + Math.sin(ang) * 4.5, rig.y + 2.4, rig.z + Math.cos(ang) * 4.5);
          camera.lookAt(rig.x, rig.y + 0.35, rig.z);
        } else {
          camera.position.set(0, 15, 22);
          camera.lookAt(0, 0, 0);
        }
      }

      renderer.render(scene, camera);
    }

    return {
      mount,
      unmount,
      handleResize,
      applyRealtimeFrame,
      setLocalYawPitch,
      setLocalViewState,
      setLocalInput,
      getAimAnglesFromCrosshair,
      removeCrumbImmediate,
      nextSpectate,
      isModelReady: () => modelReady,
    };
  }

  window.createPigeonAgents3D = createPigeonAgents3D;
})();
