export const POSTER_WIDTH = 1080;
export const POSTER_HEIGHT = 1440;

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fast deterministic 2D value noise, FBM & ridged turbulence for clouds, sun & rock strata
function createNoise2D(seed: number) {
  const perm = new Uint8Array(512);
  const rng = createRng(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  const val = (ix: number, iy: number): number => {
    const h = perm[(perm[ix & 255] + iy) & 255];
    return h / 255;
  };

  const noise = (x: number, y: number): number => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fade(fx);
    const v = fade(fy);
    const a = val(ix, iy);
    const b = val(ix + 1, iy);
    const c = val(ix, iy + 1);
    const d = val(ix + 1, iy + 1);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  };

  const fbm = (x: number, y: number, octaves = 5): number => {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise(x * freq, y * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2.04;
    }
    return sum / norm;
  };

  const ridged = (x: number, y: number, octaves = 4): number => {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      const n = 1 - Math.abs(noise(x * freq, y * freq) * 2 - 1);
      sum += amp * n * n;
      norm += amp;
      amp *= 0.5;
      freq *= 2.1;
    }
    return sum / norm;
  };

  return { noise, fbm, ridged };
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  tracking: number
): void {
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((sum, w) => sum + w, 0) + tracking * Math.max(0, chars.length - 1);

  let cursorX = centerX - totalWidth / 2;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';

  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursorX, y);
    cursorX += widths[i] + tracking;
  }

  ctx.textAlign = prevAlign;
}

// 1. DRAMATIC VOLUMETRIC CLOUDS, CAULIFLOWER CUMULUS & CINEMATIC SUNLIT GOD-RAYS
function drawDramaticSkyAndClouds(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  fbm: (x: number, y: number, octaves?: number) => number,
  ridged: (x: number, y: number, octaves?: number) => number
): void {
  // High-resolution volumetric sky buffer (540 x 510 -> 1080 x 1020)
  const nw = 540;
  const nh = 510;
  const skyBuf = document.createElement('canvas');
  skyBuf.width = nw;
  skyBuf.height = nh;
  const sCtx = skyBuf.getContext('2d');

  if (sCtx) {
    const img = sCtx.createImageData(nw, nh);
    const data = img.data;
    const sunX = 0.5;
    const sunY = 0.44;

    for (let py = 0; py < nh; py++) {
      const ny = py / nh;
      for (let px = 0; px < nw; px++) {
        const nx = px / nw;

        const wx = nx * 4.55;
        const wy = ny * 4.15;
        const warpX = fbm(wx + 1.4, wy + 2.6, 4) * 1.85;
        const warpY = fbm(wx + 6.3, wy + 4.1, 4) * 1.45;
        const nFbm = fbm(wx + warpX, wy + warpY, 5);
        const nBillow = ridged(wx * 1.24 + warpX * 0.85, wy * 1.24 + warpY * 0.85, 5);
        const eddy = fbm(wx * 2.4 + warpX * 1.2, wy * 2.4 - warpY * 0.9, 3);
        const cloudField = nFbm * 0.52 + nBillow * 0.36 + eddy * 0.12;

        // Multi-step ray sample toward the sun for razor-sharp backlit golden cloud linings
        const dxSun = sunX - nx;
        const dySun = sunY - ny;
        const sunDist = Math.hypot(dxSun, dySun) + 1e-4;
        const ux = dxSun / sunDist;
        const uy = dySun / sunDist;

        const nStep1 =
          fbm((nx + ux * 0.028) * 4.55 + warpX, (ny + uy * 0.028) * 4.15 + warpY, 4) * 0.62 +
          ridged((nx + ux * 0.028) * 5.2 + warpX * 0.85, (ny + uy * 0.028) * 4.8 + warpY * 0.85, 4) * 0.38;
        const nStep2 = fbm((nx + ux * 0.072) * 4.55 + warpX, (ny + uy * 0.072) * 4.15 + warpY, 3);

        const edgeOpen = Math.max(0, (cloudField - nStep1) * 4.4 + (cloudField - nStep2) * 1.7);
        const sunProx = Math.exp(-sunDist * sunDist * 4.6);
        const horizonBand = Math.exp(-Math.pow((ny - 0.72) / 0.18, 2));
        const topDarkness = Math.pow(Math.max(0, 1 - ny * 1.38), 1.15);

        // Dark war-storm sky aloft with concentrated warm glow along the lower horizon & heart
        let r = 2 + horizonBand * 188 + sunProx * 84;
        let g = 10 + horizonBand * 118 + sunProx * 42;
        let b = 6 + horizonBand * 32 + sunProx * 10;

        // Clear storm clouds away from the blazing red fireball so it burns unobstructed in the sky
        const sunClear = Math.exp(-sunDist * sunDist * 14.5);
        const cloudMask = Math.min(1, Math.max(0, (cloudField - 0.24) * 2.55)) * (1 - sunClear * 0.92);

        // Storm cloud belly: deep brooding war darkness aloft -> smoky burnt umber near horizon
        const darkR = 1 + ny * 22;
        const darkG = 6 + ny * 14;
        const darkB = 4 + ny * 6;

        const maskWeight = cloudMask * (0.94 - horizonBand * 0.12);
        r = r * (1 - maskWeight) + darkR * maskWeight;
        g = g * (1 - maskWeight) + darkG * maskWeight;
        b = b * (1 - maskWeight) + darkB * maskWeight;

        // Fiery crimson-amber scattering around the fireball & lower horizon
        const scatter = Math.min(
          1,
          (1 - cloudMask * 0.58) * (sunProx * 0.72 * (0.35 + ny * 0.65) + horizonBand * 0.84)
        );
        r += (236 - r) * scatter * 0.54;
        g += (96 - g) * scatter * 0.34;
        b += (16 - b) * scatter * 0.18;

        // Incandescent gold-crimson rim linings on sun-facing cloud contours (strongest near mid/horizon)
        const rimIntensity = Math.min(
          1,
          Math.pow(edgeOpen, 0.94) * (0.42 + sunProx * 0.95 + horizonBand * 0.92) * (1 - topDarkness * 0.64)
        );
        r += (255 - r) * rimIntensity * 0.88;
        g += (186 - g) * rimIntensity * 0.72;
        b += (92 - b) * rimIntensity * 0.50;

        // Deep dramatic storm vignette framing upper corners & surrounding the sun dome
        const cornerDist = Math.hypot((nx - 0.5) * 1.18, ny * 1.24);
        const vig = Math.max(0.10, 1 - Math.pow(Math.max(0, cornerDist - 0.28), 1.45) * 0.96);

        const idx = (py * nw + px) * 4;
        data[idx] = Math.min(255, Math.max(0, r * vig));
        data[idx + 1] = Math.min(255, Math.max(0, g * vig));
        data[idx + 2] = Math.min(255, Math.max(0, b * vig));
        data[idx + 3] = 255;
      }
    }

    sCtx.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(skyBuf, 0, 0, POSTER_WIDTH, 1020);
    ctx.restore();
  }

  // Painterly multi-lobed storm cumulus & swirling battle-smoke banks
  const paintOrganicCumulus = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    clusters: number,
    bodyCol: string,
    midCol: string,
    rimCol: string,
    towardSunX: number,
    towardSunY: number
  ) => {
    for (let i = 0; i < clusters; i++) {
      const angle = rng() * Math.PI * 2;
      const dist = Math.pow(rng(), 0.68);
      const px = cx + Math.cos(angle) * rx * dist;
      const py = cy + Math.sin(angle) * ry * dist;
      const baseR = (0.26 + rng() * 0.46) * Math.min(rx, ry) * 0.74;

      ctx.save();
      ctx.beginPath();
      const lobes = 16;
      for (let k = 0; k <= lobes; k++) {
        const th = (k / lobes) * Math.PI * 2;
        const lobeMod =
          0.76 +
          0.28 * Math.sin(th * 3 + i * 1.7) +
          0.16 * Math.cos(th * 5 - i * 2.3);
        const lx = px + Math.cos(th) * baseR * lobeMod * 1.22;
        const ly = py + Math.sin(th) * baseR * lobeMod * 0.84;
        if (k === 0) ctx.moveTo(lx, ly);
        else ctx.lineTo(lx, ly);
      }
      ctx.closePath();

      const grad = ctx.createRadialGradient(
        px + towardSunX * baseR * 0.48,
        py + towardSunY * baseR * 0.48,
        baseR * 0.06,
        px - towardSunX * baseR * 0.16,
        py - towardSunY * baseR * 0.16,
        baseR * 1.18
      );
      grad.addColorStop(0, rimCol);
      grad.addColorStop(0.42, midCol);
      grad.addColorStop(0.82, bodyCol);
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.globalAlpha = 0.28 + rng() * 0.28;
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }
  };

  ctx.save();
  // Heavy nocturnal storm banks framing upper corners & upper sky around the sun
  paintOrganicCumulus(115, 138, 270, 155, 28, 'rgba(1, 8, 5, 0.92)', 'rgba(4, 16, 10, 0.64)', 'rgba(18, 42, 24, 0.24)', 0.6, 0.5);
  paintOrganicCumulus(965, 138, 270, 155, 28, 'rgba(1, 8, 5, 0.92)', 'rgba(4, 16, 10, 0.64)', 'rgba(18, 42, 24, 0.24)', -0.6, 0.5);
  paintOrganicCumulus(102, 330, 225, 150, 26, 'rgba(2, 10, 6, 0.86)', 'rgba(28, 30, 14, 0.48)', 'rgba(204, 124, 34, 0.34)', 0.8, 0.3);
  paintOrganicCumulus(978, 326, 225, 150, 26, 'rgba(2, 10, 6, 0.86)', 'rgba(28, 30, 14, 0.48)', 'rgba(204, 124, 34, 0.34)', -0.8, 0.3);

  // Backlit golden-amber & fiery orange horizon clouds flanking lower shoulders of the sun
  paintOrganicCumulus(230, 520, 195, 118, 24, 'rgba(32, 20, 8, 0.52)', 'rgba(176, 98, 26, 0.38)', 'rgba(255, 228, 148, 0.54)', 0.7, -0.2);
  paintOrganicCumulus(850, 525, 195, 118, 24, 'rgba(32, 20, 8, 0.52)', 'rgba(176, 98, 26, 0.38)', 'rgba(255, 226, 144, 0.52)', -0.7, -0.2);
  paintOrganicCumulus(350, 636, 175, 94, 20, 'rgba(98, 52, 16, 0.28)', 'rgba(222, 132, 36, 0.38)', 'rgba(255, 242, 186, 0.62)', 0.5, -0.4);
  paintOrganicCumulus(730, 636, 180, 94, 20, 'rgba(98, 52, 16, 0.28)', 'rgba(218, 128, 34, 0.36)', 'rgba(255, 240, 182, 0.58)', -0.5, -0.4);
  ctx.restore();

  // Volumetric atmospheric god-rays + dark crepuscular cloud-shadow shafts
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const rayCenterX = 540;
  const rayCenterY = 472;
  const rays = [
    { angle: -2.84, width: 0.055, alpha: 0.13 },
    { angle: -2.56, width: 0.085, alpha: 0.19 },
    { angle: -2.28, width: 0.050, alpha: 0.14 },
    { angle: -2.00, width: 0.105, alpha: 0.18 },
    { angle: -1.68, width: 0.065, alpha: 0.15 },
    { angle: -1.28, width: 0.095, alpha: 0.17 },
    { angle: -0.94, width: 0.060, alpha: 0.20 },
    { angle: -0.60, width: 0.105, alpha: 0.24 },
    { angle: -0.32, width: 0.050, alpha: 0.17 },
    { angle: 0.12, width: 0.075, alpha: 0.16 },
    { angle: 2.98, width: 0.075, alpha: 0.16 },
  ];
  for (const ray of rays) {
    const len = 880;
    const grad = ctx.createRadialGradient(rayCenterX, rayCenterY, 72, rayCenterX, rayCenterY, len);
    grad.addColorStop(0, `rgba(255, 238, 168, ${ray.alpha})`);
    grad.addColorStop(0.45, `rgba(248, 164, 52, ${ray.alpha * 0.56})`);
    grad.addColorStop(1, 'rgba(245, 148, 42, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(rayCenterX, rayCenterY);
    ctx.lineTo(
      rayCenterX + Math.cos(ray.angle - ray.width) * len,
      rayCenterY + Math.sin(ray.angle - ray.width) * len
    );
    ctx.lineTo(
      rayCenterX + Math.cos(ray.angle + ray.width) * len,
      rayCenterY + Math.sin(ray.angle + ray.width) * len
    );
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Subtle dark crepuscular shadow shafts cutting between bright sunbeams
  ctx.save();
  const shadowShafts = [-2.68, -2.14, -1.48, -0.78, -0.14, 2.86];
  for (const ang of shadowShafts) {
    const len = 760;
    const sGrad = ctx.createRadialGradient(rayCenterX, rayCenterY, 140, rayCenterX, rayCenterY, len);
    sGrad.addColorStop(0, 'rgba(4, 14, 8, 0)');
    sGrad.addColorStop(0.5, 'rgba(4, 14, 8, 0.22)');
    sGrad.addColorStop(1, 'rgba(4, 14, 8, 0)');
    ctx.fillStyle = sGrad;
    ctx.beginPath();
    ctx.moveTo(rayCenterX, rayCenterY);
    ctx.lineTo(rayCenterX + Math.cos(ang - 0.05) * len, rayCenterY + Math.sin(ang - 0.05) * len);
    ctx.lineTo(rayCenterX + Math.cos(ang + 0.05) * len, rayCenterY + Math.sin(ang + 0.05) * len);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// 2. BLAZING UNOBSTRUCTED RED FIREBALL SUN SHINING AS A FIERY BEACON OF HOPE
function drawCrimsonSun(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  fbm: (x: number, y: number, octaves?: number) => number,
  ridged: (x: number, y: number, octaves?: number) => number
): void {
  const cx = 540;
  const cy = 438;
  const r = 256;

  // Intense blazing red fireball corona radiating heat out into the dark sky
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const outerCorona = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, r * 1.72);
  outerCorona.addColorStop(0, 'rgba(255, 44, 12, 0.76)');
  outerCorona.addColorStop(0.32, 'rgba(224, 22, 8, 0.48)');
  outerCorona.addColorStop(0.65, 'rgba(138, 10, 4, 0.18)');
  outerCorona.addColorStop(1, 'rgba(30, 2, 2, 0)');
  ctx.fillStyle = outerCorona;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.72, 0, Math.PI * 2);
  ctx.fill();

  // Metaphorical solar flame tongues / fiery crimson prominences licking outward off the sun's rim
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2 + (rng() - 0.5) * 0.12;
    const distOut = r * (0.94 + rng() * 0.12);
    const fx = cx + Math.cos(ang) * distOut;
    const fy = cy + Math.sin(ang) * distOut;
    const flameLen = 28 + rng() * 44;
    const fg = ctx.createRadialGradient(fx, fy, 2, fx + Math.cos(ang) * flameLen * 0.35, fy + Math.sin(ang) * flameLen * 0.35, flameLen);
    fg.addColorStop(0, 'rgba(255, 72, 16, 0.46)');
    fg.addColorStop(0.45, 'rgba(218, 20, 6, 0.24)');
    fg.addColorStop(1, 'rgba(120, 4, 2, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.ellipse(fx, fy, flameLen, flameLen * 0.54, ang, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // High-resolution molten red fireball disc (520 x 520) with swirling fire plasma & zero smoke shading
  const sunBufSize = 520;
  const sunBuf = document.createElement('canvas');
  sunBuf.width = sunBufSize;
  sunBuf.height = sunBufSize;
  const sbCtx = sunBuf.getContext('2d');

  if (sbCtx) {
    const img = sbCtx.createImageData(sunBufSize, sunBufSize);
    const data = img.data;
    for (let y = 0; y < sunBufSize; y++) {
      for (let x = 0; x < sunBufSize; x++) {
        const ux = x / sunBufSize;
        const uy = y / sunBufSize;
        const dx = (ux - 0.5) * 2;
        const dy = (uy - 0.5) * 2;
        const dist = Math.hypot(dx, dy);
        if (dist >= 1.0) continue;

        // Subtle turbulent fire-corona edge roughness so the disc feels like living flame
        const edgeTurbulence = (fbm(ux * 14 + 2.1, uy * 14 + 6.3, 3) - 0.5) * 0.022;
        const effDist = dist + edgeTurbulence;
        if (effDist >= 1.0) continue;

        const edgeFade = effDist > 0.958 ? Math.max(0, (1.0 - effDist) / 0.042) : 1.0;
        const smoothAlpha = Math.round(edgeFade * edgeFade * (3 - 2 * edgeFade) * 255);

        // Domain-warped convective fire plasma & glowing magma veins
        const warpX = fbm(ux * 4.2 + 1.1, uy * 4.2 + 4.7, 4) * 0.52;
        const warpY = fbm(ux * 4.2 + 7.2, uy * 4.2 + 2.3, 4) * 0.52;
        const swirl = fbm(ux * 6.2 + warpX + 3.2, uy * 6.2 + warpY + 8.1, 5);
        const flameVeins = ridged(ux * 9.2 + swirl * 1.5, uy * 9.2 + swirl * 1.3, 4);
        const fine = fbm(ux * 18.0 + swirl * 2.0, uy * 18.0, 3);

        // Focused blazing fiery heart behind the hero's head & raised flag, staying pure red-vermilion
        const coreHeat = Math.exp(-Math.pow((ux - 0.5) * 2.15, 2) - Math.pow((uy - 0.62) * 2.15, 2));
        const limbFire = Math.max(0, effDist - 0.72) * 0.62;

        const heat =
          0.28 +
          swirl * 0.38 +
          flameVeins * 0.34 +
          (fine - 0.5) * 0.14 +
          coreHeat * 0.42 +
          limbFire -
          effDist * 0.12;

        // Pure roaring RED FIREBALL palette: deep crimson -> blazing scarlet -> molten orange-red veins
        const rr = Math.min(255, Math.max(178, 184 + heat * 84));
        const gg = Math.min(136, Math.max(8, 8 + Math.pow(Math.max(0, heat - 0.52), 1.55) * 186));
        const bb = Math.min(34, Math.max(4, 4 + Math.pow(Math.max(0, heat - 0.86), 1.8) * 58));

        const idx = (y * sunBufSize + x) * 4;
        data[idx] = rr;
        data[idx + 1] = gg;
        data[idx + 2] = bb;
        data[idx + 3] = smoothAlpha;
      }
    }
    sbCtx.putImageData(img, 0, 0);
  }

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sunBuf, cx - r, cy - r, r * 2, r * 2);

  // Inner blazing scarlet-vermilion fireball radiance (zero dark smoke shading over the disc)
  ctx.globalCompositeOperation = 'screen';
  const heartBloom = ctx.createRadialGradient(cx, cy + 68, 16, cx, cy + 36, r * 1.06);
  heartBloom.addColorStop(0, 'rgba(255, 110, 28, 0.46)');
  heartBloom.addColorStop(0.38, 'rgba(242, 36, 12, 0.30)');
  heartBloom.addColorStop(0.76, 'rgba(182, 14, 6, 0.14)');
  heartBloom.addColorStop(1, 'rgba(120, 4, 2, 0)');
  ctx.fillStyle = heartBloom;
  ctx.beginPath();
  ctx.arc(cx, cy + 28, r * 1.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// 3. SWEPT-WING 5-JET ECHELON FORMATION, CONTRAILS & ANTI-AIRCRAFT FLAK BURSTS
function drawFighterJets(ctx: CanvasRenderingContext2D, rng: () => number): void {
  // Distant anti-aircraft flak bursts in the combat sky around the jets
  const flaks = [
    { x: 760, y: 342, r: 24 },
    { x: 882, y: 468, r: 20 },
    { x: 1012, y: 312, r: 18 },
  ];
  ctx.save();
  for (const fk of flaks) {
    const fg = ctx.createRadialGradient(fk.x, fk.y, 1, fk.x, fk.y, fk.r);
    fg.addColorStop(0, 'rgba(255, 196, 88, 0.52)');
    fg.addColorStop(0.28, 'rgba(24, 24, 16, 0.56)');
    fg.addColorStop(0.7, 'rgba(12, 18, 12, 0.28)');
    fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(fk.x, fk.y, fk.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const jets = [
    { x: 968, y: 348, scale: 0.96, angle: -0.46 },
    { x: 910, y: 382, scale: 0.88, angle: -0.47 },
    { x: 846, y: 418, scale: 0.82, angle: -0.48 },
    { x: 966, y: 416, scale: 0.86, angle: -0.45 },
    { x: 788, y: 446, scale: 0.72, angle: -0.49 },
  ];

  for (const jet of jets) {
    ctx.save();
    ctx.translate(jet.x, jet.y);
    ctx.rotate(jet.angle);

    // Long, fiery backlit vapor contrails slicing across storm clouds
    const trailLen = 355 * jet.scale;
    const trailGrad = ctx.createLinearGradient(-trailLen, 0, -14 * jet.scale, 0);
    trailGrad.addColorStop(0, 'rgba(255, 232, 172, 0)');
    trailGrad.addColorStop(0.42, 'rgba(255, 224, 158, 0.22)');
    trailGrad.addColorStop(0.86, 'rgba(255, 246, 212, 0.52)');
    trailGrad.addColorStop(1, 'rgba(255, 250, 228, 0.68)');

    ctx.strokeStyle = trailGrad;
    ctx.lineWidth = 4.2 * jet.scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-trailLen, -4.2 * jet.scale);
    ctx.lineTo(-16 * jet.scale, -1.6 * jet.scale);
    ctx.moveTo(-trailLen * 0.92, 4.2 * jet.scale);
    ctx.lineTo(-16 * jet.scale, 1.6 * jet.scale);
    ctx.stroke();

    // Turbulent exhaust smoke wisps
    for (let s = 0; s < 18; s++) {
      const t = s / 18;
      const sx = -24 * jet.scale - t * trailLen * 0.86;
      const sy = (rng() - 0.5) * 7.5 * jet.scale;
      const sr = (2.8 + t * 8.5) * jet.scale;
      ctx.fillStyle = `rgba(255, 232, 180, ${(1 - t) * 0.16})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Swept-wing jet airframe
    ctx.scale(jet.scale, jet.scale);
    ctx.fillStyle = '#08120C';
    ctx.beginPath();
    ctx.moveTo(32, 0);
    ctx.lineTo(14, -3.4);
    ctx.lineTo(8, -4.4);
    ctx.lineTo(2, -3.8);
    ctx.lineTo(-11, -26);
    ctx.lineTo(-17, -26);
    ctx.lineTo(-12, -5.2);
    ctx.lineTo(-24, -12.5);
    ctx.lineTo(-29, -12.5);
    ctx.lineTo(-24, -2.5);
    ctx.lineTo(-29, 0);
    ctx.lineTo(-24, 2.5);
    ctx.lineTo(-29, 12.5);
    ctx.lineTo(-24, 12.5);
    ctx.lineTo(-12, 5.2);
    ctx.lineTo(-17, 26);
    ctx.lineTo(-11, 26);
    ctx.lineTo(2, 3.8);
    ctx.lineTo(14, 3.4);
    ctx.closePath();
    ctx.fill();

    // Sunlit leading edge & cockpit canopy glint
    ctx.strokeStyle = 'rgba(255, 218, 134, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(29, -0.4);
    ctx.lineTo(8, -4.2);
    ctx.lineTo(-12, -24.5);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 230, 158, 0.54)';
    ctx.beginPath();
    ctx.ellipse(9, -1.2, 4.2, 1.3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

// 4. STYLED 3D WAR-TORN COLONIAL BRICK & CONCRETE RUINS (LEFT) WITH SMOLDERING FIRE & COLLAPSED BAYS
function drawBombedRuins(ctx: CanvasRenderingContext2D, rng: () => number): void {
  ctx.save();

  // Heavy war-smoke & ember-lit plumes billowing from the shattered building
  for (let i = 0; i < 24; i++) {
    const sx = 12 + rng() * 275;
    const sy = 355 + rng() * 225;
    const sr = 30 + rng() * 64;
    const smGrad = ctx.createRadialGradient(sx, sy, 6, sx, sy, sr);
    if (i % 3 === 0) {
      smGrad.addColorStop(0, 'rgba(232, 112, 28, 0.28)');
      smGrad.addColorStop(0.55, 'rgba(64, 30, 12, 0.24)');
    } else {
      smGrad.addColorStop(0, 'rgba(7, 11, 8, 0.56)');
      smGrad.addColorStop(0.6, 'rgba(18, 22, 14, 0.30)');
    }
    smGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = smGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Collapsed far east annex stepping down toward the battlefield horizon
  const farGrad = ctx.createLinearGradient(190, 520, 355, 768);
  farGrad.addColorStop(0, '#5A411E');
  farGrad.addColorStop(0.55, '#2C2312');
  farGrad.addColorStop(1, '#12140B');
  ctx.fillStyle = farGrad;
  ctx.beginPath();
  ctx.moveTo(192, 770);
  ctx.lineTo(198, 548);
  ctx.lineTo(222, 566);
  ctx.lineTo(234, 536);
  ctx.lineTo(256, 564);
  ctx.lineTo(272, 550);
  ctx.lineTo(294, 594);
  ctx.lineTo(314, 608);
  ctx.lineTo(334, 654);
  ctx.lineTo(356, 678);
  ctx.lineTo(366, 770);
  ctx.closePath();
  ctx.fill();

  // Sunlit receding 3D interior/east gable wall & broken piers
  const sideGrad = ctx.createLinearGradient(204, 468, 306, 780);
  sideGrad.addColorStop(0, '#8C6830');
  sideGrad.addColorStop(0.45, '#523C1B');
  sideGrad.addColorStop(1, '#18160C');
  ctx.fillStyle = sideGrad;
  ctx.beginPath();
  ctx.moveTo(208, 785);
  ctx.lineTo(196, 474);
  ctx.lineTo(220, 486);
  ctx.lineTo(236, 518);
  ctx.lineTo(262, 548);
  ctx.lineTo(286, 574);
  ctx.lineTo(278, 616);
  ctx.lineTo(304, 652);
  ctx.lineTo(316, 686);
  ctx.lineTo(298, 785);
  ctx.closePath();
  ctx.fill();

  // Interior diagonal floor joists & hollowed concrete beams visible inside blasted bays
  ctx.save();
  ctx.strokeStyle = '#1B190E';
  ctx.lineWidth = 4.2;
  const interiorBeams: Array<[number, number, number, number]> = [
    [138, 496, 212, 514],
    [76, 564, 246, 592],
    [144, 642, 276, 668],
    [184, 526, 206, 572],
    [224, 588, 256, 648],
  ];
  for (const [x1, y1, x2, y2] of interiorBeams) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(248, 198, 102, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x1, y1 - 2);
    ctx.lineTo(x2, y2 - 2);
    ctx.stroke();
    ctx.strokeStyle = '#1B190E';
    ctx.lineWidth = 4.2;
  }
  ctx.restore();

  // Smoldering ember-orange fire glow flickering inside shattered lower interior bays
  const fireGlow1 = ctx.createRadialGradient(112, 692, 6, 112, 692, 78);
  fireGlow1.addColorStop(0, 'rgba(255, 168, 48, 0.56)');
  fireGlow1.addColorStop(0.45, 'rgba(218, 64, 14, 0.28)');
  fireGlow1.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = fireGlow1;
  ctx.fillRect(20, 610, 190, 150);

  const fireGlow2 = ctx.createRadialGradient(216, 636, 4, 216, 636, 56);
  fireGlow2.addColorStop(0, 'rgba(255, 182, 64, 0.44)');
  fireGlow2.addColorStop(0.55, 'rgba(196, 52, 14, 0.20)');
  fireGlow2.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = fireGlow2;
  ctx.fillRect(150, 575, 130, 120);

  // Irregular war-shattered colonial arch & broken concrete window bays (NOT a uniform grid)
  const addArchedOrShatteredBay = (
    wx: number,
    wy: number,
    ww: number,
    wh: number,
    arched: boolean,
    brokenRight: boolean
  ) => {
    if (arched) {
      ctx.moveTo(wx + rng() * 3, wy + wh * 0.35);
      ctx.quadraticCurveTo(wx + ww * 0.14, wy + 2, wx + ww * 0.52, wy + (rng() - 0.5) * 4);
      ctx.quadraticCurveTo(wx + ww * 0.88, wy + 4, wx + ww - rng() * 3, wy + wh * (brokenRight ? 0.48 : 0.34));
    } else {
      ctx.moveTo(wx + rng() * 4, wy + rng() * 5);
      ctx.lineTo(wx + ww * 0.36, wy + (rng() - 0.5) * 7);
      ctx.lineTo(wx + ww * 0.72, wy + (rng() - 0.5) * 6);
      ctx.lineTo(wx + ww - rng() * 4, wy + rng() * 6);
    }
    ctx.lineTo(wx + ww + (rng() - 0.5) * 4, wy + wh * 0.56);
    ctx.lineTo(wx + ww - rng() * 3, wy + wh - rng() * 4);
    ctx.lineTo(wx + ww * 0.48, wy + wh + (rng() - 0.5) * 6);
    ctx.lineTo(wx + rng() * 3, wy + wh - rng() * 4);
    ctx.closePath();
  };

  const bays: Array<[number, number, number, number, boolean, boolean]> = [
    [14, 456, 36, 46, true, false],
    [68, 462, 42, 46, true, true],
    [128, 474, 38, 42, false, true],
    [14, 526, 40, 52, true, false],
    [74, 528, 44, 52, true, false],
    [136, 534, 48, 48, false, true],
    [202, 556, 34, 42, false, true],
    [16, 602, 42, 56, true, false],
    [76, 600, 46, 56, false, false],
    [142, 606, 44, 52, false, true],
    [214, 620, 34, 44, false, true],
    [22, 676, 52, 74, true, false],
    [94, 674, 48, 72, true, false],
    [164, 680, 42, 66, false, true],
  ];

  // Golden dusty light pouring through empty bays
  for (const [wx, wy, ww, wh] of bays) {
    const beam = ctx.createLinearGradient(wx + ww, wy, wx, wy + wh);
    beam.addColorStop(0, 'rgba(255, 224, 134, 0.34)');
    beam.addColorStop(0.55, 'rgba(218, 128, 38, 0.18)');
    beam.addColorStop(1, 'rgba(12, 16, 10, 0.50)');
    ctx.fillStyle = beam;
    ctx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
  }

  ctx.save();
  // Main crumbling brick-and-stucco facade polygon with jagged roof collapse & stepped lower wing
  ctx.beginPath();
  ctx.moveTo(-12, 792);
  ctx.lineTo(-12, 428);
  ctx.lineTo(22, 424);
  ctx.lineTo(34, 412);
  ctx.lineTo(52, 438);
  ctx.lineTo(74, 426);
  ctx.lineTo(96, 442);
  ctx.lineTo(116, 432);
  ctx.lineTo(142, 460);
  ctx.lineTo(168, 452);
  ctx.lineTo(192, 480);
  ctx.lineTo(208, 476);
  ctx.lineTo(224, 524);
  ctx.lineTo(256, 560);
  ctx.lineTo(248, 604);
  ctx.lineTo(274, 642);
  ctx.lineTo(294, 678);
  ctx.lineTo(286, 792);
  ctx.closePath();

  for (const [wx, wy, ww, wh, arched, brokenRight] of bays) {
    addArchedOrShatteredBay(wx, wy, ww, wh, arched, brokenRight);
  }

  const wallGrad = ctx.createLinearGradient(0, 415, 290, 780);
  wallGrad.addColorStop(0, '#090F09');
  wallGrad.addColorStop(0.5, '#17170E');
  wallGrad.addColorStop(1, '#362815');
  ctx.fillStyle = wallGrad;
  ctx.fill('evenodd');

  // Clip inside the main facade to style weathered stucco, exposed brick patches & blast fractures
  ctx.save();
  ctx.clip('evenodd');

  // Subtle horizontal weathered cornice moldings (broken at blast zones)
  for (const [cy, maxX] of [
    [514, 198],
    [588, 250],
    [664, 278],
  ] as Array<[number, number]>) {
    ctx.fillStyle = 'rgba(246, 198, 102, 0.24)';
    ctx.fillRect(-4, cy, maxX, 2.2);
    ctx.fillStyle = 'rgba(3, 5, 3, 0.85)';
    ctx.fillRect(-4, cy + 2.2, maxX, 3.2);
  }

  // Exposed staggered brick masonry patches revealed under spalled plaster near shell-damaged edges
  const brickPatches: Array<[number, number, number, number]> = [
    [2, 432, 64, 34],
    [118, 466, 72, 44],
    [48, 520, 44, 52],
    [164, 540, 88, 58],
    [8, 594, 52, 42],
    [186, 616, 86, 64],
    [66, 666, 48, 58],
    [206, 690, 72, 54],
  ];

  for (const [px, py, pw, ph] of brickPatches) {
    const bh = 5.4;
    const bw = 12.6;
    for (let row = 0; row * bh < ph; row++) {
      const y = py + row * bh;
      const offset = (row % 2) * (bw * 0.5);
      for (let col = -1; col * bw < pw; col++) {
        const x = px + col * bw + offset;
        // Organic ragged boundary so brick clusters look spalled rather than rectangular decals
        const dx = (x + bw * 0.5 - (px + pw * 0.5)) / (pw * 0.55);
        const dy = (y + bh * 0.5 - (py + ph * 0.5)) / (ph * 0.55);
        if (dx * dx + dy * dy + (rng() - 0.5) * 0.55 > 0.92) continue;

        const shade = rng();
        if (shade > 0.65) {
          ctx.fillStyle = 'rgba(116, 66, 36, 0.58)';
        } else if (shade > 0.3) {
          ctx.fillStyle = 'rgba(72, 42, 22, 0.54)';
        } else {
          ctx.fillStyle = 'rgba(36, 22, 14, 0.58)';
        }
        ctx.fillRect(x + 0.8, y + 0.8, bw - 1.8, bh - 1.7);

        // Warm golden sunlight edge on right/top brick lip near blasted side
        if (x > 110 && rng() > 0.55) {
          ctx.fillStyle = 'rgba(246, 186, 88, 0.24)';
          ctx.fillRect(x + 0.8, y + 0.8, bw - 1.8, 1.0);
        }
      }
    }
  }

  // Deep diagonal structural masonry cracks & bullet-pockmarks
  ctx.strokeStyle = 'rgba(3, 5, 3, 0.88)';
  ctx.lineWidth = 1.6;
  const cracks: Array<[number, number, number, number]> = [
    [54, 444, 72, 476],
    [138, 496, 162, 538],
    [60, 564, 84, 608],
    [176, 586, 206, 628],
    [122, 646, 152, 692],
    [224, 654, 258, 708],
  ];
  for (const [cx1, cy1, cx2, cy2] of cracks) {
    ctx.beginPath();
    ctx.moveTo(cx1, cy1);
    ctx.lineTo((cx1 + cx2) * 0.5 + (rng() - 0.5) * 8, (cy1 + cy2) * 0.5);
    ctx.lineTo(cx2, cy2);
    ctx.stroke();
  }

  // Blast scorch & charred soot halos above shattered bays
  for (const [wx, wy, ww] of bays) {
    const soot = ctx.createRadialGradient(wx + ww * 0.5, wy, 2, wx + ww * 0.5, wy - 14, ww * 0.72);
    soot.addColorStop(0, 'rgba(3, 5, 3, 0.68)');
    soot.addColorStop(1, 'rgba(3, 5, 3, 0)');
    ctx.fillStyle = soot;
    ctx.beginPath();
    ctx.arc(wx + ww * 0.5, wy - 8, ww * 0.72, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore(); // end facade clip

  // Twisted protruding steel rebar rods & dangling concrete chunks
  ctx.strokeStyle = '#0C0F09';
  ctx.lineWidth = 2.4;
  const rebars: Array<[number, number, number, number]> = [
    [34, 412, 46, 386],
    [44, 428, 60, 398],
    [116, 432, 132, 404],
    [168, 452, 186, 424],
    [208, 476, 232, 450],
    [256, 560, 288, 538],
    [274, 642, 306, 622],
    [194, 526, 222, 514],
    [144, 578, 168, 566],
  ];
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of rebars) {
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) / 2 + 5, (y1 + y2) / 2 - 4, x2, y2);
  }
  ctx.stroke();

  // Molten golden rim-lighting catching fractured concrete & brick edges facing the sun
  ctx.strokeStyle = 'rgba(255, 222, 132, 0.84)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(168, 452);
  ctx.lineTo(192, 480);
  ctx.lineTo(208, 476);
  ctx.lineTo(224, 524);
  ctx.lineTo(256, 560);
  ctx.lineTo(248, 604);
  ctx.lineTo(274, 642);
  ctx.lineTo(294, 678);
  ctx.stroke();

  // Diagonal sunlit god-ray beam slicing across shattered left ruin bays
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const ruinRay = ctx.createLinearGradient(300, 510, 32, 748);
  ruinRay.addColorStop(0, 'rgba(255, 226, 146, 0.26)');
  ruinRay.addColorStop(1, 'rgba(255, 194, 86, 0)');
  ctx.fillStyle = ruinRay;
  ctx.beginPath();
  ctx.moveTo(224, 492);
  ctx.lineTo(280, 558);
  ctx.lineTo(96, 756);
  ctx.lineTo(20, 712);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Hanging fractured masonry chunks inside shattered bays
  ctx.fillStyle = '#0E1109';
  for (let i = 0; i < 14; i++) {
    const dx = 28 + rng() * 232;
    const dy = 472 + rng() * 212;
    ctx.beginPath();
    ctx.moveTo(dx, dy);
    ctx.lineTo(dx + 14 + rng() * 14, dy + 3);
    ctx.lineTo(dx + 8, dy + 12 + rng() * 12);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Artillery-splintered burnt tree trunks & ragged canopies obscuring the lower ruin base
  ctx.save();
  ctx.fillStyle = '#0D120A';
  const brokenTrunks: Array<[number, number, number, number]> = [
    [22, 764, 34, 674],
    [68, 766, 58, 686],
    [308, 774, 324, 704],
  ];
  for (const [bx, by, tx, ty] of brokenTrunks) {
    ctx.beginPath();
    ctx.moveTo(bx - 5, by);
    ctx.lineTo(tx - 2, ty);
    ctx.lineTo(tx + 3, ty - 6);
    ctx.lineTo(bx + 5, by);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const drawCanopyCluster = (startX: number, endX: number, baseLine: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(startX, 935);
    for (let x = startX; x <= endX; x += 22) {
      const r = 20 + rng() * 16;
      const cy = baseLine + (x / 320) * 34 - rng() * 14;
      ctx.arc(x, cy, r, Math.PI, 0, false);
    }
    ctx.lineTo(endX + 18, 935);
    ctx.closePath();
    ctx.fill();
  };

  drawCanopyCluster(-12, 315, 748, '#171C11');
  drawCanopyCluster(-12, 325, 766, '#081008');
  ctx.restore();
}

// 5. ARCHITECTURAL JATIYA SMRITI SOUDHO (NATIONAL MARTYRS' MEMORIAL) & WOODLAND CANOPY
function drawMartyrsMemorial(ctx: CanvasRenderingContext2D, rng: () => number): void {
  const apexX = 912;
  const baseY = 758;
  const planes = [
    { h: 102, w: 176 },
    { h: 132, w: 152 },
    { h: 162, w: 128 },
    { h: 194, w: 104 },
    { h: 226, w: 80 },
    { h: 256, w: 54 },
    { h: 288, w: 28 },
  ];

  // Intense radiant golden-amber halo behind the monument spires
  const haze = ctx.createRadialGradient(apexX, 640, 20, apexX, 640, 275);
  haze.addColorStop(0, 'rgba(255, 234, 166, 0.62)');
  haze.addColorStop(0.5, 'rgba(238, 174, 74, 0.26)');
  haze.addColorStop(1, 'rgba(232, 174, 82, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(640, 395, 440, 390);

  ctx.save();
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i];
    const topY = baseY - p.h;
    const innerSpan = i === planes.length - 1 ? 0 : planes[i + 1].w * 0.28;

    if (i > 0) {
      ctx.fillStyle = 'rgba(8, 12, 7, 0.72)';
      ctx.beginPath();
      ctx.moveTo(apexX, topY - 2);
      ctx.lineTo(apexX - p.w - 3, baseY);
      ctx.lineTo(apexX - p.w + 4, baseY);
      ctx.closePath();
      ctx.fill();
    }

    const leftGrad = ctx.createLinearGradient(apexX - p.w, baseY, apexX, topY);
    leftGrad.addColorStop(0, '#725D3A');
    leftGrad.addColorStop(0.52, '#BA9E64');
    leftGrad.addColorStop(1, '#F6DF9E');
    ctx.fillStyle = leftGrad;
    ctx.beginPath();
    ctx.moveTo(apexX, topY);
    ctx.lineTo(apexX - p.w, baseY);
    ctx.lineTo(apexX - innerSpan, baseY);
    ctx.closePath();
    ctx.fill();

    const rightGrad = ctx.createLinearGradient(apexX, topY, apexX + p.w, baseY);
    rightGrad.addColorStop(0, '#40402A');
    rightGrad.addColorStop(0.45, '#1B2115');
    rightGrad.addColorStop(1, '#090E08');
    ctx.fillStyle = rightGrad;
    ctx.beginPath();
    ctx.moveTo(apexX, topY);
    ctx.lineTo(apexX + innerSpan, baseY);
    ctx.lineTo(apexX + p.w, baseY);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 236, 178, 0.26)';
    ctx.lineWidth = 0.85;
    for (let s = 1; s <= 4; s++) {
      const t = s / 5;
      const sx1 = apexX - p.w * t;
      const sy1 = topY + p.h * t;
      const sx2 = apexX - innerSpan * t;
      ctx.beginPath();
      ctx.moveTo(sx1, sy1);
      ctx.lineTo(sx2, sy1);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255, 236, 172, 0.86)';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(apexX - p.w, baseY);
    ctx.lineTo(apexX, topY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(4, 8, 4, 0.88)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(apexX, topY);
    ctx.lineTo(apexX + p.w, baseY);
    ctx.stroke();
  }

  ctx.fillStyle = '#2B2B1E';
  ctx.fillRect(apexX - 190, baseY - 6, 380, 14);
  ctx.fillStyle = 'rgba(245, 214, 144, 0.48)';
  ctx.fillRect(apexX - 190, baseY - 6, 190, 2.2);

  const treeLayers = [
    { base: 752, color: '#1E2214', rim: 'rgba(246, 192, 92, 0.30)' },
    { base: 774, color: '#11170E', rim: 'rgba(232, 176, 82, 0.16)' },
    { base: 798, color: '#070F07', rim: 'rgba(0,0,0,0)' },
  ];
  for (let layer = 0; layer < treeLayers.length; layer++) {
    const tl = treeLayers[layer];
    ctx.fillStyle = tl.color;
    ctx.beginPath();
    ctx.moveTo(722, 920);
    for (let x = 728; x <= 1090; x += 20) {
      const r = 18 + rng() * 15;
      const lift = x > 970 ? 28 : 0;
      const cy = tl.base - lift - rng() * 16;
      ctx.arc(x, cy, r, Math.PI, 0, false);
    }
    ctx.lineTo(1092, 920);
    ctx.closePath();
    ctx.fill();

    if (layer === 0) {
      ctx.strokeStyle = tl.rim;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawHorizonMist(ctx: CanvasRenderingContext2D): void {
  // Distant battlefield wreckage & rising battle smoke veiled in the golden horizon haze
  ctx.save();

  // Left-midground disabled military vehicle / tank wreck silhouette burning in the mist
  const wreckFire = ctx.createRadialGradient(322, 756, 4, 322, 756, 56);
  wreckFire.addColorStop(0, 'rgba(255, 164, 48, 0.42)');
  wreckFire.addColorStop(0.5, 'rgba(196, 56, 14, 0.18)');
  wreckFire.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = wreckFire;
  ctx.beginPath();
  ctx.arc(322, 756, 56, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(26, 22, 12, 0.72)';
  ctx.beginPath();
  ctx.moveTo(278, 780);
  ctx.lineTo(286, 758);
  ctx.lineTo(306, 754);
  ctx.lineTo(316, 742);
  ctx.lineTo(342, 744);
  ctx.lineTo(352, 758);
  ctx.lineTo(366, 764);
  ctx.lineTo(364, 782);
  ctx.closePath();
  ctx.fill();
  // Elevated broken cannon barrel
  ctx.strokeStyle = 'rgba(26, 22, 12, 0.72)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(336, 748);
  ctx.lineTo(372, 728);
  ctx.stroke();

  // Curling smoke column from distant battlefield wreck
  for (let i = 0; i < 8; i++) {
    const sx = 318 - i * 8;
    const sy = 738 - i * 18;
    const sr = 16 + i * 7;
    const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, sr);
    sg.addColorStop(0, 'rgba(24, 20, 12, 0.28)');
    sg.addColorStop(1, 'rgba(24, 20, 12, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Right-side distant splintered burnt trees & mortar smoke near monument treeline
  ctx.fillStyle = 'rgba(22, 20, 11, 0.65)';
  ctx.beginPath();
  ctx.moveTo(714, 774);
  ctx.lineTo(722, 720);
  ctx.lineTo(732, 738);
  ctx.lineTo(727, 774);
  ctx.closePath();
  ctx.fill();

  const mist = ctx.createLinearGradient(0, 650, 0, 932);
  mist.addColorStop(0, 'rgba(255, 208, 112, 0)');
  mist.addColorStop(0.38, 'rgba(255, 206, 108, 0.58)');
  mist.addColorStop(0.68, 'rgba(218, 136, 44, 0.34)');
  mist.addColorStop(1, 'rgba(18, 22, 12, 0)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, 650, POSTER_WIDTH, 282);

  // Blazing heroic light core glowing behind central freedom fighter & raised flag
  const fireCore = ctx.createRadialGradient(540, 775, 25, 540, 775, 385);
  fireCore.addColorStop(0, 'rgba(255, 234, 156, 0.42)');
  fireCore.addColorStop(0.55, 'rgba(232, 134, 38, 0.18)');
  fireCore.addColorStop(1, 'rgba(232, 134, 38, 0)');
  ctx.fillStyle = fireCore;
  ctx.fillRect(140, 540, 800, 360);
  ctx.restore();
}


// 6. PAINTERLY REAL EVERYDAY PEOPLE (CIVILIAN CLOTHING: SHIRTS, PANJABIS, LUNGIS, NATURAL HAIR & HUMAN GESTURES)
type FighterPose =
  | 'fist-up'
  | 'cheer-both'
  | 'wave-scarf'
  | 'point-up'
  | 'stride-forward'
  | 'hand-on-hip';

type CivilianOutfit = 'shirt-pants' | 'kurta-lungi' | 'panjabi-pants' | 'tee-pants';

interface FighterOpts {
  x: number;
  y: number;
  scale: number;
  pose: FighterPose;
  outfit?: CivilianOutfit;
  facing: 1 | -1;
  baseColor: string;
  midColor: string;
  rimColor: string;
  rimAlpha: number;
  headTilt?: number;
  hasBandana?: boolean;
  sunDir?: number;
  hazeVeil?: number;
}

// True 3D heightfield normal-mapped chiaroscuro, cloth-fold bump lighting & golden Fresnel rim shader
function shadeHumanBuffer(
  buf: HTMLCanvasElement,
  posterOffsetX: number,
  posterOffsetY: number,
  scaleFactor: number,
  fbm: (x: number, y: number, octaves?: number) => number,
  options: {
    sunX?: number;
    sunY?: number;
    rimPower?: number;
    warmth?: number;
    hazeVeil?: number;
    grainStrength?: number;
    flipX?: boolean;
    scaleInv?: number;
    keyStrength?: number;
  } = {}
): void {
  const bCtx = buf.getContext('2d');
  if (!bCtx) return;
  const w = buf.width;
  const h = buf.height;
  const img = bCtx.getImageData(0, 0, w, h);
  const data = img.data;
  const len = w * h;

  const {
    sunX = 540,
    sunY = 415,
    rimPower = 0.92,
    warmth = 0.85,
    hazeVeil = 0,
    grainStrength = 0.9,
    flipX = false,
    scaleInv = 1,
    keyStrength = 1.0,
  } = options;

  const alpha = new Float32Array(len);
  for (let i = 0; i < len; i++) alpha[i] = data[i * 4 + 3] / 255;

  // Dual-scale separable box blur:
  // 1) Broad cylindrical volume heightfield (rBroad) for realistic 3D torso/limb roundness
  // 2) Crisp edge-proximity field (rEdge) for razor-sharp backlit golden rim catchlights
  const rBroad = Math.max(3, Math.min(10, Math.round(6.2 * scaleFactor)));
  const rEdge = Math.max(1, Math.min(4, Math.round(2.3 * scaleFactor)));
  const tempA = new Float32Array(len);
  const blurBroad = new Float32Array(len);
  const blurEdge = new Float32Array(len);

  const boxBlur = (src: Float32Array, dst: Float32Array, rad: number) => {
    const invSpan = 1 / (rad * 2 + 1);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -rad; k <= rad; k++) {
          const sx = x + k < 0 ? 0 : x + k >= w ? w - 1 : x + k;
          sum += src[row + sx];
        }
        tempA[row + x] = sum * invSpan;
      }
    }
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -rad; k <= rad; k++) {
          const sy = y + k < 0 ? 0 : y + k >= h ? h - 1 : y + k;
          sum += tempA[sy * w + x];
        }
        dst[row + x] = sum * invSpan;
      }
    }
  };

  boxBlur(alpha, blurBroad, rBroad);
  boxBlur(alpha, blurEdge, rEdge);

  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const a = alpha[idx];
      if (a <= 0.015) continue;

      const pIdx = idx * 4;
      let cr = data[pIdx];
      let cg = data[pIdx + 1];
      let cb = data[pIdx + 2];

      const gx = blurBroad[idx - 1] - blurBroad[idx + 1];
      const gy = blurBroad[idx - w] - blurBroad[idx + w];
      const gEdgeX = blurEdge[idx - 1] - blurEdge[idx + 1];
      const gEdgeY = blurEdge[idx - w] - blurEdge[idx + w];

      const px = posterOffsetX + (flipX ? -x : x) * scaleInv;
      const py = posterOffsetY + y * scaleInv;

      // Cloth & muscle surface relief bump
      const foldBase = fbm(px * 0.085, py * 0.11, 3);
      const foldDx = fbm((px + 3) * 0.085, py * 0.11, 2) - foldBase;
      const foldDy = fbm(px * 0.085, (py + 3) * 0.11, 2) - foldBase;
      const weave = fbm(px * 0.16, py * 0.16, 3) - 0.5;
      const fine = fbm(px * 0.42, py * 0.42, 2) - 0.5;

      const rawNx = (flipX ? -gx : gx) * 1.45 + (flipX ? -gEdgeX : gEdgeX) * 0.55 + foldDx * 0.54;
      const rawNy = gy * 1.45 + gEdgeY * 0.55 + foldDy * 0.54;
      const gLen = Math.hypot(rawNx, rawNy) + 1e-4;
      const nx = rawNx / gLen;
      const ny = rawNy / gLen;

      const dxSun = sunX - px;
      const dySun = sunY - py;
      const dSun = Math.hypot(dxSun, dySun) + 1e-4;
      const sx = dxSun / dSun;
      const sy = dySun / dSun;

      const sunDot = nx * sx + ny * sy;
      const edgeProx = Math.max(0, 1 - blurEdge[idx]);
      const fresnel = Math.pow(Math.min(1, edgeProx * 2.25), 1.25);

      const texMod = 1 + (weave * 0.34 + fine * 0.16) * grainStrength;
      cr *= texMod;
      cg *= texMod;
      cb *= texMod;

      // Chiaroscuro shadow depth for planes facing away from sun (real photographic contrast)
      const coreShadow = Math.max(0, -sunDot - 0.10) * Math.min(1, blurBroad[idx] * 1.45);
      if (coreShadow > 0.02) {
        const sMix = Math.min(0.46, coreShadow * 0.54);
        cr = cr * (1 - sMix) + 11 * sMix;
        cg = cg * (1 - sMix) + 9 * sMix;
        cb = cb * (1 - sMix) + 5 * sMix;
      }

      // Volumetric 3D wrap key-light across sunlit everyday cotton fabric & warm bronze skin
      const upSky = Math.max(0, 0.55 - ny * 0.65);
      const innerDepth = Math.min(1, blurBroad[idx] * 1.28);
      const wrapLight =
        Math.max(0, sunDot * 0.72 + upSky * 0.28 + 0.12) *
        innerDepth *
        (0.32 + warmth * 0.48) *
        keyStrength;
      if (wrapLight > 0.02) {
        const clothFold = 0.84 + weave * 0.38;
        const wMix = Math.min(0.68, wrapLight * clothFold * (0.54 + rimPower * 0.36));
        cr = cr * (1 - wMix) + 162 * wMix;
        cg = cg * (1 - wMix) + 96 * wMix;
        cb = cb * (1 - wMix) + 46 * wMix;
      }

      // Incandescent fiery crimson-amber & golden rim halo from the blazing red fireball behind
      const sunAlign = Math.max(0.22, sunDot * 0.58 + 0.46);
      const dirWrap = Math.min(1, upSky * 0.52 + sunAlign * 0.70);
      const rim = Math.min(1, fresnel * dirWrap * rimPower * (0.88 + weave * 0.38));
      if (rim > 0.01) {
        const hot = Math.max(0, rim - 0.30) * 1.58;
        const rimR = Math.min(255, 252 + hot * 3);
        const rimG = Math.min(234, 152 + hot * 72);
        const rimB = Math.min(144, 58 + hot * 76);
        const blend = Math.min(0.96, rim * (0.72 + warmth * 0.28));
        cr = cr * (1 - blend) + rimR * blend;
        cg = cg * (1 - blend) + rimG * blend;
        cb = cb * (1 - blend) + rimB * blend;
      }

      // Golden atmospheric dust veil blending distant & lower silhouettes seamlessly
      if (hazeVeil > 0) {
        const legFactor = Math.max(0, Math.min(1, (py - 735) / 160));
        const hazeAmt = Math.min(0.88, hazeVeil * (0.46 + legFactor * 0.54));
        cr = cr * (1 - hazeAmt) + 242 * hazeAmt;
        cg = cg * (1 - hazeAmt) + 186 * hazeAmt;
        cb = cb * (1 - hazeAmt) + 92 * hazeAmt;
      }

      data[pIdx] = Math.max(0, Math.min(255, cr));
      data[pIdx + 1] = Math.max(0, Math.min(255, cg));
      data[pIdx + 2] = Math.max(0, Math.min(255, cb));
    }
  }

  bCtx.putImageData(img, 0, 0);
}

// Helper: paint a soft volumetric cloth/muscle fold wedge (lit ridge + cast shadow, zero cartoon stroke lines)
function paintClothFold(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  width: number,
  litColor: string,
  shadowColor: string,
  shiftY = 2.5
): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = shadowColor;
  ctx.shadowBlur = width * 1.05;
  ctx.shadowOffsetY = shiftY;
  ctx.strokeStyle = litColor;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.stroke();
  ctx.restore();
}

function drawNaturalFighter(
  ctx: CanvasRenderingContext2D,
  opts: FighterOpts,
  fbm: (x: number, y: number, octaves?: number) => number
): void {
  const {
    x,
    y,
    scale,
    pose,
    outfit = 'shirt-pants',
    facing,
    baseColor,
    midColor,
    rimColor,
    rimAlpha,
    headTilt = -0.06,
    hasBandana = false,
    sunDir = 1,
    hazeVeil = 0,
  } = opts;

  const bufW = 216;
  const bufH = 268;
  const ox = 108;
  const oy = 248;
  const buf = document.createElement('canvas');
  buf.width = bufW;
  buf.height = bufH;
  const bCtx = buf.getContext('2d');
  if (!bCtx) return;

  bCtx.save();
  bCtx.translate(ox, oy);

  const leanX =
    pose === 'cheer-both'
      ? 1
      : pose === 'fist-up'
        ? 3
        : pose === 'wave-scarf'
          ? 4
          : pose === 'stride-forward'
            ? 6
            : pose === 'point-up'
              ? 3
              : 1;
  const hipX = leanX * 0.3;
  const hipY = -88;
  const waistY = -105;
  const shY = -143;

  const body = new Path2D();

  // Lower body: varied civilian silhouettes (draped folded Bengali lungi OR everyday relaxed trousers)
  if (outfit === 'kurta-lungi') {
    // Traditional wrapped Bengali lungi skirt falling to ankles + natural bare/sandaled feet
    body.moveTo(hipX - 16, waistY + 4);
    body.bezierCurveTo(hipX - 21, -76, hipX - 24, -44, hipX - 22, -14);
    body.lineTo(hipX - 20, -10);
    body.lineTo(hipX - 24, 1);
    body.lineTo(hipX - 7, 1);
    body.lineTo(hipX - 9, -11);
    body.quadraticCurveTo(hipX + 2, -13, hipX + 11, -10);
    body.lineTo(hipX + 11, 1);
    body.lineTo(hipX + 27, 1);
    body.lineTo(hipX + 22, -11);
    body.bezierCurveTo(hipX + 25, -42, hipX + 23, -74, hipX + 17, waistY + 4);
  } else if (pose === 'stride-forward' || pose === 'wave-scarf') {
    // Everyday casual trousers in natural wide stride
    body.moveTo(hipX - 16, hipY);
    body.bezierCurveTo(hipX - 21, -66, hipX - 24, -44, hipX - 23, -21);
    body.bezierCurveTo(hipX - 23, -12, hipX - 24, -6, hipX - 26, -3);
    body.lineTo(hipX - 29, 1);
    body.lineTo(hipX - 11, 1);
    body.lineTo(hipX - 13, -9);
    body.bezierCurveTo(hipX - 10, -28, hipX - 4, -52, hipX + 1, -76);
    body.bezierCurveTo(hipX + 7, -54, hipX + 11, -30, hipX + 11, -7);
    body.lineTo(hipX + 10, 1);
    body.lineTo(hipX + 28, 1);
    body.lineTo(hipX + 26, -4);
    body.lineTo(hipX + 22, -10);
    body.bezierCurveTo(hipX + 25, -32, hipX + 25, -52, hipX + 21, -72);
    body.bezierCurveTo(hipX + 19, -79, hipX + 18, -85, hipX + 17, hipY);
  } else {
    // Relaxed everyday civilian slacks / chinos
    body.moveTo(hipX - 17, hipY);
    body.bezierCurveTo(hipX - 20, -66, hipX - 21, -45, hipX - 19, -20);
    body.bezierCurveTo(hipX - 19, -12, hipX - 19, -6, hipX - 21, -3);
    body.lineTo(hipX - 23, 1);
    body.lineTo(hipX - 6, 1);
    body.lineTo(hipX - 8, -9);
    body.bezierCurveTo(hipX - 5, -30, hipX - 3, -52, hipX + 1, -77);
    body.bezierCurveTo(hipX + 6, -52, hipX + 8, -30, hipX + 8, -7);
    body.lineTo(hipX + 7, 1);
    body.lineTo(hipX + 25, 1);
    body.lineTo(hipX + 24, -4);
    body.lineTo(hipX + 19, -10);
    body.bezierCurveTo(hipX + 22, -32, hipX + 22, -51, hipX + 19, -71);
    body.bezierCurveTo(hipX + 18, -79, hipX + 17, -85, hipX + 17, hipY);
  }
  body.closePath();

  // Upper body: relaxed everyday cotton shirt, panjabi kurta tunic, or simple tee (natural human shoulder slope)
  const torso = new Path2D();
  const shL = leanX - 19.5;
  const shR = leanX + 19.5;
  const hemY = outfit === 'panjabi-pants' ? hipY + 26 : outfit === 'kurta-lungi' ? hipY + 12 : hipY + 4;
  const hemSpread = outfit === 'panjabi-pants' ? 23 : 19;

  torso.moveTo(hipX - hemSpread, hemY);
  torso.bezierCurveTo(hipX - 17, hipY - 4, leanX - 14.5, waistY + 4, leanX - 14.5, waistY - 2);
  torso.bezierCurveTo(leanX - 16, waistY - 14, shL, shY + 13, shL + 1, shY + 5);
  torso.bezierCurveTo(shL + 6, shY - 2, leanX - 8, shY - 6, leanX - 5.5, shY - 12);
  torso.lineTo(leanX - 5, shY - 20);
  torso.lineTo(leanX + 6.5, shY - 19);
  torso.lineTo(leanX + 7, shY - 11);
  torso.bezierCurveTo(leanX + 10.5, shY - 6, shR - 6, shY - 2, shR - 1, shY + 6);
  torso.bezierCurveTo(shR, shY + 14, leanX + 16, waistY - 14, leanX + 14.5, waistY - 2);
  torso.bezierCurveTo(leanX + 15.5, waistY + 4, hipX + 18, hipY - 4, hipX + hemSpread, hemY);
  torso.bezierCurveTo(hipX + 8, hemY + 4, hipX - 8, hemY + 4, hipX - hemSpread, hemY);
  torso.closePath();
  body.addPath(torso);

  // Sculpted real human head + jaw + nose + natural tousled/wavy hair (no military caps)
  const headCx = leanX + 1.5;
  const headCy = shY - 27;
  const headPath = new Path2D();
  const cosH = Math.cos(headTilt);
  const sinH = Math.sin(headTilt);
  const hx = (lx: number, ly: number) => headCx + lx * cosH - ly * sinH;
  const hy = (lx: number, ly: number) => headCy + lx * sinH + ly * cosH;

  headPath.moveTo(hx(-7.5, 7.5), hy(-7.5, 7.5));
  headPath.bezierCurveTo(hx(-10.5, 0), hy(-10.5, 0), hx(-10.5, -9.5), hy(-10.5, -9.5), hx(-1, -12), hy(-1, -12));
  headPath.bezierCurveTo(hx(5.5, -12), hy(5.5, -12), hx(8.5, -8.5), hy(8.5, -8.5), hx(8.8, -5.2), hy(8.8, -5.2));
  headPath.lineTo(hx(9.2, -2.5), hy(9.2, -2.5));
  headPath.bezierCurveTo(hx(10.5, -0.4), hy(10.5, -0.4), hx(11.8, 1.5), hy(11.8, 1.5), hx(9.4, 3.4), hy(9.4, 3.4));
  headPath.bezierCurveTo(hx(9.8, 5.6), hy(9.8, 5.6), hx(9.2, 7.8), hy(9.2, 7.8), hx(7.2, 9.0), hy(7.2, 9.0));
  headPath.bezierCurveTo(hx(4, 10.2), hy(4, 10.2), hx(-2, 9.5), hy(-2, 9.5), hx(-7.5, 7.5), hy(-7.5, 7.5));
  headPath.closePath();
  body.addPath(headPath);

  const hair = new Path2D();
  hair.moveTo(hx(-8.5, 2.5), hy(-8.5, 2.5));
  hair.bezierCurveTo(hx(-11.8, -5), hy(-11.8, -5), hx(-7.5, -13.5), hy(-7.5, -13.5), hx(1.8, -13.2), hy(1.8, -13.2));
  hair.bezierCurveTo(hx(6.8, -12.8), hy(6.8, -12.8), hx(9.8, -8), hy(9.8, -8), hx(6.5, -5), hy(6.5, -5));
  hair.bezierCurveTo(hx(1, -7.2), hy(1, -7.2), hx(-4, -5), hy(-4, -5), hx(-8.5, 2.5), hy(-8.5, 2.5));
  hair.closePath();
  body.addPath(hair);

  if (hasBandana) {
    const tail = new Path2D();
    tail.moveTo(hx(-9, -4), hy(-9, -4));
    tail.quadraticCurveTo(hx(-17, -2), hy(-17, -2), hx(-21, 4), hy(-21, 4));
    tail.quadraticCurveTo(hx(-14, 2), hy(-14, 2), hx(-8, -1), hy(-8, -1));
    tail.closePath();
    body.addPath(tail);
  }

  // Expressive human arms & hands (varied everyday civilian gestures, zero weapons)
  const arms = new Path2D();

  if (pose === 'fist-up') {
    arms.moveTo(shL + 4, shY + 3);
    arms.bezierCurveTo(shL - 11, shY - 2, shL - 15, shY - 16, shL - 14, shY - 26);
    arms.lineTo(shL - 11, shY - 28);
    arms.bezierCurveTo(shL - 11, shY - 40, shL - 10, shY - 54, shL - 9, shY - 62);
    arms.lineTo(shL - 11, shY - 69);
    arms.bezierCurveTo(shL - 10, shY - 74, shL - 2, shY - 74, shL, shY - 69);
    arms.lineTo(shL + 1, shY - 61);
    arms.bezierCurveTo(shL - 1, shY - 48, shL - 2, shY - 36, shL, shY - 25);
    arms.lineTo(shL + 2, shY - 22);
    arms.bezierCurveTo(shL + 3, shY - 10, shL + 6, shY + 5, shL + 8, shY + 13);
    arms.closePath();

    arms.moveTo(shR - 3, shY + 4);
    arms.bezierCurveTo(shR + 9, shY + 12, shR + 13, shY + 26, shR + 13, shY + 46);
    arms.lineTo(shR + 12, shY + 56);
    arms.lineTo(shR + 5, shY + 54);
    arms.bezierCurveTo(shR + 3, shY + 38, shR + 1, shY + 24, shR - 5, shY + 14);
    arms.closePath();
  } else if (pose === 'cheer-both') {
    // Both arms raised high in joyful Victory Day celebration
    arms.moveTo(shL + 4, shY + 3);
    arms.bezierCurveTo(shL - 12, shY - 4, shL - 16, shY - 24, shL - 14, shY - 54);
    arms.lineTo(shL - 15, shY - 63);
    arms.bezierCurveTo(shL - 13, shY - 69, shL - 5, shY - 68, shL - 4, shY - 61);
    arms.bezierCurveTo(shL - 4, shY - 42, shL - 2, shY - 22, shL + 7, shY + 12);
    arms.closePath();

    arms.moveTo(shR - 4, shY + 3);
    arms.bezierCurveTo(shR + 12, shY - 4, shR + 16, shY - 26, shR + 13, shY - 56);
    arms.lineTo(shR + 14, shY - 66);
    arms.bezierCurveTo(shR + 11, shY - 71, shR + 4, shY - 70, shR + 3, shY - 63);
    arms.bezierCurveTo(shR + 4, shY - 42, shR + 2, shY - 22, shR - 6, shY + 12);
    arms.closePath();
  } else if (pose === 'wave-scarf') {
    // Right arm thrust up waving a fluttering cloth gamchha / victory scarf
    arms.moveTo(shR - 4, shY + 3);
    arms.bezierCurveTo(shR + 12, shY - 5, shR + 14, shY - 24, shR + 10, shY - 52);
    arms.lineTo(shR + 3, shY - 56);
    arms.lineTo(shR + 1, shY - 46);
    arms.bezierCurveTo(shR + 2, shY - 26, shR - 2, shY - 10, shR - 6, shY + 13);
    arms.closePath();

    // Fluttering cloth scarf trailing from raised hand
    arms.moveTo(shR + 7, shY - 54);
    arms.bezierCurveTo(shR + 28, shY - 64, shR + 44, shY - 48, shR + 58, shY - 58);
    arms.bezierCurveTo(shR + 46, shY - 38, shR + 28, shY - 46, shR + 8, shY - 45);
    arms.closePath();

    arms.moveTo(shL + 3, shY + 4);
    arms.bezierCurveTo(shL - 9, shY + 13, shL - 12, shY + 26, shL - 11, shY + 46);
    arms.lineTo(shL - 4, shY + 46);
    arms.bezierCurveTo(shL - 3, shY + 28, shL - 1, shY + 17, shL + 6, shY + 13);
    arms.closePath();
  } else if (pose === 'point-up') {
    // Arm extended diagonally upward pointing toward the waving flag
    arms.moveTo(shR - 4, shY + 3);
    arms.bezierCurveTo(shR + 12, shY - 4, shR + 22, shY - 18, shR + 30, shY - 34);
    arms.lineTo(shR + 34, shY - 40);
    arms.lineTo(shR + 26, shY - 42);
    arms.bezierCurveTo(shR + 16, shY - 24, shR + 8, shY - 12, shR - 5, shY + 12);
    arms.closePath();

    arms.moveTo(shL + 3, shY + 4);
    arms.bezierCurveTo(shL - 9, shY + 13, shL - 11, shY + 27, shL - 10, shY + 46);
    arms.lineTo(shL - 3, shY + 46);
    arms.bezierCurveTo(shL - 3, shY + 28, shL, shY + 17, shL + 6, shY + 13);
    arms.closePath();
  } else if (pose === 'hand-on-hip') {
    arms.moveTo(shL + 3, shY + 4);
    arms.bezierCurveTo(shL - 12, shY + 14, shL - 14, shY + 26, shL - 4, shY + 37);
    arms.lineTo(shL + 1, shY + 33);
    arms.bezierCurveTo(shL - 4, shY + 24, shL - 3, shY + 16, shL + 6, shY + 13);
    arms.closePath();

    arms.moveTo(shR - 3, shY + 4);
    arms.bezierCurveTo(shR + 10, shY + 13, shR + 12, shY + 27, shR + 11, shY + 48);
    arms.lineTo(shR + 4, shY + 47);
    arms.bezierCurveTo(shR + 4, shY + 29, shR + 1, shY + 17, shR - 5, shY + 13);
    arms.closePath();
  } else {
    // Natural striding civilian arms
    arms.moveTo(shL + 3, shY + 4);
    arms.bezierCurveTo(shL - 9, shY + 13, shL - 13, shY + 27, shL - 11, shY + 46);
    arms.lineTo(shL - 4, shY + 44);
    arms.bezierCurveTo(shL - 4, shY + 28, shL, shY + 17, shL + 6, shY + 13);
    arms.closePath();

    arms.moveTo(shR - 3, shY + 4);
    arms.bezierCurveTo(shR + 10, shY + 12, shR + 14, shY + 25, shR + 13, shY + 42);
    arms.lineTo(shR + 6, shY + 41);
    arms.bezierCurveTo(shR + 5, shY + 26, shR + 1, shY + 17, shR - 5, shY + 13);
    arms.closePath();
  }
  body.addPath(arms);

  const bodyGrad = bCtx.createLinearGradient(
    sunDir > 0 ? -34 : 34,
    -178,
    sunDir > 0 ? 36 : -36,
    -8
  );
  bodyGrad.addColorStop(0, baseColor);
  bodyGrad.addColorStop(0.52, baseColor);
  bodyGrad.addColorStop(0.84, midColor);
  bodyGrad.addColorStop(1, rimColor);

  bCtx.fillStyle = bodyGrad;
  bCtx.fill(body);

  // Soft volumetric 3D internal planes & everyday civilian cloth folds clipped inside silhouette
  bCtx.save();
  bCtx.clip(body);

  if (rimAlpha > 0) {
    const keyPlane = bCtx.createRadialGradient(
      leanX + sunDir * 8,
      shY + 10,
      4,
      leanX + sunDir * 4,
      shY + 26,
      58
    );
    keyPlane.addColorStop(0, `rgba(216, 134, 62, ${rimAlpha * 0.46})`);
    keyPlane.addColorStop(0.55, `rgba(116, 68, 30, ${rimAlpha * 0.25})`);
    keyPlane.addColorStop(1, 'rgba(0, 0, 0, 0)');
    bCtx.fillStyle = keyPlane;
    bCtx.fillRect(-52, -195, 104, 130);

    const facePlane = bCtx.createRadialGradient(
      hx(sunDir * 4, -1),
      hy(sunDir * 4, -1),
      2,
      headCx,
      headCy,
      17
    );
    facePlane.addColorStop(0, `rgba(238, 154, 74, ${rimAlpha * 0.60})`);
    facePlane.addColorStop(1, 'rgba(0, 0, 0, 0)');
    bCtx.fillStyle = facePlane;
    bCtx.fillRect(headCx - 22, headCy - 22, 44, 44);

    // Subtle shadowed eye socket for lifelike profile depth
    bCtx.fillStyle = 'rgba(4, 5, 3, 0.65)';
    bCtx.beginPath();
    bCtx.ellipse(hx(4, -2.5), hy(4, -2.5), 2.2, 1.4, 0, 0, Math.PI * 2);
    bCtx.fill();

    // Open V-neck collar / collarbone tone (real casual shirt/panjabi, not buttoned uniform)
    bCtx.fillStyle = `rgba(176, 106, 52, ${rimAlpha * 0.48})`;
    bCtx.beginPath();
    bCtx.moveTo(leanX - 5, shY - 12);
    bCtx.lineTo(leanX + 1, shY + 6);
    bCtx.lineTo(leanX + 7, shY - 11);
    bCtx.closePath();
    bCtx.fill();

    if (outfit === 'kurta-lungi') {
      // Soft vertical wrap folds on traditional folded Bengali lungi
      paintClothFold(
        bCtx,
        hipX + sunDir * 4,
        waistY + 8,
        hipX + sunDir * 6,
        -52,
        hipX + sunDir * 5,
        -14,
        4.6,
        `rgba(208, 132, 58, ${rimAlpha * 0.48})`,
        'rgba(4, 5, 3, 0.72)',
        2
      );
      paintClothFold(
        bCtx,
        hipX - sunDir * 6,
        waistY + 12,
        hipX - sunDir * 9,
        -54,
        hipX - sunDir * 10,
        -16,
        4.0,
        `rgba(164, 98, 44, ${rimAlpha * 0.34})`,
        'rgba(4, 5, 3, 0.72)',
        2
      );
    } else {
      // Soft draped trouser folds on sunlit thighs & shins
      paintClothFold(
        bCtx,
        hipX + sunDir * 6,
        hipY + 10,
        hipX + sunDir * 12,
        -54,
        hipX + sunDir * 10,
        -26,
        4.2,
        `rgba(208, 134, 58, ${rimAlpha * 0.48})`,
        'rgba(4, 5, 3, 0.68)',
        2
      );
      paintClothFold(
        bCtx,
        hipX - sunDir * 5,
        hipY + 14,
        hipX - sunDir * 11,
        -58,
        hipX - sunDir * 12,
        -28,
        3.6,
        `rgba(164, 102, 44, ${rimAlpha * 0.32})`,
        'rgba(4, 5, 3, 0.68)',
        2
      );
    }
  }

  bCtx.restore();
  bCtx.restore();

  shadeHumanBuffer(buf, x - ox * scale * facing, y - oy * scale, scale, fbm, {
    sunX: 540,
    sunY: 415,
    rimPower: 0.48 + rimAlpha * 0.88,
    warmth: 0.88,
    hazeVeil,
    grainStrength: 0.84,
    flipX: facing === -1,
    scaleInv: scale,
    keyStrength: Math.max(0.55, 1 - hazeVeil * 0.55),
  });

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * facing, scale);
  ctx.drawImage(buf, -ox, -oy);
  ctx.restore();
}

// Bespoke Foreground Left Hero (Real everyday Bangladeshi youth in casual rolled-sleeve shirt & trousers raising his clenched fist in victory)
function drawLeftHero(
  ctx: CanvasRenderingContext2D,
  fbm: (x: number, y: number, octaves?: number) => number
): void {
  const bx = 248;
  const by = 538;
  const bw = 228;
  const bh = 370;
  const buf = document.createElement('canvas');
  buf.width = bw;
  buf.height = bh;
  const hCtx = buf.getContext('2d');
  if (!hCtx) return;

  hCtx.save();
  hCtx.translate(-bx, -by);

  const baseFill = hCtx.createLinearGradient(304, 610, 418, 882);
  baseFill.addColorStop(0, '#281B12');
  baseFill.addColorStop(0.5, '#422B19');
  baseFill.addColorStop(1, '#120E0A');
  hCtx.fillStyle = baseFill;

  hCtx.beginPath();
  // Relaxed right shoulder -> casual rolled sleeve cuff -> bare muscular forearm -> triumphant clenched fist raised high
  hCtx.moveTo(350, 704);
  hCtx.bezierCurveTo(336, 704, 326, 710, 321, 720);
  hCtx.bezierCurveTo(315, 700, 315, 682, 317, 668);
  hCtx.lineTo(320, 664);
  hCtx.bezierCurveTo(319, 648, 322, 628, 325, 612);
  hCtx.lineTo(323, 603);
  hCtx.bezierCurveTo(325, 594, 338, 593, 342, 601); // raised clenched fist knuckles
  hCtx.lineTo(339, 615);
  hCtx.bezierCurveTo(339, 628, 338, 638, 337, 650);
  hCtx.lineTo(341, 664);
  hCtx.bezierCurveTo(340, 678, 342, 689, 344, 698);
  // Upturned throat -> jaw -> parting shouting lips -> nose -> brow -> tousled wavy hair -> back of head
  hCtx.bezierCurveTo(346, 693, 346, 688, 344, 684);
  hCtx.bezierCurveTo(340, 682, 338, 679, 340, 676);
  hCtx.bezierCurveTo(338, 674, 338, 671, 336, 668);
  hCtx.bezierCurveTo(339, 666, 341, 664, 340, 660);
  hCtx.bezierCurveTo(345, 653, 358, 652, 367, 658);
  hCtx.bezierCurveTo(373, 665, 372, 677, 366, 686);
  hCtx.bezierCurveTo(364, 693, 365, 698, 368, 704);
  // Left shoulder & rolled short sleeve -> bare forearm -> relaxed natural hand
  hCtx.bezierCurveTo(380, 707, 389, 716, 394, 729);
  hCtx.bezierCurveTo(397, 738, 399, 748, 400, 756);
  hCtx.lineTo(397, 758);
  hCtx.bezierCurveTo(400, 770, 401, 782, 401, 790);
  hCtx.bezierCurveTo(401, 797, 396, 800, 391, 798);
  hCtx.bezierCurveTo(388, 794, 387, 786, 388, 778);
  hCtx.bezierCurveTo(386, 764, 382, 749, 378, 735);
  // Ribcage -> loose untucked casual cotton shirt hem -> rolled everyday trousers & canvas shoes
  hCtx.bezierCurveTo(379, 747, 377, 758, 376, 767);
  hCtx.bezierCurveTo(381, 776, 383, 786, 383, 795);
  hCtx.lineTo(375, 798);
  hCtx.bezierCurveTo(382, 821, 386, 845, 388, 868);
  hCtx.lineTo(395, 881);
  hCtx.lineTo(374, 882);
  hCtx.lineTo(374, 866);
  hCtx.bezierCurveTo(370, 842, 364, 818, 355, 795);
  hCtx.bezierCurveTo(346, 818, 339, 844, 333, 870);
  hCtx.lineTo(335, 881);
  hCtx.lineTo(311, 881);
  hCtx.lineTo(316, 866);
  hCtx.bezierCurveTo(321, 838, 325, 812, 331, 788);
  hCtx.bezierCurveTo(328, 778, 329, 768, 333, 758);
  hCtx.bezierCurveTo(331, 744, 327, 731, 321, 720);
  hCtx.closePath();
  hCtx.fill();

  // Volumetric 3D everyday cotton cloth, bare forearm & face shading clipped inside Left Hero
  hCtx.save();
  hCtx.clip();

  const chestLight = hCtx.createRadialGradient(368, 728, 6, 362, 744, 65);
  chestLight.addColorStop(0, 'rgba(216, 134, 60, 0.62)');
  chestLight.addColorStop(0.55, 'rgba(116, 68, 28, 0.30)');
  chestLight.addColorStop(1, 'rgba(0, 0, 0, 0)');
  hCtx.fillStyle = chestLight;
  hCtx.fillRect(316, 688, 94, 114);

  const faceLight = hCtx.createRadialGradient(345, 672, 2, 352, 674, 25);
  faceLight.addColorStop(0, 'rgba(242, 158, 78, 0.82)');
  faceLight.addColorStop(0.6, 'rgba(142, 80, 32, 0.38)');
  faceLight.addColorStop(1, 'rgba(0, 0, 0, 0)');
  hCtx.fillStyle = faceLight;
  hCtx.fillRect(334, 652, 42, 46);

  hCtx.fillStyle = 'rgba(4, 5, 3, 0.76)';
  hCtx.beginPath();
  hCtx.ellipse(344, 666, 3.2, 2.2, -0.2, 0, Math.PI * 2);
  hCtx.fill();

  // Open casual V-collar showing collarbone + soft cloth gamchha draped on shoulder (no military belt/pockets)
  hCtx.save();
  hCtx.shadowColor = 'rgba(3, 4, 2, 0.78)';
  hCtx.shadowBlur = 4;
  hCtx.shadowOffsetY = 2.4;
  hCtx.fillStyle = 'rgba(176, 106, 52, 0.62)';
  hCtx.beginPath();
  hCtx.moveTo(347, 703); hCtx.lineTo(358, 725); hCtx.lineTo(366, 704); hCtx.closePath();
  hCtx.fill();
  hCtx.fillStyle = 'rgba(104, 28, 18, 0.80)';
  hCtx.beginPath();
  hCtx.moveTo(371, 706);
  hCtx.lineTo(365, 706);
  hCtx.quadraticCurveTo(352, 738, 336, 766);
  hCtx.lineTo(342, 770);
  hCtx.quadraticCurveTo(358, 740, 371, 706);
  hCtx.closePath();
  hCtx.fill();
  hCtx.restore();

  // Soft cotton shirt folds & everyday trouser creases
  paintClothFold(hCtx, 319, 666, 330, 661, 341, 664, 4.5, 'rgba(206, 132, 56, 0.62)', 'rgba(3, 4, 2, 0.78)', 2.5);
  paintClothFold(hCtx, 344, 796, 334, 824, 326, 856, 5.4, 'rgba(206, 134, 58, 0.58)', 'rgba(3, 4, 2, 0.80)', 3);
  paintClothFold(hCtx, 372, 800, 380, 828, 382, 858, 5.8, 'rgba(232, 158, 70, 0.68)', 'rgba(3, 4, 2, 0.80)', 3);
  paintClothFold(hCtx, 344, 778, 360, 784, 378, 780, 4.6, 'rgba(186, 120, 50, 0.54)', 'rgba(3, 4, 2, 0.74)', 2.5);

  hCtx.restore();
  hCtx.restore();

  shadeHumanBuffer(buf, bx, by, 1.12, fbm, {
    sunX: 540,
    sunY: 415,
    rimPower: 1.12,
    warmth: 0.96,
    hazeVeil: 0.05,
    grainStrength: 0.90,
  });

  ctx.drawImage(buf, bx, by);
}

// Bespoke Foreground Right Hero (Real everyday man in rolled-sleeve panjabi & folded lungi shouting with fist thrust skyward)
function drawRightHero(
  ctx: CanvasRenderingContext2D,
  fbm: (x: number, y: number, octaves?: number) => number
): void {
  const bx = 665;
  const by = 585;
  const bw = 190;
  const bh = 335;
  const buf = document.createElement('canvas');
  buf.width = bw;
  buf.height = bh;
  const hCtx = buf.getContext('2d');
  if (!hCtx) return;

  hCtx.save();
  hCtx.translate(-bx, -by);

  const baseFill = hCtx.createLinearGradient(698, 620, 804, 898);
  baseFill.addColorStop(0, '#2A1C12');
  baseFill.addColorStop(0.52, '#422B18');
  baseFill.addColorStop(1, '#110E0A');
  hCtx.fillStyle = baseFill;

  hCtx.beginPath();
  // Raised left arm -> rolled panjabi sleeve cuff -> muscular bare forearm -> sculpted clenched fist at (705, 624)
  hCtx.moveTo(734, 718);
  hCtx.bezierCurveTo(724, 719, 717, 726, 712, 736);
  hCtx.bezierCurveTo(705, 718, 701, 698, 699, 678);
  hCtx.lineTo(701, 674);
  hCtx.bezierCurveTo(699, 658, 700, 646, 700, 636);
  hCtx.lineTo(696, 628);
  hCtx.bezierCurveTo(697, 618, 710, 616, 714, 623);
  hCtx.lineTo(713, 635);
  hCtx.bezierCurveTo(715, 650, 716, 662, 718, 675);
  hCtx.lineTo(721, 680);
  hCtx.bezierCurveTo(722, 695, 724, 707, 727, 716);
  // Crisp upturned 3/4-profile facing left (jaw, chin, shouting lips, nose, brow, natural hair)
  hCtx.bezierCurveTo(732, 710, 734, 703, 733, 698);
  hCtx.lineTo(727, 695);
  hCtx.lineTo(728, 690);
  hCtx.lineTo(727, 687);
  hCtx.lineTo(723, 684);
  hCtx.lineTo(728, 679);
  hCtx.bezierCurveTo(729, 670, 738, 664, 750, 666);
  hCtx.bezierCurveTo(759, 669, 762, 682, 757, 692);
  hCtx.bezierCurveTo(755, 701, 755, 710, 758, 718);
  // Right shoulder & lowered arm
  hCtx.bezierCurveTo(769, 720, 778, 728, 783, 743);
  hCtx.bezierCurveTo(787, 759, 789, 777, 790, 795);
  hCtx.bezierCurveTo(791, 805, 786, 812, 780, 811);
  hCtx.bezierCurveTo(775, 810, 775, 802, 776, 792);
  hCtx.bezierCurveTo(775, 776, 771, 760, 767, 746);
  // Flowing knee-length Bengali panjabi tunic flaring naturally over traditional folded lungi & sandals
  hCtx.bezierCurveTo(768, 764, 770, 782, 774, 804);
  hCtx.lineTo(769, 808);
  hCtx.bezierCurveTo(774, 834, 777, 860, 776, 884);
  hCtx.lineTo(786, 898);
  hCtx.lineTo(762, 898);
  hCtx.lineTo(761, 884);
  hCtx.quadraticCurveTo(745, 881, 730, 884);
  hCtx.lineTo(731, 898);
  hCtx.lineTo(705, 898);
  hCtx.lineTo(714, 884);
  hCtx.bezierCurveTo(716, 854, 718, 826, 721, 802);
  hCtx.lineTo(716, 798);
  hCtx.bezierCurveTo(720, 776, 722, 758, 712, 736);
  hCtx.closePath();
  hCtx.fill();

  // Volumetric 3D lighting clipped inside Right Hero
  hCtx.save();
  hCtx.clip();

  const faceSun = hCtx.createRadialGradient(730, 684, 2, 738, 688, 29);
  faceSun.addColorStop(0, 'rgba(246, 166, 82, 0.84)');
  faceSun.addColorStop(0.55, 'rgba(148, 84, 34, 0.40)');
  faceSun.addColorStop(1, 'rgba(0, 0, 0, 0)');
  hCtx.fillStyle = faceSun;
  hCtx.fillRect(718, 664, 46, 54);

  hCtx.fillStyle = 'rgba(4, 5, 3, 0.78)';
  hCtx.beginPath();
  hCtx.ellipse(732, 680, 3.0, 2.0, 0.15, 0, Math.PI * 2);
  hCtx.fill();

  const torsoSun = hCtx.createRadialGradient(724, 742, 8, 736, 752, 68);
  torsoSun.addColorStop(0, 'rgba(218, 138, 60, 0.60)');
  torsoSun.addColorStop(0.55, 'rgba(114, 68, 28, 0.28)');
  torsoSun.addColorStop(1, 'rgba(0, 0, 0, 0)');
  hCtx.fillStyle = torsoSun;
  hCtx.fillRect(694, 618, 82, 180);

  // Soft panjabi neckline placket & draped cloth folds on lungi
  hCtx.fillStyle = 'rgba(176, 108, 52, 0.56)';
  hCtx.beginPath();
  hCtx.moveTo(735, 717);
  hCtx.lineTo(741, 742);
  hCtx.lineTo(749, 718);
  hCtx.closePath();
  hCtx.fill();

  paintClothFold(hCtx, 700, 675, 710, 670, 720, 675, 4.4, 'rgba(222, 148, 62, 0.66)', 'rgba(3, 4, 2, 0.80)', 2.5);
  paintClothFold(hCtx, 722, 796, 746, 802, 771, 796, 4.8, 'rgba(202, 132, 56, 0.54)', 'rgba(3, 4, 2, 0.80)', 3);
  paintClothFold(hCtx, 734, 808, 732, 840, 726, 876, 5.6, 'rgba(224, 150, 64, 0.70)', 'rgba(3, 4, 2, 0.80)', 3);
  paintClothFold(hCtx, 754, 814, 760, 846, 764, 876, 4.8, 'rgba(176, 108, 44, 0.50)', 'rgba(3, 4, 2, 0.80)', 3);

  hCtx.restore();
  hCtx.restore();

  shadeHumanBuffer(buf, bx, by, 1.12, fbm, {
    sunX: 540,
    sunY: 415,
    rimPower: 1.14,
    warmth: 0.98,
    hazeVeil: 0.05,
    grainStrength: 0.90,
  });

  ctx.drawImage(buf, bx, by);
}

function drawSupportingFighters(
  ctx: CanvasRenderingContext2D,
  fbm: (x: number, y: number, octaves?: number) => number
): void {
  // Tier 1: Distant hazy crowd of everyday Bangladeshi people immersed in golden horizon mist
  const distant: FighterOpts[] = [
    {
      x: 24, y: 906, scale: 0.48, pose: 'stride-forward', outfit: 'shirt-pants', facing: 1,
      baseColor: '#302315', midColor: '#4E361E', rimColor: '#865A2E', rimAlpha: 0.28, headTilt: -0.05, hasBandana: false, hazeVeil: 0.50,
    },
    {
      x: 112, y: 892, scale: 0.50, pose: 'cheer-both', outfit: 'kurta-lungi', facing: 1,
      baseColor: '#362717', midColor: '#563B20', rimColor: '#8E5E30', rimAlpha: 0.26, headTilt: -0.08, hasBandana: false, hazeVeil: 0.56,
    },
    {
      x: 292, y: 860, scale: 0.56, pose: 'point-up', outfit: 'shirt-pants', facing: 1,
      baseColor: '#3E2B19', midColor: '#624123', rimColor: '#986632', rimAlpha: 0.28, headTilt: -0.08, hasBandana: true, hazeVeil: 0.54,
    },
    {
      x: 428, y: 826, scale: 0.54, pose: 'stride-forward', outfit: 'panjabi-pants', facing: 1,
      baseColor: '#5A3D1F', midColor: '#7E542A', rimColor: '#C07F3E', rimAlpha: 0.24, headTilt: -0.06, hasBandana: false, hazeVeil: 0.65,
    },
    {
      x: 646, y: 832, scale: 0.56, pose: 'cheer-both', outfit: 'shirt-pants', facing: -1,
      baseColor: '#54391D', midColor: '#7A5129', rimColor: '#BA7C3A', rimAlpha: 0.24, headTilt: -0.06, hasBandana: false, hazeVeil: 0.62,
    },
    {
      x: 694, y: 845, scale: 0.46, pose: 'fist-up', outfit: 'kurta-lungi', facing: -1,
      baseColor: '#664523', midColor: '#8D5F30', rimColor: '#C88944', rimAlpha: 0.22, headTilt: -0.14, hasBandana: false, hazeVeil: 0.70,
    },
    {
      x: 868, y: 904, scale: 0.46, pose: 'wave-scarf', outfit: 'shirt-pants', facing: -1,
      baseColor: '#48331A', midColor: '#6E4926', rimColor: '#A46E36', rimAlpha: 0.24, headTilt: -0.06, hasBandana: true, hazeVeil: 0.62,
    },
  ];
  for (const f of distant) drawNaturalFighter(ctx, f, fbm);

  // Soft backlit golden-amber horizon dust veil separating distant crowd from foreground people
  const crowdVeil = ctx.createLinearGradient(0, 740, 0, 912);
  crowdVeil.addColorStop(0, 'rgba(250, 206, 114, 0)');
  crowdVeil.addColorStop(0.55, 'rgba(246, 182, 88, 0.24)');
  crowdVeil.addColorStop(1, 'rgba(246, 182, 88, 0)');
  ctx.fillStyle = crowdVeil;
  ctx.fillRect(0, 740, POSTER_WIDTH, 172);

  // Tier 2: Midground & foreground everyday people celebrating along the left & right ridges
  const foreground: FighterOpts[] = [
    {
      x: 78, y: 896, scale: 0.76, pose: 'stride-forward', outfit: 'kurta-lungi', facing: 1,
      baseColor: '#22170F', midColor: '#3C2716', rimColor: '#7A4F26', rimAlpha: 0.48, headTilt: -0.06, hasBandana: false, hazeVeil: 0.14,
    },
    {
      x: 138, y: 882, scale: 0.85, pose: 'fist-up', outfit: 'shirt-pants', facing: 1,
      baseColor: '#20160F', midColor: '#3C2616', rimColor: '#805228', rimAlpha: 0.52, headTilt: -0.14, hasBandana: false, sunDir: -1, hazeVeil: 0.10,
    },
    {
      x: 212, y: 885, scale: 0.89, pose: 'wave-scarf', outfit: 'panjabi-pants', facing: 1,
      baseColor: '#1E160E', midColor: '#3E2816', rimColor: '#825429', rimAlpha: 0.56, headTilt: -0.08, hasBandana: true, hazeVeil: 0.08,
    },
    {
      x: 822, y: 902, scale: 0.79, pose: 'cheer-both', outfit: 'shirt-pants', facing: -1,
      baseColor: '#221810', midColor: '#3E2917', rimColor: '#84562A', rimAlpha: 0.50, headTilt: -0.14, hasBandana: false, hazeVeil: 0.12,
    },
    {
      x: 896, y: 918, scale: 0.72, pose: 'point-up', outfit: 'tee-pants', facing: -1,
      baseColor: '#20170F', midColor: '#3A2615', rimColor: '#764B24', rimAlpha: 0.42, headTilt: -0.06, hasBandana: false, hazeVeil: 0.16,
    },
    {
      x: 954, y: 930, scale: 0.83, pose: 'fist-up', outfit: 'kurta-lungi', facing: -1,
      baseColor: '#1E150E', midColor: '#382515', rimColor: '#7A4E26', rimAlpha: 0.48, headTilt: -0.10, hasBandana: false, hazeVeil: 0.10,
    },
    {
      x: 1018, y: 944, scale: 0.67, pose: 'hand-on-hip', outfit: 'shirt-pants', facing: -1,
      baseColor: '#201810', midColor: '#362414', rimColor: '#684421', rimAlpha: 0.34, headTilt: -0.05, hasBandana: true, hazeVeil: 0.22,
    },
  ];
  for (const f of foreground) drawNaturalFighter(ctx, f, fbm);

  // Tier 3: Bespoke foreground flanking people
  drawLeftHero(ctx, fbm);
  drawRightHero(ctx, fbm);
}

// 7. MOUNTAIN-SHAPED CRAGGY RUBBLE STRUCTURE & GROUND SMOKE BENEATH THE FLAG HOLDER
function drawRubbleMound(ctx: CanvasRenderingContext2D, rng: () => number): void {
  ctx.save();

  // Plane 1: Midground rocky foothill ridge behind the central mountain (grounds distant & flanking fighters)
  const backRidge: Array<[number, number]> = [
    [-12, 922], [34, 901], [76, 892], [138, 878], [212, 881], [292, 858],
    [356, 872], [424, 825], [470, 840], [544, 822], [618, 846], [642, 830],
    [690, 845], [748, 888], [822, 898], [896, 914], [954, 926], [1018, 940],
    [1092, 956],
  ];

  const getBackRidgeY = (px: number): number => {
    if (px <= backRidge[0][0]) return backRidge[0][1];
    for (let i = 1; i < backRidge.length; i++) {
      if (px <= backRidge[i][0]) {
        const [x0, y0] = backRidge[i - 1];
        const [x1, y1] = backRidge[i];
        const t = (px - x0) / Math.max(1, x1 - x0);
        return y0 + (y1 - y0) * t;
      }
    }
    return backRidge[backRidge.length - 1][1];
  };

  const backGrad = ctx.createLinearGradient(540, 822, 540, 1005);
  backGrad.addColorStop(0, '#261F12');
  backGrad.addColorStop(0.35, '#11130C');
  backGrad.addColorStop(1, '#040705');
  ctx.fillStyle = backGrad;
  ctx.beginPath();
  ctx.moveTo(-12, 1012);
  for (const [rx, ry] of backRidge) ctx.lineTo(rx, ry);
  ctx.lineTo(1092, 1012);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(248, 192, 92, 0.40)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  for (let i = 0; i < backRidge.length; i++) {
    const [rx, ry] = backRidge[i];
    if (i === 0) ctx.moveTo(rx, ry);
    else ctx.lineTo(rx, ry);
  }
  ctx.stroke();

  const drawJaggedSlab = (
    cx: number,
    cy: number,
    w: number,
    h: number,
    rot: number,
    sunStrength: number,
    isForegroundDark: boolean
  ) => {
    const pts: Array<[number, number]> = [
      [-w * (0.48 + rng() * 0.10), -h * (0.04 + rng() * 0.16)],
      [-w * (0.20 + rng() * 0.12), -h * (0.48 + rng() * 0.14)],
      [w * (0.04 + rng() * 0.14), -h * (0.42 + rng() * 0.16)],
      [w * (0.34 + rng() * 0.12), -h * (0.36 + rng() * 0.14)],
      [w * (0.48 + rng() * 0.10), -h * (0.02 + rng() * 0.14)],
      [w * (0.36 + rng() * 0.12), h * (0.38 + rng() * 0.12)],
      [-w * (0.06 + rng() * 0.14), h * (0.46 + rng() * 0.10)],
      [-w * (0.38 + rng() * 0.10), h * (0.32 + rng() * 0.12)],
    ];

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    ctx.fillStyle = 'rgba(2, 3, 2, 0.72)';
    ctx.beginPath();
    ctx.moveTo(pts[0][0] - 2, pts[0][1] + 5);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0] + 2, pts[k][1] + 7);
    ctx.closePath();
    ctx.fill();

    const bodyGrad = ctx.createLinearGradient(0, -h * 0.55, 0, h * 0.52);
    if (isForegroundDark) {
      bodyGrad.addColorStop(0, `rgb(${16 + Math.floor(sunStrength * 22)}, ${15 + Math.floor(sunStrength * 16)}, ${10 + Math.floor(sunStrength * 6)})`);
      bodyGrad.addColorStop(0.38, '#090B07');
      bodyGrad.addColorStop(1, '#040604');
    } else {
      bodyGrad.addColorStop(0, `rgb(${26 + Math.floor(sunStrength * 34)}, ${22 + Math.floor(sunStrength * 24)}, ${12 + Math.floor(sunStrength * 8)})`);
      bodyGrad.addColorStop(0.45, '#0E100A');
      bodyGrad.addColorStop(1, '#050705');
    }
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
    ctx.closePath();
    ctx.fill();

    if (sunStrength > 0.08) {
      const facetDrop = h * (0.16 + rng() * 0.12);
      const facetGrad = ctx.createLinearGradient(0, -h * 0.56, 0, -h * 0.12);
      const rCol = Math.min(255, Math.floor(175 + sunStrength * 80));
      const gCol = Math.min(220, Math.floor(108 + sunStrength * 88));
      const bCol = Math.min(130, Math.floor(34 + sunStrength * 60));
      facetGrad.addColorStop(0, `rgba(${rCol}, ${gCol}, ${bCol}, ${0.34 + sunStrength * 0.46})`);
      facetGrad.addColorStop(1, 'rgba(38, 28, 12, 0)');
      ctx.fillStyle = facetGrad;

      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.lineTo(pts[2][0], pts[2][1]);
      ctx.lineTo(pts[3][0], pts[3][1]);
      ctx.lineTo(pts[4][0], pts[4][1]);
      ctx.lineTo(pts[3][0] * 0.85, pts[3][1] + facetDrop);
      ctx.lineTo(pts[2][0] * 0.8, pts[2][1] + facetDrop * 1.15);
      ctx.lineTo(pts[1][0] * 0.85, pts[1][1] + facetDrop);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 224, 134, ${0.24 + sunStrength * 0.50})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pts[1][0], pts[1][1]);
      ctx.lineTo(pts[2][0], pts[2][1]);
      ctx.lineTo(pts[3][0], pts[3][1]);
      ctx.stroke();
    }

    if (w > 54 && rng() > 0.35) {
      ctx.strokeStyle = 'rgba(2, 3, 2, 0.82)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(pts[2][0] * 0.6, pts[2][1] + 2);
      ctx.lineTo((rng() - 0.5) * w * 0.14, 0);
      ctx.lineTo(pts[6][0] * 0.7, pts[6][1] - 2);
      ctx.stroke();
    }

    ctx.restore();
  };

  for (let i = 0; i < 42; i++) {
    const isLeft = i % 2 === 0;
    const cx = isLeft ? 18 + rng() * 245 : 805 + rng() * 255;
    const ry = getBackRidgeY(cx);
    const cy = ry + 14 + rng() * 78;
    if (cy > 994) continue;
    const w = 36 + rng() * 52;
    const h = 16 + rng() * 22;
    const rot = (isLeft ? -0.18 : 0.18) + (rng() - 0.5) * 0.5;
    drawJaggedSlab(cx, cy, w, h, rot, Math.max(0.1, 0.45 - (cy - ry) / 140), cy > ry + 45);
  }

  // Plane 2: PROMINENT CENTRAL MOUNTAIN STRUCTURE beneath the flag holder
  const mountainOutline: Array<[number, number]> = [
    [165, 998], [215, 962], [252, 944], [294, 916], [328, 898], [356, 878],
    [396, 868], [426, 855], [454, 842], [484, 845], [514, 834], [544, 814],
    [572, 834], [606, 853], [634, 855], [676, 872], [714, 886], [748, 895],
    [792, 922], [838, 945], [886, 974], [930, 998],
  ];

  const getMountainY = (px: number): number => {
    if (px <= mountainOutline[0][0]) return mountainOutline[0][1];
    for (let i = 1; i < mountainOutline.length; i++) {
      if (px <= mountainOutline[i][0]) {
        const [x0, y0] = mountainOutline[i - 1];
        const [x1, y1] = mountainOutline[i];
        const t = (px - x0) / Math.max(1, x1 - x0);
        return y0 + (y1 - y0) * t;
      }
    }
    return mountainOutline[mountainOutline.length - 1][1];
  };

  const mtGrad = ctx.createLinearGradient(540, 814, 540, 998);
  mtGrad.addColorStop(0, '#1F1C12');
  mtGrad.addColorStop(0.28, '#0F110B');
  mtGrad.addColorStop(0.62, '#070906');
  mtGrad.addColorStop(1, '#040604');
  ctx.fillStyle = mtGrad;
  ctx.beginPath();
  for (let i = 0; i < mountainOutline.length; i++) {
    const [mx, my] = mountainOutline[i];
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.lineTo(mx, my);
  }
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.clip();

  const summitGlow = ctx.createRadialGradient(544, 795, 35, 544, 845, 340);
  summitGlow.addColorStop(0, 'rgba(255, 206, 94, 0.38)');
  summitGlow.addColorStop(0.45, 'rgba(222, 128, 36, 0.17)');
  summitGlow.addColorStop(1, 'rgba(20, 16, 8, 0)');
  ctx.fillStyle = summitGlow;
  ctx.fillRect(160, 810, 780, 185);

  const sunlitCliffFaces: Array<Array<[number, number]>> = [
    [[544, 814], [484, 845], [454, 842], [435, 922], [512, 916], [534, 858]],
    [[454, 842], [396, 868], [356, 878], [335, 948], [412, 954], [435, 922]],
    [[356, 878], [294, 916], [215, 962], [248, 995], [335, 948]],
    [[606, 853], [572, 834], [544, 814], [534, 858], [572, 918], [625, 910]],
    [[676, 872], [634, 855], [606, 853], [625, 910], [688, 932], [708, 898]],
  ];
  for (let i = 0; i < sunlitCliffFaces.length; i++) {
    const face = sunlitCliffFaces[i];
    const fg = ctx.createLinearGradient(face[0][0], face[0][1], face[3][0], face[3][1]);
    fg.addColorStop(0, i < 2 ? 'rgba(242, 174, 68, 0.30)' : 'rgba(196, 134, 48, 0.22)');
    fg.addColorStop(0.55, 'rgba(42, 34, 18, 0.18)');
    fg.addColorStop(1, 'rgba(5, 7, 5, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    for (let k = 0; k < face.length; k++) {
      if (k === 0) ctx.moveTo(face[k][0], face[k][1]);
      else ctx.lineTo(face[k][0], face[k][1]);
    }
    ctx.closePath();
    ctx.fill();
  }

  const darkCliffFaces: Array<Array<[number, number]>> = [
    [[544, 814], [572, 834], [625, 910], [568, 992], [512, 916], [534, 858]],
    [[634, 855], [748, 895], [838, 945], [886, 974], [780, 998], [688, 932], [625, 910]],
    [[435, 922], [512, 916], [548, 996], [392, 996], [335, 948]],
    [[335, 948], [392, 996], [190, 996], [248, 995]],
  ];
  for (const face of darkCliffFaces) {
    ctx.fillStyle = 'rgba(2, 4, 2, 0.68)';
    ctx.beginPath();
    for (let k = 0; k < face.length; k++) {
      if (k === 0) ctx.moveTo(face[k][0], face[k][1]);
      else ctx.lineTo(face[k][0], face[k][1]);
    }
    ctx.closePath();
    ctx.fill();
  }

  const ridgeHighlights: Array<Array<[number, number]>> = [
    [[544, 815], [534, 858], [512, 916], [492, 976]],
    [[454, 842], [435, 922], [404, 982]],
    [[606, 853], [625, 910], [662, 978]],
    [[356, 878], [335, 948], [308, 988]],
    [[676, 872], [712, 936], [744, 986]],
  ];
  for (const spine of ridgeHighlights) {
    const sg = ctx.createLinearGradient(
      spine[0][0],
      spine[0][1],
      spine[spine.length - 1][0],
      spine[spine.length - 1][1]
    );
    sg.addColorStop(0, 'rgba(255, 224, 134, 0.58)');
    sg.addColorStop(0.5, 'rgba(224, 152, 54, 0.24)');
    sg.addColorStop(1, 'rgba(224, 152, 54, 0)');
    ctx.strokeStyle = sg;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let k = 0; k < spine.length; k++) {
      if (k === 0) ctx.moveTo(spine[k][0], spine[k][1]);
      else ctx.lineTo(spine[k][0], spine[k][1]);
    }
    ctx.stroke();
  }

  ctx.restore();

  ctx.strokeStyle = 'rgba(252, 206, 102, 0.65)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 1; i < mountainOutline.length - 1; i++) {
    const [mx, my] = mountainOutline[i];
    if (i === 1) ctx.moveTo(mx, my);
    else ctx.lineTo(mx, my);
  }
  ctx.stroke();

  const mountainSlabs: Array<[number, number, number, number, number]> = [
    [544, 829, 76, 34, -0.10], [484, 853, 82, 30, -0.24], [606, 862, 84, 32, 0.24],
    [428, 868, 72, 32, -0.34], [658, 872, 74, 32, 0.32], [362, 886, 78, 28, -0.30],
    [742, 902, 80, 28, 0.28], [298, 924, 76, 28, -0.36], [798, 932, 78, 28, 0.34],
    [238, 956, 74, 28, -0.32], [852, 960, 74, 28, 0.30],
  ];
  for (const [cx, cy, w, h, rot] of mountainSlabs) {
    const centerProx = Math.max(0, 1 - Math.abs(cx - 540) / 360);
    drawJaggedSlab(cx, cy, w, h, rot, 0.32 + centerProx * 0.64, false);
  }

  for (let i = 0; i < 66; i++) {
    const cx = 200 + rng() * 680;
    const my = getMountainY(cx);
    if (my > 978) continue;
    const depth = Math.pow(rng(), 0.85) * (992 - my);
    const cy = my + 12 + depth;
    if (cy > 994) continue;

    const w = 42 + rng() * 64;
    const h = 18 + rng() * 26;
    const slopeTilt = cx < 540 ? -0.32 : 0.32;
    const rot = slopeTilt + (rng() - 0.5) * 0.55;
    const centerProx = Math.max(0, 1 - Math.abs(cx - 540) / 360);
    const heightProx = Math.max(0, 1 - depth / 85);
    const sunStrength = centerProx * heightProx * 0.78 + heightProx * 0.16;

    drawJaggedSlab(cx, cy, w, h, rot, sunStrength, depth > 46);
  }

  for (let i = 0; i < 28; i++) {
    const cx = 220 + rng() * 640;
    const my = getMountainY(cx);
    const cy = my + 24 + rng() * Math.max(12, 985 - my - 24);
    if (cy > 995) continue;
    const cw = 36 + rng() * 68;
    const ch = 10 + rng() * 22;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((cx < 540 ? -0.25 : 0.25) + (rng() - 0.5) * 0.45);
    ctx.fillStyle = 'rgba(2, 3, 2, 0.84)';
    ctx.beginPath();
    ctx.moveTo(-cw * 0.52, 0);
    ctx.lineTo(-cw * 0.18, -ch * 0.55);
    ctx.lineTo(cw * 0.26, -ch * 0.35);
    ctx.lineTo(cw * 0.54, ch * 0.15);
    ctx.lineTo(cw * 0.12, ch * 0.55);
    ctx.lineTo(-cw * 0.32, ch * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const bootShadows: Array<[number, number, number, number]> = [
    [484, 853, 36, 9], [609, 865, 36, 9], [356, 882, 42, 9], [748, 898, 44, 10],
    [212, 885, 32, 8], [138, 882, 30, 8], [822, 902, 30, 8], [954, 930, 32, 8],
  ];
  for (const [bx, by, rx, ry] of bootShadows) {
    const sg = ctx.createRadialGradient(bx, by, 2, bx, by, rx);
    sg.addColorStop(0, 'rgba(1, 2, 1, 0.85)');
    sg.addColorStop(1, 'rgba(1, 2, 1, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.ellipse(bx, by, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fallen crushed brick masonry clusters spilling onto the left slope from the ruined building
  const spilledBricks: Array<[number, number, number]> = [
    [194, 916, -0.32],
    [226, 930, 0.18],
    [264, 922, -0.22],
    [304, 936, 0.28],
    [342, 918, -0.14],
    [248, 954, 0.12],
  ];
  for (const [bx, by, rot] of spilledBricks) {
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(rot);
    ctx.fillStyle = '#331E12';
    ctx.fillRect(-10, -4, 20, 8);
    ctx.fillStyle = '#52301C';
    ctx.fillRect(-9, -3.5, 18, 2.4);
    ctx.fillStyle = 'rgba(244, 186, 84, 0.34)';
    ctx.fillRect(-9, -4, 18, 1.1);
    ctx.restore();
  }

  // Swirling golden-amber & dark charcoal battlefield smoke drifting across the flanking foothills
  for (let i = 0; i < 32; i++) {
    const sx = 65 + rng() * 950;
    const sy = 875 + rng() * 88;
    const sr = 42 + rng() * 78;
    const smGrad = ctx.createRadialGradient(sx, sy, 4, sx, sy, sr);
    if (i % 3 === 0) {
      smGrad.addColorStop(0, 'rgba(255, 198, 92, 0.20)');
      smGrad.addColorStop(1, 'rgba(244, 184, 82, 0)');
    } else {
      smGrad.addColorStop(0, 'rgba(6, 10, 6, 0.38)');
      smGrad.addColorStop(1, 'rgba(6, 10, 6, 0)');
    }
    ctx.fillStyle = smGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.lineCap = 'round';
  for (let i = 0; i < 64; i++) {
    const gx = 18 + rng() * 1044;
    const baseY = gx >= 200 && gx <= 880 ? getMountainY(gx) : getBackRidgeY(gx);
    const gy = baseY + rng() * 28;
    const isRebar = i % 3 === 0;
    const len = isRebar ? 20 + rng() * 34 : 12 + rng() * 24;
    const ang = -Math.PI / 2 + (rng() - 0.5) * 1.35;
    const centerProx = Math.max(0, 1 - Math.abs(gx - 540) / 480);

    const ex = gx + Math.cos(ang) * len;
    const ey = gy + Math.sin(ang) * len;
    const ctrlX = gx + Math.cos(ang) * len * 0.5 + (isRebar ? 0 : (rng() - 0.5) * 9);
    const ctrlY = gy + Math.sin(ang) * len * 0.5;

    ctx.strokeStyle = '#070A06';
    ctx.lineWidth = isRebar ? 2.9 : 1.9;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.quadraticCurveTo(ctrlX, ctrlY, ex, ey);
    ctx.stroke();

    if (centerProx > 0.22 && rng() > 0.42) {
      ctx.strokeStyle = `rgba(255, 206, 102, ${0.28 + centerProx * 0.44})`;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(gx + 0.8, gy);
      ctx.quadraticCurveTo(ctrlX + 0.8, ctrlY, ex + 0.8, ey);
      ctx.stroke();
    }
  }

  ctx.restore();
}

// 8. CENTRAL HERO FREEDOM FIGHTER (PAINTERLY 3D ANATOMY, VOLUMETRIC CLOTH FOLDS & NORMAL-MAPPED LIGHTING) & WAVING FLAG
function drawCentralHeroAndFlag(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  fbm: (x: number, y: number, octaves?: number) => number
): void {
  ctx.save();

  // A. DIAGONAL WOODEN/METAL FLAGPOLE HELD HIGH
  const poleTopX = 404;
  const poleTopY = 214;
  const poleBotX = 508;
  const poleBotY = 588;

  ctx.lineCap = 'round';
  ctx.strokeStyle = '#18130A';
  ctx.lineWidth = 8.6;
  ctx.beginPath();
  ctx.moveTo(poleTopX, poleTopY);
  ctx.lineTo(poleBotX, poleBotY);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(252, 214, 128, 0.64)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(poleTopX + 2.2, poleTopY + 4);
  ctx.lineTo(poleBotX + 2.2, poleBotY - 4);
  ctx.stroke();

  ctx.fillStyle = '#312512';
  ctx.beginPath();
  ctx.arc(poleTopX, poleTopY, 5.6, 0, Math.PI * 2);
  ctx.fill();

  // B. BACKLIT SILK-LIKE WAVING FLAG OF BANGLADESH
  const uSteps = 88;
  const vSteps = 26;
  const hoistTop = { x: 409, y: 226 };
  const hoistBot = { x: 453, y: 386 };

  function flagSurface(u: number, v: number) {
    const baseX = hoistTop.x * (1 - v) + hoistBot.x * v + u * 384;
    const taper = 1 - u * 0.13;
    const phase = u * 8.6 - v * 1.85 - 0.35;
    const wave =
      Math.sin(phase) * (12 + u * 21) +
      Math.sin(u * 14.2 + v * 1.25) * (3.6 * u);
    const tiltDrop = u * 106 + u * u * 24;
    const topY = hoistTop.y + tiltDrop + wave;
    const botY =
      hoistTop.y +
      (hoistBot.y - hoistTop.y) * taper +
      tiltDrop +
      wave * 0.9 -
      Math.sin(u * Math.PI) * 18;
    const slope = Math.cos(phase) * (0.68 + u * 0.32);

    return {
      x: baseX - Math.sin(phase) * 8 * v,
      y: topY * (1 - v) + botY * v,
      slope,
    };
  }

  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= uSteps; i++) {
    const pt = flagSurface(i / uSteps, 0);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  for (let i = uSteps; i >= 0; i--) {
    const pt = flagSurface(i / uSteps, 1);
    ctx.lineTo(pt.x, pt.y);
  }
  ctx.closePath();
  ctx.clip();

  const flagBase = ctx.createLinearGradient(409, 226, 795, 488);
  flagBase.addColorStop(0, '#005631');
  flagBase.addColorStop(0.5, '#003E22');
  flagBase.addColorStop(1, '#001E0F');
  ctx.fillStyle = flagBase;
  ctx.fillRect(390, 200, 460, 350);

  const sunGlowThrough = ctx.createRadialGradient(540, 385, 16, 540, 385, 220);
  sunGlowThrough.addColorStop(0, 'rgba(220, 128, 36, 0.24)');
  sunGlowThrough.addColorStop(0.6, 'rgba(28, 122, 62, 0.14)');
  sunGlowThrough.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = sunGlowThrough;
  ctx.fillRect(390, 200, 460, 350);

  for (let iu = 0; iu < uSteps; iu++) {
    const u0 = iu / uSteps;
    const u1 = (iu + 1) / uSteps;
    for (let iv = 0; iv < vSteps; iv++) {
      const v0 = iv / vSteps;
      const v1 = (iv + 1) / vSteps;
      const p00 = flagSurface(u0, v0);
      const p10 = flagSurface(u1, v0);
      const p11 = flagSurface(u1, v1);
      const p01 = flagSurface(u0, v1);

      const s = (p00.slope + p11.slope) * 0.5;
      ctx.beginPath();
      ctx.moveTo(p00.x - 0.6, p00.y - 0.6);
      ctx.lineTo(p10.x + 0.6, p10.y - 0.6);
      ctx.lineTo(p11.x + 0.6, p11.y + 0.6);
      ctx.lineTo(p01.x - 0.6, p01.y + 0.6);
      ctx.closePath();

      ctx.fillStyle =
        s < 0
          ? `rgba(64, 186, 108, ${Math.min(0.42, -s * 0.42)})`
          : `rgba(1, 12, 6, ${Math.min(0.64, s * 0.64)})`;
      ctx.fill();
    }
  }

  const discU = 0.42;
  const discV = 0.5;
  const discRu = 0.145;
  const discRv = 0.32;
  const discSegs = 64;

  ctx.beginPath();
  for (let k = 0; k <= discSegs; k++) {
    const th = (k / discSegs) * Math.PI * 2;
    const pt = flagSurface(discU + Math.cos(th) * discRu, discV + Math.sin(th) * discRv);
    if (k === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.closePath();

  const dc = flagSurface(discU, discV);
  const redGrad = ctx.createRadialGradient(dc.x - 10, dc.y - 8, 4, dc.x, dc.y, 78);
  redGrad.addColorStop(0, '#FA2822');
  redGrad.addColorStop(0.64, '#CF1317');
  redGrad.addColorStop(1, '#8A080C');
  ctx.fillStyle = redGrad;
  ctx.fill();

  ctx.save();
  ctx.clip();
  for (let iu = 0; iu < uSteps; iu++) {
    const u0 = iu / uSteps;
    const u1 = (iu + 1) / uSteps;
    if (u1 < discU - discRu - 0.05 || u0 > discU + discRu + 0.05) continue;
    for (let iv = 0; iv < vSteps; iv++) {
      const v0 = iv / vSteps;
      const v1 = (iv + 1) / vSteps;
      const p00 = flagSurface(u0, v0);
      const p10 = flagSurface(u1, v0);
      const p11 = flagSurface(u1, v1);
      const p01 = flagSurface(u0, v1);
      const s = (p00.slope + p11.slope) * 0.5;
      ctx.beginPath();
      ctx.moveTo(p00.x - 0.6, p00.y - 0.6);
      ctx.lineTo(p10.x + 0.6, p10.y - 0.6);
      ctx.lineTo(p11.x + 0.6, p11.y + 0.6);
      ctx.lineTo(p01.x - 0.6, p01.y + 0.6);
      ctx.closePath();
      ctx.fillStyle =
        s < 0
          ? `rgba(255, 168, 112, ${Math.min(0.28, -s * 0.28)})`
          : `rgba(22, 2, 4, ${Math.min(0.46, s * 0.46)})`;
      ctx.fill();
    }
  }
  ctx.restore();

  for (let d = 0; d < 460; d++) {
    const u = rng();
    const v = rng();
    const pt = flagSurface(u, v);
    const isLight = rng() > 0.48;
    ctx.fillStyle = isLight ? 'rgba(255, 240, 200, 0.08)' : 'rgba(0, 12, 6, 0.14)';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 0.6 + rng() * 1.0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  ctx.save();
  ctx.strokeStyle = 'rgba(252, 218, 134, 0.48)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i <= uSteps; i++) {
    const pt = flagSurface(i / uSteps, 0);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(252, 218, 134, 0.26)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i <= uSteps; i++) {
    const pt = flagSurface(i / uSteps, 1);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();
  ctx.restore();

  // C. CENTRAL HERO (REAL EVERYDAY BANGLADESHI CIVILIAN — CASUAL ROLLED-SLEEVE COTTON SHIRT, DRAPED GAMCHHA & ROLLED TROUSERS)
  const hx0 = 408;
  const hy0 = 390;
  const hw = 304;
  const hh = 480;
  const heroBuf = document.createElement('canvas');
  heroBuf.width = hw;
  heroBuf.height = hh;
  const hCtx = heroBuf.getContext('2d');

  if (hCtx) {
    hCtx.save();
    hCtx.translate(-hx0, -hy0);

    const baseFill = hCtx.createLinearGradient(455, 420, 658, 845);
    baseFill.addColorStop(0, '#281B12');
    baseFill.addColorStop(0.42, '#442D1B');
    baseFill.addColorStop(0.76, '#2B1D12');
    baseFill.addColorStop(1, '#120E0A');
    hCtx.fillStyle = baseFill;

    // Grounded everyday human silhouette planted firmly on the rocky peak (y ~ 822..838)
    hCtx.beginPath();
    // Natural relaxed left shoulder -> casually rolled short-sleeve cuff -> bare muscular raised arm -> gripping fingers on flagpole
    hCtx.moveTo(548, 549);
    hCtx.bezierCurveTo(530, 551, 517, 559, 511, 569);
    hCtx.bezierCurveTo(502, 549, 492, 527, 482, 509);
    hCtx.lineTo(486, 504); // soft rolled cotton sleeve edge
    hCtx.bezierCurveTo(478, 484, 474, 461, 470, 440);
    // Articulated gripping fingers & thumb wrapped naturally around flagpole at (462, 428)
    hCtx.bezierCurveTo(470, 432, 467, 422, 461, 419);
    hCtx.bezierCurveTo(455, 417, 450, 422, 451, 428);
    hCtx.bezierCurveTo(449, 433, 452, 439, 457, 445);
    hCtx.bezierCurveTo(461, 472, 469, 496, 478, 517);
    hCtx.lineTo(484, 521); // inner rolled sleeve cuff
    hCtx.bezierCurveTo(494, 549, 505, 571, 517, 591);
    // Natural ribcage & waist -> loose untucked casual cotton shirt hem fluttering slightly over hips
    hCtx.bezierCurveTo(519, 608, 520, 623, 521, 635);
    hCtx.bezierCurveTo(514, 648, 509, 663, 508, 676);
    hCtx.lineTo(520, 682);
    // Striding bent left leg (everyday rolled-cuff cotton trousers) -> bare ankle -> worn casual canvas shoe at (462..498, 824)
    hCtx.bezierCurveTo(499, 709, 488, 736, 483, 758);
    hCtx.bezierCurveTo(478, 777, 474, 794, 471, 808);
    hCtx.lineTo(468, 813);
    hCtx.lineTo(461, 822);
    hCtx.lineTo(495, 828);
    hCtx.lineTo(503, 815);
    hCtx.lineTo(501, 807);
    hCtx.bezierCurveTo(512, 782, 528, 750, 547, 713);
    hCtx.bezierCurveTo(554, 706, 561, 709, 565, 725);
    // Trailing right leg (everyday rolled-cuff trousers) -> ankle -> worn canvas shoe at (590..632, 836)
    hCtx.bezierCurveTo(573, 756, 581, 786, 587, 813);
    hCtx.lineTo(589, 828);
    hCtx.lineTo(618, 837);
    hCtx.lineTo(632, 829);
    hCtx.lineTo(621, 814);
    hCtx.bezierCurveTo(618, 784, 615, 756, 610, 728);
    hCtx.bezierCurveTo(606, 706, 601, 688, 596, 673);
    // Right loose untucked shirt tail -> waist -> ribcage -> armpit
    hCtx.lineTo(604, 667);
    hCtx.bezierCurveTo(599, 652, 594, 640, 589, 629);
    hCtx.bezierCurveTo(593, 616, 595, 605, 597, 595);
    // Lowered right arm: rolled casual sleeve -> bare muscular forearm -> expressive natural clenched hand
    hCtx.bezierCurveTo(601, 602, 604, 608, 607, 614);
    hCtx.lineTo(612, 614);
    hCtx.bezierCurveTo(621, 634, 629, 652, 636, 671);
    hCtx.lineTo(639, 681);
    hCtx.bezierCurveTo(634, 687, 636, 695, 643, 699);
    hCtx.bezierCurveTo(652, 704, 661, 698, 661, 689);
    hCtx.bezierCurveTo(660, 678, 655, 665, 649, 650);
    hCtx.bezierCurveTo(643, 632, 636, 615, 629, 599);
    hCtx.lineTo(634, 596);
    hCtx.bezierCurveTo(630, 585, 625, 575, 619, 567);
    hCtx.bezierCurveTo(611, 558, 601, 554, 590, 552);
    // Open casual collar -> throat & Adam's apple -> chin -> parted shouting lips -> nose -> brow -> natural wavy hair -> nape
    hCtx.lineTo(576, 549);
    hCtx.bezierCurveTo(575, 540, 576, 534, 579, 529);
    hCtx.bezierCurveTo(585, 528, 587, 525, 586, 521);
    hCtx.bezierCurveTo(587, 519, 586, 517, 588, 515);
    hCtx.bezierCurveTo(592, 513, 591, 510, 587, 507);
    hCtx.bezierCurveTo(589, 504, 590, 500, 587, 497);
    hCtx.bezierCurveTo(583, 490, 569, 486, 557, 489);
    hCtx.bezierCurveTo(547, 493, 543, 505, 547, 518);
    hCtx.bezierCurveTo(549, 529, 549, 540, 548, 549);
    hCtx.closePath();
    hCtx.fill();

    // Natural windswept wavy hair + tied cloth bandana/gamchha tails fluttering left
    hCtx.beginPath();
    hCtx.moveTo(547, 516);
    hCtx.bezierCurveTo(540, 505, 543, 491, 556, 486);
    hCtx.bezierCurveTo(564, 483, 576, 484, 584, 490);
    hCtx.bezierCurveTo(587, 493, 585, 497, 579, 498);
    hCtx.bezierCurveTo(568, 497, 558, 502, 553, 511);
    hCtx.closePath();
    hCtx.fill();

    hCtx.beginPath();
    hCtx.moveTo(548, 504);
    hCtx.quadraticCurveTo(537, 505, 529, 511);
    hCtx.quadraticCurveTo(538, 511, 548, 508);
    hCtx.moveTo(548, 507);
    hCtx.quadraticCurveTo(535, 513, 531, 522);
    hCtx.quadraticCurveTo(540, 519, 549, 511);
    hCtx.fill();

    // Casual rolled shirt-sleeve cuffs
    hCtx.beginPath();
    hCtx.moveTo(476, 512);
    hCtx.quadraticCurveTo(494, 499, 510, 496);
    hCtx.lineTo(514, 506);
    hCtx.quadraticCurveTo(496, 512, 482, 522);
    hCtx.closePath();
    hCtx.fill();

    hCtx.beginPath();
    hCtx.moveTo(604, 602);
    hCtx.quadraticCurveTo(620, 594, 636, 597);
    hCtx.lineTo(638, 607);
    hCtx.quadraticCurveTo(621, 606, 606, 613);
    hCtx.closePath();
    hCtx.fill();

    // Draped soft cloth gamchha / scarf hanging casually from left hip (no military ammo haversack)
    hCtx.beginPath();
    hCtx.moveTo(521, 632);
    hCtx.bezierCurveTo(506, 648, 496, 672, 492, 696);
    hCtx.bezierCurveTo(497, 702, 507, 700, 514, 690);
    hCtx.bezierCurveTo(519, 676, 524, 656, 529, 640);
    hCtx.closePath();
    hCtx.fill();

    // --- VOLUMETRIC 3D ANATOMICAL & EVERYDAY CLOTH CHIAROSCURO ---
    hCtx.save();
    hCtx.clip();

    // 1. Expressive sunlit human face (cheekbone, nose bridge, shouting jaw, neck muscle)
    const faceSun = hCtx.createRadialGradient(583, 512, 3, 573, 516, 34);
    faceSun.addColorStop(0, 'rgba(252, 168, 86, 0.92)');
    faceSun.addColorStop(0.5, 'rgba(168, 92, 38, 0.52)');
    faceSun.addColorStop(1, 'rgba(0, 0, 0, 0)');
    hCtx.fillStyle = faceSun;
    hCtx.fillRect(544, 484, 52, 66);

    // Tied red-accented cloth headband across forehead
    hCtx.fillStyle = 'rgba(116, 22, 16, 0.85)';
    hCtx.beginPath();
    hCtx.moveTo(547, 504);
    hCtx.quadraticCurveTo(567, 494, 587, 499);
    hCtx.lineTo(586, 504);
    hCtx.quadraticCurveTo(567, 499, 547, 508);
    hCtx.closePath();
    hCtx.fill();

    hCtx.fillStyle = 'rgba(4, 5, 3, 0.80)';
    hCtx.beginPath();
    hCtx.ellipse(582, 508, 3.2, 2.0, -0.1, 0, Math.PI * 2);
    hCtx.ellipse(583, 519, 2.6, 1.5, 0.05, 0, Math.PI * 2);
    hCtx.fill();

    paintClothFold(hCtx, 558, 524, 560, 536, 560, 552, 3.6, 'rgba(224, 146, 68, 0.54)', 'rgba(3, 4, 2, 0.80)', 1.5);

    // 2. Bare muscular raised arm + forearm tendons + sunlit gripping fingers
    const armSun = hCtx.createRadialGradient(488, 494, 6, 494, 518, 64);
    armSun.addColorStop(0, 'rgba(236, 150, 68, 0.68)');
    armSun.addColorStop(0.58, 'rgba(138, 78, 30, 0.32)');
    armSun.addColorStop(1, 'rgba(0, 0, 0, 0)');
    hCtx.fillStyle = armSun;
    hCtx.fillRect(446, 416, 92, 174);

    // Physical cast shadow right underneath rolled casual shirt sleeves
    hCtx.fillStyle = 'rgba(2, 3, 2, 0.80)';
    hCtx.beginPath();
    hCtx.moveTo(478, 513);
    hCtx.quadraticCurveTo(494, 502, 512, 498);
    hCtx.lineTo(511, 494);
    hCtx.quadraticCurveTo(493, 498, 476, 509);
    hCtx.closePath();
    hCtx.fill();

    hCtx.beginPath();
    hCtx.moveTo(606, 613);
    hCtx.quadraticCurveTo(621, 606, 638, 608);
    hCtx.lineTo(638, 613);
    hCtx.quadraticCurveTo(621, 611, 607, 617);
    hCtx.closePath();
    hCtx.fill();

    // Sunlit knuckles on pole-gripping hand & lowered hand
    hCtx.fillStyle = 'rgba(255, 198, 108, 0.68)';
    for (let k = 0; k < 4; k++) {
      hCtx.beginPath();
      hCtx.ellipse(455 + k * 1.4, 424 + k * 4.8, 2.5, 1.6, -0.2, 0, Math.PI * 2);
      hCtx.fill();
      hCtx.beginPath();
      hCtx.ellipse(656 - k * 1.5, 683 + k * 3.8, 2.6, 1.8, 0.3, 0, Math.PI * 2);
      hCtx.fill();
    }

    paintClothFold(hCtx, 622, 626, 634, 648, 646, 672, 5.2, 'rgba(232, 152, 68, 0.58)', 'rgba(3, 4, 2, 0.78)', 2);

    // 3. Soft cotton shirt torso, open V-neck collarbone skin & casual trouser key light
    const torsoSun = hCtx.createRadialGradient(562, 574, 10, 558, 594, 108);
    torsoSun.addColorStop(0, 'rgba(228, 146, 66, 0.58)');
    torsoSun.addColorStop(0.65, 'rgba(124, 68, 30, 0.28)');
    torsoSun.addColorStop(1, 'rgba(0, 0, 0, 0)');
    hCtx.fillStyle = torsoSun;
    hCtx.fillRect(455, 430, 208, 255);

    // Open shirt V-neck revealing bare upper chest / collarbone (casual civilian shirt, not buttoned tunic)
    hCtx.fillStyle = 'rgba(196, 118, 54, 0.62)';
    hCtx.beginPath();
    hCtx.moveTo(550, 549);
    hCtx.lineTo(562, 579);
    hCtx.lineTo(575, 550);
    hCtx.closePath();
    hCtx.fill();

    const thighLightL = hCtx.createRadialGradient(512, 722, 8, 512, 738, 66);
    thighLightL.addColorStop(0, 'rgba(206, 134, 58, 0.52)');
    thighLightL.addColorStop(1, 'rgba(0, 0, 0, 0)');
    hCtx.fillStyle = thighLightL;
    hCtx.fillRect(460, 678, 102, 150);

    const thighLightR = hCtx.createRadialGradient(590, 728, 8, 590, 738, 64);
    thighLightR.addColorStop(0, 'rgba(206, 134, 58, 0.48)');
    thighLightR.addColorStop(1, 'rgba(0, 0, 0, 0)');
    hCtx.fillStyle = thighLightR;
    hCtx.fillRect(548, 678, 94, 155);

    // 4. Soft casual collar folds & draped Bengali gamchha cloth sash (no brass belt/army strap)
    hCtx.save();
    hCtx.shadowColor = 'rgba(2, 3, 2, 0.78)';
    hCtx.shadowBlur = 4;
    hCtx.shadowOffsetY = 2.4;

    hCtx.fillStyle = 'rgba(154, 96, 44, 0.58)';
    hCtx.beginPath();
    hCtx.moveTo(548, 549); hCtx.lineTo(561, 576); hCtx.lineTo(545, 565); hCtx.closePath();
    hCtx.fill();
    hCtx.beginPath();
    hCtx.moveTo(576, 550); hCtx.lineTo(562, 576); hCtx.lineTo(580, 564); hCtx.closePath();
    hCtx.fill();

    // Soft draped cloth gamchha scarf across shoulder & knotted loosely at waist
    hCtx.fillStyle = 'rgba(104, 28, 18, 0.86)';
    hCtx.beginPath();
    hCtx.moveTo(585, 553);
    hCtx.lineTo(576, 551);
    hCtx.quadraticCurveTo(546, 594, 518, 634);
    hCtx.lineTo(524, 640);
    hCtx.quadraticCurveTo(554, 600, 585, 553);
    hCtx.closePath();
    hCtx.fill();

    // Subtle casual waistband gather (soft cloth tuck, no military belt buckle)
    hCtx.fillStyle = 'rgba(34, 22, 12, 0.86)';
    hCtx.beginPath();
    hCtx.moveTo(521, 633);
    hCtx.quadraticCurveTo(556, 639, 590, 631);
    hCtx.lineTo(590, 636);
    hCtx.quadraticCurveTo(556, 644, 521, 638);
    hCtx.closePath();
    hCtx.fill();
    hCtx.restore();

    // 5. Natural cotton shirt & everyday trouser folds + rolled trouser cuffs above bare ankles
    paintClothFold(hCtx, 482, 514, 496, 504, 512, 500, 4.8, 'rgba(204, 134, 56, 0.62)', 'rgba(3, 4, 2, 0.82)', 2.5);
    paintClothFold(hCtx, 606, 604, 620, 598, 635, 602, 5.0, 'rgba(228, 156, 70, 0.72)', 'rgba(3, 4, 2, 0.82)', 2.8);
    paintClothFold(hCtx, 518, 668, 556, 672, 596, 664, 5.4, 'rgba(202, 132, 54, 0.58)', 'rgba(3, 4, 2, 0.82)', 3.2);
    paintClothFold(hCtx, 534, 586, 552, 606, 562, 626, 4.4, 'rgba(194, 126, 54, 0.50)', 'rgba(3, 4, 2, 0.76)', 2.4);

    // Left casual trousers folds & rolled cuff above ankle
    paintClothFold(hCtx, 538, 688, 514, 716, 494, 744, 6.6, 'rgba(210, 140, 60, 0.66)', 'rgba(3, 4, 2, 0.82)', 3.2);
    paintClothFold(hCtx, 542, 706, 518, 738, 498, 768, 5.8, 'rgba(188, 124, 50, 0.54)', 'rgba(3, 4, 2, 0.82)', 3);
    paintClothFold(hCtx, 488, 756, 484, 780, 477, 800, 5.2, 'rgba(194, 128, 52, 0.50)', 'rgba(3, 4, 2, 0.82)', 2.8);
    paintClothFold(hCtx, 472, 796, 487, 799, 502, 797, 4.0, 'rgba(202, 136, 58, 0.48)', 'rgba(3, 4, 2, 0.80)', 2.2);

    // Right casual trousers folds & rolled cuff above ankle
    paintClothFold(hCtx, 584, 696, 594, 732, 594, 772, 6.4, 'rgba(222, 148, 64, 0.66)', 'rgba(3, 4, 2, 0.82)', 3.2);
    paintClothFold(hCtx, 594, 744, 604, 776, 607, 802, 5.6, 'rgba(204, 136, 54, 0.56)', 'rgba(3, 4, 2, 0.82)', 3);
    paintClothFold(hCtx, 589, 800, 604, 803, 619, 799, 4.0, 'rgba(192, 128, 52, 0.46)', 'rgba(3, 4, 2, 0.80)', 2.2);

    hCtx.restore();
    hCtx.restore();

    // 6. Dual-scale 3D heightfield normal-mapped fiery red-amber Fresnel rim & natural cloth texture pass
    shadeHumanBuffer(heroBuf, hx0, hy0, 1.38, fbm, {
      sunX: 540,
      sunY: 415,
      rimPower: 1.26,
      warmth: 1.0,
      hazeVeil: 0,
      grainStrength: 0.92,
      keyStrength: 1.12,
    });

    ctx.drawImage(heroBuf, hx0, hy0);
  }

  ctx.restore();
}

// Foreground craggy peak rocks & bent rebar overlapping hero boots so everyone stands firmly inside the rubble
function drawRubbleForegroundOcclusion(ctx: CanvasRenderingContext2D, rng: () => number): void {
  ctx.save();

  const peakCoverRocks: Array<[number, number, number, number, number]> = [
    [486, 831, 74, 26, -0.18],
    [546, 822, 78, 28, -0.06],
    [608, 835, 76, 26, 0.22],
    [356, 882, 74, 24, -0.24],
    [748, 898, 78, 24, 0.22],
    [214, 886, 54, 18, -0.20],
    [822, 902, 54, 18, 0.20],
    [954, 930, 56, 18, 0.16],
  ];

  for (const [cx, cy, w, h, rot] of peakCoverRocks) {
    const pts: Array<[number, number]> = [
      [-w * 0.52, h * 0.12],
      [-w * 0.26, -h * 0.48],
      [w * 0.08, -h * 0.42],
      [w * 0.44, -h * 0.28],
      [w * 0.52, h * 0.22],
      [w * 0.16, h * 0.52],
      [-w * 0.34, h * 0.44],
    ];
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    const g = ctx.createLinearGradient(0, -h * 0.5, 0, h * 0.5);
    g.addColorStop(0, '#282012');
    g.addColorStop(0.35, '#0D0F09');
    g.addColorStop(1, '#040604');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
    ctx.closePath();
    ctx.fill();

    // Sunlit top rock facet catching golden glow
    const sunTop = ctx.createLinearGradient(0, -h * 0.52, 0, -h * 0.1);
    sunTop.addColorStop(0, 'rgba(246, 188, 84, 0.56)');
    sunTop.addColorStop(1, 'rgba(42, 30, 14, 0)');
    ctx.fillStyle = sunTop;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.lineTo(pts[3][0], pts[3][1]);
    ctx.lineTo(pts[2][0] * 0.7, pts[2][1] + h * 0.26);
    ctx.lineTo(pts[1][0] * 0.75, pts[1][1] + h * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Barbed-wire wooden X-stakes & tangled wire coils on outer battlefield flanks (tragedy & battle)
  const drawBarbedWirePerimeter = (startX: number, endX: number, baseY: number, dir: 1 | -1) => {
    ctx.save();
    const stakeXs = [startX, (startX + endX) * 0.5, endX];
    ctx.strokeStyle = '#070A06';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    for (const sx of stakeXs) {
      const sy = baseY + (sx - startX) * 0.08 * dir;
      ctx.beginPath();
      ctx.moveTo(sx - 12, sy - 26);
      ctx.lineTo(sx + 12, sy + 10);
      ctx.moveTo(sx + 12, sy - 26);
      ctx.lineTo(sx - 12, sy + 10);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(246, 192, 88, 0.34)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(sx - 11, sy - 26);
      ctx.lineTo(sx + 11, sy + 9);
      ctx.stroke();
      ctx.strokeStyle = '#070A06';
      ctx.lineWidth = 3.2;
    }

    // Coiled barbed loops & barbs
    ctx.strokeStyle = '#080B07';
    ctx.lineWidth = 1.35;
    for (let c = 0; c < 11; c++) {
      const t = c / 10;
      const cx = startX + (endX - startX) * t;
      const cy = baseY - 12 + (cx - startX) * 0.08 * dir;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 14, 10, 0.25 * dir, 0, Math.PI * 2);
      ctx.stroke();
      // Barb ticks
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy - 11);
      ctx.lineTo(cx - 1, cy - 7);
      ctx.moveTo(cx + 4, cy + 8);
      ctx.lineTo(cx + 8, cy + 12);
      ctx.stroke();
    }
    ctx.restore();
  };

  drawBarbedWirePerimeter(16, 168, 944, 1);
  drawBarbedWirePerimeter(912, 1064, 954, -1);

  // Poignant battlefield sacrifice detail: a battered fallen combat helmet resting on a low rock slab
  ctx.save();
  ctx.translate(396, 926);
  ctx.rotate(-0.24);
  ctx.fillStyle = '#0B0E09';
  ctx.beginPath();
  ctx.arc(0, 0, 14.5, Math.PI, 0, false);
  ctx.lineTo(17, 3);
  ctx.quadraticCurveTo(0, 5.5, -17, 3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 208, 112, 0.62)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 14.2, Math.PI * 1.15, Math.PI * 1.85, false);
  ctx.stroke();
  ctx.restore();

  // Splintered shattered timber beam & ammo crate corner on the right slope
  ctx.save();
  ctx.translate(682, 946);
  ctx.rotate(0.28);
  ctx.fillStyle = '#090B07';
  ctx.beginPath();
  ctx.moveTo(-26, -5);
  ctx.lineTo(22, -4);
  ctx.lineTo(28, 0);
  ctx.lineTo(18, 6);
  ctx.lineTo(-24, 5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(244, 184, 82, 0.36)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-24, -4.5);
  ctx.lineTo(22, -3.5);
  ctx.stroke();
  ctx.restore();

  // Fine jagged foreground debris tufts over boot level
  ctx.lineCap = 'round';
  for (let i = 0; i < 24; i++) {
    const gx = 300 + rng() * 480;
    const gy = 835 + Math.abs(gx - 540) * 0.24 + rng() * 24;
    const len = 12 + rng() * 18;
    const ang = -Math.PI / 2 + (rng() - 0.5) * 1.1;
    ctx.strokeStyle = '#070905';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(ang) * len, gy + Math.sin(ang) * len);
    ctx.stroke();
  }

  ctx.restore();
}

// 9. ARCHIVAL EMERALD GROUND & EXPRESSIVE CRIMSON DRY-BRUSH SPLATTERS
function drawLowerForestGround(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  fbm: (x: number, y: number, octaves?: number) => number
): void {
  const groundH = POSTER_HEIGHT - 940;
  const gBuf = document.createElement('canvas');
  const gw = 360;
  const gh = 166;
  gBuf.width = gw;
  gBuf.height = gh;
  const gCtx = gBuf.getContext('2d');

  if (gCtx) {
    const img = gCtx.createImageData(gw, gh);
    const data = img.data;
    for (let y = 0; y < gh; y++) {
      const ny = y / gh;
      for (let x = 0; x < gw; x++) {
        const nx = x / gw;
        const grit = fbm(nx * 9.5, ny * 6.5, 4);
        const fine = fbm(nx * 28.0, ny * 20.0, 2);
        const centerBloom = Math.exp(-Math.pow((nx - 0.5) * 2.2, 2) - Math.pow((ny - 0.62) * 2.4, 2));
        const vig = 1 - Math.abs(nx - 0.5) * 0.45 - ny * 0.34;
        const idx = (y * gw + x) * 4;
        data[idx] = Math.max(0, Math.min(255, (2 + grit * 9 + (fine - 0.5) * 7 + centerBloom * 4) * vig));
        data[idx + 1] = Math.max(4, Math.min(255, (18 + grit * 26 + (fine - 0.5) * 12 + centerBloom * 18) * vig));
        data[idx + 2] = Math.max(2, Math.min(255, (10 + grit * 14 + (fine - 0.5) * 7 + centerBloom * 9) * vig));
        data[idx + 3] = 255;
      }
    }
    gCtx.putImageData(img, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 998);
    ctx.quadraticCurveTo(540, 956, POSTER_WIDTH, 998);
    ctx.lineTo(POSTER_WIDTH, POSTER_HEIGHT);
    ctx.lineTo(0, POSTER_HEIGHT);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(gBuf, 0, 940, POSTER_WIDTH, groundH);
    ctx.restore();
  }

  // Tapered high-velocity crimson dry-brush bristle strokes bursting behind ribbon tails
  ctx.save();
  const drawBrushBurst = (startX: number, startY: number, dirX: number) => {
    for (let i = 0; i < 54; i++) {
      const sy = startY + (rng() - 0.5) * 185;
      const len = 65 + rng() * 255;
      const thickness = 1.5 + rng() * 7.2;
      const angle = (dirX > 0 ? -0.34 : 0.34) + (rng() - 0.5) * 0.30;
      ctx.save();
      ctx.translate(startX, sy);
      ctx.rotate(angle);
      const grad = ctx.createLinearGradient(0, 0, dirX * len, 0);
      grad.addColorStop(0, 'rgba(228, 24, 26, 0.94)');
      grad.addColorStop(0.55, 'rgba(165, 12, 14, 0.52)');
      grad.addColorStop(1, 'rgba(120, 8, 10, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -thickness * 0.55);
      ctx.quadraticCurveTo(dirX * len * 0.55, -thickness * 0.25, dirX * len, 0);
      ctx.quadraticCurveTo(dirX * len * 0.55, thickness * 0.25, 0, thickness * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (let d = 0; d < 42; d++) {
      const dx = startX + dirX * (16 + rng() * 195);
      const dy = startY + (rng() - 0.5) * 195;
      const dr = 1.0 + rng() * 4.2;
      ctx.fillStyle = `rgba(218, 22, 24, ${0.38 + rng() * 0.58})`;
      ctx.beginPath();
      ctx.arc(dx, dy, dr, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  drawBrushBurst(165, 1075, -1);
  drawBrushBurst(915, 1055, 1);
  ctx.restore();
}

// 10. CURVED 3D RIBBON WITH FLUSH METALLIC GOLD TRIM & ARCH-WARPED BANGLA TEXT
function drawCurvedVictoryRibbon(ctx: CanvasRenderingContext2D): void {
  ctx.save();

  const leftX = 52;
  const rightX = 1028;
  const edgeTopY = 1000;
  const ctrlTopY = 960;
  const ribbonHeight = 86;

  // 3D folded side tails curling downward and inward
  const drawTail = (side: -1 | 1) => {
    const outerX = side === -1 ? leftX : rightX;
    const innerX = outerX - side * 86;
    const topY = edgeTopY + 18;
    const botY = edgeTopY + 198;

    const tailGrad = ctx.createLinearGradient(outerX, topY, innerX, botY);
    tailGrad.addColorStop(0, '#7E0C11');
    tailGrad.addColorStop(0.45, '#AF141B');
    tailGrad.addColorStop(1, '#5D060A');

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = tailGrad;
    ctx.beginPath();
    ctx.moveTo(outerX, topY);
    ctx.bezierCurveTo(
      outerX + side * 34,
      topY + 86,
      outerX + side * 42,
      botY - 12,
      innerX,
      botY
    );
    ctx.bezierCurveTo(
      innerX + side * 46,
      botY - 44,
      innerX + side * 42,
      topY + 78,
      outerX - side * 66,
      topY + 54
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Inner crease shadow beneath main ribbon fold
    ctx.fillStyle = 'rgba(20, 2, 4, 0.68)';
    ctx.beginPath();
    ctx.moveTo(outerX - side * 2, topY + 60);
    ctx.lineTo(outerX - side * 68, topY + 50);
    ctx.lineTo(outerX - side * 72, topY + 84);
    ctx.lineTo(outerX - side * 10, topY + 92);
    ctx.closePath();
    ctx.fill();
  };

  drawTail(-1);
  drawTail(1);

  // Cast shadow beneath main arched ribbon
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.68)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = '#B8131A';
  ctx.beginPath();
  ctx.moveTo(leftX, edgeTopY);
  ctx.quadraticCurveTo(540, ctrlTopY, rightX, edgeTopY);
  ctx.lineTo(rightX, edgeTopY + ribbonHeight);
  ctx.quadraticCurveTo(540, ctrlTopY + ribbonHeight, leftX, edgeTopY + ribbonHeight);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Main curved crimson ribbon face
  const ribbonGrad = ctx.createLinearGradient(leftX, edgeTopY, rightX, edgeTopY);
  ribbonGrad.addColorStop(0.0, '#A40E14');
  ribbonGrad.addColorStop(0.18, '#D71B21');
  ribbonGrad.addColorStop(0.5, '#E62329');
  ribbonGrad.addColorStop(0.82, '#D71B21');
  ribbonGrad.addColorStop(1.0, '#A40E14');

  ctx.fillStyle = ribbonGrad;
  ctx.beginPath();
  ctx.moveTo(leftX, edgeTopY);
  ctx.quadraticCurveTo(540, ctrlTopY, rightX, edgeTopY);
  ctx.lineTo(rightX, edgeTopY + ribbonHeight);
  ctx.quadraticCurveTo(540, ctrlTopY + ribbonHeight, leftX, edgeTopY + ribbonHeight);
  ctx.closePath();
  ctx.fill();

  // Satin sheen & bottom bevel shadow clipped inside ribbon
  ctx.save();
  ctx.clip();
  const satinGrad = ctx.createLinearGradient(0, ctrlTopY, 0, edgeTopY + ribbonHeight);
  satinGrad.addColorStop(0, 'rgba(255, 174, 148, 0.24)');
  satinGrad.addColorStop(0.3, 'rgba(255, 255, 255, 0.08)');
  satinGrad.addColorStop(0.62, 'rgba(0, 0, 0, 0)');
  satinGrad.addColorStop(1, 'rgba(52, 2, 6, 0.45)');
  ctx.fillStyle = satinGrad;
  ctx.fillRect(leftX, ctrlTopY, rightX - leftX, ribbonHeight + 60);
  ctx.restore();

  // Flush metallic gold top trim sitting cleanly on the ribbon crest (no floating gap)
  const goldGrad = ctx.createLinearGradient(leftX, edgeTopY, rightX, edgeTopY);
  goldGrad.addColorStop(0.0, '#9E680E');
  goldGrad.addColorStop(0.24, '#EAC04C');
  goldGrad.addColorStop(0.5, '#FFF09E');
  goldGrad.addColorStop(0.76, '#EAC04C');
  goldGrad.addColorStop(1.0, '#9E680E');

  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(leftX + 1, edgeTopY - 2);
  ctx.quadraticCurveTo(540, ctrlTopY - 2, rightX - 1, edgeTopY - 2);
  ctx.stroke();

  // Subtle gold bottom hairline trim for crisp jewel-like finish
  ctx.strokeStyle = 'rgba(255, 226, 132, 0.36)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(leftX + 2, edgeTopY + ribbonHeight - 2);
  ctx.quadraticCurveTo(540, ctrlTopY + ribbonHeight - 2, rightX - 2, edgeTopY + ribbonHeight - 2);
  ctx.stroke();

  // Arch-warped Bangla typography ("মহান বিজয় দিবস") following the quadratic curve of the ribbon
  const txtW = 760;
  const txtH = 120;
  const txtBuf = document.createElement('canvas');
  txtBuf.width = txtW;
  txtBuf.height = txtH;
  const tCtx = txtBuf.getContext('2d');

  const getRibbonCenterY = (px: number): number => {
    const t = (px - leftX) / (rightX - leftX);
    const omt = 1 - t;
    const topY = omt * omt * edgeTopY + 2 * omt * t * ctrlTopY + t * t * edgeTopY;
    return topY + ribbonHeight * 0.52;
  };

  if (tCtx) {
    tCtx.font = "700 60px 'Hind Siliguri', 'Noto Sans Bengali', sans-serif";
    tCtx.textAlign = 'center';
    tCtx.textBaseline = 'middle';
    tCtx.shadowColor = 'rgba(42, 2, 6, 0.62)';
    tCtx.shadowBlur = 7;
    tCtx.shadowOffsetY = 3;
    tCtx.fillStyle = '#F9F6EC';
    tCtx.fillText('মহান বিজয় দিবস', txtW / 2, txtH / 2);

    const sliceW = 2;
    const destStartX = 540 - txtW / 2;
    for (let sx = 0; sx < txtW; sx += sliceW) {
      const destX = destStartX + sx;
      const destCenterY = getRibbonCenterY(destX + sliceW * 0.5);
      ctx.drawImage(
        txtBuf,
        sx,
        0,
        sliceW,
        txtH,
        destX,
        destCenterY - txtH / 2,
        sliceW,
        txtH
      );
    }
  } else {
    ctx.font = "700 60px 'Hind Siliguri', 'Noto Sans Bengali', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F9F6EC';
    ctx.fillText('মহান বিজয় দিবস', 540, 1024);
  }

  ctx.restore();
}

// 11. MONUMENTAL TYPOGRAPHY HIERARCHY & SAFE ARCHIVAL MARGINS
function drawPosterTypography(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Top small tracked kicker with subtle flanking hairline rules
  ctx.font = "600 20px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillStyle = '#EFE9D8';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 8;
  drawTrackedText(ctx, 'THE LIBERATION WAR  ·  1971', 540, 74, 6.4);

  // Subtle decorative hairline ticks flanking top kicker
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(246, 206, 120, 0.45)';
  ctx.fillRect(198, 66, 52, 1.5);
  ctx.fillRect(830, 66, 52, 1.5);

  // Large monumental display title: "VICTORY DAY"
  ctx.font = "900 116px 'Playfair Display', Georgia, serif";
  const titleGrad = ctx.createLinearGradient(0, 106, 0, 196);
  titleGrad.addColorStop(0, '#FFFDF7');
  titleGrad.addColorStop(0.55, '#F3EEE1');
  titleGrad.addColorStop(1, '#DBD3BE');
  ctx.fillStyle = titleGrad;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 5;
  drawTrackedText(ctx, 'VICTORY DAY', 540, 190, 3.2);

  // Subtle protective atmospheric halo behind "BANGLADESH" for high legibility over sun & storm clouds
  ctx.save();
  ctx.shadowColor = 'transparent';
  const subGlow = ctx.createLinearGradient(180, 248, 900, 248);
  subGlow.addColorStop(0, 'rgba(0, 12, 6, 0)');
  subGlow.addColorStop(0.25, 'rgba(18, 8, 4, 0.28)');
  subGlow.addColorStop(0.5, 'rgba(28, 4, 4, 0.34)');
  subGlow.addColorStop(0.75, 'rgba(18, 8, 4, 0.28)');
  subGlow.addColorStop(1, 'rgba(0, 12, 6, 0)');
  ctx.fillStyle = subGlow;
  ctx.fillRect(180, 232, 720, 42);
  ctx.restore();

  // Wide-spaced uppercase subtitle: "B A N G L A D E S H"
  ctx.font = "600 31px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillStyle = '#F7F3E7';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 2;
  drawTrackedText(ctx, 'BANGLADESH', 540, 264, 38);

  // Stylish Collector-Edition Bottom Lockup: "16 DECEMBER" + Ornamental Gold Flanking Rules & Crimson Diamond Emblem
  ctx.save();
  // Soft warm ambient glow behind bottom title block
  const bottomGlow = ctx.createRadialGradient(540, 1272, 24, 540, 1272, 320);
  bottomGlow.addColorStop(0, 'rgba(248, 202, 102, 0.10)');
  bottomGlow.addColorStop(0.55, 'rgba(182, 28, 32, 0.05)');
  bottomGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bottomGlow;
  ctx.fillRect(160, 1200, 760, 180);

  // Tapered flanking metallic gold rules & diamond pips framing "16 DECEMBER"
  const drawDiamondPip = (px: number, py: number, size: number, fill: string | CanvasGradient) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(px, py - size);
    ctx.lineTo(px + size * 1.15, py);
    ctx.lineTo(px, py + size);
    ctx.lineTo(px - size * 1.15, py);
    ctx.closePath();
    ctx.fill();
  };

  const leftFlankGrad = ctx.createLinearGradient(142, 1244, 248, 1244);
  leftFlankGrad.addColorStop(0, 'rgba(234, 192, 76, 0)');
  leftFlankGrad.addColorStop(1, 'rgba(246, 212, 114, 0.82)');
  ctx.fillStyle = leftFlankGrad;
  ctx.fillRect(142, 1243, 102, 2);

  const rightFlankGrad = ctx.createLinearGradient(836, 1244, 938, 1244);
  rightFlankGrad.addColorStop(0, 'rgba(246, 212, 114, 0.82)');
  rightFlankGrad.addColorStop(1, 'rgba(234, 192, 76, 0)');
  ctx.fillStyle = rightFlankGrad;
  ctx.fillRect(836, 1243, 102, 2);

  drawDiamondPip(254, 1244, 5.2, '#ECC45A');
  drawDiamondPip(826, 1244, 5.2, '#ECC45A');

  // Beveled embossed foil "16 DECEMBER" title
  ctx.font = "900 62px 'Playfair Display', Georgia, serif";
  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;

  // Deep engraved crimson-bronze under-shadow pass
  ctx.fillStyle = 'rgba(54, 12, 10, 0.72)';
  drawTrackedText(ctx, '16 DECEMBER', 540, 1266.5, 4.8);

  // Main metallic champagne-gold & ivory gradient pass
  const dateGrad = ctx.createLinearGradient(0, 1212, 0, 1268);
  dateGrad.addColorStop(0, '#FFFDF7');
  dateGrad.addColorStop(0.45, '#F8EDD0');
  dateGrad.addColorStop(0.78, '#E4BC64');
  dateGrad.addColorStop(1, '#F6E6BA');
  ctx.fillStyle = dateGrad;
  drawTrackedText(ctx, '16 DECEMBER', 540, 1264, 4.8);

  // Crisp hairline gold inner highlight stroke on "16 DECEMBER"
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  const chars = Array.from('16 DECEMBER');
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalW = widths.reduce((sum, w) => sum + w, 0) + 4.8 * Math.max(0, chars.length - 1);
  let cxCursor = 540 - totalW / 2;
  ctx.textAlign = 'left';
  ctx.strokeStyle = 'rgba(255, 244, 200, 0.42)';
  ctx.lineWidth = 0.85;
  for (let i = 0; i < chars.length; i++) {
    ctx.strokeText(chars[i], cxCursor, 1264);
    cxCursor += widths[i] + 4.8;
  }
  ctx.textAlign = 'center';

  // Tapered crimson & gold divider rule split by a central jewel diamond
  const leftRule = ctx.createLinearGradient(324, 1298, 524, 1298);
  leftRule.addColorStop(0, 'rgba(200, 30, 36, 0)');
  leftRule.addColorStop(0.45, '#C81E24');
  leftRule.addColorStop(1, '#ECC45A');
  ctx.fillStyle = leftRule;
  ctx.fillRect(324, 1297, 200, 2.5);

  const rightRule = ctx.createLinearGradient(556, 1298, 756, 1298);
  rightRule.addColorStop(0, '#ECC45A');
  rightRule.addColorStop(0.55, '#C81E24');
  rightRule.addColorStop(1, 'rgba(200, 30, 36, 0)');
  ctx.fillStyle = rightRule;
  ctx.fillRect(556, 1297, 200, 2.5);

  drawDiamondPip(540, 1298, 7.2, '#ECC45A');
  drawDiamondPip(540, 1298, 4.4, '#DC2228');

  // Refined tracked bottom subtitle: "BIRTH OF A NATION"
  ctx.font = "600 22px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillStyle = '#EBE4D0';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 8;
  drawTrackedText(ctx, 'BIRTH OF A NATION', 540, 1344, 5.2);
  ctx.restore();

  ctx.restore();
}

// 12. GLOWING BATTLEFIELD EMBERS, FLYING SPARK STREAKS, ASH FLAKES, FILM GRAIN & DEEP VIGNETTE
function drawEmbersGrainAndVignette(ctx: CanvasRenderingContext2D, rng: () => number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Glowing radial-halo ash & fire embers drifting upward from the battlefield
  for (let i = 0; i < 165; i++) {
    const ex = 40 + rng() * 1000;
    const ey = 210 + rng() * 750;
    const er = 1.2 + rng() * 4.6;
    const alpha = 0.28 + rng() * 0.65;
    const isHot = rng() > 0.34;
    const eg = ctx.createRadialGradient(ex, ey, 0, ex, ey, er * 2.5);
    eg.addColorStop(0, isHot ? `rgba(255, 242, 184, ${alpha})` : `rgba(255, 148, 54, ${alpha})`);
    eg.addColorStop(0.42, isHot ? `rgba(255, 168, 56, ${alpha * 0.58})` : `rgba(225, 62, 18, ${alpha * 0.52})`);
    eg.addColorStop(1, 'rgba(255, 90, 20, 0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(ex, ey, er * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wind-streaked diagonal sparks flying from the rubble across the blazing sky
  ctx.lineCap = 'round';
  for (let s = 0; s < 38; s++) {
    const sx = 60 + rng() * 960;
    const sy = 290 + rng() * 640;
    const len = 10 + rng() * 32;
    const ang = -1.24 + (rng() - 0.5) * 0.55;
    const ex = sx + Math.cos(ang) * len;
    const ey = sy + Math.sin(ang) * len;
    const sg = ctx.createLinearGradient(sx, sy, ex, ey);
    sg.addColorStop(0, 'rgba(255, 120, 32, 0)');
    sg.addColorStop(0.55, 'rgba(255, 198, 84, 0.58)');
    sg.addColorStop(1, 'rgba(255, 244, 188, 0.88)');
    ctx.strokeStyle = sg;
    ctx.lineWidth = 0.9 + rng() * 1.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }
  ctx.restore();

  // Dark drifting charcoal ash flakes silhouetted against the sunlit sky
  ctx.save();
  for (let a = 0; a < 44; a++) {
    const ax = 40 + rng() * 1000;
    const ay = 340 + rng() * 540;
    const aw = 2.0 + rng() * 4.5;
    const ah = 1.0 + rng() * 2.4;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rng() * Math.PI);
    ctx.fillStyle = `rgba(12, 14, 10, ${0.28 + rng() * 0.34})`;
    ctx.fillRect(-aw * 0.5, -ah * 0.5, aw, ah);
    ctx.restore();
  }
  ctx.restore();

  const tileSize = 256;
  const noiseCanvas = document.createElement('canvas');
  noiseCanvas.width = tileSize;
  noiseCanvas.height = tileSize;
  const nCtx = noiseCanvas.getContext('2d');

  if (nCtx) {
    const imgData = nCtx.createImageData(tileSize, tileSize);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.floor(rng() * 255);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 34;
    }
    nCtx.putImageData(imgData, 0, 0);

    const pattern = ctx.createPattern(noiseCanvas, 'repeat');
    if (pattern) {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);
      ctx.restore();
    }
  }

  // Deep cinematic gallery vignette intensifying corner drama
  const vignette = ctx.createRadialGradient(
    POSTER_WIDTH / 2,
    POSTER_HEIGHT * 0.45,
    POSTER_WIDTH * 0.33,
    POSTER_WIDTH / 2,
    POSTER_HEIGHT * 0.5,
    POSTER_HEIGHT * 0.72
  );
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 6, 3, 0.58)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);

  // Collector-edition thin inset archival border frame
  ctx.save();
  ctx.strokeStyle = 'rgba(246, 226, 174, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(22, 22, POSTER_WIDTH - 44, POSTER_HEIGHT - 44);
  ctx.restore();
}

export function renderVictoryPoster(canvas: HTMLCanvasElement, scale = 1): void {
  canvas.width = POSTER_WIDTH * scale;
  canvas.height = POSTER_HEIGHT * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rng = createRng(19711216);
  const { fbm, ridged } = createNoise2D(19711216);

  ctx.save();
  ctx.scale(scale, scale);
  ctx.clearRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);

  drawDramaticSkyAndClouds(ctx, rng, fbm, ridged);
  drawCrimsonSun(ctx, rng, fbm, ridged);
  drawFighterJets(ctx, rng);
  drawBombedRuins(ctx, rng);
  drawMartyrsMemorial(ctx, rng);
  drawHorizonMist(ctx);
  drawSupportingFighters(ctx, fbm);
  drawRubbleMound(ctx, rng);
  drawCentralHeroAndFlag(ctx, rng, fbm);
  drawRubbleForegroundOcclusion(ctx, rng);
  drawLowerForestGround(ctx, rng, fbm);
  drawCurvedVictoryRibbon(ctx);
  drawPosterTypography(ctx);
  drawEmbersGrainAndVignette(ctx, rng);

  ctx.restore();
}
