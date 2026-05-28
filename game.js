import * as THREE from "https://unpkg.com/three@0.177.0/build/three.module.js";

const MAX_POINTS = 24;

const stage = document.getElementById("stage");
const urlInput = document.getElementById("imageUrl");
const loadBtn = document.getElementById("loadBtn");
const clearPinsBtn = document.getElementById("clearPinsBtn");
const pinCountEl = document.getElementById("pinCount");
const statusEl = document.getElementById("status");
const effectModeEl = document.getElementById("effectMode");
const intensityEl = document.getElementById("intensity");
const speedEl = document.getElementById("speed");

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
camera.position.z = 2;

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
stage.append(renderer.domElement);

const uniforms = {
  uTexture: { value: null },
  uTime: { value: 0 },
  uHover: { value: 0 },
  uMouse: { value: new THREE.Vector2(0.5, 0.5) },
  uImageAspect: { value: 1 },
  uContainerAspect: { value: 1 },
  uEffectMode: { value: 0 },
  uIntensity: { value: 1 },
  uSpeed: { value: 1 },
  uPointCount: { value: 0 },
  uPoints: { value: Array.from({ length: MAX_POINTS }, () => new THREE.Vector4(-10, -10, 0, 0)) },
  uPointParams: { value: Array.from({ length: MAX_POINTS }, () => new THREE.Vector4(0, 0, 0, 0)) }
};

const vertexShader = `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  const int MAX_POINTS = ${MAX_POINTS};

  uniform sampler2D uTexture;
  uniform float uTime;
  uniform float uHover;
  uniform vec2 uMouse;
  uniform float uImageAspect;
  uniform float uContainerAspect;
  uniform float uEffectMode;
  uniform float uIntensity;
  uniform float uSpeed;
  uniform float uPointCount;
  uniform vec4 uPoints[MAX_POINTS];
  uniform vec4 uPointParams[MAX_POINTS];

  varying vec2 vUv;

  vec2 coverUv(vec2 uv, float imageAspect, float containerAspect) {
    vec2 newUv = uv;

    if (containerAspect > imageAspect) {
      float scale = imageAspect / containerAspect;
      newUv.y = (uv.y - 0.5) * scale + 0.5;
    } else {
      float scale = containerAspect / imageAspect;
      newUv.x = (uv.x - 0.5) * scale + 0.5;
    }

    return newUv;
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 345.45));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
  }

  void applyEffect(
    float mode,
    vec2 center,
    float influence,
    float strength,
    float speed,
    inout vec2 uvBase,
    inout vec2 uvRed,
    inout vec2 uvBlue,
    inout float glow,
    inout float chroma,
    inout float prism,
    inout float fireMix,
    inout float iceMix,
    inout float fireDetail,
    inout float iceDetail
  ) {
    vec2 toPoint = vUv - center;
    float dist = length(toPoint);
    vec2 direction = normalize(toPoint + 0.0001);
    float edge = smoothstep(0.62, 0.02, dist) * influence;

    if (mode < 0.5) {
      float ripple = sin((dist * 24.0) - (uTime * 5.0 * speed));
      vec2 offset = direction * ripple * edge * 0.03 * strength;
      uvBase += offset;
    } else if (mode < 1.5) {
      float split = smoothstep(0.48, 0.0, dist) * influence * 0.03 * strength;
      vec2 tangent = vec2(-direction.y, direction.x);
      uvRed += tangent * split;
      uvBlue -= tangent * split;
      uvBase += direction * sin(uTime * 4.0 * speed + dist * 16.0) * 0.008 * influence * strength;
      chroma += split * 22.0;
    } else if (mode < 2.5) {
      float waveA = sin((vUv.y * 24.0) + (uTime * 3.4 * speed));
      float waveB = cos((vUv.x * 18.0) - (uTime * 2.6 * speed));
      uvBase.x += waveA * 0.012 * edge * strength;
      uvBase.y += waveB * 0.012 * edge * strength;
    } else if (mode < 3.5) {
      float px = 90.0 - (strength * 28.0);
      vec2 pixelGrid = vec2(px * uContainerAspect, px);
      vec2 snapped = (floor((vUv + (direction * 0.02 * edge)) * pixelGrid) + 0.5) / pixelGrid;
      uvBase = mix(uvBase, snapped, edge);
    } else if (mode < 4.5) {
      float swirlRadius = smoothstep(0.62, 0.02, dist) * influence;
      float swirlAmount = swirlRadius * 1.8 * strength;
      float angle = swirlAmount * (1.0 - dist) * 2.8;
      float s = sin(angle);
      float c = cos(angle);
      vec2 p = uvBase - center;
      vec2 rotated = vec2((p.x * c) - (p.y * s), (p.x * s) + (p.y * c));
      vec2 pulled = center + (rotated * (1.0 - (swirlRadius * 0.25)));
      uvBase = mix(uvBase, pulled, swirlRadius);
    } else if (mode < 5.5) {
      float scan = sin((vUv.y * 140.0) + (uTime * 12.0 * speed));
      uvBase.x += scan * 0.0025 * edge * strength;
      float fold = sin((vUv.y * 16.0) + (uTime * 2.8 * speed)) * 0.007 * edge * strength;
      uvRed.x += fold;
      uvBlue.x -= fold;
      chroma += edge * 0.35;
    } else if (mode < 6.5) {
      vec2 centered = uvBase - center;
      float angle = atan(centered.y, centered.x);
      float radius = length(centered);
      float sectors = 6.0 + (floor(strength * 3.0));
      float segment = 6.28318530718 / sectors;
      float mirrored = abs(mod(angle, segment) - (segment * 0.5));
      vec2 kaleido = vec2(cos(mirrored), sin(mirrored)) * radius + center;
      uvBase = mix(uvBase, kaleido, smoothstep(0.72, 0.0, dist) * influence);
      prism += edge * strength;
    } else if (mode < 7.5) {
      float local = smoothstep(0.68, 0.03, dist) * influence;
      float scanBand = floor((vUv.y * 32.0) + (uTime * 9.0 * speed));
      float hash = fract(sin((scanBand * 12.9898) + (uTime * 3.17 * speed)) * 43758.5453);
      float jump = (hash - 0.5) * 0.085 * local * strength;

      uvBase.x += jump;
      uvBase.y += sin((vUv.x * 120.0) + (uTime * 20.0 * speed)) * 0.0025 * local * strength;

      float tear = step(0.7, fract((vUv.y * 18.0) - (uTime * 6.0 * speed))) * local;
      uvRed.x += jump * 1.7 + (tear * 0.01 * strength);
      uvBlue.x -= jump * 1.7 + (tear * 0.01 * strength);

      chroma += local * 0.75;
      prism += local * 0.4;
    } else if (mode < 8.5) {
      float flame = sin((vUv.y * 28.0) - (uTime * 7.0 * speed)) * 0.5 + 0.5;
      float flicker = sin((vUv.x * 44.0) + (uTime * 13.0 * speed));
      float tongues = sin((vUv.y * 18.0) - (uTime * 9.0 * speed) + (vUv.x * 12.0));
      float local = smoothstep(0.7, 0.04, dist) * influence;
      float emberNoise = hash21((vUv * vec2(140.0, 90.0)) + vec2(uTime * 3.8 * speed, -uTime * 2.9 * speed));
      float emberMask = step(0.82, emberNoise) * local;

      uvBase.x += (flicker * 0.012 + tongues * 0.01) * local * strength;
      uvBase.y -= (flame * 0.014 + (tongues * 0.004)) * local * strength;
      uvRed.x += 0.009 * local * strength;
      uvBlue.x -= 0.006 * local * strength;

      fireMix += local * strength;
      chroma += local * 0.35;
      glow += local * 0.55;
      fireDetail += emberMask * (0.8 + (0.7 * strength));
    } else {
      float frostA = sin((vUv.x * 34.0) + (uTime * 3.2 * speed));
      float frostB = cos((vUv.y * 30.0) - (uTime * 2.7 * speed));
      float crack = sin((vUv.x + vUv.y) * 75.0 - (uTime * 2.4 * speed));
      float local = smoothstep(0.72, 0.03, dist) * influence;
      float crystalNoise = hash21((vUv * vec2(100.0, 130.0)) + vec2(uTime * 0.9 * speed, uTime * 1.3 * speed));
      float crystalMask = step(0.78, crystalNoise) * local;

      uvBase.x += (frostA * 0.006 + crack * 0.003) * local * strength;
      uvBase.y += (frostB * 0.006 - crack * 0.002) * local * strength;
      uvRed.y -= 0.004 * local * strength;
      uvBlue.y += 0.007 * local * strength;

      iceMix += local * strength;
      chroma += local * 0.22;
      prism += local * 0.16;
      iceDetail += crystalMask * (0.65 + (0.75 * strength));
    }

    glow += smoothstep(0.35, 0.0, dist) * influence * strength;
  }

  void main() {
    vec2 uvBase = vUv;
    vec2 uvRed = uvBase;
    vec2 uvBlue = uvBase;
    float totalGlow = 0.0;
    float totalChroma = 0.0;
    float totalPrism = 0.0;
    float totalFire = 0.0;
    float totalIce = 0.0;
    float totalFireDetail = 0.0;
    float totalIceDetail = 0.0;

    applyEffect(
      floor(uEffectMode + 0.5),
      uMouse,
      uHover,
      uIntensity,
      max(0.05, uSpeed),
      uvBase,
      uvRed,
      uvBlue,
      totalGlow,
      totalChroma,
      totalPrism,
      totalFire,
      totalIce,
      totalFireDetail,
      totalIceDetail
    );

    for (int i = 0; i < MAX_POINTS; i++) {
      if (float(i) >= uPointCount) {
        continue;
      }

      vec4 point = uPoints[i];
      vec4 params = uPointParams[i];

      applyEffect(
        floor(params.x + 0.5),
        point.xy,
        point.w,
        max(0.2, params.y),
        max(0.05, params.z),
        uvBase,
        uvRed,
        uvBlue,
        totalGlow,
        totalChroma,
        totalPrism,
        totalFire,
        totalIce,
        totalFireDetail,
        totalIceDetail
      );
    }

    vec2 uv = coverUv(uvBase, uImageAspect, uContainerAspect);
    vec2 uvR = coverUv(uvRed, uImageAspect, uContainerAspect);
    vec2 uvB = coverUv(uvBlue, uImageAspect, uContainerAspect);

    vec4 color = texture2D(uTexture, uv);

    if (totalChroma > 0.001) {
      float r = texture2D(uTexture, uvR).r;
      float b = texture2D(uTexture, uvB).b;
      float mixAmount = clamp(totalChroma, 0.0, 1.0);
      color.r = mix(color.r, r, mixAmount);
      color.b = mix(color.b, b, mixAmount);
    }

    if (totalPrism > 0.001) {
      float prismMix = clamp(abs(sin(uTime * 3.2) * totalPrism * 0.24), 0.0, 0.34);
      color.rgb = mix(color.rgb, color.bgr, prismMix);
    }

    if (totalFire > 0.001) {
      vec3 ember = vec3(1.0, 0.35, 0.05);
      float fireAmount = clamp(totalFire * 0.38, 0.0, 0.55);
      color.rgb = mix(color.rgb, color.rgb * vec3(1.15, 0.93, 0.75) + ember * 0.18, fireAmount);
      float emberPop = clamp(totalFireDetail * 0.5, 0.0, 0.3);
      color.rgb += vec3(1.0, 0.52, 0.2) * emberPop;
    }

    if (totalIce > 0.001) {
      vec3 frost = vec3(0.65, 0.86, 1.0);
      float iceAmount = clamp(totalIce * 0.34, 0.0, 0.55);
      color.rgb = mix(color.rgb, color.rgb * vec3(0.85, 0.96, 1.2) + frost * 0.14, iceAmount);
      float crystalPop = clamp(totalIceDetail * 0.5, 0.0, 0.25);
      color.rgb += vec3(0.45, 0.75, 1.0) * crystalPop;
    }

    color.rgb *= 1.0 + (totalGlow * 0.16);
    color.rgb += vec3(1.0, 0.45, 0.1) * totalGlow * 0.08;

    gl_FragColor = color;
  }
`;

const geometry = new THREE.PlaneGeometry(2, 2, 1, 1);
const material = new THREE.ShaderMaterial({
  uniforms,
  vertexShader,
  fragmentShader
});

const plane = new THREE.Mesh(geometry, material);
scene.add(plane);

const textureLoader = new THREE.TextureLoader();
textureLoader.setCrossOrigin("anonymous");

let hoverTarget = 0;
const pointer = new THREE.Vector2();
const raycaster = new THREE.Raycaster();
let rafId = 0;
const pinnedPoints = [];
const effectModes = {
  ripple: 0,
  rgb: 1,
  wave: 2,
  pixel: 3,
  vortex: 4,
  scan: 5,
  kaleido: 6,
  glitch: 7,
  fire: 8,
  ice: 9
};

function updatePinCount() {
  pinCountEl.textContent = `Pins: ${pinnedPoints.length} (click image to stamp selected effect)`;
}

function syncPinnedUniforms() {
  for (let i = 0; i < MAX_POINTS; i += 1) {
    const pointUniform = uniforms.uPoints.value[i];
    const paramUniform = uniforms.uPointParams.value[i];
    const point = pinnedPoints[i];

    if (point) {
      pointUniform.set(point.x, point.y, 0, point.strength);
      paramUniform.set(point.mode, point.intensity, point.speed, 0);
    } else {
      pointUniform.set(-10, -10, 0, 0);
      paramUniform.set(0, 0, 0, 0);
    }
  }

  uniforms.uPointCount.value = pinnedPoints.length;
  updatePinCount();
}

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
}

function resizeRenderer() {
  const width = stage.clientWidth;
  const height = stage.clientHeight;

  renderer.setSize(width, height, false);
  uniforms.uContainerAspect.value = width / height;
}

function onPointerMove(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;

  pointer.x = (x * 2) - 1;
  pointer.y = -((y * 2) - 1);

  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObject(plane)[0];

  if (hit) {
    uniforms.uMouse.value.set(hit.uv.x, hit.uv.y);
    hoverTarget = 1;
  } else {
    hoverTarget = 0;
  }
}

function addPinnedEffect(hitUv) {
  if (pinnedPoints.length >= MAX_POINTS) {
    pinnedPoints.shift();
  }

  pinnedPoints.push({
    x: hitUv.x,
    y: hitUv.y,
    mode: uniforms.uEffectMode.value,
    intensity: Number(intensityEl.value),
    speed: Number(speedEl.value),
    strength: 1
  });

  syncPinnedUniforms();
  setStatus("Effect pinned. Add more by clicking other areas.");
}

function onStageClick(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;

  pointer.x = (x * 2) - 1;
  pointer.y = -((y * 2) - 1);

  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObject(plane)[0];

  if (hit) {
    addPinnedEffect(hit.uv);
  }
}

function onPointerLeave() {
  hoverTarget = 0;
}

function loadTexture(url) {
  if (!url) {
    setStatus("Paste an image URL first.", true);
    return;
  }

  setStatus("Loading image...");
  loadBtn.disabled = true;

  textureLoader.load(
    url,
    (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      uniforms.uTexture.value = texture;
      uniforms.uImageAspect.value = texture.image.width / texture.image.height;

      setStatus("Image loaded. Hover to explore effects.");
      loadBtn.disabled = false;
    },
    undefined,
    () => {
      setStatus("Could not load image. Use a direct URL with CORS enabled.", true);
      loadBtn.disabled = false;
    }
  );
}

function animate(time) {
  uniforms.uTime.value = time * 0.001;
  uniforms.uHover.value = THREE.MathUtils.lerp(uniforms.uHover.value, hoverTarget, 0.08);

  const pulse = 1 + (uniforms.uHover.value * 0.03);
  plane.scale.set(pulse, pulse, 1);

  renderer.render(scene, camera);
  rafId = requestAnimationFrame(animate);
}

stage.addEventListener("pointermove", onPointerMove);
stage.addEventListener("pointerleave", onPointerLeave);
stage.addEventListener("click", onStageClick);
window.addEventListener("resize", resizeRenderer);

loadBtn.addEventListener("click", () => {
  loadTexture(urlInput.value.trim());
});

effectModeEl.addEventListener("change", () => {
  uniforms.uEffectMode.value = effectModes[effectModeEl.value] ?? 0;
});

intensityEl.addEventListener("input", () => {
  uniforms.uIntensity.value = Number(intensityEl.value);
});

speedEl.addEventListener("input", () => {
  uniforms.uSpeed.value = Number(speedEl.value);
});

clearPinsBtn.addEventListener("click", () => {
  pinnedPoints.length = 0;
  syncPinnedUniforms();
  setStatus("Pinned effects cleared.");
});

urlInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    loadTexture(urlInput.value.trim());
  }
});

resizeRenderer();
uniforms.uEffectMode.value = effectModes[effectModeEl.value] ?? 0;
uniforms.uIntensity.value = Number(intensityEl.value);
uniforms.uSpeed.value = Number(speedEl.value);
syncPinnedUniforms();
loadTexture(urlInput.value.trim());
rafId = requestAnimationFrame(animate);

window.addEventListener("beforeunload", () => {
  cancelAnimationFrame(rafId);
  renderer.dispose();
  material.dispose();
  geometry.dispose();
});
