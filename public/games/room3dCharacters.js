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

    // Clean belly patch (no jagged intersection seam)
    addMesh(bodyGroup, sphereGeo(0.20, 20, 16), matBelly, 0, 0.26, 0.195, 0.95, 0.9, 0.55);

    // Seamless aligned arms & paws along local +Z
    const baseArmPitch = 0.18;
    const baseArmYaw = 0.22;
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.25, 0.34, 0.05);
    bodyGroup.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.25, 0.34, 0.05);
    bodyGroup.add(rightArm);

    const armColorMat = id === 'panda' ? matAccent : matPrimary;
    const pawTipMat = id === 'cat' || id === 'shiba' || id === 'fox' ? matSecondary : armColorMat;

    const leftHandAnchor = new THREE.Object3D();
    leftHandAnchor.position.set(0, 0.01, 0.25);
    leftArm.add(leftHandAnchor);

    const rightHandAnchor = new THREE.Object3D();
    rightHandAnchor.position.set(0, 0.01, 0.25);
    rightArm.add(rightHandAnchor);

    if (id === 'penguin' || id === 'duck') {
      const wingL = new THREE.Group();
      addMesh(wingL, sphereGeo(0.095, 16, 14), armColorMat, 0, 0, 0.13, 0.62, 0.58, 1.72);
      leftArm.add(wingL);

      const wingR = new THREE.Group();
      addMesh(wingR, sphereGeo(0.095, 16, 14), armColorMat, 0, 0, 0.13, 0.62, 0.58, 1.72);
      rightArm.add(wingR);
    } else {
      // Shoulder ball + capsule + paw strictly coaxial along +Z
      addMesh(leftArm, capGeo(0.072, 0.17), armColorMat, 0, 0, 0.11, 1, 1, 1, Math.PI / 2, 0, 0);
      addMesh(leftArm, sphereGeo(0.074, 16, 14), pawTipMat, 0, 0, 0.23, 1.02, 0.86, 1.08);

      addMesh(rightArm, capGeo(0.072, 0.17), armColorMat, 0, 0, 0.11, 1, 1, 1, Math.PI / 2, 0, 0);
      addMesh(rightArm, sphereGeo(0.074, 16, 14), pawTipMat, 0, 0, 0.23, 1.02, 0.86, 1.08);
    }

    // Shared anchor for holding board-game card fans (Coup, Secret Hitler, Love Letter, BANG!...)
    const cardFanAnchor = new THREE.Group();
    cardFanAnchor.position.set(0, 0.34, 0.34);
    cardFanAnchor.visible = false;
    bodyGroup.add(cardFanAnchor);

    const cardBackMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#3e2723',
        roughness: 0.45,
        metalness: 0.08,
      }),
    );
    const cardFaceMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fff5e0',
        roughness: 0.5,
        metalness: 0.04,
      }),
    );
    const cardGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.16, 0.008));

    // Seated legs & feet resting forward on the chair cushion
    const legColorMat = id === 'panda' ? matAccent : matPrimary;
    const footMat = id === 'duck' ? matSecondary : id === 'penguin' ? matAccent : legColorMat;
    const padMat = id === 'bear' || id === 'shiba' || id === 'fox' || id === 'cat' ? matSecondary : matBelly;

    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.15, 0.11, 0.16);
    bodyGroup.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.15, 0.11, 0.16);
    bodyGroup.add(rightLeg);

    const buildLeg = (legGroup) => {
      if (id === 'duck' || id === 'penguin') {
        addMesh(legGroup, sphereGeo(0.068, 14, 12), legColorMat, 0, 0, 0.06, 0.9, 0.82, 1.15);
        addMesh(legGroup, sphereGeo(0.082, 14, 12), footMat, 0, -0.02, 0.16, 1.15, 0.42, 1.38);
      } else {
        addMesh(legGroup, capGeo(0.078, 0.15), legColorMat, 0, 0, 0.08, 1, 1, 1, Math.PI / 2, 0, 0);
        addMesh(legGroup, sphereGeo(0.084, 16, 14), footMat, 0, -0.01, 0.19, 1.0, 0.92, 0.82);
        // Cute lighter paw-pad oval on sole
        addMesh(legGroup, sphereGeo(0.044, 12, 10), padMat, 0, -0.018, 0.25, 1.05, 0.82, 0.35);
      }
    };
    buildLeg(leftLeg);
    buildLeg(rightLeg);

    // Cute species-appropriate plush tail on the back
    if (id === 'bunny' || id === 'sheep') {
      addMesh(bodyGroup, sphereGeo(0.105, 14, 12), matBelly, 0, 0.18, -0.28);
    } else if (id === 'bear' || id === 'panda') {
      addMesh(bodyGroup, sphereGeo(0.085, 14, 12), armColorMat, 0, 0.17, -0.27);
    } else if (id === 'cat' || id === 'fox' || id === 'shiba') {
      const tailMat = id === 'fox' ? matPrimary : matPrimary;
      addMesh(bodyGroup, capGeo(0.055, 0.22), tailMat, 0, 0.22, -0.34, 1, 1, 1, -0.95, 0, 0);
      if (id === 'fox') {
        addMesh(bodyGroup, sphereGeo(0.068, 12, 10), matSecondary, 0, 0.30, -0.44, 0.95, 1.05, 1.15);
      }
    } else if (id === 'pig') {
      addMesh(bodyGroup, trackGeo(new THREE.TorusGeometry(0.042, 0.014, 8, 14)), matSecondary, 0, 0.20, -0.30, 1, 1, 1, 0.2, 0.4, 0);
    } else if (id === 'duck' || id === 'penguin') {
      addMesh(bodyGroup, sphereGeo(0.065, 12, 10), matPrimary, 0, 0.18, -0.27, 0.9, 0.65, 1.25, 0.3, 0, 0);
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
    } else if (id === 'sheep') {
      // Slightly tucked back so the warm peach-cream face sits cleanly in front with zero seam
      addMesh(headGroup, sphereGeo(headRadius * 0.94, 24, 18), matPrimary, 0, 0.02, -0.02, 1.06, 0.98, 0.94);
      headTopY = 1.22;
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
      // Specular sparkle dots flush on eye sphere (no side protrusion)
      addMesh(eyeGroup, sphereGeo(0.011 * eyeScale, 10, 8), matEyeWhite, 0.012 * eyeScale, 0.016 * eyeScale, 0.029 * eyeScale);
      addMesh(eyeGroup, sphereGeo(0.006 * eyeScale, 8, 8), matEyeWhite, -0.010 * eyeScale, -0.010 * eyeScale, 0.030 * eyeScale);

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
      // Heart-shaped white penguin face: 2 overlapping cheek ovals + smooth chin bridge
      addMesh(headGroup, sphereGeo(0.165, 20, 16), matSecondary, -0.095, -0.01, 0.17, 1.0, 1.06, 0.72);
      addMesh(headGroup, sphereGeo(0.165, 20, 16), matSecondary, 0.095, -0.01, 0.17, 1.0, 1.06, 0.72);
      addMesh(headGroup, sphereGeo(0.155, 20, 16), matSecondary, 0, -0.075, 0.185, 1.26, 0.85, 0.68);
      // Chubby rounded golden-orange plush beak (replaces sharp cone)
      addMesh(headGroup, sphereGeo(0.072, 16, 14), matAccent, 0, -0.035, 0.325, 1.25, 0.62, 0.85);
      addMesh(headGroup, sphereGeo(0.052, 14, 12), plush('#e08a18', 0.45), 0, -0.068, 0.312, 1.05, 0.45, 0.72);
      makeEye(-0.11, 0.045, 0.285, 1.04);
      makeEye(0.11, 0.045, 0.285, 1.04);
      addCheeks(0.175, -0.045, 0.255);
      // Cozy red plush scarf around the neck + dangling tail
      const matScarf = plush('#e05252', 0.85);
      addMesh(bodyGroup, trackGeo(new THREE.TorusGeometry(0.24, 0.055, 12, 24)), matScarf, 0, 0.50, 0.01, 1, 1, 1, Math.PI / 2, 0, 0);
      addMesh(bodyGroup, capGeo(0.042, 0.12), matScarf, 0.16, 0.40, 0.22, 1, 1, 0.72, 0.32, 0, -0.22);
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
      const matSheepFace = plush('#f4d7ba', 0.85);
      const matSheepEar = plush('#e8c39e', 0.85);
      const matSheepEarInner = plush('#f5a8b8', 0.88);
      const matSheepNose = plush('#c97b84', 0.65);
      // Clean warm peach-cream face sitting smoothly in front of tucked head base
      addMesh(headGroup, sphereGeo(0.245, 22, 18), matSheepFace, 0, -0.025, 0.085, 1.02, 0.92, 0.88);
      // Lush symmetrical fluffy cloud hairdo (forehead bangs + top crown + side/back puffs)
      const puffCoords = [
        // Forehead bangs
        [0, 0.175, 0.20, 0.115],
        [-0.12, 0.16, 0.18, 0.105],
        [0.12, 0.16, 0.18, 0.105],
        // Top crown
        [0, 0.295, 0.02, 0.155],
        [-0.15, 0.25, 0.03, 0.14],
        [0.15, 0.25, 0.03, 0.14],
        [-0.08, 0.27, -0.13, 0.135],
        [0.08, 0.27, -0.13, 0.135],
        // Side & back cloud puffs
        [-0.25, 0.13, 0.02, 0.13],
        [0.25, 0.13, 0.02, 0.13],
        [-0.25, 0.02, -0.12, 0.125],
        [0.25, 0.02, -0.12, 0.125],
        [0, 0.10, -0.25, 0.15],
      ];
      for (const [px, py, pz, pr] of puffCoords) {
        addMesh(headGroup, sphereGeo(pr, 14, 12), matPrimary, px, py, pz);
      }
      // Cute soft droopy ears peeking out below the side wool
      addMesh(headGroup, sphereGeo(0.088, 14, 12), matSheepEar, -0.28, -0.01, 0.04, 1.18, 0.62, 0.56, 0.08, 0.15, 0.55);
      addMesh(headGroup, sphereGeo(0.056, 12, 10), matSheepEarInner, -0.285, -0.015, 0.072, 1.1, 0.55, 0.4, 0.08, 0.15, 0.55);
      addMesh(headGroup, sphereGeo(0.088, 14, 12), matSheepEar, 0.28, -0.01, 0.04, 1.18, 0.62, 0.56, 0.08, -0.15, -0.55);
      addMesh(headGroup, sphereGeo(0.056, 12, 10), matSheepEarInner, 0.285, -0.015, 0.072, 1.1, 0.55, 0.4, 0.08, -0.15, -0.55);
      // Button nose, glossy eyes & rosy cheeks
      addMesh(headGroup, sphereGeo(0.032, 12, 10), matSheepNose, 0, -0.045, 0.305, 1.22, 0.86, 0.72);
      makeEye(-0.10, 0.03, 0.285, 1.02);
      makeEye(0.10, 0.03, 0.285, 1.02);
      addCheeks(0.165, -0.04, 0.255);
      // Woolly collar puffs around upper torso + tiny golden bell on coral ribbon
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        addMesh(bodyGroup, sphereGeo(0.092, 12, 10), matPrimary, Math.sin(a) * 0.24, 0.47, Math.cos(a) * 0.21);
      }
      addMesh(bodyGroup, trackGeo(new THREE.TorusGeometry(0.245, 0.024, 10, 24)), plush('#eb7b6b', 0.7), 0, 0.51, 0.01, 1, 1, 1, Math.PI / 2, 0, 0);
      addMesh(bodyGroup, sphereGeo(0.052, 14, 12), glossy('#f6c445'), 0, 0.47, 0.25);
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
    let turnPulseSpeed = 4.5;
    let currentMood = 'neutral';
    let holdingCardCount = 0;

    let activeReaction = null;
    let reactionRemaining = 0;
    const REACTION_DURATION = 1.45;

    function triggerEmote(emoteId) {
      activeEmote = emoteId;
      emoteRemaining = EMOTE_DURATION;
    }

    function triggerReaction(reactionId, duration = REACTION_DURATION) {
      activeReaction = reactionId || null;
      reactionRemaining = reactionId ? Math.max(0.3, Number(duration) || REACTION_DURATION) : 0;
    }

    function setTurnHighlight(active, color = '#ffd166', pulseSpeed = 4.5) {
      turnHighlight = Boolean(active);
      turnPulseSpeed = Number(pulseSpeed) || 4.5;
      if (color) {
        turnRingMat.color.set(color);
      }
    }

    function setExpression(mood) {
      currentMood = mood || 'neutral';
    }

    function setHoldingCards(count = 0, opts = {}) {
      const clamped = Math.max(0, Math.min(8, Number(count) || 0));
      holdingCardCount = clamped;
      while (cardFanAnchor.children.length > 0) {
        cardFanAnchor.children.pop();
      }
      if (clamped === 0) {
        cardFanAnchor.visible = false;
        return;
      }
      cardFanAnchor.visible = true;
      const backMat = (opts && opts.cardBackMaterial) || cardBackMat;
      const faceMats = opts && Array.isArray(opts.cardFaceMaterials) ? opts.cardFaceMaterials : null;
      const spread = Math.min(0.9, Math.max(0.24, (clamped - 1) * 0.2));
      for (let i = 0; i < clamped; i += 1) {
        const t = clamped === 1 ? 0 : i / (clamped - 1) - 0.5;
        const innerFaceMat = (faceMats && faceMats[i]) || cardFaceMat;
        const cardMesh = new THREE.Mesh(cardGeo, [
          cardFaceMat,
          cardFaceMat,
          cardFaceMat,
          cardFaceMat,
          backMat,
          innerFaceMat,
        ]);
        cardMesh.position.set(t * 0.17, Math.abs(t) * -0.025, i * 0.004);
        cardMesh.rotation.set(-0.22, t * 0.18, -t * spread);
        cardMesh.castShadow = true;
        cardFanAnchor.add(cardMesh);
      }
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

      // Base relaxed pose (or inward card-holding pose when holding cards)
      const cardPose = holdingCardCount > 0;
      let lArmRotX = cardPose ? -0.18 : baseArmPitch;
      let lArmRotY = cardPose ? 0.58 : baseArmYaw;
      let lArmRotZ = 0;
      let rArmRotX = cardPose ? -0.18 : baseArmPitch;
      let rArmRotY = cardPose ? -0.58 : -baseArmYaw;
      let rArmRotZ = 0;

      let lLegRotX = 0;
      let rLegRotX = 0;

      if (currentMood === 'thinking') {
        headRotZ += 0.14;
        headRotX -= 0.06;
      } else if (currentMood === 'happy') {
        bodyY += Math.abs(Math.sin(t * 4.5)) * 0.025;
      } else if (currentMood === 'eliminated') {
        bodyY = baseBodyY + Math.sin(t * 0.9) * 0.005 - 0.025;
        headRotX = 0.26 + Math.sin(t * 0.7) * 0.015;
        headRotZ = 0.08;
        lArmRotX = baseArmPitch + 0.22;
        rArmRotX = baseArmPitch + 0.22;
      }

      // Snappy in-game reaction animation (Coup attack/block/challenge/hit/celebrate)
      if (activeReaction && reactionRemaining > 0) {
        reactionRemaining = Math.max(0, reactionRemaining - dt);
        const p = 1 - Math.max(0, Math.min(1, reactionRemaining / REACTION_DURATION));
        const env = Math.sin(Math.min(1, p / 0.16) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - p) / 0.26) * Math.PI * 0.5);

        if (activeReaction === 'attack') {
          bodyY += Math.sin(p * Math.PI) * 0.055;
          headRotX -= 0.16 * env;
          rArmRotX = baseArmPitch - 1.12 * env;
          rArmRotY = -0.1 * env;
          lArmRotX = baseArmPitch + 0.2 * env;
        } else if (activeReaction === 'block') {
          bodyY += 0.025 * env;
          headRotX -= 0.08 * env;
          lArmRotX = baseArmPitch - 0.85 * env;
          rArmRotX = baseArmPitch - 0.85 * env;
          lArmRotY = 0.65 * env;
          rArmRotY = -0.65 * env;
          lArmRotZ = -0.25 * env;
          rArmRotZ = 0.25 * env;
        } else if (activeReaction === 'challenge') {
          bodyY += Math.abs(Math.sin(p * Math.PI * 3)) * 0.045 * env;
          headRotZ += 0.18 * env;
          headRotX -= 0.14 * env;
          rArmRotX = baseArmPitch - 1.0 * env;
          rArmRotZ = 0.22 * env;
        } else if (activeReaction === 'hit') {
          const shake = Math.sin(p * Math.PI * 10);
          bodyY -= 0.03 * env;
          bodyRotZ += shake * 0.09 * env;
          headRotX += 0.18 * env;
          headRotY += shake * 0.22 * env;
          lArmRotX = baseArmPitch - 0.6 * env;
          rArmRotX = baseArmPitch - 0.6 * env;
        } else if (activeReaction === 'celebrate') {
          const jump = Math.abs(Math.sin(p * Math.PI * 5));
          bodyY += jump * 0.14 * env;
          lArmRotX = baseArmPitch - 1.3 * env;
          rArmRotX = baseArmPitch - 1.3 * env;
          lArmRotZ = -0.28 * env;
          rArmRotZ = 0.28 * env;
          headRotX -= 0.15 * env;
          lLegRotX = Math.sin(p * Math.PI * 5) * 0.24 * env;
          rLegRotX = -Math.sin(p * Math.PI * 5) * 0.24 * env;
        } else if (activeReaction === 'nod') {
          const nodWave = Math.sin(p * Math.PI * 6);
          headRotX += nodWave * 0.34 * env;
          bodyY += Math.max(0, nodWave) * 0.025 * env;
          lArmRotX = baseArmPitch - 0.35 * env;
          rArmRotX = baseArmPitch - 0.35 * env;
        } else if (activeReaction === 'shake') {
          const shakeWave = Math.sin(p * Math.PI * 7);
          headRotY += shakeWave * 0.42 * env;
          headRotZ += shakeWave * 0.08 * env;
          bodyRotZ += shakeWave * 0.04 * env;
        }

        if (reactionRemaining <= 0) {
          activeReaction = null;
        }
      }

      // Active lobby emote animation
      if (activeEmote && emoteRemaining > 0) {
        emoteRemaining = Math.max(0, emoteRemaining - dt);
        const p = 1 - emoteRemaining / EMOTE_DURATION;
        const env = Math.sin(Math.min(1, p / 0.12) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - p) / 0.18) * Math.PI * 0.5);

        if (activeEmote === 'wave') {
          rArmRotX = baseArmPitch - 1.15 * env;
          rArmRotZ = (0.5 + Math.sin(p * Math.PI * 8) * 0.36) * env;
          headRotZ += 0.14 * env;
          headRotY += Math.sin(p * Math.PI * 4) * 0.08 * env;
        } else if (activeEmote === 'laugh') {
          const hop = Math.abs(Math.sin(p * Math.PI * 7));
          bodyY += hop * 0.095 * env;
          headRotX += (-0.18 + hop * 0.16) * env;
          lArmRotX = baseArmPitch - 0.72 * env;
          rArmRotX = baseArmPitch - 0.72 * env;
          lArmRotZ = -0.35 * env;
          rArmRotZ = 0.35 * env;
          lLegRotX = Math.sin(p * Math.PI * 7) * 0.22 * env;
          rLegRotX = -Math.sin(p * Math.PI * 7) * 0.22 * env;
        } else if (activeEmote === 'love') {
          bodyRotZ += Math.sin(p * Math.PI * 5) * 0.11 * env;
          headRotZ += Math.sin(p * Math.PI * 5) * 0.16 * env;
          bodyY += Math.abs(Math.sin(p * Math.PI * 4)) * 0.045 * env;
          lArmRotX = baseArmPitch - 0.52 * env;
          rArmRotX = baseArmPitch - 0.52 * env;
          lArmRotY += 0.35 * env;
          rArmRotY -= 0.35 * env;
        } else if (activeEmote === 'think') {
          headRotZ += 0.22 * env;
          headRotY += 0.15 * env;
          headRotX -= 0.08 * env;
          rArmRotX = baseArmPitch - 0.85 * env;
          rArmRotY -= 0.32 * env;
        } else if (activeEmote === 'clap') {
          const clap = (Math.sin(p * Math.PI * 10) * 0.5 + 0.5) * env;
          lArmRotX = baseArmPitch - 0.52 * env;
          rArmRotX = baseArmPitch - 0.52 * env;
          lArmRotY = baseArmYaw + 0.48 * clap;
          rArmRotY = -baseArmYaw - 0.48 * clap;
          bodyY += Math.abs(Math.sin(p * Math.PI * 5)) * 0.03 * env;
        } else if (activeEmote === 'fire') {
          const jump = Math.abs(Math.sin(p * Math.PI * 6));
          bodyY += jump * 0.12 * env;
          lArmRotX = baseArmPitch - 1.25 * env;
          rArmRotX = baseArmPitch - 1.25 * env;
          lArmRotZ = -0.22 * env;
          rArmRotZ = 0.22 * env;
          headRotX -= 0.12 * env;
          lLegRotX = Math.sin(p * Math.PI * 6) * 0.28 * env;
          rLegRotX = Math.sin(p * Math.PI * 6) * 0.28 * env;
        }

        if (emoteRemaining <= 0) {
          activeEmote = null;
        }
      }

      bodyGroup.position.y = bodyY;
      bodyGroup.rotation.z = bodyRotZ;
      headGroup.position.y = headY;
      headGroup.rotation.set(headRotX, headRotY, headRotZ);
      leftArm.rotation.set(lArmRotX, lArmRotY, lArmRotZ);
      rightArm.rotation.set(rArmRotX, rArmRotY, rArmRotZ);
      leftLeg.rotation.x = lLegRotX;
      rightLeg.rotation.x = rLegRotX;

      // Turn highlight ring pulse
      if (turnHighlight) {
        turnRingMat.opacity = 0.58 + Math.sin(elapsed * turnPulseSpeed) * 0.28;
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
      rig: {
        root,
        bodyGroup,
        headGroup,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        leftHandAnchor,
        rightHandAnchor,
        cardFanAnchor,
      },
      headTopY,
      update,
      triggerEmote,
      triggerReaction,
      setTurnHighlight,
      setExpression,
      setHoldingCards,
      dispose,
    };
  }

  window.Room3DCharacters = {
    createAnimalCharacter,
  };
})();
