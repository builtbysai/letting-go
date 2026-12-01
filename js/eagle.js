// The eagle: procedural anatomy with articulated wings. Bald eagle silhouette
// facts honored: flat "flying plank" soaring posture (no dihedral V), long
// broad wings with slotted primary "fingers", wedge-shaped white tail, white
// head, yellow beak and feet. Feathers are individual planes with spring-lag
// flex; primaries slot open under load; the tail fans and twists as a control
// surface; the alula deploys only in the flare. Local frame: -Z forward,
// +Y up, +X right wing.

import * as THREE from 'three';

const DARK = new THREE.Color(0x2e2118);
const DARK2 = new THREE.Color(0x3d2c1e);
const WHITE = new THREE.Color(0xf4efe4);
const YELLOW = new THREE.Color(0xe6a817);

function featherMaterial(color, thin) {
  const m = new THREE.MeshStandardMaterial({
    color, roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSunDir = { value: new THREE.Vector3(0.4, 0.35, 0.6).normalize() };
    sh.uniforms.uThin = { value: thin };
    sh.vertexShader = sh.vertexShader.replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vWorldNormal;\nvarying vec3 vWorldPos;'
    ).replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nvWorldNormal = normalize(mat3(modelMatrix) * normal);\nvWorldPos = (modelMatrix * vec4(transformed,1.0)).xyz;'
    );
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vWorldNormal;\nvarying vec3 vWorldPos;\nuniform vec3 uSunDir;\nuniform float uThin;'
    ).replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       vec3 V = normalize(cameraPosition - vWorldPos);
       float back = pow(max(dot(-uSunDir, V), 0.0), 3.0);
       float facing = abs(dot(normalize(vWorldNormal), uSunDir));
       totalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * back * (1.0 - facing * 0.6) * uThin * 0.32;`
    );
    m.userData.shader = sh;
  };
  return m;
}

function solidMaterial(color, rough = 0.9) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.0 });
}

// One feather: length along +Y, width X, camber Z. Pivot at the quill base.
function featherGeometry(len, wid) {
  const segY = 7, segX = 3;
  const geo = new THREE.PlaneGeometry(1, 1, segX, segY);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const t = y + 0.5; // 0 base -> 1 tip
    const wProfile = Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.92)) * (1 - t * 0.25);
    const nx = x * wid * wProfile;
    const ny = t * len;
    const nz = Math.sin(t * Math.PI) * 0.012 - Math.abs(x) * 0.02;
    pos.setXYZ(i, nx, ny, nz);
  }
  geo.computeVertexNormals();
  return geo;
}

// Wing covert surface: a cambered strip following the planform.
function covertGeometry(stations) {
  // stations: [{x, zLE, zTE, y}] spanwise, chord from zLE (front) to zTE
  const chordSegs = 4;
  const verts = [], idx = [], norms = [];
  stations.forEach((s, i) => {
    for (let j = 0; j <= chordSegs; j++) {
      const c = j / chordSegs;
      const z = s.zLE + (s.zTE - s.zLE) * c;
      const y = s.y + Math.sin(c * Math.PI) * 0.018;
      verts.push(s.x, y, z);
      norms.push(0, 1, 0);
    }
  });
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < chordSegs; j++) {
      const a = i * (chordSegs + 1) + j, b = a + chordSegs + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function bodyGeometry(scale) {
  // elliptical cross-sections along Z (forward -Z): [z, rx, ry, cy]
  const prof = [
    [-0.30, 0.045, 0.055, 0.015],
    [-0.22, 0.085, 0.105, 0.005],
    [-0.10, 0.105, 0.130, 0.0],
    [0.05, 0.100, 0.120, 0.005],
    [0.18, 0.080, 0.095, 0.015],
    [0.30, 0.055, 0.065, 0.025],
    [0.40, 0.032, 0.040, 0.030],
  ];
  const radial = 12;
  const verts = [], idx = [];
  prof.forEach(([z, rx, ry, cy]) => {
    for (let i = 0; i <= radial; i++) {
      const a = (i / radial) * Math.PI * 2;
      const x = Math.cos(a) * rx * scale;
      let y = Math.sin(a) * ry * scale + cy * scale;
      if (Math.sin(a) < 0) y *= 1.12; // deeper keel below
      verts.push(x, y, z * scale);
    }
  });
  for (let s = 0; s < prof.length - 1; s++) {
    for (let i = 0; i < radial; i++) {
      const a = s * (radial + 1) + i, b = a + radial + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

class Feather {
  constructor(mesh, basePitch, lag) {
    this.mesh = mesh;
    this.basePitch = basePitch;
    this.pitch = basePitch;
    this.yaw = 0;
    this.lag = lag; // spring stiffness factor
    this.vel = 0;
  }
  update(targetPitch, targetYaw, dt) {
    // critically-damped-ish spring toward target: tips lag the wing
    const k = 60 * this.lag, c = 2 * Math.sqrt(k) * 0.9;
    const acc = (targetPitch - this.pitch) * k - this.vel * c;
    this.vel += acc * dt;
    this.pitch += this.vel * dt;
    this.yaw += (targetYaw - this.yaw) * Math.min(1, dt * 6 * this.lag);
    this.mesh.rotation.x = this.pitch;
    this.mesh.rotation.z = this.yaw;
  }
}

export class Eagle {
  constructor(opts) {
    this.scaleF = opts.span / 2.0;
    this.group = new THREE.Group();
    const s = this.scaleF;
    this.matBody = solidMaterial(DARK);
    this.matWhite = solidMaterial(WHITE);
    this.matYellow = solidMaterial(YELLOW, 0.55);
    this.matFeather = featherMaterial(DARK2, 0.25);
    this.matPrimary = featherMaterial(DARK, 0.45);
    this.matTail = featherMaterial(WHITE, 0.2);

    // body
    const body = new THREE.Mesh(bodyGeometry(s), this.matBody);
    this.group.add(body);
    this.bodyMesh = body;

    // head (white) + beak
    const headG = new THREE.Group();
    headG.position.set(0, 0.045 * s, -0.30 * s);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.062 * s, 14, 12), this.matWhite);
    head.scale.set(0.92, 0.95, 1.15);
    headG.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.026 * s, 0.085 * s, 8), this.matYellow);
    beak.position.set(0, -0.012 * s, -0.075 * s);
    beak.rotation.x = -Math.PI / 2 + 0.55;
    headG.add(beak);
    const eyeGeo = new THREE.SphereGeometry(0.008 * s, 6, 6);
    const eyeMat = solidMaterial(0x14100c, 0.3);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(side * 0.045 * s, 0.018 * s, -0.045 * s);
      headG.add(eye);
    }
    this.group.add(headG);
    this.headG = headG;

    // wings
    this.wings = {};
    for (const side of [1, -1]) this.wings[side] = this.buildWing(side);

    // tail: 12 rectrices fanning from a base pivot
    this.tailG = new THREE.Group();
    this.tailG.position.set(0, 0.03 * s, 0.36 * s);
    this.tailFeathers = [];
    const tailGeo = featherGeometry(0.30 * s, 0.045 * s);
    for (let i = 0; i < 12; i++) {
      const f = new THREE.Mesh(tailGeo, this.matTail);
      const pivot = new THREE.Group();
      pivot.add(f);
      f.rotation.x = Math.PI / 2 + 0.06; // lie flat, pointing +Z
      this.tailG.add(pivot);
      this.tailFeathers.push({ pivot, mesh: f, idx: i });
    }
    this.group.add(this.tailG);

    // legs
    this.legs = {};
    for (const side of [1, -1]) this.legs[side] = this.buildLeg(side);

    this.time = Math.random() * 100;
    this.prevFlapVel = 0;
  }

  buildWing(side) {
    const s = this.scaleF;
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.085 * s, 0.075 * s, -0.10 * s);
    this.group.add(shoulder);

    const armLen = 0.46 * s, handLen = 0.54 * s;
    // arm covert (shoulder -> elbow -> wrist), chord ~0.40
    const armStations = [
      { x: 0, zLE: -0.16 * s, zTE: 0.20 * s, y: 0 },
      { x: side * armLen * 0.5, zLE: -0.15 * s, zTE: 0.21 * s, y: 0.004 * s },
      { x: side * armLen, zLE: -0.13 * s, zTE: 0.20 * s, y: 0.002 * s },
    ];
    const armCovert = new THREE.Mesh(covertGeometry(armStations), this.matFeather);
    shoulder.add(armCovert);

    // secondaries along the arm trailing edge
    const secondaries = [];
    const secGeo = featherGeometry(0.36 * s, 0.055 * s);
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const pivot = new THREE.Group();
      pivot.position.set(side * (0.04 + t * (armLen - 0.06)), 0, (0.10 + t * 0.05) * s);
      const f = new THREE.Mesh(secGeo, this.matFeather);
      f.rotation.x = Math.PI / 2; // point backward (+Z)
      pivot.add(f);
      shoulder.add(pivot);
      secondaries.push(new Feather(f, Math.PI / 2, 1.0 - t * 0.25));
      secondaries[secondaries.length - 1].pivot = pivot;
    }

    // elbow/wrist group at arm end
    const wrist = new THREE.Group();
    wrist.position.set(side * armLen, 0, -0.02 * s);
    shoulder.add(wrist);
    const handStations = [
      { x: 0, zLE: -0.13 * s, zTE: 0.20 * s, y: 0 },
      { x: side * handLen * 0.55, zLE: -0.10 * s, zTE: 0.10 * s, y: 0.003 * s },
      { x: side * handLen, zLE: -0.045 * s, zTE: 0.015 * s, y: 0.002 * s },
    ];
    const handCovert = new THREE.Mesh(covertGeometry(handStations), this.matFeather);
    wrist.add(handCovert);

    // primaries: 7 fingers, longest mid-hand
    const primaries = [];
    const primLens = [0.44, 0.52, 0.57, 0.60, 0.58, 0.52, 0.46];
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const pivot = new THREE.Group();
      pivot.position.set(side * (0.03 + t * (handLen - 0.05)), 0, (0.10 - t * 0.06) * s);
      const geo = featherGeometry(primLens[i] * s, 0.05 * s);
      const f = new THREE.Mesh(geo, this.matPrimary);
      f.rotation.x = Math.PI / 2;
      pivot.add(f);
      wrist.add(pivot);
      const fe = new Feather(f, Math.PI / 2, 0.85 - t * 0.3);
      fe.pivot = pivot;
      fe.slotIndex = i;
      primaries.push(fe);
    }

    // alula: small feather cluster at wrist leading edge
    const alula = new THREE.Mesh(featherGeometry(0.13 * s, 0.03 * s), this.matFeather);
    alula.position.set(side * 0.02 * s, 0.008 * s, -0.12 * s);
    alula.rotation.x = Math.PI / 2;
    wrist.add(alula);

    return { shoulder, wrist, secondaries, primaries, alula, side };
  }

  buildLeg(side) {
    const s = this.scaleF;
    const hip = new THREE.Group();
    hip.position.set(side * 0.045 * s, -0.09 * s, 0.16 * s);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.014 * s, 0.011 * s, 0.26 * s, 6), this.matYellow);
    shin.position.y = -0.13 * s;
    hip.add(shin);
    const foot = new THREE.Group();
    foot.position.y = -0.26 * s;
    hip.add(foot);
    for (let i = -1; i <= 1; i++) {
      const toe = new THREE.Mesh(new THREE.ConeGeometry(0.008 * s, 0.055 * s, 5), this.matYellow);
      toe.position.set(i * 0.018 * s, -0.01 * s, -0.02 * s);
      toe.rotation.x = Math.PI / 2 + 0.5;
      toe.rotation.z = i * 0.5;
      foot.add(toe);
    }
    hip.rotation.x = 1.25; // tucked back along body
    this.group.add(hip);
    return { hip, foot };
  }

  // Articulation update. `st` carries flight state from the model.
  update(st, dt) {
    this.time += dt;
    const t = this.time;
    const flap = st.flapPower;
    const cyc = (st.flapPhase % (Math.PI * 2)) / (Math.PI * 2);
    // downstroke occupies first 55%: wing angle curve with power asymmetry
    let wingAngle = 0, fold = 0, twist = 0;
    if (flap > 0.02) {
      if (cyc < 0.55) {
        const u = cyc / 0.55;
        wingAngle = THREE.MathUtils.lerp(0.55, -0.62, Math.pow(u, 0.8)) * flap;
        fold = 0.06 * flap;
        twist = -0.10 * flap;
      } else {
        const u = (cyc - 0.55) / 0.45;
        wingAngle = THREE.MathUtils.lerp(-0.62, 0.55, Math.pow(u, 1.3)) * flap;
        fold = Math.sin(u * Math.PI) * 0.85 * flap; // span shortens on upstroke
        twist = 0.16 * flap;
      }
    }
    const load = st.load;
    const slot = THREE.MathUtils.clamp((13.5 - st.speed) / 6, 0, 1) * 0.8
      + THREE.MathUtils.clamp((load - 1.1) * 0.5, 0, 0.5) + st.flare * 0.7;
    const tipFlex = THREE.MathUtils.clamp((load - 0.9) * 0.16, -0.05, 0.22);
    const sweep = THREE.MathUtils.clamp((st.speed - 16) * 0.012, 0, 0.22) - st.flare * 0.18;
    const paddle = st.paddle || 0;

    for (const sideKey of [1, -1]) {
      const W = this.wings[sideKey];
      const side = W.side;
      // outside wing rides higher in a bank
      const bankLift = -st.bank * side * 0.18;
      const micro = Math.sin(t * 2.3 + side * 1.7 + st.seed) * 0.008;
      W.shoulder.rotation.z = side * (0.03 + wingAngle + bankLift + tipFlex * 0.4 + micro + st.flare * 0.14);
      W.shoulder.rotation.y = -side * sweep;
      W.shoulder.rotation.x = paddle * 0.5 + twist * 0.4;
      W.wrist.rotation.z = side * (fold * 0.9 + tipFlex + (st.pairSpread || 0) * 0.05);
      W.wrist.rotation.y = -side * fold * 0.55;
      W.wrist.rotation.x = twist + paddle;
      // secondaries: pitch follows load, lag toward tip
      W.secondaries.forEach((fe, i) => {
        const tt = i / 8;
        const target = Math.PI / 2 + st.aoa * 0.5 + flap * (cyc < 0.55 ? -0.10 : 0.14) + paddle * 0.6;
        fe.update(target, side * tt * 0.03, dt);
      });
      // primaries: slot open (yaw fan) + pitch lag
      W.primaries.forEach((fe, i) => {
        const tt = i / 6;
        const slotYaw = side * slot * (0.10 + tt * 0.30);
        const target = Math.PI / 2 + st.aoa * 0.6 + flap * (cyc < 0.55 ? -0.12 : 0.20) + paddle * 0.8 + tt * tipFlex * 0.5;
        fe.update(target, slotYaw, dt);
      });
      W.alula.rotation.z = side * st.flare * 0.9;
      W.alula.visible = st.flare > 0.15;
    }

    // tail: fan + pitch + twist (control surface), counterphase to flap
    const fan = 0.25 + st.flare * 0.75 + THREE.MathUtils.clamp((load - 1) * 0.3, 0, 0.3);
    const tailPitch = -st.aoa * 0.7 - flap * Math.sin(st.flapPhase) * 0.08 + st.flare * 0.35;
    this.tailG.rotation.x = tailPitch;
    this.tailG.rotation.z = st.bank * 0.35;
    this.tailFeathers.forEach(({ pivot }, i) => {
      const c = (i - 5.5) / 5.5;
      pivot.rotation.y = c * fan * 0.55;
      pivot.rotation.z = c * st.bank * 0.12;
    });

    // head: looks toward travel, slight counter-roll; in pair, faces partner
    this.headG.rotation.z = -st.bank * 0.5;
    this.headG.rotation.x = st.pairLook ? -0.5 : 0.05;

    // legs: tucked in flight; extended down in the flare; in the pair they
    // sweep back toward the lock point at the center of the cartwheel
    const inPair = !!st.pairSpread;
    const legOut = Math.max(st.flare, inPair ? 1 : 0);
    for (const sideKey of [1, -1]) {
      const L = this.legs[sideKey];
      L.hip.rotation.x = inPair ? 2.05 : THREE.MathUtils.lerp(1.25, 0.35, legOut);
      L.hip.rotation.z = sideKey * legOut * 0.12;
    }

    // body bob counterphase to flap
    this.bodyMesh.position.y = flap * Math.sin(st.flapPhase + 0.6) * 0.012;
  }
}
