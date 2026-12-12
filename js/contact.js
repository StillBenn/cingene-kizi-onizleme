/* Gypsy Girl — contact: a night garden around the emblem, mirrored in still water.
   ---------------------------------------------------------------------------------
   The garden (photographic flower clusters, a butterfly, fireflies, the emblem) is
   painted into an offscreen 2D canvas each frame; a WebGL pass then lights it and
   mirrors it into the water below the horizon. The pointer is a second light that
   wakes the flowers it passes, and over the water it leaves rings that spread and
   fade (a small wave simulation, one cell per 8 px). On arrival the emblem rises
   out of the dark first, then the light spreads from it and opens the garden.
   Without WebGL the page keeps its dark ground and the emblem mask (CSS). No libraries. */
(function () {
  "use strict";
  var sec = document.querySelector("[data-gc]");
  var cv = sec && sec.querySelector("[data-gc-canvas]");
  if (!cv) return;
  var gl = cv.getContext("webgl", { premultipliedAlpha: true, antialias: false, alpha: false });
  if (!gl) { sec.classList.add("no-gl"); return; }
  document.documentElement.classList.add("gc-gl");
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var base = cv.getAttribute("data-src");

  /* the garden, in emblem heights (E) from the emblem's centre; y down. d: depth (1 front .. .3 back),
     z: drawn in front of the emblem, r: turn (deg), s: size in E, sw: how much it sways */
  var PLAN = [
    { k: "cicek/fern",        x: -1.55, y: -.05, s: 1.5,  r: -30, d: .35 },
    { k: "cicek/lilac",       x: 2.5,   y: -1.0, s: 1.15, r: 160, d: .4, m: [1.35, -.55] },
    { k: "cicek/astilbe",     x: -1.0,  y: -.85, s: 1.05, r: -150, d: .45 },
    { k: "cicek/pistachiofruit", x: 2.62, y: .42, s: 1.15, r: -12, d: .6, m: [1.3, .1] },
    { k: "cicek/hellebore",   x: -.95,  y: .38,  s: 1.0,  r: 8,   d: .55 },
    { k: "cicek/cacao",       x: .5,    y: -1.02, s: .9, r: 175, d: .7, m: [.82, -.78] },
    { k: "logo" },
    { k: "cicek/pistachio",   x: -1.05, y: .42,  s: 1.0,  r: 6,   d: .9, z: 1, m: [-.85, .4] },
    { k: "cicek/geranium",    x: .7,    y: .48,  s: .78,  r: -20, d: .85, z: 1 },
    { k: "cicek/dahlia",      x: -.72,  y: .68,  s: .4,   r: 0,   d: .95, z: 1, m: [-.6, .7] },
    { k: "cicek/kelebek",           x: -.52,  y: -.42, s: .36,  r: -18, d: 1, z: 1, fly: 1 }
  ];
  var CREAM = [242, 226, 196];
  var IVORY = [226, 212, 190], IVORY_HI = [236, 224, 204], INK = [92, 50, 46];   /* the logo: maroon ink (#562F2F, lifted a touch for the night) on ivory */

  /* ---------- offscreen garden ---------- */
  var sc = document.createElement("canvas"), sx = sc.getContext("2d");
  var imgs = {}, waiting = 0;
  PLAN.forEach(function (p, i) {
    p.ph = i * 1.7; p.a = 0; p.v = 0;
    if (p.k === "logo" || imgs[p.k]) return;
    var im = new Image(); waiting++;
    im.decoding = "async";
    im.onload = function () { imgs[p.k] = soften(im); done(); };
    im.onerror = function () { done(); };
    im.src = base + p.k + ".webp";
    imgs[p.k] = im;
  });
  /* Every picture fades out well before its frame (as in the footer garden), so a leaf the photograph's
     frame cut through dissolves into the night instead of ending on a straight line. Drawn once per picture:
     its alpha is multiplied by a smooth ramp from each edge (16 % of the side, smoothstep profile). */
  function soften(im) {
    var w = im.naturalWidth, h = im.naturalHeight, c = document.createElement("canvas");
    c.width = w; c.height = h;
    var x = c.getContext("2d");
    x.drawImage(im, 0, 0);
    x.globalCompositeOperation = "destination-in";
    function ramp(x0, y0, x1, y1) {
      var g = x.createLinearGradient(x0, y0, x1, y1);
      for (var i = 0; i <= 8; i++) { var t = i / 8; g.addColorStop(t * .16, "rgba(0,0,0," + (t * t * (3 - 2 * t)).toFixed(3) + ")"); }
      g.addColorStop(1, "#000");
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    }
    ramp(0, 0, w, 0); ramp(w, 0, 0, 0); ramp(0, 0, 0, h); ramp(0, h, 0, 0);
    c.ok = true;
    return c;
  }
  /* the emblem in the brand's own colours, as printed: the medallion's ivory ground (img/logo/plate.png,
     the logo's outline) with the mark in its maroon ink on top, drawn once into its own canvas */
  var logo = document.createElement("canvas"), logoOk = false;
  (function () {
    var im = new Image(), pl = new Image(), n = 2; waiting++;
    function both() {
      if (--n) return;
      var h = 900, w = Math.round(h * (im.naturalWidth || 860) / (im.naturalHeight || 1000));
      logo.width = w; logo.height = h;
      var c = logo.getContext("2d");
      /* ground: ivory, a touch warmer at the top where the sun rays are */
      var t = document.createElement("canvas"); t.width = w; t.height = h;
      var tc = t.getContext("2d");
      tc.drawImage(pl, 0, 0, w, h);
      tc.globalCompositeOperation = "source-in";
      var g = tc.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "rgb(" + IVORY_HI.join(",") + ")"); g.addColorStop(1, "rgb(" + IVORY.join(",") + ")");
      tc.fillStyle = g; tc.fillRect(0, 0, w, h);
      c.drawImage(t, 0, 0);
      var ink = document.createElement("canvas"); ink.width = w; ink.height = h;
      var ic = ink.getContext("2d");
      ic.drawImage(im, 0, 0, w, h);
      ic.globalCompositeOperation = "source-in";
      ic.fillStyle = "rgb(" + INK.join(",") + ")"; ic.fillRect(0, 0, w, h);
      c.drawImage(ink, 0, 0);
      logoOk = true; done();
    }
    im.onload = pl.onload = both;
    im.onerror = pl.onerror = function () { n = 99; done(); };
    im.src = base + "logo/gypsy-girl.svg";
    pl.src = base + "logo/plate.png";
  })();
  var born = 0;
  function done() { if (--waiting <= 0) { sec.classList.add("is-ready"); size(); kick(); } }

  /* fireflies: slow wandering points of warm light */
  var FLY = [];
  for (var f = 0; f < 22; f++) FLY.push({ x: Math.random(), y: Math.random(), p: Math.random() * 6.28, s: .4 + Math.random() * .8 });

  /* ---------- WebGL: light + water ---------- */
  var VS = "attribute vec2 aP;varying vec2 vUv;void main(){vUv=aP*.5+.5;gl_Position=vec4(aP,0.,1.);}";
  var FS = [
    "precision mediump float;",
    "uniform sampler2D uScene, uWave; uniform vec2 uRes, uM, uE; uniform float uHz, uT, uRev, uML, uER;",
    "varying vec2 vUv;",
    "vec3 lit(vec2 uv){",
    "  vec3 c=texture2D(uScene,uv).rgb;",
    "  vec2 px=uv*uRes;",
    "  float de=length((px-uE)/uER), dm=length((px-uM)/(uRes.y*.32));",
    /* the garden sits in low light; the emblem glows, the hand carries a second light */
    "  float L=.30+.95*exp(-de*de*1.1)+uML*.85*exp(-dm*dm);",
    /* the opening: light spreads out from the emblem */
    "  float open=smoothstep(uRev,uRev-.9,de);",
    "  return c*mix(.04,min(L,1.35),open);",
    "}",
    "void main(){",
    "  vec2 uv=vec2(vUv.x,1.-vUv.y);",           /* y down, like the 2D canvas */
    "  float hz=uHz;",
    "  if(uv.y<hz){ gl_FragColor=vec4(lit(uv)*mix(1.,.72,smoothstep(hz-.045,hz,uv.y)),1.); return; }",
    "  float w=(uv.y-hz)/(1.-hz);",
    /* the rings left by the hand + a slow swell, both bend the mirrored picture */
    "  vec2 wt=vec2(1./192.,1./72.);",
    "  vec2 wv=vec2(uv.x,w);",
    "  float hL=texture2D(uWave,wv-vec2(wt.x,0.)).r, hR=texture2D(uWave,wv+vec2(wt.x,0.)).r;",
    "  float hU=texture2D(uWave,wv-vec2(0.,wt.y)).r, hD=texture2D(uWave,wv+vec2(0.,wt.y)).r;",
    "  vec2 g=vec2(hR-hL,hD-hU)*.9;",
    "  float sw=sin(uv.x*38.+uT*.9+w*22.)*.0016+sin(uv.x*91.-uT*1.3+w*55.)*.0009;",
    "  vec2 ruv=vec2(uv.x+g.x*.09+sw*.6, hz-(uv.y-hz)*1.08+g.y*.05+sw*(1.+w*3.));",
    "  ruv.y=clamp(ruv.y,0.,hz-.002);",
    "  vec3 r=lit(ruv)*.5+lit(ruv+vec2(0.,.004))*.3+lit(ruv-vec2(0.,.006))*.2;",
    /* the water darkens away from the horizon and catches a little sheen on the rings */
    "  float fade=mix(.62,.04,smoothstep(0.,.55,w))*mix(.8,1.,smoothstep(0.,.05,w));",
    "  vec3 col=r*fade+vec3(.95,.86,.7)*(max(0.,g.y)*.5+abs(g.x)*.18)*(1.-w*.7);",
    "  float bx=(uv.x*uRes.x-uE.x)/(uER*1.1);",
    "  col+=vec3(.05,.042,.036)*(1.-smoothstep(0.,.22,w))*min(uRev,1.)*.35;",
    "  col+=vec3(.95,.8,.58)*.10*exp(-bx*bx)*(1.-smoothstep(0.,.16,w))*min(uRev,1.);",
    "  gl_FragColor=vec4(col,1.);",
    "}"].join("\n");
  function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }
  var pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
  gl.bindAttribLocation(pr, 0, "aP"); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn("contact:", gl.getProgramInfoLog(pr)); sec.classList.add("no-gl"); return; }
  gl.useProgram(pr);
  var U = {};
  ["uScene", "uWave", "uRes", "uM", "uE", "uHz", "uT", "uRev", "uML", "uER"].forEach(function (k) { U[k] = gl.getUniformLocation(pr, k); });
  var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  function tex(unit) {
    var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  var tScene = tex(0), tWave = tex(1);
  gl.uniform1i(U.uScene, 0); gl.uniform1i(U.uWave, 1);

  /* ---------- the water: a damped wave field ---------- */
  var RW = 192, RH = 72, A = new Float32Array(RW * RH), B = new Float32Array(RW * RH), W8 = new Uint8Array(RW * RH);
  function drop(x, y, amt) {
    var cx = Math.round(x * (RW - 1)), cy = Math.round(y * (RH - 1));
    for (var j = -2; j <= 2; j++) for (var i = -3; i <= 3; i++) {
      var X = cx + i, Y = cy + j;
      if (X < 1 || Y < 1 || X >= RW - 1 || Y >= RH - 1) continue;
      var f = Math.exp(-(i * i / 4 + j * j / 2));
      A[Y * RW + X] += amt * f;
    }
  }
  function waves() {
    for (var y = 1; y < RH - 1; y++) for (var x = 1; x < RW - 1; x++) {
      var i = y * RW + x;
      var n = (A[i - 1] + A[i + 1] + A[i - RW] + A[i + RW]) * .5 - B[i];
      B[i] = n * .982;
    }
    var t = A; A = B; B = t;
    for (var k = 0; k < A.length; k++) W8[k] = Math.max(0, Math.min(255, 128 + A[k] * 90));
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, RW, RH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, W8);
  }

  /* ---------- size and layout ---------- */
  var Wd = 1, Hd = 1, dpr = 1, HZ = .7, E = 300, EX = 0, EY = 0, mobile = false;
  function size() {
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    var r = cv.getBoundingClientRect();
    Wd = Math.max(1, Math.round(r.width * dpr)); Hd = Math.max(1, Math.round(r.height * dpr));
    cv.width = Wd; cv.height = Hd; sc.width = Wd; sc.height = Hd;
    gl.viewport(0, 0, Wd, Hd);
    mobile = r.width < 760;
    HZ = mobile ? .74 : .72;
    E = Hd * (mobile ? .3 : .34);
    EX = Wd * (mobile ? .5 : .43);
    EY = Hd * (mobile ? .4 : .41);
    kick();
  }
  addEventListener("resize", function () { clearTimeout(size.t); size.t = setTimeout(size, 120); });

  /* ---------- pointer ---------- */
  var M = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4, l: 0, tl: 0, px: 0, py: 0 };
  addEventListener("pointermove", function (e) {
    var r = cv.getBoundingClientRect();
    var x = (e.clientX - r.left) * dpr, y = (e.clientY - r.top) * dpr;
    if (M.tx < -1e3) { M.x = x; M.y = y; }
    M.tx = x; M.ty = y; M.tl = 1;
    /* over the water the hand leaves rings, stronger when it moves faster */
    if (!reduced && y > Hd * HZ) {
      var sp = Math.min(1, Math.hypot(x - M.px, y - M.py) / (24 * dpr));
      if (sp > .05) drop(x / Wd, (y - Hd * HZ) / (Hd * (1 - HZ)), 1.6 * sp);
    }
    M.px = x; M.py = y; kick();
  }, { passive: true });
  document.addEventListener("pointerleave", function () { M.tl = 0; kick(); });
  /* a tap on the water drops one ring */
  cv.addEventListener("pointerdown", function (e) {
    var r = cv.getBoundingClientRect(), y = (e.clientY - r.top) * dpr;
    if (y > Hd * HZ) drop((e.clientX - r.left) * dpr / Wd, (y - Hd * HZ) / (Hd * (1 - HZ)), 3.2);
    kick();
  });

  /* ---------- painting ---------- */
  function ease(t) { return t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3); }
  function paint(now, s) {
    sx.setTransform(1, 0, 0, 1, 0, 0);
    /* night ground: a faint warm pool behind the emblem */
    var g = sx.createRadialGradient(EX, EY, 0, EX, EY, Hd * .9);
    g.addColorStop(0, "#2B211B"); g.addColorStop(.55, "#1A1512"); g.addColorStop(1, "#110E0C");
    sx.fillStyle = g; sx.fillRect(0, 0, Wd, Hd);
    var mxE = (M.x - EX) / Wd, myE = (M.y - EY) / Hd;
    var logoA = ease((s - .05) / .8), floraA = ease((s - .4) / 1.6);
    for (var n = 0; n < PLAN.length; n++) {
      var p = PLAN[n];
      if (p.k === "logo") {
        if (!logoOk) continue;
        var lh = E, lw = lh * logo.width / logo.height;
        sx.globalAlpha = logoA;
        /* a soft halo, then the mark */
        sx.shadowColor = "rgba(242,210,160," + (.35 * logoA).toFixed(3) + ")"; sx.shadowBlur = E * .12;
        sx.drawImage(logo, EX - lw / 2, EY - lh / 2 + (1 - logoA) * E * .04, lw, lh);
        sx.shadowBlur = 0; sx.shadowColor = "transparent";
        continue;
      }
      var im = imgs[p.k];
      if (!im || !im.ok) continue;
      /* calm sway: a slow breeze, plus a gentle lean away from the hand (spring, heavily damped) */
      /* on a narrow screen the emblem stands alone, so the garden closes in (p.m) */
      var px = mobile && p.m ? p.m[0] : p.x, py = mobile && p.m ? p.m[1] : p.y;
      var near = Math.exp(-(Math.pow((EX + px * E - M.x) / (E * 1.2), 2) + Math.pow((EY + py * E - M.y) / (E * 1.2), 2)));
      var push = fine ? (M.x - (EX + px * E)) / (E * 4) * near * M.l : 0;
      if (!reduced) {
        p.v += (-(p.a - (Math.sin(now / 2900 + p.ph) * .018 - push * .08)) * .012) ;
        p.v *= .9; p.a += p.v;
      }
      var size = p.s * E, par = (1 - p.d) * .5;
      var cx = EX + px * E - mxE * Wd * .02 * (p.d - .5) * M.l;
      var cy = EY + py * E - myE * Hd * .015 * (p.d - .5) * M.l;
      var rise = (1 - floraA) * E * .12 * (1.2 - p.d);
      sx.save();
      sx.globalAlpha = floraA * (p.fly ? 1 : .26 + .64 * p.d);
      sx.translate(cx, cy + rise);
      sx.rotate((p.r * Math.PI / 180) + p.a);
      if (p.fly) {
        /* the butterfly opens and closes its wings slowly, now and then */
        var flap = reduced ? 1 : .55 + .45 * Math.abs(Math.cos(now / 900 + Math.sin(now / 3700) * 2));
        sx.scale(flap, 1);
      }
      sx.drawImage(im, -size / 2, -size / 2, size, size);
      sx.restore();
    }
    sx.globalAlpha = 1;
    /* fireflies */
    sx.globalCompositeOperation = "lighter";
    for (var k = 0; k < FLY.length; k++) {
      var q = FLY[k], t = now / 1000;
      var fx = (q.x + Math.sin(t * .07 * q.s + q.p) * .06) * Wd;
      var fy = (q.y * HZ * .95 + Math.sin(t * .11 * q.s + q.p * 2) * .04) * Hd;
      var tw = (.5 + .5 * Math.sin(t * (1.1 + q.s) + q.p)) * floraA;
      var rr = (2 + 5 * q.s) * dpr;
      var gg = sx.createRadialGradient(fx, fy, 0, fx, fy, rr * 3);
      gg.addColorStop(0, "rgba(255,226,160," + (.75 * tw).toFixed(3) + ")");
      gg.addColorStop(.25, "rgba(242,190,110," + (.25 * tw).toFixed(3) + ")");
      gg.addColorStop(1, "rgba(242,190,110,0)");
      sx.fillStyle = gg; sx.fillRect(fx - rr * 3, fy - rr * 3, rr * 6, rr * 6);
    }
    sx.globalCompositeOperation = "source-over";
  }

  var visible = true, raf = 0;
  new IntersectionObserver(function (en) { visible = en[0].isIntersecting; kick(); }).observe(sec);
  function kick() { if (!raf && visible && waiting <= 0) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    if (!born) born = now;
    var s = reduced ? 10 : (now - born) / 1000;
    M.x += (M.tx - M.x) * .08; M.y += (M.ty - M.y) * .08; M.l += (M.tl - M.l) * .05;
    paint(now, s);
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sc);
    if (!reduced) waves(); else if (!frame.w) { waves(); frame.w = 1; }
    gl.uniform2f(U.uRes, Wd, Hd);
    gl.uniform2f(U.uM, M.x, M.y);
    gl.uniform2f(U.uE, EX, EY);
    gl.uniform1f(U.uER, E * 1.25);
    gl.uniform1f(U.uHz, HZ);
    gl.uniform1f(U.uT, now / 1000);
    gl.uniform1f(U.uRev, reduced ? 9 : .2 + 4.2 * ease((s - .25) / 2.2));
    gl.uniform1f(U.uML, fine ? M.l : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (visible && !reduced) raf = requestAnimationFrame(frame);
  }
  size();
})();
