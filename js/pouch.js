/* Gypsy Girl — the product pack as a filled pouch, not a printed card.
   ---------------------------------------------------------------------
   Each pack photograph is wrapped onto a pillow-shaped mesh. The pillow is
   read from the pack's own silhouette: a distance field from its edge gives
   a rounded rim that swells into a full belly, the top seal stays flat. A
   fixed studio light (high, left, in front) then shades that body, so as the
   pack turns with the pointer the highlight slides over the film, the rim
   rolls into shade and the silhouette keeps its thickness.

   The <img> packs stay in the page as the fallback (no WebGL, reduced motion
   keeps the 3D but without turning). site.js reports the eased pointer on the
   stage as "stage:turn"; the active pack follows [data-pack].is-on. */
(function () {
  "use strict";
  var stage = document.querySelector("[data-stage]");
  var box = stage && stage.querySelector(".pd__packs");
  if (!box) return;
  var imgs = Array.prototype.slice.call(box.querySelectorAll("[data-pack]"));
  if (!imgs.length) return;

  var cv = document.createElement("canvas");
  cv.className = "pd__pouch"; cv.setAttribute("aria-hidden", "true");
  var gl = cv.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: true });
  if (!gl) return;
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* the pouch's shape, in fractions of its width */
  var RIM = 0.24,       /* how far in from the edge the rim rounds up to full height */
      BELLY = 0.17,     /* front half thickness at the fullest point */
      SEAL = [0.035, 0.12],  /* the top seal: flat above the first value, full below the second */
      TURN_Y = 0.6, TURN_X = 0.2, PERSP = 1300;

  var VS = [
    "attribute vec2 aUv; attribute float aH;",
    "uniform vec2 uRes, uC, uSize; uniform float uThick, uD, uScale; uniform mediump float uRy, uRx;",
    "varying vec2 vUv; varying float vZ;",
    "void main(){",
    "  vec3 p=vec3((aUv.x-.5)*uSize.x,(.5-aUv.y)*uSize.y,aH*uThick)*uScale;",
    "  float cy=cos(uRy),sy=sin(uRy),cx=cos(uRx),sx=sin(uRx);",
    "  p=vec3(p.x,p.y*cx-p.z*sx,p.y*sx+p.z*cx);",
    "  p=vec3(p.x*cy+p.z*sy,p.y,-p.x*sy+p.z*cy);",
    "  float s=uD/(uD-p.z);",
    "  vec2 q=uC+vec2(p.x,-p.y)*s;",
    "  vUv=aUv; vZ=p.z;",
    "  gl_Position=vec4(q.x/uRes.x*2.-1.,1.-q.y/uRes.y*2.,-p.z/uD*.5,1.);",
    "}"].join("\n");
  var FS = [
    "precision mediump float;",
    "uniform sampler2D tex, nrm; uniform float uRy, uRx, uA;",
    "varying vec2 vUv; varying float vZ;",
    "void main(){",
    "  vec4 c=texture2D(tex,vUv);",
    "  if(c.a<.004)discard;",
    "  vec3 n=texture2D(nrm,vUv).xyz*2.-1.; n.y=-n.y; n=normalize(n);",
    "  float cy=cos(uRy),sy=sin(uRy),cx=cos(uRx),sx=sin(uRx);",
    "  n=vec3(n.x,n.y*cx-n.z*sx,n.y*sx+n.z*cx);",
    "  n=vec3(n.x*cy+n.z*sy,n.y,-n.x*sy+n.z*cy);",
    "  vec3 L=normalize(vec3(-.55,.62,.78)), V=vec3(0.,0.,1.), Hh=normalize(L+V);",
    /* diffuse relative to a flat pack facing the camera, so the print keeps its own colours where it faces us */
    "  float d0=.42+.58*L.z, d=.42+.58*max(dot(n,L),0.);",
    "  vec3 col=c.rgb*(d/d0);",
    /* the film's sheen: a tight highlight and a broad soft one */
    "  float nh=max(dot(n,Hh),0.);",
    "  float sp=pow(nh,52.)*.42+pow(nh,8.)*.08;",
    /* the rim rolling away from us falls into shade, and catches a thin edge light */
    "  float fz=clamp(n.z,0.,1.);",
    "  col*=mix(.5,1.,smoothstep(.0,.8,fz));",
    "  col+=vec3(1.,.97,.92)*(sp+pow(1.-fz,3.)*.08)*c.a;",
    "  gl_FragColor=vec4(col,c.a)*uA;",
    "}"].join("\n");
  function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }
  var pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
  gl.bindAttribLocation(pr, 0, "aUv"); gl.bindAttribLocation(pr, 1, "aH");
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn("pouch:", gl.getProgramInfoLog(pr)); return; }
  gl.useProgram(pr);
  var U = {};
  ["uRes", "uC", "uSize", "uThick", "uRy", "uRx", "uD", "uScale", "tex", "nrm", "uA"].forEach(function (k) { U[k] = gl.getUniformLocation(pr, k); });
  gl.uniform1i(U.tex, 0); gl.uniform1i(U.nrm, 1);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);

  /* ---------- the pillow, from the silhouette ---------- */
  function texture(src, opts) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!opts.pm);
    if (opts.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, opts.w, opts.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, opts.data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  function pillow(img) {
    var GW = 128, GH = Math.round(GW * img.naturalHeight / img.naturalWidth);
    var c = document.createElement("canvas"); c.width = GW; c.height = GH;
    var x2 = c.getContext("2d", { willReadFrequently: true });
    x2.drawImage(img, 0, 0, GW, GH);
    var a = x2.getImageData(0, 0, GW, GH).data, n = GW * GH, i, x, y;
    /* chamfer distance (in pixels) to the nearest outside pixel; the frame counts as outside */
    var BIG = 1e6, d = new Float32Array(n);
    for (i = 0; i < n; i++) d[i] = a[i * 4 + 3] > 110 ? BIG : 0;
    function at(px, py) { return px < 0 || py < 0 || px >= GW || py >= GH ? 0 : d[py * GW + px]; }
    for (y = 0; y < GH; y++) for (x = 0; x < GW; x++) {
      i = y * GW + x; if (!d[i]) continue;
      d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.414, at(x + 1, y - 1) + 1.414);
    }
    for (y = GH - 1; y >= 0; y--) for (x = GW - 1; x >= 0; x--) {
      i = y * GW + x; if (!d[i]) continue;
      d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.414, at(x - 1, y + 1) + 1.414);
    }
    /* height: a rounded rim (quarter circle) into a gently domed belly; the top seal is pressed flat */
    var h = new Float32Array(n), rim = RIM * GW;
    for (y = 0; y < GH; y++) {
      var v = y / (GH - 1), seal = Math.min(1, Math.max(0, (v - SEAL[0]) / (SEAL[1] - SEAL[0])));
      seal = seal * seal * (3 - 2 * seal);
      for (x = 0; x < GW; x++) {
        i = y * GW + x;
        var r = Math.min(1, d[i] / rim), z = Math.sqrt(1 - (1 - r) * (1 - r));
        var u = x / (GW - 1), dome = Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.08));
        h[i] = z * (0.78 + 0.22 * dome) * seal;
      }
    }
    /* two soft passes so the chamfer steps never show in the light */
    var t = new Float32Array(n);
    for (var pass = 0; pass < 2; pass++) {
      for (y = 0; y < GH; y++) for (x = 0; x < GW; x++) {
        var s = 0, k = 0;
        for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
          var X = x + ox, Y = y + oy;
          if (X < 0 || Y < 0 || X >= GW || Y >= GH) { k++; continue; }
          s += h[Y * GW + X]; k++;
        }
        t[y * GW + x] = s / k;
      }
      var sw = h; h = t; t = sw;
    }
    /* the heat-sealed band at the top carries fine crimp lines (added after the blur, so they stay crisp) */
    for (y = 0; y < GH; y++) {
      var vv = y / (GH - 1);
      if (vv > SEAL[1]) break;
      var band = 1 - Math.min(1, Math.max(0, (vv - SEAL[0]) / (SEAL[1] - SEAL[0])));
      for (x = 0; x < GW; x++) {
        i = y * GW + x;
        if (d[i] > 1) h[i] += Math.pow(Math.sin(y * 0.95), 2) * 0.012 * band;
      }
    }
    /* normals: height is in pack-width units; the image is taller than wide */
    var asp = GH / GW, nm = new Uint8Array(n * 4);
    for (y = 0; y < GH; y++) for (x = 0; x < GW; x++) {
      i = y * GW + x;
      var hx = (h[y * GW + Math.min(GW - 1, x + 1)] - h[y * GW + Math.max(0, x - 1)]) / 2 * (GW - 1);
      var hy = (h[Math.min(GH - 1, y + 1) * GW + x] - h[Math.max(0, y - 1) * GW + x]) / 2 * (GH - 1) / asp;
      var nx = -hx * BELLY, ny = -hy * BELLY, nz = 1, l = Math.hypot(nx, ny, nz);
      nm[i * 4] = (nx / l * 0.5 + 0.5) * 255; nm[i * 4 + 1] = (ny / l * 0.5 + 0.5) * 255;
      nm[i * 4 + 2] = (nz / l * 0.5 + 0.5) * 255; nm[i * 4 + 3] = 255;
    }
    /* the mesh: one vertex per height sample */
    var MW = 64, MH = Math.round(MW * asp), uv = [], hz = [], idx = [];
    for (y = 0; y <= MH; y++) for (x = 0; x <= MW; x++) {
      var fu = x / MW, fv = y / MH;
      uv.push(fu, fv);
      hz.push(h[Math.round(fv * (GH - 1)) * GW + Math.round(fu * (GW - 1))]);
    }
    for (y = 0; y < MH; y++) for (x = 0; x < MW; x++) {
      var q = y * (MW + 1) + x;
      idx.push(q, q + 1, q + MW + 1, q + 1, q + MW + 2, q + MW + 1);
    }
    var bUv = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bUv); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
    var bH = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bH); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(hz), gl.STATIC_DRAW);
    var bI = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bI); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    return {
      uv: bUv, h: bH, i: bI, count: idx.length, asp: img.naturalHeight / img.naturalWidth,
      tex: texture(img, { pm: true }), nrm: texture(null, { data: nm, w: GW, h: GH })
    };
  }

  /* ---------- packs ---------- */
  var P = imgs.map(function (im) { return { im: im, g: null, on: im.classList.contains("is-on"), k: 0, t0: 0 }; });
  var ready = 0;
  P.forEach(function (p) {
    function go() {
      try { p.g = pillow(p.im); } catch (e) { console.warn("pouch:", e); return; }
      ready++;
      if (ready === 1) { box.appendChild(cv); stage.classList.add("is-3d"); size(); }
      /* the first pack rises in, as the photographs did */
      if (p.on && !p.t0) { p.t0 = performance.now() + 120; p.k0 = 0; p.k = 0; }
      kick();
    }
    if (p.im.complete && p.im.naturalWidth) go(); else p.im.addEventListener("load", go, { once: true });
  });
  new MutationObserver(function () {
    var now = performance.now();
    P.forEach(function (p) {
      var on = p.im.classList.contains("is-on");
      if (on !== p.on) { p.on = on; p.t0 = now + (on ? 180 : 0); p.k0 = p.k; }
    });
    kick();
  }).observe(box, { attributes: true, subtree: true, attributeFilter: ["class"] });

  /* ---------- size ---------- */
  var W = 1, H = 1, dpr = 1;
  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    var r = box.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
    kick();
  }
  addEventListener("resize", function () { clearTimeout(size.t); size.t = setTimeout(size, 120); });

  /* ---------- turning ---------- */
  var turn = { x: 0, y: 0 };
  stage.addEventListener("stage:turn", function (e) { turn.x = e.detail.x; turn.y = e.detail.y; kick(); });
  var visible = true;
  new IntersectionObserver(function (en) { visible = en[0].isIntersecting; kick(); }).observe(stage);

  function ease(t) { return 1 - Math.pow(1 - t, 3); }
  var raf = 0, born = 0;
  function kick() { if (!raf && visible && ready) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    if (!born) born = now;
    var tx = turn.x, ty = turn.y, moving = false;
    /* touch screens: no pointer to follow, so the pack breathes slowly to show its body */
    if (!fine && !reduced) { var s = (now - born) / 1000; tx = Math.sin(s * 0.5) * 0.35; ty = Math.sin(s * 0.37 + 1) * 0.15; moving = true; }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(U.uRes, W * dpr, H * dpr);
    gl.uniform1f(U.uD, PERSP * dpr);
    var ry = tx * TURN_Y, rx = -ty * TURN_X;
    gl.uniform1f(U.uRy, ry); gl.uniform1f(U.uRx, rx);
    for (var n = 0; n < P.length; n++) {
      var p = P[n];
      /* cross-fade between varieties: the new pack rises in after a beat, the old one sinks away */
      var target = p.on ? 1 : 0;
      if (p.t0 === 0) { p.k = target; }
      else {
        var dur = p.on ? 1300 : 900, f = Math.max(0, Math.min(1, (now - p.t0) / dur));
        p.k = (p.k0 || 0) + (target - (p.k0 || 0)) * ease(f);
        if (f < 1) moving = true;
      }
      if (!p.g || p.k < 0.002) continue;
      var ph = H * 0.88, pw = ph / p.g.asp, k = reduced ? (p.on ? 1 : 0) : p.k;
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(U.uC, (W / 2 + tx * W * 0.03) * dpr, (H - ph / 2 + (1 - k) * 34) * dpr);
      gl.uniform2f(U.uSize, pw * dpr, ph * dpr);
      gl.uniform1f(U.uThick, pw * BELLY * dpr);
      gl.uniform1f(U.uScale, 0.94 + 0.06 * k);
      gl.uniform1f(U.uA, k);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, p.g.tex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, p.g.nrm);
      gl.bindBuffer(gl.ARRAY_BUFFER, p.g.uv); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, p.g.h); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.g.i);
      gl.drawElements(gl.TRIANGLES, p.g.count, gl.UNSIGNED_SHORT, 0);
    }
    if (moving && visible) raf = requestAnimationFrame(frame);
  }
})();
