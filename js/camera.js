// Camera as a third presence with its own gentle physics: it follows the
// pair's center with lag, orbits slowly, and breathes with distance by
// phase — nearer at the lock, pulled back during the fall so the surrender
// reads against vast sky. During the fall its vertical follow lags, letting
// the pair drop through the frame before it catches up. No cuts, no shake.

import * as THREE from 'three';

const PHASE_FRAMING = {
  encounter: { radius: 62, height: 1, orbit: 0.030, vLag: 0.9 },
  dance:     { radius: 23, height: -4, orbit: 0.045, vLag: 0.9 },
  trust:     { radius: 9,  height: -3, orbit: 0.020, vLag: 0.95 },
  surrender: { radius: 13, height: -4, orbit: 0.055, vLag: 0.85 },
  release:   { radius: 30, height: 6, orbit: 0.040, vLag: 0.85 },
  climb:     { radius: 46, height: 2, orbit: 0.032, vLag: 0.9 },
};

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.angle = 0.6;
    this.orbitDir = 1;
    this.radius = 58;
    this.target = new THREE.Vector3(0, 430, 0);
    this.lookTarget = new THREE.Vector3(0, 430, 0);
    this.pos = new THREE.Vector3(50, 436, 30);
    this.heightOff = 6;
    this.cycle = -1;
  }

  update(dt, pairCenter, phase, cycle, separation = 0, pairAxis = null, sepAxis = null) {
    if (cycle !== this.cycle) {
      this.cycle = cycle;
      this.orbitDir = Math.random() < 0.5 ? 1 : -1;
    }
    const f = PHASE_FRAMING[phase] || PHASE_FRAMING.encounter;
    this.angle += f.orbit * this.orbitDir * dt;
    if (phase === 'surrender' && pairAxis) {
      // the wheel reads face-on from along its axis (wings are paddles in
      // the rotation plane); sit a half-radian off-axis for a three-quarter
      // view that keeps the cartwheel legible without going flat
      const side = Math.atan2(pairAxis.z, pairAxis.x) + 0.5;
      let d = side - this.angle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.angle += d * Math.min(1, dt * 1.2);
    }
    if (phase === 'release' && sepAxis && sepAxis.lengthSq() > 1) {
      // sit perpendicular to the parting axis so the two birds separate
      // across the frame, left and right, instead of one leaving it
      const side = Math.atan2(sepAxis.z, sepAxis.x) + Math.PI / 2;
      let d = side - this.angle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.angle += d * Math.min(1, dt * 0.9);
    }
    // frame both birds: pull back when they are far apart; during release
    // hold closer so the parting reads before they leave the frame.
    // Anticipate separation growth: at release the pair parts at ~50 m/s,
    // faster than any smooth radius ease can follow without feedforward.
    const sepRate = this.prevSep !== undefined ? (separation - this.prevSep) / Math.max(dt, 1e-4) : 0;
    this.prevSep = separation;
    const sepAhead = separation + Math.max(0, sepRate) * 0.45;
    const sepFactor = phase === 'release' ? 0.95 : (phase === 'dance' ? 0.7 : 0.85);
    const sepCap = phase === 'release' ? 170 : (phase === 'climb' ? 95 : 175);
    // portrait screens see a narrow horizontal slice: pull back so both
    // birds still fit across the frame
    const fit = Math.min(2.6, Math.max(1, 1.2 / this.camera.aspect));
    const wantRadius = Math.max(f.radius, Math.min(sepAhead * sepFactor * fit + (phase === 'release' ? 10 : 5), sepCap * fit));
    const radiusRate = phase === 'release' ? 4.0 : 0.7;
    this.radius += (wantRadius - this.radius) * Math.min(1, dt * radiusRate);
    this.heightOff += (f.height - this.heightOff) * Math.min(1, dt * 0.7);

    const pc = new THREE.Vector3(pairCenter.x, pairCenter.y, pairCenter.z);
    // velocity feedforward: the target rides the pair's motion, so the
    // camera does not lag 20 m above a falling pair
    if (this.prevPc) {
      const vel = pc.clone().sub(this.prevPc).divideScalar(Math.max(dt, 1e-4));
      const step = vel.multiplyScalar(dt);
      this.target.add(step);
      this.lookTarget.add(step);
    }
    this.prevPc = pc.clone();
    this.target.x += (pc.x - this.target.x) * Math.min(1, dt * 2.2);
    this.target.z += (pc.z - this.target.z) * Math.min(1, dt * 2.2);
    this.target.y += (pc.y - this.target.y) * Math.min(1, dt * 2.2 * f.vLag);

    const desired = new THREE.Vector3(
      this.target.x + Math.cos(this.angle) * this.radius,
      this.target.y + this.heightOff,
      this.target.z + Math.sin(this.angle) * this.radius
    );
    const posRate = phase === 'surrender' ? 3.2 : (phase === 'release' ? 2.6 : 1.8);
    this.pos.lerp(desired, Math.min(1, dt * posRate));
    this.camera.position.copy(this.pos);

    // a gentle widening of the lens for the parting, so both birds stay
    // in frame while they separate vertically through the pull-out
    const wantFov = phase === 'release' ? 58 : 50;
    if (Math.abs(this.camera.fov - wantFov) > 0.01) {
      this.camera.fov += (wantFov - this.camera.fov) * Math.min(1, dt * 1.5);
      this.camera.updateProjectionMatrix();
    }

    this.lookTarget.lerp(pc, Math.min(1, dt * 3.0));
    this.camera.lookAt(this.lookTarget);
  }
}
