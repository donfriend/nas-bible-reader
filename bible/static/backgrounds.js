/* Backgrounds for "Share as image": 22 designs x 5 colour palettes, plus the 4 originals.
   Each is drawn on the canvas from a fixed seed, so it looks the same every time and costs
   nothing to download. Shared by the desktop app and the website: window.NBRBackgrounds. */
(function (root) {
  "use strict";

  // ---------- helpers ----------
  function rng(seed) {   // mulberry32
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hex(h) { h = h.replace("#", ""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
  function rgba(h, a) { var c = hex(h); return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }
  function mix(h1, h2, t) {
    var a = hex(h1), b = hex(h2), o = "#";
    for (var i = 0; i < 3; i++) o += ("0" + Math.round(a[i] + (b[i] - a[i]) * t).toString(16)).slice(-2);
    return o;
  }
  function lin(ctx, x0, y0, x1, y1, stops) {
    var g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(function (c, i) { g.addColorStop(i / (stops.length - 1), c); });
    return g;
  }
  function rad(ctx, x, y, r0, r1, stops) {
    var g = ctx.createRadialGradient(x, y, r0, x, y, r1);
    stops.forEach(function (c, i) { g.addColorStop(i / (stops.length - 1), c); });
    return g;
  }
  function fill(ctx, W, H, style) { ctx.fillStyle = style; ctx.fillRect(0, 0, W, H); }

  // ---------- palettes: deep (d), mid (m), light (l), glow (g); dark = light text ----------
  var P = {
    Midnight: { d: "#0b1026", m: "#1f2a5a", l: "#3f5aa8", g: "#f2c46d", dark: true },
    Emerald:  { d: "#06251d", m: "#0f5a45", l: "#2fa37a", g: "#c9f2a6", dark: true },
    Ember:    { d: "#2a0b08", m: "#7a1f12", l: "#e0602c", g: "#ffd08a", dark: true },
    Royal:    { d: "#1a0b2e", m: "#4b1e78", l: "#8b5cc8", g: "#f5d27a", dark: true },
    Ocean:    { d: "#04202e", m: "#0b5574", l: "#3fa7c4", g: "#d8f4ff", dark: true },
    Rose:     { d: "#3a1020", m: "#a8466a", l: "#f2a7b8", g: "#fff0e6", dark: true },
    Slate:    { d: "#14181d", m: "#2f3742", l: "#6b7a8c", g: "#e8d7b0", dark: true },
    Sand:     { d: "#8a6a43", m: "#d9bb8c", l: "#f6ead4", g: "#fffaf0", dark: false },
    Sky:      { d: "#5a8fc4", m: "#a9cdec", l: "#eef6fd", g: "#ffffff", dark: false },
    Sage:     { d: "#5b7055", m: "#a9bf9a", l: "#eef3e6", g: "#fffdf4", dark: false },
    Blush:    { d: "#b9748a", m: "#efc3cf", l: "#fdf1f3", g: "#ffffff", dark: false },
    Gold:     { d: "#6b4a12", m: "#c99a3a", l: "#f7e3b0", g: "#fff8e6", dark: false }
  };
  function ink(p, tone) { return (tone ? tone === "dark" : p.dark) ? "#fbf7ee" : "#2b2117"; }
  function accent(p, tone) {
    if (tone === "dark") return p.dark ? p.g : p.m;
    if (tone === "light") return mix(p.dark ? p.m : p.d, "#000000", .25);
    return p.dark ? p.g : mix(p.d, "#000000", .25);
  }

  // ---------- designs: draw(ctx, W, H, palette, random) ----------
  var D = {};

  D.Gradient = { busy: false, pal: ["Midnight", "Ember", "Ocean", "Sand", "Blush"], draw: function (c, W, H, p) {
    fill(c, W, H, lin(c, 0, 0, W, H, [p.l, p.m, p.d]));
  } };

  D.Glow = { busy: false, pal: ["Royal", "Emerald", "Slate", "Gold", "Sky"], draw: function (c, W, H, p) {
    fill(c, W, H, p.d);
    fill(c, W, H, rad(c, W * .5, H * .38, 0, Math.max(W, H) * .75, [p.l, p.m, p.d]));
  } };

  D.Aurora = { busy: false, pal: ["Midnight", "Emerald", "Royal", "Ocean", "Slate"], draw: function (c, W, H, p, r) {
    fill(c, W, H, lin(c, 0, 0, 0, H, [p.d, mix(p.d, p.m, .5)]));
    c.globalCompositeOperation = "lighter";
    for (var i = 0; i < 5; i++) {
      var y0 = H * (.15 + r() * .45), amp = 60 + r() * 120, f = .002 + r() * .003, ph = r() * 6;
      c.strokeStyle = rgba(i % 2 ? p.l : p.g, .10 + r() * .08); c.lineWidth = 90 + r() * 120; c.lineCap = "round";
      c.beginPath();
      for (var x = -50; x <= W + 50; x += 20) { var y = y0 + Math.sin(x * f + ph) * amp; x === -50 ? c.moveTo(x, y) : c.lineTo(x, y); }
      c.stroke();
    }
    c.globalCompositeOperation = "source-over";
    for (var s = 0; s < 120; s++) { c.fillStyle = rgba("#ffffff", r() * .7); c.fillRect(r() * W, r() * H * .6, 2, 2); }
  } };

  D.Sunrise = { busy: true, pal: ["Ember", "Gold", "Rose", "Sand", "Royal"], draw: function (c, W, H, p, r) {
    fill(c, W, H, lin(c, 0, 0, 0, H, [p.d, p.m, p.l]));
    var cx = W / 2, cy = H * 1.02, n = 28;
    for (var i = 0; i < n; i++) {
      var a0 = Math.PI + (i / n) * Math.PI, a1 = a0 + Math.PI / n / 2;
      c.fillStyle = rgba(p.g, .10);
      c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, H * 1.4, a0, a1); c.closePath(); c.fill();
    }
    fill(c, W, H, rad(c, cx, cy, 0, H * .55, [rgba(p.g, .9), rgba(p.g, .25), rgba(p.g, 0)]));
  } };

  D.Starlight = { busy: false, pal: ["Midnight", "Royal", "Slate", "Ocean", "Emerald"], draw: function (c, W, H, p, r) {
    fill(c, W, H, lin(c, 0, 0, W, H, [p.m, p.d, "#05060a"]));
    for (var k = 0; k < 3; k++) fill(c, W, H, rad(c, r() * W, r() * H, 0, W * (.3 + r() * .3), [rgba(p.l, .22), rgba(p.l, 0)]));
    for (var i = 0; i < 420; i++) {
      var s = r() < .93 ? r() * 1.6 + .4 : r() * 2.5 + 1.8;
      c.fillStyle = rgba(r() < .8 ? "#ffffff" : p.g, .35 + r() * .65);
      c.beginPath(); c.arc(r() * W, r() * H, s, 0, 7); c.fill();
    }
  } };

  D.Mountains = { busy: true, pal: ["Sky", "Ember", "Midnight", "Sage", "Rose"], draw: function (c, W, H, p, r) {
    fill(c, W, H, lin(c, 0, 0, 0, H, [p.l, p.m]));
    c.fillStyle = rgba(p.g, .9); c.beginPath(); c.arc(W * (.3 + r() * .4), H * .42, W * .09, 0, 7); c.fill();
    for (var l = 0; l < 4; l++) {
      var base = H * (.55 + l * .11), col = mix(p.m, p.d, .35 + l * .22);
      c.fillStyle = col; c.beginPath(); c.moveTo(0, H);
      var y = base - r() * 80;
      for (var x = 0; x <= W; x += 40) { y += (r() - .5) * 70; y = Math.max(base - 220, Math.min(base + 40, y)); c.lineTo(x, y); }
      c.lineTo(W, H); c.closePath(); c.fill();
    }
  } };

  D.Waves = { busy: true, pal: ["Ocean", "Sky", "Midnight", "Emerald", "Blush"], draw: function (c, W, H, p, r) {
    fill(c, W, H, lin(c, 0, 0, 0, H, [p.l, p.m]));
    for (var i = 0; i < 9; i++) {
      var y0 = H * (.35 + i * .075), amp = 18 + r() * 22, f = .006 + r() * .006, ph = r() * 6;
      c.fillStyle = mix(p.m, p.d, i / 9 * .9); c.beginPath(); c.moveTo(0, H);
      for (var x = 0; x <= W; x += 10) c.lineTo(x, y0 + Math.sin(x * f + ph) * amp);
      c.lineTo(W, H); c.closePath(); c.fill();
    }
  } };

  D.Bokeh = { busy: false, pal: ["Midnight", "Ember", "Rose", "Royal", "Gold"], draw: function (c, W, H, p, r) {
    fill(c, W, H, lin(c, 0, 0, W, H, [p.d, p.m]));
    c.globalCompositeOperation = "lighter";
    for (var i = 0; i < 70; i++) {
      var x = r() * W, y = r() * H, s = 20 + r() * 90, col = r() < .5 ? p.g : p.l;
      fill(c, 0, 0, null);
      c.fillStyle = rad(c, x, y, 0, s, [rgba(col, .28), rgba(col, .16), rgba(col, 0)]);
      c.beginPath(); c.arc(x, y, s, 0, 7); c.fill();
    }
    c.globalCompositeOperation = "source-over";
  } };

  D.Facets = { busy: true, pal: ["Ocean", "Royal", "Sand", "Sage", "Ember"], draw: function (c, W, H, p, r) {
    var n = 8, m = Math.ceil(n * H / W), cw = W / n, ch = H / m, pts = [];
    for (var j = 0; j <= m; j++) { pts[j] = []; for (var i = 0; i <= n; i++) pts[j][i] = [i * cw + (i % n ? (r() - .5) * cw * .6 : 0), j * ch + (j % m ? (r() - .5) * ch * .6 : 0)]; }
    for (j = 0; j < m; j++) for (i = 0; i < n; i++) {
      var a = pts[j][i], b = pts[j][i + 1], d = pts[j + 1][i], e = pts[j + 1][i + 1];
      [[a, b, e], [a, e, d]].forEach(function (t) {
        var cy = (t[0][1] + t[1][1] + t[2][1]) / 3 / H, cx = (t[0][0] + t[1][0] + t[2][0]) / 3 / W;
        c.fillStyle = mix(mix(p.l, p.d, cy * .8 + cx * .2), p.m, r() * .35);
        c.beginPath(); c.moveTo(t[0][0], t[0][1]); c.lineTo(t[1][0], t[1][1]); c.lineTo(t[2][0], t[2][1]); c.closePath(); c.fill();
        c.strokeStyle = c.fillStyle; c.lineWidth = 1; c.stroke();
      });
    }
  } };

  D.Honeycomb = { busy: false, pal: ["Gold", "Slate", "Emerald", "Midnight", "Sand"], draw: function (c, W, H, p) {
    fill(c, W, H, rad(c, W / 2, H / 2, 0, H * .8, [p.m, p.d]));
    var s = 46, h = s * Math.sqrt(3);
    c.strokeStyle = rgba(p.g, .18); c.lineWidth = 2;
    for (var y = -h, row = 0; y < H + h; y += h / 2, row++) for (var x = (row % 2) * s * 1.5 - s * 3; x < W + s * 3; x += s * 3) {
      c.beginPath();
      for (var k = 0; k < 6; k++) { var a = Math.PI / 3 * k; c.lineTo(x + s * Math.cos(a), y + s * Math.sin(a)); }
      c.closePath(); c.stroke();
    }
  } };

  D.Chevron = { busy: false, pal: ["Blush", "Sage", "Sky", "Slate", "Royal"], draw: function (c, W, H, p) {
    fill(c, W, H, p.l);
    var band = 90;
    for (var i = -2, k = 0; i * band < H + W; i++, k++) {
      c.fillStyle = k % 2 ? rgba(p.m, .35) : rgba(p.m, .12);
      c.beginPath(); c.moveTo(0, i * band); c.lineTo(W / 2, i * band - 90); c.lineTo(W, i * band);
      c.lineTo(W, i * band + band); c.lineTo(W / 2, i * band + band - 90); c.lineTo(0, i * band + band); c.closePath(); c.fill();
    }
    fill(c, W, H, rad(c, W / 2, H / 2, 0, H * .6, [rgba(p.l, .85), rgba(p.l, 0)]));
  } };

  D.StainedGlass = { busy: true, pal: ["Royal", "Ember", "Ocean", "Emerald", "Gold"], draw: function (c, W, H, p, r) {
    fill(c, W, H, "#141018");
    var cols = [p.d, p.m, p.l, p.g, mix(p.m, p.g, .5), mix(p.l, "#ffffff", .3)];
    var n = 7, m = Math.ceil(n * H / W), cw = W / n, ch = H / m, pts = [];
    for (var j = 0; j <= m; j++) { pts[j] = []; for (var i = 0; i <= n; i++) pts[j][i] = [i * cw + (i % n ? (r() - .5) * cw * .7 : 0), j * ch + (j % m ? (r() - .5) * ch * .7 : 0)]; }
    for (j = 0; j < m; j++) for (i = 0; i < n; i++) {
      var q = [pts[j][i], pts[j][i + 1], pts[j + 1][i + 1], pts[j + 1][i]];
      c.fillStyle = cols[Math.floor(r() * cols.length)];
      c.beginPath(); q.forEach(function (pt, k) { k ? c.lineTo(pt[0], pt[1]) : c.moveTo(pt[0], pt[1]); }); c.closePath(); c.fill();
      c.strokeStyle = "#141018"; c.lineWidth = 9; c.stroke();
    }
    fill(c, W, H, rad(c, W / 2, H * .3, 0, H, [rgba("#ffffff", .25), rgba("#000000", .35)]));
  } };

  D.Contours = { busy: false, pal: ["Sand", "Sage", "Slate", "Ocean", "Midnight"], draw: function (c, W, H, p, r) {
    fill(c, W, H, p.dark ? p.d : p.l);
    c.strokeStyle = rgba(p.dark ? p.l : p.d, .22); c.lineWidth = 2;
    for (var k = 0; k < 3; k++) {
      var cx = r() * W, cy = r() * H, ph = r() * 6;
      for (var ring = 1; ring < 22; ring++) {
        c.beginPath();
        for (var a = 0; a <= 6.3; a += .08) {
          var rr = ring * 34 * (1 + .18 * Math.sin(a * 3 + ph + ring * .2) + .08 * Math.sin(a * 7 + ph));
          var x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * .8;
          a ? c.lineTo(x, y) : c.moveTo(x, y);
        }
        c.closePath(); c.stroke();
      }
    }
  } };

  D.Watercolor = { busy: false, tone: "light", pal: ["Blush", "Sky", "Sage", "Gold", "Rose"], draw: function (c, W, H, p, r) {
    fill(c, W, H, "#fffdf8");
    var cols = [p.l, p.m, p.g, mix(p.m, p.l, .5)];
    for (var i = 0; i < 26; i++) {
      var x = r() * W, y = r() * H, s = 120 + r() * 260, col = cols[i % cols.length];
      c.fillStyle = rgba(col, .16);
      c.beginPath();
      for (var a = 0; a <= 6.3; a += .3) { var rr = s * (.75 + r() * .35); a ? c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : c.moveTo(x + rr, y); }
      c.closePath(); c.fill();
    }
    fill(c, W, H, rad(c, W / 2, H / 2, H * .2, H * .8, [rgba("#ffffff", .35), rgba("#ffffff", 0)]));
  } };

  D.Linen = { busy: false, pal: ["Sand", "Sage", "Blush", "Slate", "Gold"], draw: function (c, W, H, p, r) {
    fill(c, W, H, p.dark ? p.m : p.l);
    for (var y = 0; y < H; y += 3) { c.fillStyle = rgba(p.d, .03 + r() * .05); c.fillRect(0, y, W, 1); }
    for (var x = 0; x < W; x += 3) { c.fillStyle = rgba(p.d, .02 + r() * .04); c.fillRect(x, 0, 1, H); }
    fill(c, W, H, rad(c, W / 2, H / 2, H * .3, H * .85, [rgba(p.d, 0), rgba(p.d, .28)]));
  } };

  D.Halftone = { busy: false, pal: ["Ember", "Ocean", "Royal", "Sky", "Rose"], draw: function (c, W, H, p) {
    fill(c, W, H, p.dark ? p.d : p.l);
    c.fillStyle = rgba(p.dark ? p.l : p.m, .55);
    for (var y = 0; y < H + 30; y += 30) for (var x = ((y / 30) % 2) * 15; x < W + 30; x += 30) {
      var t = (x / W + (H - y) / H) / 2, s = Math.max(0, 12 * (1 - t) - 1);
      if (s > .3) { c.beginPath(); c.arc(x, y, s, 0, 7); c.fill(); }
    }
  } };

  D.ArtDeco = { busy: false, tone: "dark", pal: ["Gold", "Midnight", "Emerald", "Slate", "Royal"], draw: function (c, W, H, p) {
    fill(c, W, H, p.dark ? p.d : mix(p.d, "#000000", .55));
    c.strokeStyle = rgba(p.g, .55); c.lineWidth = 2;
    [[W / 2, H], [W / 2, 0]].forEach(function (o, k) {
      for (var i = 1; i < 26; i++) { c.beginPath(); c.arc(o[0], o[1], i * 38, k ? 0 : Math.PI, k ? Math.PI : 2 * Math.PI); c.stroke(); }
      for (var a = 0; a <= 12; a++) {
        var ang = (k ? 0 : Math.PI) + a / 12 * Math.PI;
        c.beginPath(); c.moveTo(o[0], o[1]); c.lineTo(o[0] + Math.cos(ang) * H, o[1] + Math.sin(ang) * H); c.stroke();
      }
    });
    fill(c, W, H, rad(c, W / 2, H / 2, 0, H * .5, [rgba(p.dark ? p.d : "#000000", .92), rgba(p.d, 0)]));
  } };

  D.Dunes = { busy: true, pal: ["Sand", "Ember", "Gold", "Rose", "Slate"], draw: function (c, W, H, p, r) {
    fill(c, W, H, lin(c, 0, 0, 0, H * .5, [p.l, p.g]));
    for (var i = 0; i < 6; i++) {
      var y0 = H * (.42 + i * .1), ph = r() * 6, amp = 50 + r() * 60;
      c.fillStyle = lin(c, 0, y0 - amp, W, y0 + amp, [mix(p.m, p.d, i / 7), mix(p.l, p.m, .3 + i / 10)]);
      c.beginPath(); c.moveTo(0, H);
      for (var x = 0; x <= W; x += 12) c.lineTo(x, y0 + Math.sin(x * .004 + ph) * amp + Math.sin(x * .011 + ph * 2) * amp * .25);
      c.lineTo(W, H); c.closePath(); c.fill();
    }
  } };

  D.Clouds = { busy: true, pal: ["Sky", "Blush", "Gold", "Royal", "Slate"], draw: function (c, W, H, p, r) {
    fill(c, W, H, lin(c, 0, 0, 0, H, [p.m, p.l]));
    for (var i = 0; i < 16; i++) {
      var x = r() * W, y = r() * H, w = 180 + r() * 260;
      for (var k = 0; k < 7; k++) {
        var px = x + (r() - .5) * w, py = y + (r() - .5) * w * .25, s = w * (.2 + r() * .2);
        c.fillStyle = rad(c, px, py, 0, s, [rgba("#ffffff", .45), rgba("#ffffff", 0)]);
        c.beginPath(); c.arc(px, py, s, 0, 7); c.fill();
      }
    }
  } };

  D.Crosses = { busy: false, pal: ["Sand", "Slate", "Royal", "Sage", "Midnight"], draw: function (c, W, H, p) {
    fill(c, W, H, lin(c, 0, 0, W, H, p.dark ? [p.m, p.d] : [p.l, p.m]));
    c.fillStyle = rgba(p.dark ? p.g : p.d, .1);
    for (var y = 30, row = 0; y < H; y += 80, row++) for (var x = 30 + (row % 2) * 40; x < W; x += 80) {
      c.fillRect(x - 2, y - 14, 4, 28); c.fillRect(x - 10, y - 6, 20, 4);
    }
    fill(c, W, H, rad(c, W / 2, H / 2, 0, H * .55, [p.dark ? rgba(p.d, .9) : rgba(p.l, .95), rgba(p.l, 0)]));
  } };

  D.Heavenly = { busy: true, pal: ["Gold", "Sky", "Midnight", "Royal", "Emerald"], draw: function (c, W, H, p, r) {
    fill(c, W, H, lin(c, 0, 0, 0, H, [p.l, p.m, p.d]));
    c.globalCompositeOperation = "lighter";
    for (var i = 0; i < 9; i++) {
      var x = W * (.2 + r() * .6), w = 30 + r() * 90, sk = (r() - .5) * 400;
      c.fillStyle = lin(c, 0, 0, 0, H, [rgba(p.g, .22), rgba(p.g, 0)]);
      c.beginPath(); c.moveTo(x - w / 4, 0); c.lineTo(x + w / 4, 0); c.lineTo(x + w + sk, H); c.lineTo(x - w + sk, H); c.closePath(); c.fill();
    }
    c.globalCompositeOperation = "source-over";
    fill(c, W, H, rad(c, W / 2, 0, 0, H * .7, [rgba("#ffffff", .5), rgba("#ffffff", 0)]));
  } };

  D.Marble = { busy: false, pal: ["Sand", "Slate", "Blush", "Emerald", "Midnight"], draw: function (c, W, H, p, r) {
    fill(c, W, H, p.dark ? p.d : "#f8f5ef");
    for (var i = 0; i < 14; i++) {
      c.strokeStyle = rgba(p.dark ? p.g : p.d, .06 + r() * .12); c.lineWidth = .8 + r() * 3;
      c.beginPath(); var x = r() * W, y = -20; c.moveTo(x, y);
      while (y < H + 20) { x += (r() - .45) * 70; y += 30 + r() * 30; c.lineTo(x, y); }
      c.stroke();
    }
  } };

  D.Lines = { busy: false, pal: ["Midnight", "Sage", "Ember", "Sky", "Gold"], draw: function (c, W, H, p) {
    fill(c, W, H, p.dark ? p.d : p.l);
    c.strokeStyle = rgba(p.dark ? p.l : p.m, .35); c.lineWidth = 1.5;
    for (var i = 0; i < 60; i++) {
      c.beginPath();
      for (var x = 0; x <= W; x += 12) { var y = H * .1 + i * (H * .8 / 60) + Math.sin(x * .006 + i * .15) * 40 * Math.sin(i * .1); x ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.stroke();
    }
    fill(c, W, H, rad(c, W / 2, H / 2, 0, H * .45, [rgba(p.dark ? p.d : p.l, .95), rgba(p.dark ? p.d : p.l, 0)]));
  } };

  // ---------- the list ----------
  var CLASSIC = [
    { name: "Parchment", classic: ["#f6efe0", "#e9dcc0"], ink: "#3a2c1a", accent: "#8a5a1c" },
    { name: "Walnut", classic: ["#4a3a26", "#2c2217"], ink: "#f6eedd", accent: "#e0c08f" },
    { name: "Dawn", classic: ["#f3d9b8", "#c98b62"], ink: "#2f2016", accent: "#5a3313" },
    { name: "Night", classic: ["#1d2533", "#0f141d"], ink: "#eef1f6", accent: "#d9b779" }
  ];
  var LIST = CLASSIC.slice(), seed = 1;
  Object.keys(D).forEach(function (fam) {
    D[fam].pal.forEach(function (pn) {
      var pal = P[pn];
      LIST.push({ name: fam.replace(/([a-z])([A-Z])/g, "$1 $2") + " · " + pn, family: fam, palette: pn,
        seed: seed++ * 7919, ink: ink(pal, D[fam].tone), accent: accent(pal, D[fam].tone),
        scrim: D[fam].busy ? rgba(ink(pal, D[fam].tone) === "#fbf7ee" ? pal.d : pal.l, .58) : null });
    });
  });

  function paint(ctx, W, H, style) {
    ctx.save();
    if (style.classic) {
      fill(ctx, W, H, lin(ctx, 0, 0, W, H, style.classic));
    } else {
      D[style.family].draw(ctx, W, H, P[style.palette], rng(style.seed));
    }
    ctx.restore();
  }

  // A rounded panel behind the words on busy designs, so the verse is always easy to read.
  function scrim(ctx, x, y, w, h, style) {
    if (!style.scrim) return;
    var r = 36;
    ctx.save(); ctx.fillStyle = style.scrim;
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.fill(); ctx.restore();
  }

  function families() {
    var out = [];
    LIST.forEach(function (s) { var f = s.family || "Classic"; if (out.indexOf(f) < 0) out.push(f); });
    return out;
  }

  // ---------- picker: arrows, swipe, Surprise me, families and their colour swatches ----------
  function picker(preview, start, onChange) {
    var idx = start, fams = families();
    function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    var wrap = h("div", "bgp");
    var nav = h("div", "bgp-nav");
    var prev = h("button", "bgp-arrow", "\u2039"); prev.type = "button"; prev.setAttribute("aria-label", "Previous background");
    var next = h("button", "bgp-arrow", "\u203a"); next.type = "button"; next.setAttribute("aria-label", "Next background");
    var name = h("div", "bgp-name"); name.setAttribute("aria-live", "polite");
    var shuffle = h("button", "bgp-shuffle", "\u2728 Surprise me"); shuffle.type = "button";
    nav.appendChild(prev); nav.appendChild(name); nav.appendChild(next);
    var famRow = h("div", "bgp-fams"); famRow.setAttribute("role", "group"); famRow.setAttribute("aria-label", "Design");
    var sw = h("div", "bgp-swatches"); sw.setAttribute("role", "group"); sw.setAttribute("aria-label", "Colours");
    var chips = fams.map(function (f) {
      var b = h("button", "bgp-fam", f.replace(/([a-z])([A-Z])/g, "$1 $2")); b.type = "button";
      b.addEventListener("click", function () { for (var i = 0; i < LIST.length; i++) if ((LIST[i].family || "Classic") === f) { set(i); break; } });
      famRow.appendChild(b); return b;
    });
    wrap.appendChild(nav); wrap.appendChild(shuffle); wrap.appendChild(famRow); wrap.appendChild(sw);
    var shownFam = null;
    function swatches(fam) {
      sw.textContent = "";
      LIST.forEach(function (st, i) {
        if ((st.family || "Classic") !== fam) return;
        var b = h("button", "bgp-sw"); b.type = "button"; b.setAttribute("aria-label", st.name); b.title = st.palette || st.name;
        var c = document.createElement("canvas"); c.width = 108; c.height = 108;
        var ctx = c.getContext("2d"); ctx.scale(.1, .1); paint(ctx, 1080, 1080, st);
        b.appendChild(c); b.dataset.i = i;
        b.addEventListener("click", function () { set(i); });
        sw.appendChild(b);
      });
    }
    function set(i) {
      idx = (i + LIST.length) % LIST.length;
      var st = LIST[idx], fam = st.family || "Classic";
      name.innerHTML = "";
      var strong = h("strong", "", fam.replace(/([a-z])([A-Z])/g, "$1 $2"));
      name.appendChild(strong);
      if (st.palette) name.appendChild(document.createTextNode(" \u00b7 " + st.palette));
      else if (st.classic) name.appendChild(document.createTextNode(" \u00b7 " + st.name));
      name.appendChild(h("span", "bgp-count", (idx + 1) + " of " + LIST.length));
      chips.forEach(function (b, k) {
        var on = fams[k] === fam; b.setAttribute("aria-pressed", on ? "true" : "false");
        if (on && b.scrollIntoView && shownFam !== fam) b.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
      });
      if (shownFam !== fam) { swatches(fam); shownFam = fam; }
      Array.prototype.forEach.call(sw.children, function (b) { b.setAttribute("aria-pressed", +b.dataset.i === idx ? "true" : "false"); });
      onChange(st, idx);
    }
    prev.addEventListener("click", function () { set(idx - 1); });
    next.addEventListener("click", function () { set(idx + 1); });
    shuffle.addEventListener("click", function () { var n; do { n = Math.floor(Math.random() * LIST.length); } while (n === idx); set(n); });
    // Swipe the preview left or right to flip through designs.
    var x0 = null;
    preview.addEventListener("pointerdown", function (e) { x0 = e.clientX; });
    preview.addEventListener("pointerup", function (e) {
      if (x0 === null) return; var dx = e.clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) set(idx + (dx < 0 ? 1 : -1));
    });
    preview.style.touchAction = "pan-y";
    wrap.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { set(idx - 1); e.preventDefault(); }
      if (e.key === "ArrowRight") { set(idx + 1); e.preventDefault(); }
    });
    set(idx);
    return { el: wrap, set: set, index: function () { return idx; } };
  }

  function randomIndex() { return Math.floor(Math.random() * LIST.length); }

  root.NBRBackgrounds = { list: LIST, paint: paint, scrim: scrim, families: families, picker: picker, randomIndex: randomIndex };
})(typeof window !== "undefined" ? window : globalThis);
