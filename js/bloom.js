/* Gypsy Girl — the ending: a dark garden that fills the screen.
   Photographic flower clusters (cut out, straight alpha) hang in from every edge,
   drawn as bendable meshes in WebGL. Each cluster is a damped spring around the
   point where its stem leaves the frame: the hand passing through bends it, the
   petals near the hand are dragged along and settle back, a slow breeze keeps the
   garden breathing. The garden sits in low light and brightens where the hand is.
   Textures load only when the ending comes near. No libraries. */
(function () {
  "use strict";
  var sec = document.querySelector("[data-bloom]");
  var cv = sec && sec.querySelector("[data-bloom-canvas]");
  if (!cv) return;
  var gl = cv.getContext("webgl", { premultipliedAlpha: true, antialias: true, alpha: true });
  if (!gl) { sec.classList.add("no-gl"); return; }
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var base = cv.getAttribute("data-src");

  /* the arrangement: centre (fraction of width / height), size (fraction of height),
     turn (deg), the pivot in the picture's own frame (-.5..5, y down), depth (1 front … .3 back).
     Back layers first. The middle is left dark for the address. */
  var PLAN = [
    { k: "fern",      x: .6,  y: .8,  s: .44, r: -20, p: [0, .5],    d: .42 },
    { k: "hellebore", x: .14, y: .97, s: .5,  r: 15,  p: [0, .5],    d: .4 },
    { k: "rose",      x: .32, y: .92, s: .38, r: -8,  p: [0, .5],    d: .45 },
    { k: "lilac",     x: .63, y: .3,  s: .4,  r: 200, p: [0, .5],    d: .42 },
    { k: "cacaob",    x: .44, y: .64, s: .44, r: 150, p: [.5, .5],   d: .48, f: 1 },
    { k: "hellebore", x: .5,  y: .1,  s: .48, r: 180, p: [0, .5],    d: .62 },
    { k: "wildspray", x: .7,  y: .08, s: .56, r: 165, p: [-.3, .5],  d: .72, f: 1 },
    { k: "astilbe",   x: .92, y: .24, s: .5, r: -125, p: [-.2, .5], d: .46 },
    { k: "cacao",     x: .17, y: .16, s: .66, r: 0,   p: [-.5, -.5], d: .9, f: 1 },
    { k: "geranium",  x: .33, y: .45, s: .5,  r: -25, p: [.4, .3],   d: .82 },
    { k: "yarrow",    x: .8,  y: .6,  s: .44, r: -18, p: [0, .5],    d: .56 },
    { k: "cacaopod",  x: .97, y: .74, s: .42, r: -55, p: [0, -.5],   d: .6 },
    { k: "dahlia",    x: .1,  y: .66, s: .3,  r: 0,   p: [0, .5],    d: .95 },
    { k: "dahliab",   x: .71, y: .92, s: .32, r: 12,  p: [0, .5],    d: .88 },
    /* Antep pistachio: the red flower panicles of spring, and the rosy fruit clusters of late summer */
    { k: "pistachiofruit", x: .37, y: .1, s: .44, r: 0, p: [0, -.5],  d: .7 },
    { k: "pistachio", x: .9,  y: .9,  s: .5,  r: -8,  p: [-.3, .5],  d: .94, f: 1 }
  ];

  /* ---- shaders ---- */
  var VS = [
    "attribute vec2 aP;",
    "uniform vec2 uRes, uC, uPiv, uM, uMV; uniform float uS, uRot, uAng, uT, uPh, uMR, uFlip;",
    "varying vec2 vUv, vPx;",
    "vec2 rot(vec2 v,float a){float c=cos(a),s=sin(a);return vec2(c*v.x-s*v.y,s*v.x+c*v.y);}",
    "void main(){",
    "  vec2 l=(aP-.5)*uS, pv=uPiv*uS, d=l-pv;",
    "  float t=length(d)/uS;",
    /* the bend grows with the distance from the stem. In still night air a stem only breathes: one slow,
       whole-cluster sway (a period of ~12 s) and the faintest lag towards the tip; no ripple runs through
       the picture, so a photograph never wobbles like water */
    "  float a=uAng*t+sin(uT*.52+uPh+t*1.2)*.006*t;",
    "  l=pv+rot(d,a);",
    "  l+=vec2(sin(uT*.41+aP.y*1.6+uPh),cos(uT*.33+aP.x*1.4+uPh))*uS*.0009*t;",
    "  vec2 p=uC+rot(l,uRot);",
    /* petals near the hand are dragged along with it */
    "  vec2 dm=p-uM; float w=exp(-dot(dm,dm)/(uMR*uMR));",
    "  p+=uMV*w*t;",
    "  vPx=p; vUv=vec2(uFlip>.5?1.-aP.x:aP.x,aP.y);",
    "  gl_Position=vec4(p.x/uRes.x*2.-1.,1.-p.y/uRes.y*2.,0.,1.);",
    "}"].join("\n");
  var FS = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif",
    "uniform sampler2D tex; uniform vec2 uL, uCtr; uniform float uR, uDim, uRev, uGlow, uCr, uFront, uH, uTn;",
    "varying vec2 vUv, vPx;",
    "float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}",
    "float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);",
    "  return mix(mix(hs(i),hs(i+vec2(1.,0.)),f.x),mix(hs(i+vec2(0.,1.)),hs(i+1.),f.x),f.y);}",
    "void main(){",
    "  vec4 c=texture2D(tex,vUv);",
    /* the rising light: a soft, frayed front travels from the bottom of the screen to the top;
       below it the garden is open, at its edge a little extra light washes over the petals */
    "  vec2 sp=vPx/uH;",
    "  float nz=(vn(sp*3.2+vec2(0.,uTn*.06))*.65+vn(sp*8.+vec2(uTn*.05,0.))*.35-.5)*.22;",
    "  float y=sp.y+nz;",
    "  float open=smoothstep(uFront-.02,uFront+.34,y);",
    "  float wash=exp(-pow((y-uFront-.12)/.13,2.))*step(-.2,uFront)*.55;",
    "  vec3 s=c.rgb/max(c.a,.001);",
    "  float g=dot(s,vec3(.299,.587,.114));",
    /* the garden is almost colourless in the dark; the hand's light gives the colour back */
    "  float d=length(vPx-uL)/uR;",
    "  float lit=exp(-d*d*1.4);",
    "  vec3 col=mix(vec3(g)*vec3(1.04,.99,.95),s,.12+.42*lit);",
    "  float l=(.4+uGlow*.2)*uDim*uDim+1.05*lit*(.35+.65*uDim)+.14*exp(-d*d*.2);",
    /* the middle stays in shadow so the address reads; the hand can still light it */
    "  vec2 cd=(vPx-uCtr)/uCr; l*=mix(.6,1.,smoothstep(.2,1.,length(cd)))+lit*.3;",
    /* every picture fades out well before its frame, so no cut edge can ever show */
    "  float ed=min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y));",
    "  l+=wash*(.5+.5*uDim);",
    "  float a=c.a*uRev*open*smoothstep(0.,.16,ed);",
    "  gl_FragColor=vec4(col*l*a,a);",
    "}"].join("\n");
  function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }
  var pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { sec.classList.add("no-gl"); return; }
  gl.useProgram(pr);
  var U = {};
  ["uRes", "uC", "uPiv", "uM", "uMV", "uS", "uRot", "uAng", "uT", "uPh", "uMR", "uFlip", "tex", "uL", "uCtr", "uCr", "uR", "uDim", "uRev", "uGlow", "uFront", "uH", "uTn"]
    .forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });

  /* a 24 x 24 grid, so the clusters can bend smoothly */
  var N = 24, vert = [], idx = [], i, j;
  for (j = 0; j <= N; j++) for (i = 0; i <= N; i++) vert.push(i / N, j / N);
  for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
    var q = j * (N + 1) + i;
    idx.push(q, q + 1, q + N + 1, q + 1, q + N + 2, q + N + 1);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vert), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  var aP = gl.getAttribLocation(pr, "aP");
  gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform1i(U.tex, 0);

  /* ---- textures: requested when the ending comes within a screen of view ---- */
  var tex = {}, asked = false;
  /* No stutter while scrolling: every picture is decoded off the main thread (createImageBitmap) and
     handed to the GPU one per idle moment, never several inside one scroll frame. Loading starts once the
     page has settled, long before the ending is reached. */
  var queue = [], pumping = false;
  var idle = window.requestIdleCallback || function (f) { return setTimeout(function () { f({ timeRemaining: function () { return 8; } }); }, 60); };
  function upload(k, src) {
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (src.close) src.close();
    tex[k] = t; kick();
  }
  function pump() {
    if (pumping || !queue.length) return;
    pumping = true;
    idle(function () { pumping = false; var q = queue.shift(); if (q) upload(q[0], q[1]); pump(); }, { timeout: 400 });
  }
  function fetchOne(k) {
    var src = base + k + ".webp";
    var ready = function (bmp) { queue.push([k, bmp]); pump(); };
    if (window.createImageBitmap && window.fetch) {
      fetch(src).then(function (r) { return r.blob(); })
        .then(function (b) { return createImageBitmap(b, { premultiplyAlpha: "premultiply" }); })
        .then(ready, function () { legacy(); });
    } else legacy();
    function legacy() {
      var im = new Image(); im.decoding = "async";
      im.onload = function () { (im.decode ? im.decode() : Promise.resolve()).then(function () { ready(im); }, function () { ready(im); }); };
      im.src = src;
    }
  }
  function load() {
    if (asked) return; asked = true;
    PLAN.forEach(function (c) {
      if (c.k in tex) return;
      tex[c.k] = null;
      fetchOne(c.k);
    });
  }

  /* ---- the clusters' springs ---- */
  var C = PLAN.map(function (c, n) {
    return { c: c, a: 0, v: 0, ph: n * 1.7, born: 0 };
  });

  /* ---- size ---- */
  var W = 1, H = 1, dpr = 1;
  function size() {
    dpr = Math.min(devicePixelRatio || 1, 1.75);
    var r = cv.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
    kick();
  }
  /* portrait screens: the clusters keep their size from the height but crowd in from the sides */
  function unit() { return Math.min(H, W * 1.25); }

  /* ---- pointer (section px, y down) ---- */
  var P = { x: -1e4, y: -1e4, vx: 0, vy: 0, on: false };
  var L = { x: -1, y: -1 };
  function move(e) {
    var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (P.on) { P.vx += x - P.x; P.vy += y - P.y; }
    P.x = x; P.y = y; P.on = true; kick();
  }
  sec.addEventListener("pointermove", move, { passive: true });
  sec.addEventListener("pointerdown", move, { passive: true });
  sec.addEventListener("pointerleave", function () { P.on = false; });

  var visible = false;
  new IntersectionObserver(function (en) { if (en[0].isIntersecting) load(); }, { rootMargin: "100% 0px" }).observe(sec);
  /* and in any case once the page is quiet, so nothing is left to prepare when the visitor scrolls down */
  function early() { setTimeout(function () { idle(load, { timeout: 2500 }); }, 1200); }
  if (document.readyState === "complete") early(); else addEventListener("load", early, { once: true });
  new IntersectionObserver(function (en) { visible = en[0].isIntersecting; kick(); }, { threshold: 0.02 }).observe(sec);

  /* ---- the opening, in order ----
     Nothing of the garden shows while the page is still sinking into the dark. Once the ending
     fills the screen, the address surfaces (CSS, .is-lit), then a soft light rises from the bottom
     of the screen to the top and opens the garden, the clusters straighten up as it passes and
     the whole scene settles back a touch. Leaving the ending resets it, so it opens again next time. */
  var litT = 0;
  function checkLit() {
    var r = sec.getBoundingClientRect(), vh = innerHeight;
    if (!litT && r.top < vh * 0.2 && r.bottom > vh * 0.5) { litT = performance.now(); sec.classList.add("is-lit"); kick(); }
    else if (litT && r.top > vh * 0.55) { litT = 0; sec.classList.remove("is-lit"); }
  }
  addEventListener("scroll", checkLit, { passive: true });
  addEventListener("resize", checkLit);
  checkLit();
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  
  var raf = 0, last = 0, wake = { x: 0, y: 0 }, push = { x: 0, y: 0 }, TEMPO = 0.62;
  function kick() { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  function frame(now) {
    raf = 0;
    var dt = Math.min(3, (now - last) / 16.67); last = now;
    /* TEMPO slows the garden's own clock (breeze, petal tremble, drifting light) as one: .62 = calmer, more premium */
    var t = now / 1000 * TEMPO, u = unit(), n, k;

    /* light: the hand, or (touch, or no hand yet) a slow drift through the garden */
    var lx, ly;
    if (P.on && fine) { lx = P.x; ly = P.y; }
    else { lx = W * (.5 + .36 * Math.sin(t * .21)); ly = H * (.5 + .3 * Math.sin(t * .29 + 1.3)); }
    if (L.x < 0) { L.x = lx; L.y = ly; }
    k = 1 - Math.pow(1 - .1, dt);
    L.x += (lx - L.x) * k; L.y += (ly - L.y) * k;

    /* the hand's wake: what it drags along, easing back */
    /* heavy and slow, like the reference (spring mass 10, damping .99): petals drift after the hand, never flick */
    var cap = u * .028;
    wake.x += (Math.max(-cap, Math.min(cap, P.vx * .7)) - wake.x) * (1 - Math.pow(.95, dt));
    wake.y += (Math.max(-cap, Math.min(cap, P.vy * .7)) - wake.y) * (1 - Math.pow(.95, dt));
    var pvx = P.vx, pvy = P.vy;
    P.vx *= Math.pow(.55, dt); P.vy *= Math.pow(.55, dt);
    /* the hand's push is smoothed too, so a fast flick becomes a slow lean */
    push.x += (pvx - push.x) * (1 - Math.pow(.9, dt)); push.y += (pvy - push.y) * (1 - Math.pow(.9, dt));
    pvx = push.x; pvy = push.y;

    gl.clearColor(0, 0, 0, 0);   /* transparent: the dusk veil behind is the dark */
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.uRes, W * dpr, H * dpr);
    gl.uniform2f(U.uL, L.x * dpr, L.y * dpr);
    gl.uniform1f(U.uR, u * .32 * dpr);
    gl.uniform2f(U.uM, P.x * dpr, P.y * dpr);
    gl.uniform2f(U.uMV, reduced ? 0 : wake.x * dpr, reduced ? 0 : wake.y * dpr);
    gl.uniform1f(U.uMR, u * .14 * dpr);
    gl.uniform1f(U.uT, reduced ? 0 : t);
    gl.uniform1f(U.uGlow, fine ? 0 : 1);
    gl.uniform2f(U.uCtr, W * .5 * dpr, H * .5 * dpr);
    gl.uniform1f(U.uCr, Math.min(W * .45, H * .42) * dpr);
    /* portrait: the garden is pushed out to the edges, away from the address */
    var spread = W < H ? 1.45 : 1;

    /* the timeline since the screen went dark (seconds) */
    var age = litT ? (now - litT) / 1000 : 0;
    /* the light starts at the bottom edge the moment the screen is dark (no idle wait) and slows as it climbs */
    var sweep = reduced ? (litT ? 1 : 0) : 1 - Math.pow(1 - clamp01((age - 0.08) / 4.6), 2.2);
    var rise = reduced ? 1 : 1 - Math.pow(1 - clamp01((age - 0.08) / 5), 3);
    var settle = reduced ? 1 : 1 - Math.pow(1 - clamp01(age / 5.5), 4);
    var zoom = 1 + 0.07 * (1 - settle);
    gl.uniform1f(U.uFront, litT ? 1.06 - 1.51 * sweep : 2);
    gl.uniform1f(U.uH, H * dpr);
    gl.uniform1f(U.uTn, t);

    for (n = 0; n < C.length; n++) {
      var s = C[n], c = s.c;
      if (!tex[c.k]) continue;
      if (!s.born) s.born = now;
      var cx = (.5 + (c.x - .5) * spread) * W, cy = (.5 + (c.y - .5) * (W < H ? 1.08 : 1)) * H, S = c.s * u, ro = c.r * Math.PI / 180;
      /* the scene settles back from a slight close-up, and every cluster comes up from a little lower */
      cx = W / 2 + (cx - W / 2) * zoom; cy = H / 2 + (cy - H / 2) * zoom + (1 - rise) * H * (0.05 + 0.05 * c.d); S *= zoom;
      /* pivot in screen space */
      var px = c.p[0] * S, py = c.p[1] * S;
      var piv = { x: cx + Math.cos(ro) * px - Math.sin(ro) * py, y: cy + Math.sin(ro) * px + Math.cos(ro) * py };
      if (!reduced) {
        /* torque: the hand's motion across the lever from the stem */
        var rx = P.x - piv.x, ry = P.y - piv.y, rl = Math.hypot(rx, ry);
        var near = P.on ? Math.exp(-Math.pow(Math.hypot(P.x - cx, P.y - cy) / (S * .55), 2)) : 0;
        var torque = rl > 1 ? (rx * pvy - ry * pvx) / (rl * S) * near * .5 : 0;
        var wind = Math.sin(t * .21 + s.ph) * .011 + Math.sin(t * .47 + s.ph * 2) * .0025;   /* a slow night breeze */
        /* a heavier stem: softer spring, smaller push, more damping, a gentler limit */
        s.v += (-(s.a - wind) * .0048 + torque * .012) * dt;
        s.v *= Math.pow(.95, dt);
        s.a = Math.max(-.16, Math.min(.16, s.a + s.v * dt));
      }
      /* a picture that arrives late never pops: it fades in over its own first moments */
      var rv = reduced ? 1 : clamp01((now - s.born) / 700);
      rv = rv * rv * (3 - 2 * rv);
      gl.bindTexture(gl.TEXTURE_2D, tex[c.k]);
      gl.uniform2f(U.uC, cx * dpr, cy * dpr);
      gl.uniform2f(U.uPiv, c.p[0], c.p[1]);
      gl.uniform1f(U.uS, S * dpr);
      gl.uniform1f(U.uRot, ro);
      gl.uniform1f(U.uFlip, c.f ? 1 : 0);
      /* as the light passes, each cluster straightens up from a slight lean, like a stem lifting its head */
      gl.uniform1f(U.uAng, s.a + (1 - rise) * (c.x < .5 ? -0.13 : 0.13));
      gl.uniform1f(U.uPh, s.ph);
      gl.uniform1f(U.uDim, c.d);
      gl.uniform1f(U.uRev, rv);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    }
    if (visible && (!reduced || !litT || age < 4)) raf = requestAnimationFrame(frame);
  }

  addEventListener("resize", function () { clearTimeout(size.t); size.t = setTimeout(size, 120); });
  size();
})();
