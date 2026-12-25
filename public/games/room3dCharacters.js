(() => {
  'use strict';

  function createAnimalCharacter(THREE, avatarId) {
    const catalog = window.Room3DCatalog;
    const info = catalog ? catalog.getAvatar(avatarId) : { id: 'bear', primary: '#b97b4c', secondary: '#e8c49e', accent: '#3d2415', belly: '#f0d4b6' };
    const id = info.id;

    const root = new THREE.Group();
    root.name = `character-${id}`;

    const geometries = [];
    const materials = [];
    const trackGeo = (g) => {
      geometries.push(g);
      return g;
    };
    const trackMat = (m) => {
      materials.push(m);
      return m;
    };

    const plush = (color, roughness = 0.84) =>
      trackMat(
        new THREE.MeshStandardMaterial({
          color,
          roughness,
          metalness: 0.02,
        }),
      );

    const glossy = (color) =>
      trackMat(
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.14,
          metalness: 0.12,
        }),
      );

    const matPrimary = plush(info.primary);
    const matSecondary = plush(info.secondary);
    const matAccent = plush(info.accent);
    const matBelly = plush(info.belly);
    const matEye = glossy('#1e1815');
    const matEyeWhite = glossy('#ffffff');
    const matCheek = plush('#f59aa7', 0.9);
    const matNoseDark = glossy('#2f1e14');

    const sphereGeo = (r, w = 22, h = 16) => trackGeo(new THREE.SphereGeometry(r, w, h));
    const cylGeo = (rt, rb, h, s = 16) => trackGeo(new THREE.CylinderGeometry(rt, rb, h, s));
    const coneGeo = (r, h, s = 16) => trackGeo(new THREE.ConeGeometry(r, h, s));
    const capGeo = (r, l) => trackGeo(new THREE.CapsuleGeometry(r, l, 8, 14));

    const addMesh = (parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // Subtle turn highlight ring (hidden in lobby by default; reusable for Coup/Hitler/Werewolf)
    const turnRingGeo = trackGeo(new THREE.RingGeometry(0.42, 0.52, 32));
    const turnRingMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ffd166',
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const turnRing = new THREE.Mesh(turnRingGeo, turnRingMat);
    turnRing.rotation.x = -Math.PI / 2;
    turnRing.position.y = 0.03;
    root.add(turnRing);

    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    // Seated plush torso
    const torso = addMesh(bodyGroup, sphereGeo(0.32, 24, 18), matPrimary, 0, 0.28, 0, 1.02, 0.96, 0.92);
    torso.receiveShadow = true;

    // Belly patch
    addMesh(bodyGroup, sphereGeo(0.22, 18, 14), matBelly, 0, 0.26, 0.16, 0.92, 0.92, 0.65);

    // Arms resting forward toward the table
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.29, 0.34, 0.08);
    bodyGroup.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.29, 0.34, 0.08);
    bodyGroup.add(rightArm);

    const armColorMat = id === 'panda' ? matAccent : matPrimary;
    const pawTipMat = id === 'cat' || id === 'shiba' || id === 'fox' ? matSecondary : armColorMat;

    if (id === 'penguin' || id === 'duck') {
      addMesh(leftArm, sphereGeo(0.11), armColorMat, -0.05, -0.05, 0.12, 0.68, 0.62, 1.65, 0.1, -0.25, -0.35);
      addMesh(rightArm, sphereGeo(0.11), armColorMat, 0.05, -0.05, 0.12, 0.68, 0.62, 1.65, 0.1, 0.25, 0.35);
    } else {
      addMesh(leftArm, capGeo(0.082, 0.18), armColorMat, -0.03, -0.04, 0.13, 1, 1, 1, Math.PI / 2.25, 0, -0.28);
      addMesh(leftArm, sphereGeo(0.075, 14, 12), pawTipMat, -0.07, -0.06, 0.25, 1, 0.85, 1.05);

      addMesh(rightArm, capGeo(0.082, 0.18), armColorMat, 0.03, -0.04, 0.13, 1, 1, 1, Math.PI / 2.25, 0, 0.28);
      addMesh(rightArm, sphereGeo(0.075, 14, 12), pawTipMat, 0.07, -0.06, 0.25, 1, 0.85, 1.05);
    }

    // Head group
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.72, 0.02);
    bodyGroup.add(headGroup);

    // Base head shape per species
    const headRadius = 0.31;
    let headTopY = 1.12;
    if (id === 'capybara') {
      addMesh(headGroup, sphereGeo(headRadius, 24, 18), matPrimary, 0, 0.01, 0, 1.06, 0.88, 1.12);
      headTopY = 1.08;
    } else if (id === 'frog') {
      addMesh(headGroup, sphereGeo(headRadius, 24, 18), matPrimary, 0, -0.01, 0, 1.12, 0.85, 0.96);
      headTopY = 1.24;
    } else if (id === 'bunny') {
      addMesh(headGroup, sphereGeo(headRadius, 24, 18), matPrimary, 0, 0, 0, 1.05, 0.96, 0.98);
      headTopY = 1.46;
    } else {
      addMesh(headGroup, sphereGeo(headRadius, 24, 18), matPrimary, 0, 0, 0, 1.06, 0.95, 0.98);
      headTopY = id === 'duck' ? 1.18 : 1.16;
    }

    // Eyelids for natural blinking
    const eyelids = [];
    const makeEye = (ex, ey, ez, eyeScale = 1, includeSclera = false) => {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(ex, ey, ez);
      headGroup.add(eyeGroup);

      if (includeSclera) {
        addMesh(eyeGroup, sphereGeo(0.068 * eyeScale, 16, 14), matEyeWhite, 0, 0, -0.014, 1.05, 1.12, 0.65);
      }
      addMesh(eyeGroup, sphereGeo(0.044 * eyeScale, 14, 12), matEye, 0, 0, 0.012, 0.95, 1.1, 0.72);
      // Specular sparkle dots
      addMesh(eyeGroup, sphereGeo(0.014 * eyeScale, 10, 8), matEyeWhite, 0.013 * eyeScale, 0.018 * eyeScale, 0.036 * eyeScale);
      addMesh(eyeGroup, sphereGeo(0.007 * eyeScale, 8, 8), matEyeWhite, -0.011 * eyeScale, -0.012 * eyeScale, 0.036 * eyeScale);

      const lidColor = id === 'panda' ? matAccent : id === 'penguin' ? matSecondary : matPrimary;
      const lid = addMesh(
        eyeGroup,
        sphereGeo((includeSclera ? 0.072 : 0.05) * eyeScale, 14, 12),
        lidColor,
        0,
        0.002,
        includeSclera ? 0.018 : 0.012,
        1.14,
        0.04,
        0.85,
      );
      lid.visible = false;
      eyelids.push(lid);
      return eyeGroup;
    };

    const addCheeks = (cx = 0.175, cy = -0.045, cz = 0.235) => {
      addMesh(headGroup, sphereGeo(0.048, 12, 10), matCheek, -cx, cy, cz, 1.25, 0.78, 0.42);
      addMesh(headGroup, sphereGeo(0.048, 12, 10), matCheek, cx, cy, cz, 1.25, 0.78, 0.42);
    };

    // Species-specific sculpted details
    if (id === 'bear') {
      addMesh(headGroup, sphereGeo(0.11), matPrimary, -0.24, 0.24, -0.02, 1, 1, 0.72);
      addMesh(headGroup, sphereGeo(0.068), matSecondary, -0.24, 0.24, 0.02, 1, 1, 0.55);
      addMesh(headGroup, sphereGeo(0.11), matPrimary, 0.24, 0.24, -0.02, 1, 1, 0.72);
      addMesh(headGroup, sphereGeo(0.068), matSecondary, 0.24, 0.24, 0.02, 1, 1, 0.55);
      // Muzzle + nose
      addMesh(headGroup, sphereGeo(0.125, 18, 14), matSecondary, 0, -0.07, 0.23, 1.22, 0.86, 0.82);
      addMesh(headGroup, sphereGeo(0.048, 14, 12), matAccent, 0, -0.03, 0.315, 1.28, 0.88, 0.85);
      makeEye(-0.11, 0.06, 0.27, 1.0);
      makeEye(0.11, 0.06, 0.27, 1.0);
      addCheeks();
    } else if (id === 'duck') {
      // Top tuft
      addMesh(headGroup, sphereGeo(0.075), matPrimary, -0.02, 0.30, 0.02, 0.75, 1.35, 0.8, 0.1, 0, 0.25);
      addMesh(headGroup, sphereGeo(0.06), matPrimary, 0.04, 0.28, 0.0, 0.7, 1.2, 0.75, 0.1, 0, -0.35);
      // Flat orange bill
      addMesh(headGroup, sphereGeo(0.125, 18, 14), matSecondary, 0, -0.07, 0.27, 1.35, 0.45, 0.92);
      addMesh(headGroup, sphereGeo(0.105, 16, 12), matAccent, 0, -0.105, 0.255, 1.22, 0.34, 0.8);
      makeEye(-0.088, 0.075, 0.27, 1.08, true);
      makeEye(0.088, 0.075, 0.27, 1.08, true);
      addCheeks(0.17, -0.02, 0.23);
    } else if (id === 'bunny') {
      // Tall plush ears
      addMesh(headGroup, capGeo(0.075, 0.30), matPrimary, -0.15, 0.39, -0.02, 0.95, 1.05, 0.62, 0.08, 0, 0.18);
      addMesh(headGroup, capGeo(0.045, 0.22), matSecondary, -0.145, 0.38, 0.015, 0.9, 1, 0.42, 0.08, 0, 0.18);
      addMesh(headGroup, capGeo(0.075, 0.30), matPrimary, 0.15, 0.39, -0.02, 0.95, 1.05, 0.62, 0.08, 0, -0.18);
      addMesh(headGroup, capGeo(0.045, 0.22), matSecondary, 0.145, 0.38, 0.015, 0.9, 1, 0.42, 0.08, 0, -0.18);
      // Soft muzzle + pink nose
      addMesh(headGroup, sphereGeo(0.11), matBelly, 0, -0.07, 0.24, 1.18, 0.8, 0.72);
      addMesh(headGroup, sphereGeo(0.038), matAccent, 0, -0.04, 0.315, 1.2, 0.85, 0.8);
      makeEye(-0.115, 0.055, 0.27, 1.02);
      makeEye(0.115, 0.055, 0.27, 1.02);
      addCheeks(0.185, -0.045, 0.23);
    } else if (id === 'frog') {
      // Iconic big top eyes
      addMesh(headGroup, sphereGeo(0.125), matPrimary, -0.165, 0.23, 0.08, 1.05, 1.08, 0.96);
      addMesh(headGroup, sphereGeo(0.125), matPrimary, 0.165, 0.23, 0.08, 1.05, 1.08, 0.96);
      makeEye(-0.165, 0.24, 0.185, 1.12, true);
      makeEye(0.165, 0.24, 0.185, 1.12, true);
      // Wide gentle smile ridge & cream chin
      addMesh(headGroup, sphereGeo(0.22), matSecondary, 0, -0.11, 0.12, 1.18, 0.62, 0.85);
      addMesh(headGroup, trackGeo(new THREE.TorusGeometry(0.12, 0.014, 8, 20, Math.PI)), matAccent, 0, -0.03, 0.285, 1.15, 0.52, 0.6, 0, 0, Math.PI);
      addCheeks(0.21, -0.02, 0.225);
    } else if (id === 'capybara') {
      // Small rounded back ears
      addMesh(headGroup, sphereGeo(0.075), matSecondary, -0.23, 0.21, -0.09, 0.85, 0.9, 0.65);
      addMesh(headGroup, sphereGeo(0.075), matSecondary, 0.23, 0.21, -0.09, 0.85, 0.9, 0.65);
      // Signature calm boxy snout
      addMesh(headGroup, sphereGeo(0.16, 20, 16), matSecondary, 0, -0.055, 0.24, 1.24, 0.82, 1.08);
      addMesh(headGroup, sphereGeo(0.056, 14, 12), matAccent, 0, 0.0, 0.375, 1.38, 0.72, 0.7);
      // Calm tiny nostrils
      addMesh(headGroup, sphereGeo(0.016), matNoseDark, -0.032, 0.004, 0.41);
      addMesh(headGroup, sphereGeo(0.016), matNoseDark, 0.032, 0.004, 0.41);
      makeEye(-0.145, 0.09, 0.245, 0.88);
      makeEye(0.145, 0.09, 0.245, 0.88);
      // Cute tiny tangerine on head (classic capybara charm!)
      addMesh(headGroup, sphereGeo(0.075), plush('#ff9124', 0.65), 0, 0.31, -0.02, 1.1, 0.86, 1.1);
      addMesh(headGroup, sphereGeo(0.032), plush('#4d8f29', 0.7), 0.035, 0.37, -0.02, 1.4, 0.45, 0.8, 0, 0, 0.45);
      headTopY = 1.22;
    } else if (id === 'cat') {
      // Pointed ears
      addMesh(headGroup, coneGeo(0.105, 0.22, 14), matPrimary, -0.20, 0.28, -0.01, 1, 1, 0.68, 0, 0, 0.26);
      addMesh(headGroup, coneGeo(0.06, 0.14, 12), matCheek, -0.195, 0.275, 0.025, 1, 1, 0.5, 0, 0, 0.26);
      addMesh(headGroup, coneGeo(0.105, 0.22, 14), matPrimary, 0.20, 0.28, -0.01, 1, 1, 0.68, 0, 0, -0.26);
      addMesh(headGroup, coneGeo(0.06, 0.14, 12), matCheek, 0.195, 0.275, 0.025, 1, 1, 0.5, 0, 0, -0.26);
      // Forehead tabby stripes
      addMesh(headGroup, capGeo(0.018, 0.08), matAccent, 0, 0.21, 0.225, 1, 1, 0.5, -0.35, 0, 0);
      addMesh(headGroup, capGeo(0.015, 0.065), matAccent, -0.065, 0.195, 0.225, 1, 1, 0.5, -0.35, 0, 0.18);
      addMesh(headGroup, capGeo(0.015, 0.065), matAccent, 0.065, 0.195, 0.225, 1, 1, 0.5, -0.35, 0, -0.18);
      // White muzzle + nose
      addMesh(headGroup, sphereGeo(0.115), matSecondary, 0, -0.075, 0.24, 1.28, 0.78, 0.75);
      addMesh(headGroup, sphereGeo(0.035), matCheek, 0, -0.04, 0.315, 1.25, 0.85, 0.75);
      makeEye(-0.115, 0.055, 0.27, 1.04);
      makeEye(0.115, 0.055, 0.27, 1.04);
      addCheeks(0.19, -0.045, 0.225);
    } else if (id === 'fox') {
      // Big pointed ears with dark tips
      addMesh(headGroup, coneGeo(0.115, 0.26, 14), matPrimary, -0.21, 0.30, -0.01, 1, 1, 0.65, 0, 0, 0.30);
      addMesh(headGroup, coneGeo(0.055, 0.10, 12), matAccent, -0.25, 0.40, -0.01, 1, 1, 0.65, 0, 0, 0.30);
      addMesh(headGroup, coneGeo(0.115, 0.26, 14), matPrimary, 0.21, 0.30, -0.01, 1, 1, 0.65, 0, 0, -0.30);
      addMesh(headGroup, coneGeo(0.055, 0.10, 12), matAccent, 0.25, 0.40, -0.01, 1, 1, 0.65, 0, 0, -0.30);
      // White fluffy cheeks + pointed muzzle
      addMesh(headGroup, sphereGeo(0.14), matSecondary, -0.15, -0.085, 0.15, 1.08, 0.75, 0.85);
      addMesh(headGroup, sphereGeo(0.14), matSecondary, 0.15, -0.085, 0.15, 1.08, 0.75, 0.85);
      addMesh(headGroup, sphereGeo(0.11), matSecondary, 0, -0.07, 0.27, 1.05, 0.78, 1.1);
      addMesh(headGroup, sphereGeo(0.038), matAccent, 0, -0.035, 0.37, 1.15, 0.85, 0.85);
      makeEye(-0.115, 0.06, 0.27, 0.98);
      makeEye(0.115, 0.06, 0.27, 0.98);
    } else if (id === 'panda') {
      // Black round ears
      addMesh(headGroup, sphereGeo(0.11), matAccent, -0.24, 0.24, -0.02, 1, 1, 0.72);
      addMesh(headGroup, sphereGeo(0.11), matAccent, 0.24, 0.24, -0.02, 1, 1, 0.72);
      // Black eye patches
      addMesh(headGroup, sphereGeo(0.085), matAccent, -0.118, 0.045, 0.24, 1.05, 1.24, 0.48, 0, 0, -0.22);
      addMesh(headGroup, sphereGeo(0.085), matAccent, 0.118, 0.045, 0.24, 1.05, 1.24, 0.48, 0, 0, 0.22);
      // Muzzle + nose
      addMesh(headGroup, sphereGeo(0.105), matPrimary, 0, -0.08, 0.24, 1.2, 0.78, 0.72);
      addMesh(headGroup, sphereGeo(0.042), matAccent, 0, -0.045, 0.315, 1.28, 0.82, 0.8);
      makeEye(-0.115, 0.055, 0.275, 0.96, true);
      makeEye(0.115, 0.055, 0.275, 0.96, true);
      addCheeks(0.20, -0.055, 0.22);
    } else if (id === 'shiba') {
      // Triangular ears
      addMesh(headGroup, coneGeo(0.10, 0.21, 14), matPrimary, -0.20, 0.27, -0.01, 1, 1, 0.65, 0.05, 0, 0.32);
      addMesh(headGroup, coneGeo(0.058, 0.13, 12), matSecondary, -0.195, 0.26, 0.025, 1, 1, 0.45, 0.05, 0, 0.32);
      addMesh(headGroup, coneGeo(0.10, 0.21, 14), matPrimary, 0.20, 0.27, -0.01, 1, 1, 0.65, 0.05, 0, -0.32);
      addMesh(headGroup, coneGeo(0.058, 0.13, 12), matSecondary, 0.195, 0.26, 0.025, 1, 1, 0.45, 0.05, 0, -0.32);
      // Cream cheeks, muzzle & iconic shiba eyebrows
      addMesh(headGroup, sphereGeo(0.13), matSecondary, -0.125, -0.08, 0.19, 1.08, 0.82, 0.8);
      addMesh(headGroup, sphereGeo(0.13), matSecondary, 0.125, -0.08, 0.19, 1.08, 0.82, 0.8);
      addMesh(headGroup, sphereGeo(0.11), matSecondary, 0, -0.065, 0.255, 1.18, 0.82, 0.92);
      addMesh(headGroup, sphereGeo(0.042), matAccent, 0, -0.03, 0.34, 1.22, 0.85, 0.85);
      addMesh(headGroup, sphereGeo(0.032), matSecondary, -0.095, 0.155, 0.245, 1.2, 0.72, 0.5);
      addMesh(headGroup, sphereGeo(0.032), matSecondary, 0.095, 0.155, 0.245, 1.2, 0.72, 0.5);
      makeEye(-0.11, 0.055, 0.27, 0.98);
      makeEye(0.11, 0.055, 0.27, 0.98);
      addCheeks(0.19, -0.045, 0.225);
    } else if (id === 'penguin') {
      // White face mask
      addMesh(headGroup, sphereGeo(0.24, 20, 16), matSecondary, 0, -0.02, 0.09, 1.02, 0.94, 0.85);
      // Cute yellow beak
      addMesh(headGroup, coneGeo(0.065, 0.12, 14), matAccent, 0, -0.045, 0.315, 1.25, 0.92, 0.75, Math.PI / 2, 0, 0);
      makeEye(-0.105, 0.065, 0.265, 1.02);
      makeEye(0.105, 0.065, 0.265, 1.02);
      addCheeks(0.165, -0.03, 0.245);
    } else if (id === 'pig') {
      // Folded cute ears
      addMesh(headGroup, sphereGeo(0.10), matPrimary, -0.24, 0.20, 0.02, 0.95, 1.15, 0.52, 0.28, 0, 0.52);
      addMesh(headGroup, sphereGeo(0.10), matPrimary, 0.24, 0.20, 0.02, 0.95, 1.15, 0.52, 0.28, 0, -0.52);
      // Signature flat pink disc snout
      addMesh(headGroup, cylGeo(0.095, 0.10, 0.075, 20), matSecondary, 0, -0.06, 0.29, 1.22, 1, 0.92, Math.PI / 2, 0, 0);
      addMesh(headGroup, sphereGeo(0.022), matAccent, -0.036, -0.06, 0.33, 0.85, 1.25, 0.5);
      addMesh(headGroup, sphereGeo(0.022), matAccent, 0.036, -0.06, 0.33, 0.85, 1.25, 0.5);
      makeEye(-0.115, 0.065, 0.265, 0.98);
      makeEye(0.115, 0.065, 0.265, 0.98);
      addCheeks(0.19, -0.045, 0.225);
    } else if (id === 'sheep') {
      // Warm cream face nestled inside fluffy wool puffs
      addMesh(headGroup, sphereGeo(0.24, 20, 16), matSecondary, 0, -0.02, 0.09, 1.0, 0.94, 0.86);
      const puffCoords = [
        [0, 0.27, 0.02, 0.135],
        [-0.14, 0.23, 0.04, 0.12],
        [0.14, 0.23, 0.04, 0.12],
        [-0.24, 0.10, 0.01, 0.115],
        [0.24, 0.10, 0.01, 0.115],
        [-0.24, -0.06, 0.01, 0.105],
        [0.24, -0.06, 0.01, 0.105],
      ];
      for (const [px, py, pz, pr] of puffCoords) {
        addMesh(headGroup, sphereGeo(pr, 14, 12), matPrimary, px, py, pz);
      }
      // Small horizontal ears peeking out
      addMesh(headGroup, sphereGeo(0.085), matSecondary, -0.30, 0.02, 0.01, 1.15, 0.62, 0.55, 0, 0, 0.35);
      addMesh(headGroup, sphereGeo(0.085), matSecondary, 0.30, 0.02, 0.01, 1.15, 0.62, 0.55, 0, 0, -0.35);
      addMesh(headGroup, sphereGeo(0.036), matAccent, 0, -0.045, 0.295, 1.2, 0.85, 0.72);
      makeEye(-0.105, 0.055, 0.265, 0.98);
      makeEye(0.105, 0.055, 0.265, 0.98);
      addCheeks(0.16, -0.035, 0.245);
    }

    // Store base transforms for smooth animation
    const baseHeadY = headGroup.position.y;
    const baseBodyY = bodyGroup.position.y;
    const phaseOffset = Math.random() * Math.PI * 2;
    let blinkTimer = 1.6 + Math.random() * 2.8;
    let blinkProg = 0;

    let activeEmote = null;
    let emoteRemaining = 0;
    const EMOTE_DURATION = 2.4;

    let turnHighlight = false;
    let currentMood = 'neutral';

    function triggerEmote(emoteId) {
      activeEmote = emoteId;
      emoteRemaining = EMOTE_DURATION;
    }

    function setTurnHighlight(active) {
      turnHighlight = Boolean(active);
    }

    function setExpression(mood) {
      currentMood = mood || 'neutral';
    }

    function update(dt, elapsed) {
      const t = elapsed + phaseOffset;

      // Idle breathing & subtle head sway
      let bodyY = baseBodyY + Math.sin(t * 2.1) * 0.014;
      let bodyRotZ = Math.sin(t * 1.1) * 0.015;
      let headY = baseHeadY + Math.sin(t * 2.1 + 0.4) * 0.01;
      let headRotX = Math.sin(t * 1.3) * 0.025;
      let headRotY = Math.sin(t * 0.9) * 0.055;
      let headRotZ = Math.cos(t * 1.15) * 0.025;

      let lArmRotX = 0;
      let lArmRotZ = 0;
      let rArmRotX = 0;
      let rArmRotZ = 0;

      if (currentMood === 'thinking') {
        headRotZ += 0.14;
        headRotX -= 0.06;
      } else if (currentMood === 'happy') {
        bodyY += Math.abs(Math.sin(t * 4.5)) * 0.025;
      }

      // Active lobby emote animation
      if (activeEmote && emoteRemaining > 0) {
        emoteRemaining = Math.max(0, emoteRemaining - dt);
        const p = 1 - emoteRemaining / EMOTE_DURATION;
        const env = Math.sin(Math.min(1, p / 0.12) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - p) / 0.18) * Math.PI * 0.5);

        if (activeEmote === 'wave') {
          rArmRotX = -1.15 * env;
          rArmRotZ = (0.65 + Math.sin(p * Math.PI * 8) * 0.42) * env;
          headRotZ += 0.14 * env;
          headRotY += Math.sin(p * Math.PI * 4) * 0.08 * env;
        } else if (activeEmote === 'laugh') {
          const hop = Math.abs(Math.sin(p * Math.PI * 7));
          bodyY += hop * 0.095 * env;
          headRotX += (-0.18 + hop * 0.16) * env;
          lArmRotX = -0.75 * env;
          rArmRotX = -0.75 * env;
          lArmRotZ = -0.45 * env;
          rArmRotZ = 0.45 * env;
        } else if (activeEmote === 'love') {
          bodyRotZ += Math.sin(p * Math.PI * 5) * 0.11 * env;
          headRotZ += Math.sin(p * Math.PI * 5) * 0.16 * env;
          bodyY += Math.abs(Math.sin(p * Math.PI * 4)) * 0.045 * env;
          lArmRotX = -0.55 * env;
          rArmRotX = -0.55 * env;
          lArmRotZ = 0.35 * env;
          rArmRotZ = -0.35 * env;
        } else if (activeEmote === 'think') {
          headRotZ += 0.22 * env;
          headRotY += 0.15 * env;
          headRotX -= 0.08 * env;
          rArmRotX = -0.92 * env;
          rArmRotZ = -0.38 * env;
        } else if (activeEmote === 'clap') {
          const clap = (Math.sin(p * Math.PI * 10) * 0.5 + 0.5) * env;
          lArmRotX = -0.68 * env;
          rArmRotX = -0.68 * env;
          lArmRotZ = 0.38 * clap;
          rArmRotZ = -0.38 * clap;
          bodyY += Math.abs(Math.sin(p * Math.PI * 5)) * 0.03 * env;
        } else if (activeEmote === 'fire') {
          const jump = Math.abs(Math.sin(p * Math.PI * 6));
          bodyY += jump * 0.12 * env;
          lArmRotX = -1.35 * env;
          rArmRotX = -1.35 * env;
          lArmRotZ = -0.25 * env;
          rArmRotZ = 0.25 * env;
          headRotX -= 0.12 * env;
        }

        if (emoteRemaining <= 0) {
          activeEmote = null;
        }
      }

      bodyGroup.position.y = bodyY;
      bodyGroup.rotation.z = bodyRotZ;
      headGroup.position.y = headY;
      headGroup.rotation.set(headRotX, headRotY, headRotZ);
      leftArm.rotation.set(lArmRotX, 0, lArmRotZ);
      rightArm.rotation.set(rArmRotX, 0, rArmRotZ);

      // Turn highlight ring pulse
      if (turnHighlight) {
        turnRingMat.opacity = 0.55 + Math.sin(elapsed * 4.5) * 0.25;
      } else {
        turnRingMat.opacity = 0;
      }

      // Natural blinking
      blinkTimer -= dt;
      if (blinkTimer <= 0 && blinkProg === 0) {
        blinkProg = 0.001;
      }
      if (blinkProg > 0) {
        blinkProg += dt * 7.5;
        const amt = blinkProg < 1 ? blinkProg : Math.max(0, 2 - blinkProg);
        for (const lid of eyelids) {
          lid.visible = amt > 0.08;
          lid.scale.y = Math.max(0.05, amt * 1.18);
        }
        if (blinkProg >= 2) {
          blinkProg = 0;
          blinkTimer = 2.2 + Math.random() * 3.6;
          for (const lid of eyelids) lid.visible = false;
        }
      }
    }

    function dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    }

    return {
      group: root,
      rig: { root, bodyGroup, headGroup, leftArm, rightArm },
      headTopY,
      update,
      triggerEmote,
      setTurnHighlight,
      setExpression,
      dispose,
    };
  }

  window.Room3DCharacters = {
    createAnimalCharacter,
  };
})();
