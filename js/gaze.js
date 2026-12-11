/* Gypsy Girl — the eyes of the Zeugma mosaic follow the visitor.
   A WebGL layer sits exactly over the <img> (same cover crop, same CSS filter) and draws only the two
   eyes; everywhere else it is transparent, so the photograph itself stays untouched. Inside each eye
   the stones are moved, not repainted: the iris slides as one rigid disc and the band of white stones
   around it gives way softly, fading to nothing at the lids — the face never warps.
   Mouse: the eyes look at the cursor anywhere on the screen, edge to edge. Touch / no cursor: slow glances. */
(function () {
  "use strict";
  var fig = document.querySelector("[data-gaze]");
  if (!fig) return;
  var img = fig.querySelector("img"), cv = fig.querySelector("canvas");
  if (!img || !cv || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var gl = cv.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) return;

  /* measured on zeugma.jpg (1819 x 1010): iris centre + radius, eye opening (ellipse), reach and the
     sclera band that eases the iris back to the still face (image px). Reach stays about a quarter of
     the band so the white stones only lean, never smear. */
  var IW = 1819, IH = 1010;
  var EYES = [
    { ci: [920, 521], ri: 45, ce: [953, 518], ae: [126, 46], mx: 13, my: 5.5, b: 50 },
    { ci: [1350, 570], ri: 38, ce: [1353, 572], ae: [82, 38], mx: 10, my: 4.5, b: 40 }
  ];

  var VS = "attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }";
  var FS = [
    "precision highp float;",
    "uniform sampler2D T; uniform vec2 uRes, uOrg; uniform float uSc;",
    "uniform vec2 uC0, uE0, uA0, uO0, uC1, uE1, uA1, uO1; uniform float uR0, uR1, uB0, uB1;",
    /* how much of the iris shift reaches this stone, and how much of this pixel the layer may draw */
    "float pull(vec2 p, vec2 c, vec2 e, vec2 ax, vec2 o, float r, float b){",
    "  float w = 1. - smoothstep(r, r + b, length(p - c - o));",
    "  float q = length((p - e) / ax);",
    "  return w * (1. - smoothstep(.5, .94, q));",
    "}",
    "float inside(vec2 p, vec2 e, vec2 ax){ return 1. - smoothstep(.9, 1.06, length((p - e) / ax)); }",
    "void main(){",
    "  vec2 f = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);",
    "  vec2 p = (f - uOrg) / uSc;",                       /* image pixel under this screen pixel */
    "  float a0 = inside(p, uE0, uA0), a1 = inside(p, uE1, uA1);",
    "  float a = max(a0, a1);",
    "  if (a <= 0.) { gl_FragColor = vec4(0.); return; }",
    "  vec2 s = p - uO0 * pull(p, uC0, uE0, uA0, uO0, uR0, uB0) - uO1 * pull(p, uC1, uE1, uA1, uO1, uR1, uB1);",
    "  vec3 c = texture2D(T, s / vec2(" + IW + ".," + IH + ".)).rgb;",
    "  gl_FragColor = vec4(c * a, a);",
    "}"].join("\n");

  function sh(t, src) { var o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); return o; }
  var pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
  gl.useProgram(pr);
  var U = {};
  ["T", "uRes", "uOrg", "uSc", "uC0", "uE0", "uA0", "uO0", "uC1", "uE1", "uA1", "uO1", "uR0", "uR1", "uB0", "uB1"].forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(pr, "a");
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  [0, 1].forEach(function (i) {
    var e = EYES[i];
    gl.uniform2f(U["uC" + i], e.ci[0], e.ci[1]); gl.uniform2f(U["uE" + i], e.ce[0], e.ce[1]);
    gl.uniform2f(U["uA" + i], e.ae[0], e.ae[1]); gl.uniform1f(U["uR" + i], e.ri); gl.uniform1f(U["uB" + i], e.b);
  });

  /* the texture: a power-of-two copy so it can be mip-mapped (no shimmer when the picture is shown small) */
  var ready = false;
  function upload() {
    var c = document.createElement("canvas"); c.width = 2048; c.height = 1024;
    c.getContext("2d").drawImage(img, 0, 0, 2048, 1024);
    var tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U.T, 0);
    ready = true; size(); fig.classList.add("is-gazing"); kick();
  }

  /* the same crop the browser uses for the <img>: object-fit cover, object-position 50% 40% */
  var W = 0, H = 0, dpr = 1, sc = 1, ox = 0, oy = 0;
  function size() {
    var r = img.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    sc = Math.max(W / IW, H / IH);
    ox = (W - IW * sc) * 0.5; oy = (H - IH * sc) * 0.4;
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(U.uRes, cv.width, cv.height);
    gl.uniform2f(U.uOrg, ox * dpr, oy * dpr);
    gl.uniform1f(U.uSc, sc * dpr);
    kick();
  }

  /* where the eyes look */
  var fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var P = { x: 0, y: 0, on: false, t: 0 };
  addEventListener("pointermove", function (e) {
    if (e.pointerType === "mouse" || e.pointerType === "pen" || fine) { P.x = e.clientX; P.y = e.clientY; P.on = true; P.t = performance.now(); kick(); }
  }, { passive: true });
  document.addEventListener("pointerleave", function () { P.on = false; kick(); });
  addEventListener("pointerdown", function (e) { P.x = e.clientX; P.y = e.clientY; P.on = true; P.t = performance.now(); kick(); }, { passive: true });

  /* glances when there is no cursor: hold a point for a while, then move on */
  var G = { x: 0, y: 0, next: 0 };
  function glance(now, r) {
    if (now > G.next) {
      var ang = Math.random() * Math.PI * 2, d = Math.random() < .35 ? 0 : .4 + Math.random() * .6;
      G.x = Math.cos(ang) * d; G.y = Math.sin(ang) * d * .7;
      G.next = now + 1600 + Math.random() * 2600;
    }
    return { x: r.left + r.width * (.5 + G.x * .9), y: r.top + r.height * (.5 + G.y * .9) };
  }

  var cur = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  var raf = 0, last = 0, visible = false;
  function kick() { if (!raf && visible && ready) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function frame(now) {
    raf = 0;
    var dt = Math.min(3, (now - last) / 16.67); last = now;
    var r = img.getBoundingClientRect();
    var useCursor = P.on && (fine || now - P.t < 2500);
    var tg = useCursor ? { x: P.x, y: P.y } : glance(now, r);
    /* one gaze for the whole face, measured from the point between the eyes. Each side of the screen is
       its own range: the cursor at the right edge is "fully right", at the left edge "fully left", so the
       eyes keep following everywhere — the picture sits on the left, most of the page lies to its right. */
    var fx = r.left + ox + (EYES[0].ci[0] + EYES[1].ci[0]) * .5 * sc, fy = r.top + oy + (EYES[0].ci[1] + EYES[1].ci[1]) * .5 * sc;
    var dx = tg.x - fx, dy = tg.y - fy;
    var gx = dx / Math.max(160, dx > 0 ? innerWidth - fx : fx), gy = dy / Math.max(160, dy > 0 ? innerHeight - fy : fy);
    gx = Math.max(-1, Math.min(1, gx)); gy = Math.max(-1, Math.min(1, gy));
    /* a little livelier near the face, still moving all the way to the edge */
    gx = (gx < 0 ? -1 : 1) * Math.pow(Math.abs(gx), .7); gy = (gy < 0 ? -1 : 1) * Math.pow(Math.abs(gy), .7);
    var gl2 = Math.hypot(gx, gy); if (gl2 > 1) { gx /= gl2; gy /= gl2; }
    var moving = false;
    for (var i = 0; i < 2; i++) {
      var e = EYES[i];
      var tx = gx * e.mx, ty = gy * e.my;
      /* quick but not instant, like an eye settling on a point */
      var f = 1 - Math.pow(1 - .16, dt);
      cur[i].x += (tx - cur[i].x) * f; cur[i].y += (ty - cur[i].y) * f;
      if (Math.abs(tx - cur[i].x) > .02 || Math.abs(ty - cur[i].y) > .02) moving = true;
      gl.uniform2f(U["uO" + i], cur[i].x, cur[i].y);
    }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (moving) kick();
    else if (!useCursor && visible) { clearTimeout(nextT); nextT = setTimeout(kick, Math.max(16, G.next - now)); }
  }
  var nextT = 0;

  new IntersectionObserver(function (en) { visible = en[0].isIntersecting; kick(); }).observe(fig);
  addEventListener("resize", function () { if (ready) size(); });
  addEventListener("scroll", kick, { passive: true });
  if (img.complete && img.naturalWidth) upload(); else img.addEventListener("load", upload, { once: true });
})();
