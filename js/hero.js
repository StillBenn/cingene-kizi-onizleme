/* ==========================================================================
   Home wall: one plaster wall behind the whole home page; reliefs swell out
   of it where the pointer passes
   --------------------------------------------------------------------------
   The wall is a fixed canvas behind every home section. It moves with the
   page at a third of the scroll speed, and three relief scenes sit in it one
   under the other (the Zeugma offering frieze, an Antep pistachio branch, a
   coffee branch), then repeat.

   Each scene was built in Blender from a height map and lit at six heights,
   from flat (l0) to fully raised (l5). Each level is used as its light
   relative to the flat wall (l / l0), so the wall itself stays perfectly even
   and only the relief's own light and shadow show.

   At rest the wall is plain plaster: the reliefs are hidden in it. A
   "flowmap" (a small texture rendered into itself every frame) remembers
   where the pointer has been: the pointer stamps a large soft blot, frayed by
   noise, and the map fades a little every frame. Where it is strong the
   relief rises through the six light levels AND swells towards the viewer:
   a raised point is drawn as a camera would see it, pushed away from the
   centre of the screen by its height (perspective), so the forms grow and
   bulge, not only darken. Where the trace fades the relief sinks back.

   A second, invisible pointer makes one to three trembling strokes, rests one
   to three seconds and starts again, so the wall breathes on its own (and
   phones, which have no pointer, still see it).

   Files (img/hero/): w<scene>-l<0..5>.jpg light levels, w<scene>-h.jpg
   height, "-m" = the half-size set for small screens; plaster.jpg.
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
  var SCENES = 3, LEVELS = 6;

  var CFG = {
    falloff: 0.2,            /* stamp radius, in screen heights (reference: .38 × .5 = .19) */
    alpha: 1.0,
    dissipation: 0.958,      /* share kept per 60 fps frame: the trail closes behind the hand over ~1.5 s */
    mouseEase: 0.4,
    ghostStrength: 1.6,
    scrollSpeed: 0.3,        /* the wall moves at this share of the page scroll (reference: .25) */
    flat: 0.54504,           /* light of the flat wall */
    textureStrength: 1.0,
    gradientStrength: 0.17,
    brightFactor: 0.6,       /* reference wall: flat × plaster, then × .6 + .4 */
    brightOffset: 0.4,
    relief: 1.55,            /* exaggerates the relief's own light and shadow */
    swell: 0.085,            /* perspective push of a fully raised point, per unit of height */
    sheen: 0.5,              /* strength of the brand-coloured rim light on the moving relief (reference amplitude: .57) */
    calm: 0.85,              /* how much the relief settles under the page's text (1 = flat wall there) */
    calmPad: 18,             /* px of calm wall kept around each text block ... */
    calmFeather: 90          /* ... and over how many px the carving comes back */
  };
  /* the page's text blocks: the wall stays calm under them, so a swelling relief never fights a line of text */
  var CALM_SEL = ".hero__mark, .hero__slogan, .taste__head,.taste__body > *, .teaser__head > *, .tz__name, .tz__series, .teaser .btn, " +
    ".proof__head > *, .seal, .export__head, .figures";
  var MAX_CALM = 24;
  if (Math.min(innerWidth, innerHeight) < 700) { CFG.brightFactor = 0.5; CFG.brightOffset = 0.5; }

  /* ---------- shaders ---------- */
  var VERT = "#version 300 es\nin vec2 p;out vec2 vUv;void main(){vUv=p*.5+.5;gl_Position=vec4(p,0.,1.);}";

  /* flowmap: rg = velocity, b = speed, a = presence; uShift moves the trace with the wall */
  var FLOW = [
    "#version 300 es",
    "precision highp float;",
    "in vec2 vUv;out vec4 o;",
    "uniform sampler2D tMap,tNoise;",
    "uniform vec2 uMouse,uVel,uMouse2,uVel2;",
    "uniform float uAspect,uFalloff,uAlpha,uDissip,uDelta,uTime,uGhost,uShift;",
    "vec4 stamp(vec2 vel,vec2 m){vec2 c=vUv-m;c.x*=uAspect;vel*=50.;",
    "  float mag=1.-pow(1.-min(1.,length(vel)),2.);",
    "  float f=smoothstep(uFalloff,0.,length(c))*uAlpha;return vec4(vel,mag,1.)*f;}",
    "void main(){",
    "  vec2 su=vUv-vec2(0.,uShift);",
    "  vec4 d=(su.y<0.||su.y>1.)?vec4(0.):texture(tMap,su);",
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
    "precision highp sampler2DArray;",
    "in vec2 vUv;out vec4 o;",
    "uniform sampler2DArray tLv,tH;",
    "uniform sampler2D tFlow,tPlaster;",
    "uniform vec2 uView;",                 /* viewport, CSS px */
    "uniform float uWall,uVeil,uRelief,uSwell,uFlat,uTex,uGrad,uBF,uBO,uTime,uSheen;",
    "uniform float uSceneW,uSceneH,uPitch,uTop;",
    "uniform vec3 uReady,uTint;",
    "uniform vec4 uRects[" + MAX_CALM + "];uniform int uNR;uniform float uCalm,uCalmF;",
    /* 1 inside a text block (with its margin), easing to 0 over the feather: rounded, so no box shows */
    "float calmAt(vec2 P){float c=0.;for(int i=0;i<" + MAX_CALM + ";i++){if(i>=uNR)break;vec4 r=uRects[i];",
    "  vec2 h=(r.zw-r.xy)*.5;vec2 q=abs(P-(r.xy+r.zw)*.5)-h;float d=length(max(q,0.))+min(max(q.x,q.y),0.);",
    "  c=max(c,1.-smoothstep(0.,uCalmF,d));}return c*c*(3.-2.*c);}",
    /* screen uv (y up) -> scene uv + scene index; z < 0 = plain wall */
    "vec3 scene(vec2 s){",
    "  vec2 P=vec2(s.x*uView.x,(1.-s.y)*uView.y);",
    "  float y=P.y+uWall-uTop;",
    "  float k=floor(y/uPitch);float ly=y-k*uPitch;",
    "  float i=mod(k," + SCENES + ".);",
    "  vec2 uv=vec2((P.x-(uView.x-uSceneW)*.5)/uSceneW,ly/uSceneH);",
    "  float ok=step(0.,uv.x)*step(uv.x,1.)*step(uv.y,1.);",
    "  float rd=i<.5?uReady.x:i<1.5?uReady.y:uReady.z;",
    "  return vec3(uv.x,1.-uv.y,ok*rd>.5?i:-1.);",
    "}",
    "float height(vec2 s){vec3 q=scene(s);return q.z<0.?0.:texture(tH,vec3(q.xy,q.z)).r;}",
    "void main(){",
    "  vec4 f=texture(tFlow,vUv)*2.;",
    "  float cv=uNR>0?calmAt(vec2(vUv.x*uView.x,(1.-vUv.y)*uView.y))*uCalm:0.;",
    "  float e=clamp(mix(f.b,f.a,.5),0.,1.)*(1.-cv);",
    /* swell: find the wall point whose raised image lands on this pixel (fixed-point, perspective from the screen centre) */
    "  vec2 c=vec2(.5),d=vUv-c;vec2 s=vUv;",
    "  float a=uSwell*e;",
    "  if(a>.0005){for(int n=0;n<5;n++){float h=height(s);s=c+d/(1.+a*h);}}",
    "  vec3 q=scene(s);",
    "  float r=1.;vec3 nrm=vec3(0.);float hgt=1.;",
    "  if(q.z>=0.){",
    "    float b=q.z*" + LEVELS + ".;",
    "    float l0=max(texture(tLv,vec3(q.xy,b)).r,.03);",
    "    r=mix(r,texture(tLv,vec3(q.xy,b+1.)).r/l0,smoothstep(0.,.2,e));",
    "    r=mix(r,texture(tLv,vec3(q.xy,b+2.)).r/l0,smoothstep(.2,.4,e));",
    "    r=mix(r,texture(tLv,vec3(q.xy,b+3.)).r/l0,smoothstep(.4,.6,e));",
    "    r=mix(r,texture(tLv,vec3(q.xy,b+4.)).r/l0,smoothstep(.6,.8,e));",
    "    r=mix(r,texture(tLv,vec3(q.xy,b+5.)).r/l0,smoothstep(.8,1.,e));",
    "    r=clamp(1.+(r-1.)*uRelief,0.,2.1);",
    /* the reference's light lives only on the relief's steepest flanks (its silhouettes) and in its deepest
       shadows, so we need the fine slope of the carving here, not a blurred one */
    "    vec2 tx=vec2(1.5/float(textureSize(tH,0).x),0.),ty=vec2(0.,1.5/float(textureSize(tH,0).y));",
    "    vec2 g=vec2(textureLod(tH,vec3(q.xy+tx,q.z),.6).r-textureLod(tH,vec3(q.xy-tx,q.z),.6).r,",
    "                textureLod(tH,vec3(q.xy+ty,q.z),.6).r-textureLod(tH,vec3(q.xy-ty,q.z),.6).r);",
    "    nrm=vec3(g,length(g)*(1.-smoothstep(.16,.42,textureLod(tH,vec3(q.xy,q.z),.6).r)));",
    "    hgt=texture(tLv,vec3(q.xy,b+5.)).r/l0;",
    "  }",
    "  float lv=uFlat*r;",
    /* plaster texture: fixed to the wall, so it travels with the reliefs */
    "  vec2 P=vec2(s.x*uView.x,(1.-s.y)*uView.y+uWall);",
    "  float pl=texture(tPlaster,P/(uView.y*1.24)).r;",
    "  float cc=mix(lv,lv*pl,uTex);",
    "  float grad=mix(1.,.5,length(vUv-vec2(0.,.8)));",
    "  cc+=grad*.7*uGrad;",
    "  cc=cc*uBF+uBO;",
    "  vec3 col=vec3(cc)*uTint;",
    /* sheen, after the reference's chromatic mask: a thin light on the silhouettes (its fresnel rim) plus
       a quarter-strength glow in the deepest shadows, only where the hand's trail still moves (its fluid
       edge). The reference cycles that light through the rainbow by the surface's facing; ours keeps to
       the logo's family: rose maroon, copper rose, champagne. */
    "  float rim=smoothstep(.07,.2,nrm.z)*.85;",
    "  float shade=smoothstep(.62,.42,hgt)*.25;",
    "  float fe=smoothstep(.08,.85,f.b);",
    "  float w=max(rim,shade)*fe*uSheen*(1.-cv);",
    "  float t=.5+.5*sin(atan(nrm.y,nrm.x+1e-5)*1.+uTime*.12+f.r*1.5);",
    "  vec3 c0=vec3(.62,.36,.35),c1=vec3(.79,.53,.46),c2=vec3(.9,.78,.64);",
    "  vec3 sheen=t<.5?mix(c0,c1,t*2.):mix(c1,c2,t*2.-1.);",
    /* the light keeps the carving's own light and shade under it, so it reads as light, never as paint */
    "  sheen*=.62+.55*cc;",
    "  col=mix(col,sheen,clamp(w,0.,.4));",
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
  function params(target, repeat, mip) {
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    var w = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, w); gl.texParameteri(target, gl.TEXTURE_WRAP_T, w);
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
    gl.generateMipmap(gl.TEXTURE_2D); params(gl.TEXTURE_2D, true, true);
    return t;
  }
  var tNoise = noiseTex(256);

  gl.getExtension("EXT_color_buffer_float");
  function rt(n) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, n, n, 0, gl.RGBA, gl.HALF_FLOAT, null); params(gl.TEXTURE_2D, false, false);
    var fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t: t, fb: fb };
  }
  var FLOW_N = 256, fA = rt(FLOW_N), fB = rt(FLOW_N);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  /* full-size textures only when the screen can show them */
  var wide = Math.max(innerWidth, innerHeight) * Math.min(window.devicePixelRatio || 1, 2) > 1700;
  var Q = wide ? "" : "-m", TW = wide ? 2048 : 1024, TH = TW * 9 / 16;
  function mips(w) { return Math.floor(Math.log2(w)) + 1; }
  function arrayTex(layers) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, mips(TW), gl.R8, TW, TH, layers);
    params(gl.TEXTURE_2D_ARRAY, false, true);
    return t;
  }
  var tLv = arrayTex(SCENES * LEVELS), tH = arrayTex(SCENES), tPlaster = null;
  var ready = [0, 0, 0], left = [LEVELS + 1, LEVELS + 1, LEVELS + 1], firstTotal = LEVELS + 2, firstDone = 0, introStart = 0;

  /* the page's loading screen lifts first; the wall's own white veil then thins */
  document.addEventListener("site:enter", function () { introStart = performance.now(); });
  function progress() {
    firstDone++;
    document.dispatchEvent(new CustomEvent("hero:progress", { detail: firstDone / firstTotal }));
    if (firstDone === firstTotal) {
      document.documentElement.classList.add("hero-ready");
      if (!document.querySelector("[data-loader]")) introStart = performance.now();
      loadScene(1); loadScene(2);   /* the scenes further down come after the first one is on screen */
    }
  }
  function image(file, done) {
    var img = new Image(); img.decoding = "async";
    img.onload = function () { done(img); };
    img.onerror = function () { console.warn("wall: missing " + file); };
    img.src = SRC + file;
  }
  function layer(tex, z, img) {
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, z, TW, TH, 1, gl.RED, gl.UNSIGNED_BYTE, img);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }
  function loadScene(s) {
    function one() {
      if (--left[s]) return;
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tLv); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tH); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      ready[s] = 1;
    }
    for (var i = 0; i < LEVELS; i++) (function (i) {
      image("w" + s + "-l" + i + Q + ".jpg", function (img) { layer(tLv, s * LEVELS + i, img); one(); if (!s) progress(); });
    })(i);
    image("w" + s + "-h" + Q + ".jpg", function (img) { layer(tH, s, img); one(); if (!s) progress(); });
  }
  image("plaster.jpg", function (img) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D); params(gl.TEXTURE_2D, true, true);
    tPlaster = t; progress();
  });
  loadScene(0);

  /* ---------- pointer ---------- */
  var target = { x: -1, y: -1 }, mouse = { x: -1, y: -1 }, last = { x: -1, y: -1 }, vel = { x: 0, y: 0 };
  function setPointer(cx, cy) {
    var x = cx / innerWidth, y = 1 - cy / innerHeight;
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

  /* ---------- layout ---------- */
  /* landscape: a scene spans the screen width; portrait: twice the width (half of it on screen),
     so the figures stay large on a phone; around them the wall simply continues */
  var W = 0, H = 0, vw = 0, vh = 0, L = {};
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    vw = innerWidth; vh = innerHeight;
    W = Math.round(vw * dpr); H = Math.round(vh * dpr);
    canvas.width = W; canvas.height = H;
    var sw = vw / vh < 1 ? vw * 2 : vw, shh = sw * 9 / 16;
    L.sw = sw; L.sh = shh;
    L.pitch = Math.max(shh, vh) * 1.08;     /* one scene per screen and a little more */
    /* the first scene sits in the middle of the first screen; on a portrait screen a little higher,
       so the mark and slogan get the calm wall under it (site.css places them there) */
    L.top = (vh - shh) * (vw / vh < 1 ? .38 : .5);
  }
  addEventListener("resize", resize); resize();

  /* text blocks on screen this frame, in CSS px (y down), padded */
  var calmEls = [].slice.call(document.querySelectorAll(CALM_SEL)), calmBuf = new Float32Array(MAX_CALM * 4);
  function calmRects() {
    var n = 0, pad = CFG.calmPad, m = CFG.calmFeather;
    for (var i = 0; i < calmEls.length && n < MAX_CALM; i++) {
      var r = calmEls[i].getBoundingClientRect();
      if (!r.width || r.bottom < -m || r.top > vh + m) continue;
      calmBuf[n * 4] = r.left - pad; calmBuf[n * 4 + 1] = r.top - pad;
      calmBuf[n * 4 + 2] = r.right + pad; calmBuf[n * 4 + 3] = r.bottom + pad; n++;
    }
    return n;
  }

  /* warm plaster (the reference wall is a neutral #BDBDBD; ours leans a touch towards the brand) */
  var TINT = [1.0, 0.99, 0.976];
  var prevT = performance.now(), time = 0, wall = scrollY * CFG.scrollSpeed, wallPrev = wall;

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(64, now - prevT); prevT = now;
    if (!ready[0] || !tPlaster) return;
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

    wall = scrollY * CFG.scrollSpeed;
    var shift = (wall - wallPrev) / vh; wallPrev = wall;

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
    gl.uniform1f(u.uShift, shift);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    var tmp = fA; fA = fB; fB = tmp;

    /* composite */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.useProgram(pComp.p); u = pComp.u;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tLv); gl.uniform1i(u.tLv, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tH); gl.uniform1i(u.tH, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, fA.t); gl.uniform1i(u.tFlow, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tPlaster); gl.uniform1i(u.tPlaster, 3);
    gl.uniform2f(u.uView, vw, vh); gl.uniform1f(u.uWall, wall);
    gl.uniform1f(u.uSceneW, L.sw); gl.uniform1f(u.uSceneH, L.sh); gl.uniform1f(u.uPitch, L.pitch); gl.uniform1f(u.uTop, L.top);
    gl.uniform3f(u.uReady, ready[0], ready[1], ready[2]);
    gl.uniform1f(u.uVeil, 1 - intro); gl.uniform1f(u.uRelief, CFG.relief); gl.uniform1f(u.uSwell, CFG.swell);
    gl.uniform1f(u.uFlat, CFG.flat); gl.uniform1f(u.uTex, CFG.textureStrength); gl.uniform1f(u.uGrad, CFG.gradientStrength);
    gl.uniform1f(u.uBF, CFG.brightFactor); gl.uniform1f(u.uBO, CFG.brightOffset);
    gl.uniform3fv(u.uTint, TINT); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uSheen, reduced ? 0 : CFG.sheen);
    var nr = calmRects(); gl.uniform1i(u.uNR, nr);
    if (nr) { gl.uniform4fv(u["uRects[0]"], calmBuf); gl.uniform1f(u.uCalm, CFG.calm); gl.uniform1f(u.uCalmF, CFG.calmFeather); }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  requestAnimationFrame(frame);
})();
