// Sky, light, and altitude made visible. The dome is a physical gradient
// (zenith deepening, horizon haze, restrained sun glow). Clouds sit in three
// depth layers; a hazed ground plane waits far below and gains contrast as
// the pair falls toward it — atmospheric perspective as storytelling, so the
// viewer reads altitude from the image itself.

import * as THREE from 'three';

function cloudTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  // shadowed base first, then lit tops: cumulus shading in one sprite
  for (let i = 0; i < 16; i++) {
    const x = 128 + (Math.random() - 0.5) * 140;
    const y = 165 + (Math.random() - 0.5) * 36;
    const r = 30 + Math.random() * 55;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(196,200,214,0.34)');
    g.addColorStop(1, 'rgba(196,200,214,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < 30; i++) {
    const x = 128 + (Math.random() - 0.5) * 130;
    const y = 128 + (Math.random() - 0.5) * 62;
    const r = 20 + Math.random() * 50;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.5)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.2)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function groundTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7c8064';
  ctx.fillRect(0, 0, 512, 512);
  // soft, low-contrast tonal masses: hazed farmland seen from altitude.
  // Every mark is drawn with wrap offsets so the texture tiles seamlessly.
  const tones = ['#868a6a', '#71765c', '#8d8a68', '#7e8a63', '#83856a', '#75806a', '#92916f', '#6d7a5e'];
  const wrapped = (fn) => {
    for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) {
      ctx.save(); ctx.translate(dx, dy); fn(); ctx.restore();
    }
  };
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const rx = 30 + Math.random() * 110, ry = rx * (0.45 + Math.random() * 0.4);
    const tone = tones[(Math.random() * tones.length) | 0];
    wrapped(() => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, tone);
      g.addColorStop(1, tone + '00');
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
  }
  ctx.globalAlpha = 1;
  // a finer octave: field-scale variation so the ground has grain at
  // pull-out altitude, not just continent-scale blotches
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const rx = 6 + Math.random() * 26, ry = rx * (0.5 + Math.random() * 0.4);
    const tone = tones[(Math.random() * tones.length) | 0];
    wrapped(() => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, tone);
      g.addColorStop(1, tone + '00');
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
  }
  ctx.globalAlpha = 1;
  // a river, muted, entering and leaving at the same height so it tiles
  wrapped(() => {
    ctx.strokeStyle = 'rgba(126,151,163,0.7)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 380);
    ctx.bezierCurveTo(150, 330, 340, 430, 512, 380);
    ctx.stroke();
  });
  // fine grain so the surface is not flat vector shapes
  const img = ctx.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 14;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(48, 48);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Sky {
  constructor(scene) {
    this.sunDir = new THREE.Vector3(-0.55, 0.28, 0.45).normalize();
    this.uniforms = {
      uZenith: { value: new THREE.Color(0x1d3a63) },
      uMid: { value: new THREE.Color(0x4a6d9c) },
      uHorizon: { value: new THREE.Color(0xc8bfa8) },
      uSunDir: { value: this.sunDir },
      uSunColor: { value: new THREE.Color(0xffd9a0) },
      uHaze: { value: 0.55 },
      uGroundTone: { value: new THREE.Color(0x7a8068) },
      uGroundMix: { value: 0 },
    };
    const domeMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      // No tone mapping on the dome: three.js applies fog AFTER tone
      // mapping + colorspace in standard materials, converting the fog
      // color straight to sRGB. A tone-mapped dome horizon therefore sits
      // a few levels brighter than the fogged ground and draws a seam at
      // the horizon. Unmapped, dome horizon == fog color exactly.
      toneMapped: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uZenith; uniform vec3 uMid; uniform vec3 uHorizon;
        uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uHaze;
        uniform vec3 uGroundTone; uniform float uGroundMix;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, -1.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
          col = mix(col, uZenith, smoothstep(0.30, 0.90, h));
          // below the horizon the dome becomes land haze: exactly the fog
          // color near h=0 (the ground plane's far edge sits there, fully
          // fogged — matching it exactly erases the seam), gaining the
          // ground's own tone deeper down as the camera descends
          vec3 below = mix(uHorizon, uGroundTone, uGroundMix * (1.0 - smoothstep(-0.30, -0.03, h)));
          col = mix(col, below, 1.0 - smoothstep(-0.28, 0.02, h));
          // a soft band of pure haze straddling the horizon: the dome holds
          // the fog color from h=0.015 down and only fades into the gradient
          // above, so the junction with the fogged ground has no kink
          col = mix(uHorizon, col, smoothstep(0.015, 0.16, h));
          float sunAmt = max(dot(normalize(vDir), uSunDir), 0.0);
          float sunFade = smoothstep(0.0, 0.07, h);
          col += uSunColor * (pow(sunAmt, 3000.0) * 1.6 + pow(sunAmt, 24.0) * 0.10 * uHaze) * sunFade;
          col = mix(col, uHorizon, (1.0 - smoothstep(0.0, 0.08, abs(h))) * uHaze * 0.30);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 20), domeMat);
    dome.frustumCulled = false;
    scene.add(dome);
    this.dome = dome;

    // lights
    this.sun = new THREE.DirectionalLight(0xffe3b3, 2.6);
    this.sun.position.copy(this.sunDir.clone().multiplyScalar(500));
    scene.add(this.sun);
    this.hemi = new THREE.HemisphereLight(0x9db8dd, 0x6b6f66, 0.85);
    scene.add(this.hemi);

    // clouds in three layers
    this.clouds = new THREE.Group();
    const tex = cloudTexture();
    const mkLayer = (count, yMin, yMax, sizeMin, sizeMax, opacity, spread) => {
      const mat = new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity, depthWrite: false,
        color: 0xf8f4ec,
      });
      for (let i = 0; i < count; i++) {
        const sp = new THREE.Sprite(mat);
        const a = Math.random() * Math.PI * 2;
        const r = 120 + Math.random() * spread;
        sp.position.set(Math.cos(a) * r, yMin + Math.random() * (yMax - yMin), Math.sin(a) * r);
        const sc = sizeMin + Math.random() * (sizeMax - sizeMin);
        sp.scale.set(sc, sc * 0.42, 1);
        sp.userData.drift = 0.6 + Math.random() * 1.2;
        this.clouds.add(sp);
      }
    };
    mkLayer(10, 390, 540, 120, 240, 0.26, 800);   // sparse, near soaring level
    mkLayer(22, 160, 230, 300, 520, 0.30, 950);   // the deck they fall toward
    mkLayer(10, 100, 150, 300, 460, 0.3, 1200);   // low mist, quads kept clear of the ground
    scene.add(this.clouds);

    // ground
    const gTex = groundTexture();
    gTex.anisotropy = 8;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(120000, 120000),
      new THREE.MeshStandardMaterial({ map: gTex, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    scene.add(ground);

    scene.fog = new THREE.FogExp2(0xb9c4c9, 0.0009);
    this.scene = scene;
    this.uniforms.uGroundTone.value.set(0x7a8068);
  }

  // phase: 0 encounter .. 1 surrender depth; warms/cools the light arc
  setMood(mood) {
    // mood: {zenith, mid, horizon, sun, hemiSky, fog, fogDensity}
    this.uniforms.uZenith.value.set(mood.zenith);
    this.uniforms.uMid.value.set(mood.mid);
    this.uniforms.uHorizon.value.set(mood.horizon);
    this.uniforms.uSunColor.value.set(mood.sun);
    this.sun.color.set(mood.sun);
    this.hemi.color.set(mood.hemiSky);
    this.uniforms.uHaze.value = mood.haze;
    if (this.scene) this.scene.fog.color.set(mood.horizon);
  }

  update(dt, cameraPos) {
    this.dome.position.copy(cameraPos);
    // altitude-aware air: thinner between camera and ground as the pair
    // descends, so the land gains reality through the fall
    const alt = Math.max(cameraPos.y, 0);
    const dens = Math.min(0.0011, 0.00035 + alt * 0.0000016);
    this.scene.fog.density += (dens - this.scene.fog.density) * Math.min(1, dt * 0.8);
    const gm = Math.min(1, Math.max(0, 1 - alt / 420));
    this.uniforms.uGroundMix.value += (gm - this.uniforms.uGroundMix.value) * Math.min(1, dt * 0.8);
    this.clouds.children.forEach((sp) => {
      sp.position.x += sp.userData.drift * dt;
      if (sp.position.x > 1200) sp.position.x = -1200;
    });
  }
}

export const MOODS = {
  encounter: { zenith: 0x1a3260, mid: 0x40679c, horizon: 0xb4c2c6, sun: 0xffd9a0, hemiSky: 0x9db8dd, haze: 0.5 },
  dance:     { zenith: 0x1d3a6e, mid: 0x4a72a8, horizon: 0xbcc0b6, sun: 0xffcf8f, hemiSky: 0xa8c2e2, haze: 0.42 },
  trust:     { zenith: 0x224173, mid: 0x5579a8, horizon: 0xc9c8b8, sun: 0xffc37d, hemiSky: 0xb0c6e0, haze: 0.38 },
  surrender: { zenith: 0x12233d, mid: 0x2e4767, horizon: 0x93a3a8, sun: 0xf2b878, hemiSky: 0x8ba3c4, haze: 0.58 },
  release:   { zenith: 0x214475, mid: 0x527aa9, horizon: 0xd3c3a2, sun: 0xffd9a0, hemiSky: 0xaec6e4, haze: 0.4 },
  climb:     { zenith: 0x1c3866, mid: 0x476c9d, horizon: 0xb9bfba, sun: 0xffd49c, hemiSky: 0x9fb9dc, haze: 0.46 },
};
