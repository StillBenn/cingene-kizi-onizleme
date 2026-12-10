/* ==========================================================================
   Hero: a plaster wall whose relief rises where the pointer passes
   --------------------------------------------------------------------------
   The relief (the Zeugma offering frieze, the Gypsy Girl medallion and
   "From The Hand Of Belkıs") was built in Blender from a height map and lit at
   six heights, from flat (l0) to fully raised (l5). Each level is used as its
   light relative to the flat wall (l / l0), so the wall itself is perfectly
   even and only the relief's own light and shadow remain.

   At rest the wall is flat plaster: the relief is hidden in it. A "flowmap"
   (a small texture rendered into itself every frame) remembers where the
   pointer has been: the pointer stamps a large soft blot, frayed by noise, and
   the whole map fades a little every frame. Where it is strong, the relief
   rises through the six light levels; where it fades, the relief sinks back
   into the wall.

   A second, invisible pointer makes one to three trembling strokes, rests one
   to three seconds and starts again, so the wall breathes on its own.

   The page opens white; the veil thins into a pale, even wall, and only
   the relief's own light and shadow show where the pointer passes. Nothing is raised at rest; the brand keeps its own ink colour only
   where the pointer uncovers it; the figures stay plaster.

   m.png: R = brand area, G = brand ink lines. plaster.jpg = wall texture.
   ========================================================================== */
(function () {
  "use strict";

  var canvas = document.querySelector("[data-hero-canvas]");
  if (!canvas) return;
  var gl = canvas.getContext("webgl2", { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: "high-performance" });
  function noGL() { document.documentElement.classList.add("no-webgl"); document.dispatchEvent(new CustomEvent("hero:progress", { detail: 1 })); }
  if (!gl) { noGL(); return; }

  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var SRC = canvas.getAttribute("data-src") || "img/hero/";
  var SCENE_ASPECT = 16 / 9;

  var CFG = {
    falloff: 0.2,            /* stamp radius, in screen heights (reference: .38 × .5 = .19) */
    alpha: 1.0,
    dissipation: 0.958,     /* share kept per 60 fps frame: the trail closes behind the hand over ~1.5 s */
    mouseEase: 0.4,
    ghostStrength: 1.6,
    flat: 0.54504,          /* light of the flat wall */
    textureStrength: 1.0,
    gradientStrength: 0.17,
    brightFactor: 0.72,     /* deeper relief light than the reference, on a paler wall */
    brightOffset: 0.46,
    relief: 1.7,            /* exaggerates the relief's own light and shadow */
    fog: 1.0                /* layered mist over the wall at rest; the pointer parts it */
  };

  /* ---------- shaders ---------- */
  var VERT = "#version 300 es\nin vec2 p;out vec2 vUv;void main(){vUv=p*.5+.5;gl_Position=vec4(p,0.,1.);}";

  /* flowmap: rg = velocity, b = speed, a = presence */
  var FLOW = [
    "#version 300 es",
    "precision highp float;",
    "in vec2 vUv;out vec4 o;",
    "uniform sampler2D tMap,tNoise;",
    "uniform vec2 uMouse,uVel,uMouse2,uVel2;",
    "uniform float uAspect,uFalloff,uAlpha,uDissip,uDelta,uTime,uGhost;",
    "vec4 stamp(vec2 vel,vec2 m){vec2 c=vUv-m;c.x*=uAspect;vel*=50.;",
    "  float mag=1.-pow(1.-min(1.,length(vel)),2.);",
    "  float f=smoothstep(uFalloff,0.,length(c))*uAlpha;return vec4(vel,mag,1.)*f;}",
    "void main(){",
    "  vec4 d=texture(tMap,vUv);",
    "  float fr=1./uDissip-1.;d*=1./(1.+uDelta*fr);",
    "  vec2 nu=vUv*vec2(uAspect,1.);",
    "  float n1=smoothstep(.4,1.,texture(tNoise,nu*.35+.01*uTime).g);",
    "  float n2=.15+.85*smoothstep(.4,1.,texture(tNoise,nu*.8+.01*uTime).g);",
    "  d+=stamp(uVel,uMouse)*n2*uDelta;",
    "  vec4 s2=stamp(uVel2,uMouse2)*uGhost;s2.a=s2.b;s2.rg*=0.;",
    "  d+=s2*n1*uDelta;",
    "  d=min(d,vec4(1.));d.rgb=max(d.rgb,vec3(-1.));o=d;}"
  ].join("\n");

  var COMP = [
    "#version 300 es",
    "precision highp float;",
    "in vec2 vUv;out vec4 o;",
    "uniform sampler2D tL0,tL1,tL2,tL3,tL4,tL5,tM,tFlow,tPlaster,tNoise;",
    "uniform float uVeil,uFog,uRelief,uTime,uScroll,uViewAspect,uFlat,uTex,uGrad,uBF,uBO;",
    "uniform vec3 uTint,uBrand;",
    "void main(){",
    /* cover-fit the 16:9 scene into the viewport */
    "  vec2 uv=vUv;float va=uViewAspect,sa=" + SCENE_ASPECT.toFixed(5) + ";",
    "  if(va>sa){uv.y=(uv.y-.5)*sa/va+.5;}",
    /* portrait: the scene keeps half its width on screen; around it the wall simply continues */
    "  else if(va<1.){uv.x=(uv.x-.5)*.5+.5;uv.y=(uv.y-.56)*(.5*sa/va)+.5;}",
    "  else{uv.x=(uv.x-.5)*va/sa+.5;}",
    "  uv.y+=uScroll*.16;",
    "  vec4 f=texture(tFlow,vUv)*2.;",
    "  float e=mix(f.b,f.a,.5);",
    /* a low raking light is always on, so the reliefs read through the mist even at rest; the pointer adds the rest */
    "  float eb=max(e,.3);",
    "  vec2 mk=texture(tM,uv).rg;float M=mk.x,K=mk.y;",
    /* six light levels, each relative to the flat wall */
    "  float l0=max(texture(tL0,uv).r,.03);",
    "  float r=1.;",
    "  r=mix(r,texture(tL1,uv).r/l0,smoothstep(0.,.2,eb));r=mix(r,texture(tL2,uv).r/l0,smoothstep(.2,.4,eb));",
    "  r=mix(r,texture(tL3,uv).r/l0,smoothstep(.4,.6,eb));r=mix(r,texture(tL4,uv).r/l0,smoothstep(.6,.8,eb));",
    "  r=mix(r,texture(tL5,uv).r/l0,smoothstep(.8,1.,eb));",
    "  r=clamp(1.+(r-1.)*uRelief,0.,2.1);",
    "  float lv=uFlat*r;",
    /* plaster texture: fixed to the wall, so it scrolls with the relief */
    "  float pl=texture(tPlaster,uv*vec2(sa,1.)*.62).r;",
    "  float c=mix(lv,lv*pl,uTex);",
    "  float grad=mix(1.,.5,length(vUv-vec2(0.,.8)));",
    "  c+=grad*.7*uGrad;",
    "  c=c*uBF+uBO;",
    "  vec3 col=vec3(c)*uTint;",
    /* the brand keeps its own ink: brown glaze, still modelled by the relief light */
    "  vec3 ink=uBrand*clamp(r,.35,1.6)*1.18;",
    "  col=mix(col,ink,K*.94*smoothstep(0.,.35,eb));",
    /* mist: three layers of noise drifting at their own speeds, pushed by the pointer's wake */
    "  vec2 q=vUv*vec2(va,1.)+f.rg*.015;",
    "  float m1=texture(tNoise,q*.55+vec2(uTime*.010,uTime*.004)).g;",
    "  float m2=texture(tNoise,q*1.35+vec2(-uTime*.016,uTime*.009)+m1*.35).g;",
    "  float m3=texture(tNoise,q*3.4+vec2(uTime*.024,-uTime*.012)+m2*.25).g;",
    "  float dens=smoothstep(.18,.86,m1*.55+m2*.32+m3*.13);",
    "  vec3 mist=mix(vec3(.9,.895,.887),vec3(.976,.974,.968),smoothstep(.2,.85,m2*.6+m3*.4));",
    /* the mist opens on the faintest trace, so the whole path stays open and closes from its tail, slowly, as the trace fades */
  "  float clear=1.-pow(1.-smoothstep(0.,.3,e),3.);",
    "  float fog=min(1.,uFog*(.975+.025*dens))*(1.-clear);",
    "  col=mix(col,mist,fog);",
    "  col=mix(col,vec3(.957,.953,.945),uVeil);",
    "  o=vec4(col,1.);}"
  ].join("\n");

  function sh(type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function prog(fs) {
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p: p, u: u };
  }

  var pFlow, pComp;
  try { pFlow = prog(FLOW); pComp = prog(COMP); }
  catch (err) { console.error(err); noGL(); return; }

  var quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  /* ---------- textures ---------- */
  function params(repeat, mip) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    var w = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
  }

  /* tileable value noise for the frayed stamp edges (g channel), drawn once: no extra download */
  function noiseTex(n) {
    var g = new Float32Array(n * n), out = new Uint8Array(n * n * 4), x, y;
    var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < n * n; i++) g[i] = rnd();
    function at(px, py, c) {
      var x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      function v(a, b) { return g[((b % c + c) % c) * c * (n / c) + ((a % c + c) % c) * (n / c)]; }
      return (v(x0, y0) * (1 - fx) + v(x0 + 1, y0) * fx) * (1 - fy) + (v(x0, y0 + 1) * (1 - fx) + v(x0 + 1, y0 + 1) * fx) * fy;
    }
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var a = 0, amp = 0.5, f = 4;
      for (var o = 0; o < 5; o++) { a += amp * at(x / n * f, y / n * f, f); amp *= 0.5; f *= 2; }
      a = Math.min(1, Math.max(0, (a - 0.5) * 1.9 + 0.5));
      var k = (y * n + x) * 4; out[k] = out[k + 1] = a * 255; out[k + 2] = 0; out[k + 3] = 255;
    }
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.generateMipmap(gl.TEXTURE_2D); params(true, true);
    return t;
  }
  var tNoise = noiseTex(256);

  gl.getExtension("EXT_color_buffer_float");
  function rt(n) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, n, n, 0, gl.RGBA, gl.HALF_FLOAT, null); params(false, false);
    var fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t: t, fb: fb };
  }
  var FLOW_N = 256, fA = rt(FLOW_N), fB = rt(FLOW_N);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  /* the page's loading screen lifts first; the wall's own white veil then thins */
  document.addEventListener("site:enter", function () { introStart = performance.now(); });
  var T = {}, NAMES = ["l0", "l1", "l2", "l3", "l4", "l5", "m", "plaster"], loaded = 0, introStart = 0;
  function load(key, file) {
    var img = new Image(); img.decoding = "async";
    img.onload = function () {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      if (key === "m") gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D); params(key === "plaster", true);
      T[key] = t; loaded++;
      document.dispatchEvent(new CustomEvent("hero:progress", { detail: loaded / NAMES.length }));
      if (loaded === NAMES.length) { document.documentElement.classList.add("hero-ready"); if (!document.querySelector("[data-loader]")) introStart = performance.now(); }
    };
    img.src = SRC + file;
  }
  /* full-size textures only when the screen can show them */
  var wide = Math.max(innerWidth, innerHeight) * Math.min(window.devicePixelRatio || 1, 2) > 1700;
  var Q = wide ? "" : "-m";
  NAMES.forEach(function (k) { load(k, k === "m" ? "m.png" : k === "plaster" ? "plaster.jpg" : k + Q + ".jpg"); });

  /* ---------- pointer ---------- */
  var target = { x: -1, y: -1 }, mouse = { x: -1, y: -1 }, last = { x: -1, y: -1 }, vel = { x: 0, y: 0 };
  function setPointer(cx, cy) {
    var r = canvas.getBoundingClientRect();
    var x = (cx - r.left) / r.width, y = 1 - (cy - r.top) / r.height;
    if (target.x < 0) { mouse.x = last.x = x; mouse.y = last.y = y; }
    target.x = x; target.y = y;
  }
  addEventListener("pointermove", function (e) { setPointer(e.clientX, e.clientY); }, { passive: true });
  addEventListener("touchmove", function (e) { var t = e.touches[0]; if (t) setPointer(t.clientX, t.clientY); }, { passive: true });

  /* the ghost pointer: one to three rough strokes, then a rest of one to three seconds */
  var ghost = { x: -1, y: -1, segs: [], t0: 0, total: 0, rest: 0 };
  function lerpN(a, b, t) { return a + (b - a) * t; }
  function newDirections(start) {
    var s = start || { x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2 };
    var ang = Math.atan2(-s.y, -s.x) + (Math.random() - 0.5) * 2 * Math.PI * 0.8, rad = lerpN(0.7, 0.9, Math.random());
    return { a: s, b: { x: Math.cos(ang) * rad, y: Math.sin(ang) * rad } };
  }
  /* a "rough" ease: the base curve plus a few random jolts, fixed per stroke */
  function roughPath(n, strength, power) {
    var pts = [0];
    for (var i = 1; i < n; i++) {
      var t = i / n, base = power ? 1 - Math.pow(1 - t, 2) : t;
      pts.push(base + (Math.random() - 0.5) * 0.06 * strength);
    }
    pts.push(1);
    return function (t) {
      var k = t * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(k));
      return Math.max(0, Math.min(1, lerpN(pts[i], pts[i + 1], k - i)));
    };
  }
  function newStroke(now) {
    var n = Math.floor(Math.random() * 3) + 1, start = null, t = 0;
    ghost.segs = [];
    for (var s = 0; s < n; s++) {
      var fast = s !== n - 1 && Math.random() < 0.7;
      var dur = fast ? lerpN(0.8, 1, Math.random()) : lerpN(0.7, 0.8, Math.random());
      var d = newDirections(start);
      ghost.segs.push({ t0: t, dur: dur, a: d.a, b: d.b, ease: roughPath(Math.max(2, Math.floor(dur * 12)), fast ? 3 : 2, fast) });
      t += dur; start = d.b;
    }
    ghost.total = t; ghost.rest = lerpN(1, 3, Math.random()); ghost.t0 = now;
  }
  function ghostAt(now) {
    if (!ghost.segs.length) newStroke(now);
    var t = (now - ghost.t0) / 1000;
    if (t > ghost.total + ghost.rest) { newStroke(now); t = 0; }
    if (t > ghost.total) { ghost.x = ghost.y = -1; return; }
    for (var i = 0; i < ghost.segs.length; i++) {
      var g = ghost.segs[i];
      if (t <= g.t0 + g.dur) {
        var k = g.ease((t - g.t0) / g.dur);
        ghost.x = lerpN(g.a.x, g.b.x, k) / 2 + 0.5; ghost.y = lerpN(g.a.y, g.b.y, k) / 2 + 0.5;
        return;
      }
    }
  }

  /* ---------- loop ---------- */
  var W = 0, H = 0, scroll = 0;
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.round(canvas.clientWidth * dpr); H = Math.round(canvas.clientHeight * dpr);
    canvas.width = W; canvas.height = H;
  }
  addEventListener("resize", resize); resize();
  addEventListener("scroll", function () { scroll = Math.min(1.2, scrollY / innerHeight); }, { passive: true });

  /* warm plaster to match the page (#CBC7C2), and the logo's measured ink */
  var TINT = [1.0, 0.982, 0.958], BRAND = [0.337, 0.196, 0.184];
  var prevT = performance.now(), time = 0, visible = true;
  new IntersectionObserver(function (en) { visible = en[0].isIntersecting; }).observe(canvas);

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(64, now - prevT); prevT = now;
    if (!visible || loaded < NAMES.length) return;
    time += dt / 1000;
    var delta = Math.min(32, dt) / 16;

    if (target.x >= 0) {
      mouse.x += (target.x - mouse.x) * CFG.mouseEase; mouse.y += (target.y - mouse.y) * CFG.mouseEase;
      /* velocity is eased like the reference: it follows quickly while moving and dies away slowly when the hand stops */
      var rx = (mouse.x - last.x) / delta, ry = (mouse.y - last.y) / delta, k = (rx || ry) ? 0.1 : 0.04;
      vel.x += (rx - vel.x) * k * delta; vel.y += (ry - vel.y) * k * delta;
      last.x = mouse.x; last.y = mouse.y;
    }
    /* once the veil has lifted, the ghost hand starts showing the wall (touch screens have no pointer to do it) */
    if (!reduced && introStart && now - introStart > 2600) ghostAt(now);

    /* white veil holds for a moment, then thins into the wall over ~1.8 s */
    var intro = introStart ? Math.max(0, Math.min(1, (now - introStart - 700) / 1800)) : 0;
    intro = reduced ? 1 : intro * intro * (3 - 2 * intro);

    /* flowmap pass */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fB.fb); gl.viewport(0, 0, FLOW_N, FLOW_N);
    gl.useProgram(pFlow.p); var u = pFlow.u;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fA.t); gl.uniform1i(u.tMap, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tNoise); gl.uniform1i(u.tNoise, 1);
    gl.uniform2f(u.uMouse, mouse.x, mouse.y); gl.uniform2f(u.uVel, vel.x, vel.y);
    gl.uniform2f(u.uMouse2, ghost.x, ghost.y); gl.uniform2f(u.uVel2, 1, 1);
    gl.uniform1f(u.uGhost, reduced ? 0 : CFG.ghostStrength * intro);
    gl.uniform1f(u.uAspect, W / H); gl.uniform1f(u.uFalloff, CFG.falloff); gl.uniform1f(u.uAlpha, reduced ? 0 : CFG.alpha);
    gl.uniform1f(u.uDissip, CFG.dissipation); gl.uniform1f(u.uDelta, delta); gl.uniform1f(u.uTime, time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    var tmp = fA; fA = fB; fB = tmp;

    /* composite */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.useProgram(pComp.p); u = pComp.u;
    var units = [["tL0", T.l0], ["tL1", T.l1], ["tL2", T.l2], ["tL3", T.l3], ["tL4", T.l4], ["tL5", T.l5], ["tM", T.m], ["tFlow", fA.t], ["tPlaster", T.plaster], ["tNoise", tNoise]];
    for (var i = 0; i < units.length; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, units[i][1]); gl.uniform1i(u[units[i][0]], i); }
    gl.uniform1f(u.uVeil, 1 - intro); gl.uniform1f(u.uFog, reduced ? 0.3 : CFG.fog); gl.uniform1f(u.uRelief, CFG.relief); gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uScroll, scroll); gl.uniform1f(u.uViewAspect, W / H);
    gl.uniform1f(u.uFlat, CFG.flat); gl.uniform1f(u.uTex, CFG.textureStrength); gl.uniform1f(u.uGrad, CFG.gradientStrength);
    gl.uniform1f(u.uBF, CFG.brightFactor); gl.uniform1f(u.uBO, CFG.brightOffset);
    gl.uniform3fv(u.uTint, TINT); gl.uniform3fv(u.uBrand, BRAND);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  requestAnimationFrame(frame);
})();
