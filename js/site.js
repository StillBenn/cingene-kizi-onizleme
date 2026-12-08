/* Gypsy Girl — page behaviour: header state, ink text, reveals, the dark ending,
   pack scenes that follow the pointer in depth, mobile menu. No libraries. */
(function () {
  "use strict";
  var root = document.documentElement;
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ---------- hero hint wording on touch screens ---------- */
  var hint = document.querySelector("[data-hint]");
  if (hint && !fine) hint.textContent = hint.getAttribute("data-touch");

  /* ---------- ink text: split into words, each word spreads in on its own ---------- */
  document.querySelectorAll("[data-ink]").forEach(function (el) {
    var words = el.textContent.trim().split(/\s+/);
    el.setAttribute("aria-label", el.textContent.trim());
    el.textContent = "";
    words.forEach(function (w, i) {
      var outer = document.createElement("span"); outer.className = "w"; outer.setAttribute("aria-hidden", "true");
      var inner = document.createElement("span"); inner.textContent = w; inner.style.setProperty("--i", i);
      outer.appendChild(inner); el.appendChild(outer);
      if (i < words.length - 1) el.appendChild(document.createTextNode(" "));
    });
  });

  /* ---------- reveal on entry ---------- */
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add("is-in");
      io.unobserve(e.target);
    });
  }, { rootMargin: "0px 0px -12% 0px", threshold: 0.01 });
  document.querySelectorAll("[data-ink],[data-reveal],.series").forEach(function (el) { io.observe(el); });

  /* stagger siblings that reveal together (seals, figures, contact cells) */
  document.querySelectorAll(".seals,.figures,.contact__grid").forEach(function (g) {
    Array.prototype.forEach.call(g.children, function (c, i) { c.style.setProperty("--rd", (i * 0.09) + "s"); });
  });

  /* ---------- header + dark ending ---------- */
  var hero = document.querySelector(".hero");
  var darkStart = document.querySelector("#contact");
  var ticking = false;
  function onScroll() {
    ticking = false;
    var y = scrollY, vh = innerHeight;
    root.classList.toggle("hd-solid", hero ? y > hero.offsetHeight - 90 : y > 10);
    if (darkStart) root.classList.toggle("is-dark", darkStart.getBoundingClientRect().top < vh * 0.55);
  }
  addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  /* ---------- counters ---------- */
  if (!reduced) {
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        cio.unobserve(e.target);
        var el = e.target, to = +el.getAttribute("data-count"), t0 = performance.now(), d = 1800;
        (function step(now) {
          var k = Math.min(1, (now - t0) / d); k = 1 - Math.pow(1 - k, 4);
          el.textContent = Math.round(to * k);
          if (k < 1) requestAnimationFrame(step);
        })(t0);
      });
    }, { threshold: 0.6 });
    document.querySelectorAll("[data-count]").forEach(function (el) { el.textContent = "0"; cio.observe(el); });
  }

  /* ---------- pack scenes: front pieces follow the pointer, back pieces drift against it ---------- */
  if (fine && !reduced) {
    document.querySelectorAll("[data-scene]").forEach(function (scene) {
      var stage = scene.parentNode, raf = 0, px = 0, py = 0;
      function paint() { raf = 0; scene.style.setProperty("--px", px.toFixed(3)); scene.style.setProperty("--py", py.toFixed(3)); }
      stage.addEventListener("pointermove", function (e) {
        var r = stage.getBoundingClientRect();
        px = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
        py = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
        scene.classList.add("is-live");
        if (!raf) raf = requestAnimationFrame(paint);
      });
      stage.addEventListener("pointerleave", function () {
        scene.classList.remove("is-live"); px = 0; py = 0;
        if (!raf) raf = requestAnimationFrame(paint);
      });
    });
  }

  /* ---------- mobile menu ---------- */
  var btn = document.querySelector("[data-menu]"), panel = document.querySelector("[data-menu-panel]");
  function setMenu(open) {
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    panel.hidden = !open; root.classList.toggle("menu-open", open);
    document.body.style.overflow = open ? "hidden" : "";
  }
  if (btn && panel) {
    btn.addEventListener("click", function () { setMenu(btn.getAttribute("aria-expanded") !== "true"); });
    panel.addEventListener("click", function (e) { if (e.target.closest("a")) setMenu(false); });
    addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) { setMenu(false); btn.focus(); } });
  }

  var yr = document.querySelector("[data-year]");
  if (yr) yr.textContent = new Date().getFullYear();
})();
