// The director: choreography as a continuous coupling process, not five
// clips. Two birds begin as independent soarers; their circles converge and
// phase-lock (Dance); they approach and lock talons (Trust); the locked pair
// becomes a two-body system cartwheeling about its shared center of mass
// while gravity pulls it down (Surrender); the constraint releases at the
// last moment and each bird flies a long pull-out arc back to altitude
// (Release). The cycle re-forms without a cut. Per-cycle parameters vary so
// no two falls are identical.

import { clamp, up3 } from './flight.js';

export const PHASES = ['encounter', 'dance', 'trust', 'surrender', 'release', 'climb'];

export class Director {
  constructor(birdA, birdB) {
    this.A = birdA; // male, lighter
    this.B = birdB; // female, ~25% heavier
    this.phase = 'encounter';
    this.phaseTime = 0;
    this.cycle = 0;
    this.center = up3(0, 430, 0);
    this.pair = null; // active during surrender
    this.blend = 0;   // lock blend-in 0..1
    this.releaseBlend = 0;
    this.stats = { falls: [] };
    this.newCycleParams();
    // independent soaring circles for the encounter
    this.circleA = { c: up3(-90, 430, -40), r: 55, w: 0.24, ph: 0 };
    this.circleB = { c: up3(95, 445, 50), r: 62, w: -0.21, ph: 2.1 };
    this.dance = { r: 58, w: 0.30, ph: 0, phaseOffset: Math.PI };
  }

  newCycleParams() {
    const r = Math.random;
    this.params = {
      fallOmega: 5.8 + r() * 2.4,          // rad/s ~0.92-1.31 rev/s
      fallDir: r() < 0.5 ? 1 : -1,
      releaseAlt: 70 + r() * 14,           // m above ground (pull-out arc needs ~50 m)
      danceRadiusEnd: 24 + r() * 5,
      trustAlt: 320 + r() * 40,
      precess: (r() - 0.5) * 0.10,         // axis precession rad/s
    };
  }

  pairCenter() {
    if (this.pair) return this.pair.com;
    return this.A.pos.clone().add(this.B.pos).multiplyScalar(0.5);
  }

  step(dt) {
    this.phaseTime += dt;
    switch (this.phase) {
      case 'encounter': this.encounter(dt); break;
      case 'dance': this.danceStep(dt); break;
      case 'trust': this.trust(dt); break;
      case 'surrender': this.surrender(dt); break;
      case 'release': this.release(dt); break;
      case 'climb': this.climb(dt); break;
    }
  }

  setPhase(p) { this.phase = p; this.phaseTime = 0; }

  encounter(dt) {
    // Two independent thermal circles whose centers drift together and whose
    // radii shrink; each bird chases a moving point on its own circle.
    const t = this.phaseTime;
    const k = clamp(t / 14, 0, 1);
    const ease = k * k * (3 - 2 * k);
    for (const [bird, c] of [[this.A, this.circleA], [this.B, this.circleB]]) {
      c.ph += c.w * dt;
      const cx = c.c.x * (1 - ease);
      const cz = c.c.z * (1 - ease);
      const cy = c.c.y * (1 - ease) + 425 * ease;
      const r = c.r * (1 - 0.25 * ease);
      bird.target.set(cx + Math.cos(c.ph) * r, cy + Math.sin(t * 0.4 + c.ph) * 3, cz + Math.sin(c.ph) * r);
      bird.targetSpeed = 15.5;
      bird.flapAllowed = true;
      bird.flare = 0;
      bird.thermal = 2.0;
    }
    if (t > 14) {
      this.dance.r = 58;
      this.dance.total = 17;
      this.dance.alt0 = (this.A.pos.y + this.B.pos.y) / 2;
      this.dance.thA = Math.atan2(this.A.pos.z, this.A.pos.x);
      this.dance.thB = Math.atan2(this.B.pos.z, this.B.pos.x);
      // start the offset where the birds actually are; it eases to meeting
      let off = this.dance.thB - this.dance.thA;
      while (off < 0) off += Math.PI * 2;
      while (off > Math.PI * 2) off -= Math.PI * 2;
      this.dance.offset = off;
      this.setPhase('dance');
    }
  }

  danceStep(dt) {
    // Shared circle with coupled phases: each bird's circle angle advances
    // at a rate its own speed can actually fly, and a spring pulls the
    // phase offset from opposite (pi) toward meeting. Radius and altitude
    // ease down as the offset closes: mirroring becomes meeting. The offset
    // persists across retries so a missed approach re-dances briefly.
    const t = this.phaseTime;
    const D = this.dance;
    const total = D.total || 17;
    const k = clamp(t / total, 0, 1);
    const ease = k * k * (3 - 2 * k);
    D.r = 58 + (this.params.danceRadiusEnd - 58) * ease;
    const alt = (D.alt0 || 425) + (this.params.trustAlt - (D.alt0 || 425)) * ease;
    D.offset = (D.offset === undefined ? Math.PI : D.offset);
    D.offset += (0.4 - D.offset) * Math.min(1, dt * 0.22);
    const offsetTarget = D.offset;
    const wA = 0.82 * Math.max(this.A.speed, 11) / D.r;
    const wB = 0.82 * Math.max(this.B.speed, 11) / D.r;
    D.thA += wA * dt;
    D.thB += wB * dt;
    let err = (D.thB - D.thA) - offsetTarget;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    D.thB -= err * dt * 0.6;
    const wob = Math.sin(t * 0.9) * 2.5;
    const leadA = wA * 0.4, leadB = wB * 0.4;
    this.A.target.set(Math.cos(D.thA + leadA) * D.r, alt + wob, Math.sin(D.thA + leadA) * D.r);
    this.B.target.set(Math.cos(D.thB + leadB) * D.r, alt - wob, Math.sin(D.thB + leadB) * D.r);
    this.A.targetSpeed = 16 - 2.5 * ease;
    this.B.targetSpeed = 16 - 2.5 * ease;
    this.A.flapAllowed = this.B.flapAllowed = true;
    this.A.thermal = this.B.thermal = 0.9;
    const sepNow = this.A.pos.clone().sub(this.B.pos).length();
    if (t > total || (t > total * 0.7 && sepNow < 5)) this.setPhase('trust');
  }

  trust(dt) {
    // Anchored rendezvous: both birds converge on a fixed meeting point
    // above the origin while a velocity-consensus term bleeds off their
    // relative speed, so they arrive together instead of orbiting or
    // drifting in formation. Lock needs proximity AND low relative speed.
    const A = this.A, B = this.B;
    const sep = A.pos.clone().sub(B.pos);
    const d = sep.length();
    const relSpeed = A.vel.clone().sub(B.vel).length();
    const pairAlt = (A.pos.y + B.pos.y) / 2;
    const anchor = up3(0, clamp(pairAlt + 30, 300, this.params.trustAlt + 20), 0);
    for (const [bird, other] of [[A, B], [B, A]]) {
      const toAnchor = anchor.clone().sub(bird.pos);
      const distA = Math.max(toAnchor.length(), 0.001);
      const anchorVel = toAnchor.divideScalar(distA)
        .multiplyScalar(clamp(distA * 0.38, 10.5, 19));
      // Final approach is a relative rendezvous: match the other's velocity
      // and close proportionally to distance, aiming slightly ahead of the
      // other bird so the pair meet instead of chasing each other's tails.
      const aim = other.pos.clone().add(other.vel.clone().multiplyScalar(0.35));
      const toOther = aim.sub(bird.pos);
      const distO = Math.max(toOther.length(), 0.001);
      const relVel = other.vel.clone()
        .add(toOther.divideScalar(distO).multiplyScalar(clamp((distO - 1.7) * 0.55, 0, 7)));
      const w = clamp(d / 55, 0, 1);
      const velDes = relVel.multiplyScalar(1 - w).add(anchorVel.multiplyScalar(w))
        .add(other.vel.clone().sub(bird.vel).multiplyScalar(0.22 * (1 - w)));
      // position spring in the final meters: pulls the last gap closed
      if (d < 20) velDes.add(other.pos.clone().sub(bird.pos).multiplyScalar(0.12));
      velDes.y += -0.4 * w;
      const sp = Math.max(velDes.length(), 0.001);
      const want = clamp(sp, 12, 21);
      bird.velTarget = velDes.multiplyScalar(want / sp);
      bird.mode = 'velocity';
    }
    const flare = clamp(1 - (d - 2.6) / 13, 0, 1);
    A.flare = B.flare = flare;
    A.flapAllowed = B.flapAllowed = d > 8;
    A.thermal = B.thermal = 0.7;
    if (d < 3.6 && relSpeed < 11 && pairAlt > 150) this.engageLock();
    else if (pairAlt < 110) {
      // too low to court: recover altitude first
      A.mode = B.mode = 'point';
      this.circleA = { c: up3(-70, 430, -30), r: 55, w: 0.24, ph: Math.atan2(A.pos.z, A.pos.x) };
      this.circleB = { c: up3(75, 448, 40), r: 62, w: -0.21, ph: Math.atan2(B.pos.z, B.pos.x) };
      this.setPhase('climb');
    }
    else if (this.phaseTime > 26) {
      A.mode = B.mode = 'point';
      this.dance.total = 9;
      this.dance.alt0 = (A.pos.y + B.pos.y) / 2;
      this.dance.thA = Math.atan2(A.pos.z, A.pos.x);
      this.dance.thB = Math.atan2(B.pos.z, B.pos.x);
      this.setPhase('dance');
    }
  }

  engageLock() {
    const A = this.A, B = this.B;
    const mA = A.mass, mB = B.mass, M = mA + mB;
    const com = A.pos.clone().multiplyScalar(mA).add(B.pos.clone().multiplyScalar(mB)).divideScalar(M);
    const comVel = A.vel.clone().multiplyScalar(mA).add(B.vel.clone().multiplyScalar(mB)).divideScalar(M);
    // separation axis from B to A; body-to-body distance at lock ~1.55 m so
    // extended legs meet at the lock point
    let dir = A.pos.clone().sub(B.pos);
    const sepLen = clamp(dir.length(), 1.05, 1.25);
    if (dir.length() < 1e-4) dir = up3(1, 0, 0);
    dir.normalize();
    // rotation axis: perpendicular to dir and to relative velocity, horizontalized
    const relVel = A.vel.clone().sub(B.vel);
    let axis = dir.clone().cross(relVel);
    if (axis.length() < 0.5) axis = up3(0, 0, 1);
    axis.normalize();
    if (axis.y > 0.6 || axis.y < -0.6) { axis.y *= 0.4; axis.normalize(); }
    // angular speed from tangential relative velocity
    const tangential = relVel.clone().sub(dir.clone().multiplyScalar(relVel.dot(dir)));
    let omega = tangential.length() / sepLen;
    omega = clamp(omega, 3.5, 9);
    // blend toward the choreographed fall rate (entry geometry varies)
    omega = omega * 0.4 + this.params.fallOmega * 0.6;
    omega *= this.params.fallDir;
    // distances from COM: heavier bird closer to center
    const rA = sepLen * mB / M;
    const rB = sepLen * mA / M;
    this.pair = {
      com, comVel, axis, dir, theta: 0, omega,
      rA: Math.max(rA, 0.75), rB: Math.max(rB, 0.6),
      startAlt: com.y, minAlt: com.y, peakSpeed: 0, revs: 0,
      lockPoint: com.clone(),
    };
    this.blend = 0;
    this.setPhase('surrender');
  }

  surrender(dt) {
    const P = this.pair;
    this.blend = Math.min(1, this.blend + dt / 0.35);
    // COM dynamics: gravity vs pair drag (spread wings). Terminal ~40 m/s.
    const M = this.A.mass + this.B.mass;
    const vt = 40;
    const k = M * 9.81 / (vt * vt);
    const v = P.comVel;
    const dragF = v.clone().multiplyScalar(-k * v.length());
    const acc = dragF.divideScalar(M).add(up3(0, -9.81, 0));
    P.comVel.add(acc.multiplyScalar(dt));
    P.com.add(P.comVel.clone().multiplyScalar(dt));
    P.minAlt = Math.min(P.minAlt, P.com.y);
    P.peakSpeed = Math.max(P.peakSpeed, P.comVel.length());
    // rotation: paddle torque sustains omega against slight damping
    const omegaTarget = this.params.fallOmega * this.params.fallDir;
    P.omega += (omegaTarget - P.omega) * dt * 0.8;
    P.theta += P.omega * dt;
    P.revs = Math.abs(P.theta) / (Math.PI * 2);
    // axis precesses slowly; dir rotates in the plane perpendicular to axis
    const precessAxis = up3(0, 1, 0);
    P.axis = rotateAround(P.axis, precessAxis, this.params.precess * dt);
    P.dir = rotateAround(P.dir, P.axis, P.omega * dt);
    // place birds
    this.placePairBird(this.A, P.dir, P.rA, 1);
    this.placePairBird(this.B, P.dir.clone().multiplyScalar(-1), P.rB, -1);
    // Release at a favorable rotation phase: when the pair is near-vertical
    // (one bird above the other), both inherit mostly horizontal tangential
    // velocity and pull out symmetrically — as real pairs do. Safety floor
    // guarantees release even if the phase window is missed.
    const atAlt = P.com.y <= this.params.releaseAlt + Math.max(P.rA, P.rB);
    if ((atAlt && Math.abs(P.dir.y) > 0.65) || P.com.y <= 32) this.releaseLock();
  }

  placePairBird(bird, dirOut, r, sign) {
    const P = this.pair;
    const target = P.com.clone().add(dirOut.clone().multiplyScalar(r));
    // tangential velocity from rotation
    const tang = P.axis.clone().cross(dirOut).multiplyScalar(P.omega * r * sign * sign);
    const vel = P.comVel.clone().add(P.axis.clone().cross(dirOut).multiplyScalar(P.omega * r));
    if (this.blend < 1) {
      bird.pos.lerpVec(target, this.blend);
      bird.vel.lerpVec(vel, this.blend);
    } else {
      bird.pos.copy(target);
      bird.vel.copy(vel);
    }
    bird.speed = bird.vel.length();
    bird.load = 1 + Math.abs(P.omega) * 0.12;
    // store pair frame for rendering orientation
    bird.pairFrame = {
      out: dirOut.clone(),
      tang: P.axis.clone().cross(dirOut).normalize().multiplyScalar(Math.sign(P.omega) || 1),
      axis: P.axis.clone(),
    };
  }

  releaseLock() {
    const P = this.pair;
    this.stats.falls.push({
      cycle: this.cycle,
      startAlt: P.startAlt, releaseAlt: P.com.y,
      peakSpeed: P.peakSpeed, revs: P.revs,
      omega: Math.abs(P.omega),
    });
    // birds keep their pair velocities (COM + tangential); controller resumes
    for (const bird of [this.A, this.B]) {
      bird.flare = 0;
      bird.flapAllowed = false;
      bird.pairFrame = null;
      bird.mode = 'velocity';
      // release heading: horizontal direction of travel at release, swung
      // outward so the pair separates as they pull out
      const v = bird.vel;
      let h = Math.atan2(v.x, v.z);
      if (Math.hypot(v.x, v.z) < 2) h = Math.atan2(P.axis.x, P.axis.z);
      bird.releaseHeading0 = h;
      bird.releaseSwing = (bird === this.A ? -0.35 : 0.35);
      bird.releaseVel0 = v.clone();
      bird.bank = 0;
    }
    this.pair = null;
    this.cycle++;
    this.newCycleParams();
    this.setPhase('release');
  }

  release(dt) {
    // The pull-out: desired velocity rotates from the fall direction to a
    // diverging horizontal heading. The first second is a pure wings-level
    // pull (heading held), then the headings swing apart so the pair
    // separates as they climb out. The arc bottoms below the release point.
    const t = this.phaseTime;
    const k = clamp(t / 1.0, 0, 1);
    const ease = k * k * (3 - 2 * k);
    const swing = clamp((t - 1.0) / 2.5, 0, 1);
    for (const bird of [this.A, this.B]) {
      const h = bird.releaseHeading0 + bird.releaseSwing * swing;
      const horiz = up3(Math.sin(h), 0, Math.cos(h));
      const dir0 = bird.releaseVel0.clone().normalize();
      const dir = dir0.multiplyScalar(1 - ease).add(horiz.multiplyScalar(ease)).normalize();
      const spd = 34 - 16 * ease;
      bird.velTarget = dir.multiplyScalar(spd);
      bird.velTarget.y += ease * 2.0;
      bird.flapAllowed = t > 2.0;
      bird.thermal = 0.5 * ease;
    }
    if (t > 8) {
      this.circleA = { c: up3(-70, 430, -30), r: 55, w: 0.24, ph: Math.atan2(this.A.pos.z, this.A.pos.x) };
      this.circleB = { c: up3(75, 448, 40), r: 62, w: -0.21, ph: Math.atan2(this.B.pos.z, this.B.pos.x) };
      this.A.mode = this.B.mode = 'point';
      this.setPhase('climb');
    }
  }

  climb(dt) {
    // Re-form: wide soaring circles, altitude regained, back to encounter.
    const t = this.phaseTime;
    for (const [bird, c] of [[this.A, this.circleA], [this.B, this.circleB]]) {
      c.ph += c.w * dt;
      bird.target.set(c.c.x + Math.cos(c.ph) * c.r, c.c.y, c.c.z + Math.sin(c.ph) * c.r);
      bird.targetSpeed = 16;
      bird.flapAllowed = true;
      bird.thermal = 2.4;
    }
    if (t > 12 && this.A.pos.y > 350 && this.B.pos.y > 350) this.setPhase('encounter');
    else if (t > 110) this.setPhase('encounter');
  }
}

export function rotateAround(v, axis, angle) {
  const a = axis.clone().normalize();
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return v.clone().multiplyScalar(cos)
    .add(a.clone().cross(v).multiplyScalar(sin))
    .add(a.clone().multiplyScalar(a.dot(v) * (1 - cos)));
}
