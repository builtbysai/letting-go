// Flight model for one eagle: point-mass aerodynamics with honest energy
// bookkeeping. Lift comes from airspeed and wing posture; climbs are paid
// for in speed; flapping adds thrust on the downstroke only. Steering is by
// bank (tilted lift turns the bird) and pitch (angle of attack trades speed
// for climb). Stall is real: too slow or too steep and lift collapses.

const G = 9.81;
const RHO = 1.0; // air density near soaring altitude, kg/m^3

export class Bird {
  constructor(opts) {
    this.mass = opts.mass;           // kg
    this.span = opts.span;           // m
    this.area = opts.area;           // wing area m^2
    this.pos = opts.pos.clone();
    this.vel = opts.vel.clone();
    this.bank = 0;                   // rad, + = bank right
    this.aoa = 0.06;                 // angle of attack rad
    this.flapPhase = Math.random() * Math.PI * 2;
    this.flapPower = 0;              // 0..1
    this.flapRate = 2.0;             // Hz at eagle scale (scaling estimate)
    this.stalled = false;
    this.load = 1;                   // g-load for wing flex
    this.speed = this.vel.length();
    // controller state
    this.target = opts.pos.clone();
    this.targetSpeed = 15;
    this.flapAllowed = true;
    this.flare = 0;                  // 0..1 landing-style flare (talon approach)
    this.noiseSeed = Math.random() * 1000;
    this.time = 0;
  }

  // Lift coefficient curve with stall break.
  cl(aoa) {
    const clMax = 1.55;
    const stallAoa = 0.24;
    let c = 0.25 + 4.6 * aoa;
    if (aoa > stallAoa) {
      const over = aoa - stallAoa;
      c = clMax - over * 3.2;
    }
    return Math.max(-0.4, Math.min(clMax, c));
  }

  step(dt) {
    this.time += dt;
    // Aerodynamics act on air-relative velocity: rising air (thermals) is
    // how a soaring eagle climbs without flapping.
    const thermal = this.thermal || 0;
    const v = this.vel.clone();
    v.y -= thermal;
    const speed = Math.max(v.length(), 0.001);
    this.speed = this.vel.length();
    const fwd = v.clone().divideScalar(speed);

    // --- steering ---
    // Two modes: 'point' (chase a target point) and 'velocity' (track a
    // desired velocity vector, used for the rendezvous so the birds arrive
    // together instead of orbiting a point).
    let desiredDir, climbWanted;
    if (this.mode === 'velocity' && this.velTarget) {
      const vt = this.velTarget;
      const vtLen = Math.max(vt.length(), 0.001);
      desiredDir = vt.clone().divideScalar(vtLen);
      this.targetSpeed = vtLen;
      climbWanted = clamp(vt.y, -8, 6);
    } else {
      const toTarget = this.target.clone().sub(this.pos);
      desiredDir = toTarget.normalize();
      climbWanted = clamp((this.target.y - this.pos.y) * 0.25, -6, 4);
    }
    // heading from horizontal velocity; near-vertical flight keeps the last
    // valid heading so steering never degenerates
    const hSpeed = Math.hypot(fwd.x, fwd.z);
    if (hSpeed > 0.25) this.lastHeading = Math.atan2(fwd.x, fwd.z);
    const curHeading = this.lastHeading || 0;
    const desHeading = Math.atan2(desiredDir.x, desiredDir.z);
    let hErr = desHeading - curHeading;
    while (hErr > Math.PI) hErr -= Math.PI * 2;
    while (hErr < -Math.PI) hErr += Math.PI * 2;
    const bankTarget = clamp(hErr * 1.4, -0.95, 0.95);
    this.bank += (bankTarget - this.bank) * Math.min(1, dt * 2.2);

    // --- pitch / energy management ---
    // AoA primarily regulates speed (energy); altitude bias is secondary and
    // only applied with speed margin. Stall guard overrides everything:
    // a slow bird must dive, never mush.
    const loadFactor = 1 / Math.max(Math.cos(this.bank), 0.5);
    const clTrim = (this.mass * G * loadFactor) / (0.5 * RHO * Math.max(speed, 9) ** 2 * this.area);
    let aoaTarget = (clTrim - 0.25) / 4.6;
    // asymmetric speed regulation: slow pushes the nose down firmly, fast
    // pitches up gently — symmetric gains porpoise into repeated stalls
    const spdErr = speed - this.targetSpeed;
    aoaTarget += spdErr > 0 ? Math.min(spdErr * 0.004, 0.035) : Math.max(spdErr * 0.011, -0.07);
    if (speed > 11.5) aoaTarget += clamp(climbWanted * 0.004, -0.02, 0.03);
    // velocity mode: servo the flight-path angle toward the desired
    // velocity. This is what makes the pull-out pull: a bird falling at
    // -80 degrees with a horizontal target commands full lift (load-capped)
    // until its path rotates level. Gated to speed: at low speed the stall
    // guard governs, not the servo.
    if (this.mode === 'velocity' && this.velTarget && speed > 16) {
      const gv = this.vel;
      const gamma = Math.atan2(gv.y, Math.hypot(gv.x, gv.z));
      const gammaDes = Math.atan2(this.velTarget.y, Math.hypot(this.velTarget.x, this.velTarget.z));
      aoaTarget += clamp((gammaDes - gamma) * 0.22, -0.04, 0.22);
    }
    if (this.flare > 0) aoaTarget += this.flare * 0.14;
    // below best-climb speed, extra AoA buys drag, not climb
    if (speed < 15 && this.flare < 0.3) aoaTarget = Math.min(aoaTarget, 0.16);
    if (speed < 10.5) aoaTarget = Math.min(aoaTarget, 0.08);
    if (this.stalled) aoaTarget = 0.02;
    // structural load cap: never demand more than ~5.2 g of lift
    const clCap = (5.2 * this.mass * G) / Math.max(q0(speed, this.area), 1);
    aoaTarget = Math.min(aoaTarget, (clCap - 0.25) / 4.6);
    aoaTarget = clamp(aoaTarget, -0.05, 0.22);
    const aoaRate = (this.mode === 'velocity' && speed > 16) ? 4.5 : 3.0;
    this.aoa += (aoaTarget - this.aoa) * Math.min(1, dt * aoaRate);

    // --- flap decision ---
    const wantsFlap = this.flapAllowed && (speed < this.targetSpeed - 1.2 || climbWanted > 1.5);
    this.flapPower += ((wantsFlap ? 1 : 0) - this.flapPower) * Math.min(1, dt * 1.6);
    if (this.flapPower > 0.02) {
      // slight rate wobble so flapping never reads as a metronome
      const wobble = 1 + 0.06 * Math.sin(this.time * 0.7 + this.noiseSeed);
      this.flapPhase += dt * this.flapRate * wobble * Math.PI * 2;
    }

    // --- forces ---
    const CL = this.cl(this.aoa);
    const q = 0.5 * RHO * speed * speed;
    let lift = q * this.area * CL;
    this.stalled = this.aoa > 0.24 || (speed < 8.6 && CL < 1.2);
    if (this.stalled) lift *= 0.55;

    // lift direction: perpendicular to velocity, built from the heading's
    // right vector so near-vertical flight still gets a sane lift plane
    const h = this.lastHeading || 0;
    const rightH = up3(-Math.cos(h), 0, Math.sin(h));
    let liftDir = rightH.cross(fwd);
    if (liftDir.lengthSq() < 1e-6) liftDir = up3(0, 1, 0);
    liftDir.normalize();
    const side = liftDir.clone().cross(fwd).normalize();
    const liftTilted = liftDir.clone().multiplyScalar(Math.cos(this.bank))
      .add(side.multiplyScalar(Math.sin(this.bank)));

    const cd = 0.028 + 0.045 * CL * CL + (this.stalled ? 0.25 : 0) + this.flare * 0.35;
    const drag = q * this.area * cd;

    // thrust on downstroke only (first 55% of cycle)
    const cycle = (this.flapPhase % (Math.PI * 2)) / (Math.PI * 2);
    const downstroke = cycle < 0.55 ? Math.sin(cycle / 0.55 * Math.PI) : 0;
    const thrust = this.flapPower * downstroke * this.mass * G * 0.7;

    const force = liftTilted.multiplyScalar(lift)
      .add(fwd.clone().multiplyScalar(thrust - drag))
      .add(up3(0, -this.mass * G, 0));

    this.load = lift / (this.mass * G);
    this.vel.add(force.multiplyScalar(dt / this.mass));
    // safety: cap speed, recover from any numerical blow-up
    const sp = this.vel.length();
    if (!isFinite(sp) || !isFinite(this.pos.x)) {
      this.pos.set(0, 400, 0);
      this.vel.set(15, 0, 0);
    } else if (sp > 75) {
      this.vel.multiplyScalar(75 / sp);
    }
    this.pos.add(this.vel.clone().multiplyScalar(dt));
    if (this.pos.y < 2) this.pos.y = 2; // ground safety; director avoids this
    return this.pos.length();
  }

  // Orientation for rendering: forward along velocity (plus AoA pitch),
  // rolled by bank. Returns {forward, up, right}.
  frame() {
    const speed = Math.max(this.vel.length(), 0.001);
    const fwd = this.vel.clone().divideScalar(speed);
    const h = this.lastHeading || 0;
    const right = up3(-Math.cos(h), 0, Math.sin(h));
    let up = right.clone().cross(fwd);
    if (up.lengthSq() < 1e-6) up = up3(0, 1, 0);
    up.normalize();
    const rightB0 = fwd.clone().cross(up).normalize();
    // apply bank around forward axis
    const upB = up.clone().multiplyScalar(Math.cos(this.bank))
      .add(rightB0.clone().multiplyScalar(-Math.sin(this.bank)));
    const rightB = fwd.clone().cross(upB).normalize();
    // pitch the body by AoA relative to flight path
    const fwdB = fwd.clone().multiplyScalar(Math.cos(this.aoa))
      .add(upB.clone().multiplyScalar(Math.sin(this.aoa))).normalize();
    const upC = rightB.clone().cross(fwdB).normalize();
    return { forward: fwdB, up: upC, right: rightB };
  }
}

export function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
function q0(speed, area) { return 0.5 * RHO * speed * speed * area; }
export function up3(x, y, z) {
  // tiny vector helper avoiding a three import cycle in math code
  return {
    x, y, z,
    clone() { return up3(this.x, this.y, this.z); },
    add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; },
    sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; },
    multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; },
    divideScalar(s) { return this.multiplyScalar(1 / s); },
    dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; },
    cross(v) {
      return up3(this.y * v.z - this.z * v.y, this.z * v.x - this.x * v.z, this.x * v.y - this.y * v.x);
    },
    length() { return Math.hypot(this.x, this.y, this.z); },
    lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; },
    normalize() { const l = this.length() || 1; return this.divideScalar(l); },
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; },
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; },
    lerpVec(v, t) {
      this.x += (v.x - this.x) * t;
      this.y += (v.y - this.y) * t;
      this.z += (v.z - this.z) * t;
      return this;
    },
  };
}
