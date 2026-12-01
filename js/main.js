// The Art of Letting Go — main loop. Two eagles, one coupling process:
// encounter, dance, trust, surrender, release, climb, and again. Physics
// runs at a fixed 120 Hz; rendering interpolates by simply stepping the
// sim in substeps each frame.

import * as THREE from 'three';
import { Bird, up3 } from './flight.js';
import { Director } from './director.js';
import { Eagle } from './eagle.js';
import { Sky, MOODS } from './sky.js';
import { CameraRig } from './camera.js';

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 30000);
camera.position.set(50, 436, 30);

const sky = new Sky(scene);
const rig = new CameraRig(camera);

// Male (lighter) and female (~25% heavier, longer wing) — the cartwheel's
// center sits closer to her, so the pair is never a mirror image. Both start
// on their encounter circles with tangent velocity, already soaring.
const birdA = new Bird({ mass: 4.4, span: 2.0, area: 0.60, pos: up3(-35, 430, -40), vel: up3(0, 0, 13.2) });
const birdB = new Bird({ mass: 5.6, span: 2.24, area: 0.70, pos: up3(63.7, 445, 103.5), vel: up3(11.2, 0, 6.6) });
const eagleA = new Eagle({ span: 2.0 });
const eagleB = new Eagle({ span: 2.24 });
scene.add(eagleA.group, eagleB.group);

const director = new Director(birdA, birdB);

const v3 = (v) => new THREE.Vector3(v.x, v.y, v.z);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

function freeQuat(bird) {
  const f = bird.frame();
  _m.makeBasis(v3(f.right), v3(f.up), v3(f.forward).multiplyScalar(-1));
  return new THREE.Quaternion().setFromRotationMatrix(_m);
}

function pairQuat(bird) {
  const pf = bird.pairFrame;
  const zAxis = v3(pf.out).multiplyScalar(-1);
  const yAxis = v3(pf.axis);
  const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
  const y2 = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  _m.makeBasis(xAxis, y2, zAxis);
  return new THREE.Quaternion().setFromRotationMatrix(_m);
}

let releaseQuats = null;
let lastPhase = 'encounter';

function placeEagle(eagle, bird, dt) {
  eagle.group.position.copy(v3(bird.pos));
  let q;
  if (bird.pairFrame) {
    q = pairQuat(bird);
    if (director.blend < 1) q = freeQuat(bird).slerp(q, director.blend);
  } else if (releaseQuats && director.phase === 'release' && director.phaseTime < 0.6) {
    const k = director.phaseTime / 0.6;
    q = releaseQuats.get(bird).clone().slerp(freeQuat(bird), k * k * (3 - 2 * k));
  } else {
    q = freeQuat(bird);
  }
  eagle.group.quaternion.copy(q);

  const inPair = !!bird.pairFrame;
  const theta = director.pair ? director.pair.theta : 0;
  const paddle = inPair
    ? Math.sin(theta + (bird === birdA ? 0 : Math.PI)) * 0.30 * Math.sign(director.pair.omega)
    : 0;
  eagle.update({
    flapPhase: bird.flapPhase,
    flapPower: inPair ? 0 : bird.flapPower,
    load: bird.load,
    speed: bird.speed,
    bank: inPair ? 0 : bird.bank,
    aoa: inPair ? 0.10 : bird.aoa,
    flare: bird.flare,
    seed: bird.noiseSeed,
    paddle,
    pairSpread: inPair ? 1 : 0,
    pairLook: inPair,
  }, dt);
}

// mood lerp
const moodCur = {};
for (const k of ['zenith', 'mid', 'horizon', 'sun', 'hemiSky']) moodCur[k] = new THREE.Color(MOODS.encounter[k]);
moodCur.haze = MOODS.encounter.haze;
const moodTmp = new THREE.Color();
function updateMood(dt) {
  const target = MOODS[director.phase] || MOODS.encounter;
  const k = Math.min(1, dt * 0.5);
  for (const key of ['zenith', 'mid', 'horizon', 'sun', 'hemiSky']) {
    moodTmp.set(target[key]);
    moodCur[key].lerp(moodTmp, k);
  }
  moodCur.haze += (target.haze - moodCur.haze) * k;
  sky.uniforms.uZenith.value.copy(moodCur.zenith);
  sky.uniforms.uMid.value.copy(moodCur.mid);
  sky.uniforms.uHorizon.value.copy(moodCur.horizon);
  sky.uniforms.uSunColor.value.copy(moodCur.sun);
  sky.sun.color.copy(moodCur.sun);
  sky.hemi.color.copy(moodCur.hemiSky);
  sky.uniforms.uHaze.value = moodCur.haze;
  scene.fog.color.copy(moodCur.horizon);
}

const STEP = 1 / 120;
window.__scene = scene; // debug/inspection hook
window.__sky = sky;
function simStep(dt) {
  director.step(dt);
  if (director.phase !== 'surrender') {
    birdA.step(dt);
    birdB.step(dt);
  }
  if (lastPhase === 'surrender' && director.phase === 'release') {
    releaseQuats = new Map([[birdA, eagleA.group.quaternion.clone()], [birdB, eagleB.group.quaternion.clone()]]);
  }
  lastPhase = director.phase;
}

let last = performance.now();
let acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (window.__sim && window.__sim.frozen) { renderer.render(scene, camera); return; }
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  acc += dt;
  while (acc >= STEP) { simStep(STEP); acc -= STEP; }
  placeEagle(eagleA, birdA, dt);
  placeEagle(eagleB, birdB, dt);
  const sep = birdA.pos.clone().sub(birdB.pos).length();
  rig.update(dt, director.pairCenter(), director.phase, director.cycle, sep, director.pair ? director.pair.axis : null, birdB.pos.clone().sub(birdA.pos));
  updateMood(dt);
  sky.update(dt, camera.position);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Verification hook: deterministic stepping + state dump for headless checks.
window.__sim = {
  director, birdA, birdB,
  step(seconds) {
    const n = Math.round(seconds / STEP);
    for (let i = 0; i < n; i++) simStep(STEP);
    // advance camera/mood/sky in frame-sized increments so stepped
    // screenshots match real-time framing
    const frames = Math.max(1, Math.round(seconds * 60));
    for (let i = 0; i < frames; i++) {
      const sep = birdA.pos.clone().sub(birdB.pos).length();
      rig.update(1 / 60, director.pairCenter(), director.phase, director.cycle, sep, director.pair ? director.pair.axis : null, birdB.pos.clone().sub(birdA.pos));
      updateMood(1 / 60);
      sky.update(1 / 60, camera.position);
    }
    placeEagle(eagleA, birdA, STEP);
    placeEagle(eagleB, birdB, STEP);
    renderer.render(scene, camera);
  },
  state() {
    return {
      phase: director.phase,
      phaseTime: director.phaseTime,
      cycle: director.cycle,
      A: { pos: [birdA.pos.x, birdA.pos.y, birdA.pos.z], speed: birdA.speed },
      B: { pos: [birdB.pos.x, birdB.pos.y, birdB.pos.z], speed: birdB.speed },
      sep: birdA.pos.clone().sub(birdB.pos).length(),
      pair: director.pair ? {
        alt: director.pair.com.y, omega: director.pair.omega,
        revs: director.pair.revs, peakSpeed: director.pair.peakSpeed,
      } : null,
      falls: director.stats.falls,
      cam: [camera.position.x, camera.position.y, camera.position.z],
      look: [rig.lookTarget.x, rig.lookTarget.y, rig.lookTarget.z],
      radius: rig.radius,
    };
  },
};
