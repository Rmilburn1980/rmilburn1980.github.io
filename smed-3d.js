/* 3D scenes for smed-simulator.html. Needs the THREE global from vendor/.
   Everything drawn is worked out from the simulation time and the two schedules,
   so the slider can jump to any moment and the picture is always right for it. */
(function () {
'use strict';

var OLD = 0xFCD34D, NEW = 0x22D3EE, RUN = 0x4ADE80, STOP = 0xF87171;
var DIE_H = 0.46, BED = 0.9;            // die height, and the height of the press bed, cart top and rack shelf
var PRESS = { x: 1.5, z: -0.5 }, RACK = { x: -2.2, z: -2.7 }, DOCK_X = -0.05, SLOT = 0.45;
var FOV = 35;

function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function ease(v) { v = clamp(v); return v * v * (3 - 2 * v); }
function span(p, a, b) { return ease((p - a) / (b - a)); }
function mix(a, b, p) { return a + (b - a) * p; }
function mix3(a, b, p) { return [mix(a[0], b[0], p), mix(a[1], b[1], p), mix(a[2], b[2], p)]; }

/* where the operator stands at each station, what they face, and the aisle point they pass through */
function spots(after) {
  return {
    docs: { at: [-6, -1.5], look: [-6, -2.7] },
    tools: { at: [-4.2, -1.5], look: [-4.2, -2.7] },
    slot: after ? { at: [-1.0, -0.5], look: [1.5, -0.5], via: [-1.0, 1.4] } : { at: [-2.2, -1.5], look: [-2.2, -2.7] },
    material: { at: [-4.2, 0.6], look: [-4.2, 1.9] },
    press: { at: [1.5, 1.2], look: [1.5, -0.5], via: [0.4, 1.4] },
    qc: { at: [5, 0.75], look: [5, 1.9] }
  };
}
function route(a, b) {
  var pts = [a.at];
  if (a !== b) { if (a.via) pts.push(a.via); if (b.via) pts.push(b.via); }
  pts.push(b.at);
  return pts;
}
function along(pts, p) {
  var len = [], total = 0, i, d;
  for (i = 1; i < pts.length; i++) { d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); len.push(d); total += d; }
  d = p * total;
  for (i = 0; i < len.length - 1 && d > len[i]; i++) d -= len[i];
  var f = len[i] ? clamp(d / len[i]) : 1, a = pts[i], b = pts[i + 1];
  return { x: mix(a[0], b[0], f), z: mix(a[1], b[1], f), dist: p * total, dir: Math.atan2(b[0] - a[0], b[1] - a[1]) };
}

function create(opts) {
  var T3 = window.THREE, reduce = !!opts.reduceMotion;
  var orbit = { az: 0.22, el: 0.5, zoom: 1 }, lanes = [], dead = false;

  function mat(color, o) {
    o = o || {};
    return new T3.MeshStandardMaterial({ color: color, roughness: o.r === undefined ? 0.65 : o.r, metalness: o.m || 0, emissive: o.e || 0, emissiveIntensity: o.ei === undefined ? 1 : o.ei });
  }
  function mesh(g, m, x, y, z, parent) {
    var o = new T3.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o;
  }
  function box(w, h, d, m, x, y, z, parent) { return mesh(new T3.BoxGeometry(w, h, d), m, x, y, z, parent); }
  function cyl(r, h, m, x, y, z, parent) { return mesh(new T3.CylinderGeometry(r, r, h, 20), m, x, y, z, parent); }

  function lane(host, after) {
    var renderer = new T3.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = T3.SRGBColorSpace;
    renderer.toneMapping = T3.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T3.PCFShadowMap;
    var cv = renderer.domElement;
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', (after ? 'After' : 'Before') + ': 3D view of the press, the stations and the operator');
    host.textContent = ''; host.appendChild(cv);
    var tags = document.createElement('div'); tags.className = 'tags3'; tags.setAttribute('aria-hidden', 'true'); host.appendChild(tags);

    var scene = new T3.Scene(), cam = new T3.PerspectiveCamera(FOV, 1, 0.5, 80);
    scene.background = new T3.Color(0x12213a); scene.fog = new T3.Fog(0x12213a, 17, 34);
    scene.add(new T3.HemisphereLight(0xdce9ff, 0x24344f, 1.7));
    var sun = new T3.DirectionalLight(0xfff3df, 2.6); sun.position.set(-5, 10, 7); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
    var sc = sun.shadow.camera; sc.left = -9; sc.right = 9; sc.top = 7; sc.bottom = -7; sc.near = 1; sc.far = 28;
    scene.add(sun);

    var M = { steel: mat(0x9fb0c8, { m: 0.35, r: 0.45 }), frame: mat(0x4f6b93, { r: 0.5, m: 0.15 }), crown: mat(0x7f97b8, { r: 0.5, m: 0.15 }), dark: mat(0x26385a), panel: mat(0x1c3050),
      paper: mat(0xe8eef7), wood: mat(0xb98a5a), ora: mat(0xFB923C), ora2: mat(0xFDBA74), oldD: mat(OLD, { r: 0.5 }), newD: mat(NEW, { r: 0.5 }), other: mat(0x64789a), clampM: mat(0x2dd4bf, { r: 0.4 }), red: mat(0xe2574c) };

    /* floor */
    var floor = mesh(new T3.PlaneGeometry(240, 240), mat(0x1d3152, { r: 0.95 }), 0, 0, 0, scene); floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
    var paint = new T3.MeshBasicMaterial({ color: 0x3d5a85 });
    [2.75, -3.6].forEach(function (z) { box(14.4, 0.01, 0.06, paint, -0.3, 0.006, z, scene).castShadow = false; });
    /* the outline round the press is green when it runs and red when it stops */
    var zone = new T3.MeshBasicMaterial({ color: RUN });
    [[2.6, 0.07, 0, 0.98], [2.6, 0.07, 0, -1.02], [0.07, 2, -1.3, -0.02], [0.07, 2, 1.3, -0.02]].forEach(function (b) {
      box(b[0], 0.012, b[1], zone, PRESS.x + b[2], 0.008, PRESS.z + b[3] * 1.0, scene).castShadow = false;
    });

    /* docs board */
    box(1.1, 1.0, 0.08, M.panel, -6, 1.45, -2.7, scene); box(1.18, 0.07, 0.1, M.steel, -6, 1.96, -2.7, scene);
    box(0.07, 1.9, 0.07, M.steel, -6.52, 0.95, -2.7, scene); box(0.07, 1.9, 0.07, M.steel, -5.48, 0.95, -2.7, scene);
    [[-0.3, 0.2, 0], [0.02, 0.22, 0.1], [0.32, 0.17, -0.12], [-0.27, -0.22, 0.15], [0.2, -0.22, 0]].forEach(function (p) {
      box(0.24, 0.32, 0.02, M.paper, -6 + p[0], 1.45 + p[1], -2.65, scene).rotation.z = after ? 0 : p[2] * 1.6;
    });

    /* tools: a cluttered bench before, a shadow board after */
    if (after) {
      box(1.3, 1.2, 0.08, M.paper, -4.2, 1.45, -2.7, scene);
      box(0.07, 1.9, 0.07, M.steel, -4.75, 0.95, -2.76, scene); box(0.07, 1.9, 0.07, M.steel, -3.65, 0.95, -2.76, scene);
      for (var i = 0; i < 4; i++) { box(0.07, 0.62 - i * 0.07, 0.05, i % 2 ? M.red : M.dark, -4.65 + i * 0.3, 1.45, -2.63, scene); box(0.17, 0.14, 0.05, M.dark, -4.65 + i * 0.3, 1.82 - i * 0.035, -2.63, scene); }
    } else {
      box(1.4, 0.07, 0.7, M.wood, -4.2, 0.9, -2.7, scene);
      [[-0.62, -0.28], [0.62, -0.28], [-0.62, 0.28], [0.62, 0.28]].forEach(function (p) { box(0.07, 0.9, 0.07, M.steel, -4.2 + p[0], 0.45, -2.7 + p[1], scene); });
      [[-0.4, 0.05, 0.6], [-0.1, -0.12, -0.9], [0.15, 0.14, 0.2], [0.45, -0.05, 1.3]].forEach(function (p, i) { box(0.42, 0.05, 0.07, i % 2 ? M.red : M.steel, -4.2 + p[0], 0.96, -2.7 + p[1], scene).rotation.y = p[2]; });
      box(0.36, 0.26, 0.26, M.red, -3.75, 1.06, -2.85, scene);
    }

    /* die rack */
    [[-1.15, -0.4], [1.15, -0.4], [-1.15, 0.4], [1.15, 0.4]].forEach(function (p) { box(0.08, 2.1, 0.08, M.frame, RACK.x + p[0], 1.05, RACK.z + p[1], scene); });
    [0.2, BED - 0.04, 1.62].forEach(function (y) { box(2.3, 0.07, 0.88, M.steel, RACK.x, y, RACK.z, scene); });
    function die(m) {
      var g = new T3.Group();
      box(0.74, 0.16, 0.62, m, 0, 0.08, 0, g); box(0.74, 0.16, 0.62, m, 0, DIE_H - 0.08, 0, g); box(0.4, 0.16, 0.34, M.steel, 0, DIE_H / 2, 0, g);
      [[-0.3, -0.24], [0.3, -0.24], [-0.3, 0.24], [0.3, 0.24]].forEach(function (p) { cyl(0.04, 0.16, M.steel, p[0], DIE_H / 2, p[1], g); });
      scene.add(g); return g;
    }
    [[-0.6, 0.235], [0.45, 0.235], [0, 1.655]].forEach(function (p) { die(M.other).position.set(RACK.x + p[0], p[1], RACK.z); });
    var oldDie = die(M.oldD), newDie = die(M.newD);

    /* die cart (after only): two roller positions, one for each die */
    var cart = null;
    if (after) {
      cart = new T3.Group(); scene.add(cart);
      box(0.95, 0.08, 1.86, M.clampM, 0, BED - 0.12, 0, cart); box(0.95, 0.06, 1.86, M.dark, 0, 0.26, 0, cart);
      [[-0.42, -0.86], [0.42, -0.86], [-0.42, 0.86], [0.42, 0.86]].forEach(function (p) { box(0.06, 0.6, 0.06, M.steel, p[0], 0.5, p[1], cart); var w = cyl(0.1, 0.07, M.dark, p[0], 0.1, p[1], cart); w.rotation.x = Math.PI / 2; });
      [-SLOT, SLOT].forEach(function (z) { for (var i = 0; i < 6; i++) { var r = cyl(0.035, 0.72, M.steel, -0.4 + i * 0.16, BED - 0.045, z, cart); r.rotation.x = Math.PI / 2; } });
      var bar = cyl(0.03, 1.5, M.steel, -0.62, 1.05, 0, cart); bar.rotation.x = Math.PI / 2;
      [-0.7, 0.7].forEach(function (z) { box(0.2, 0.05, 0.05, M.steel, -0.53, 1.05, z, cart); box(0.05, 0.28, 0.05, M.steel, -0.45, 0.93, z, cart); });
    }

    /* material on a pallet */
    box(1.5, 0.12, 1.0, M.wood, -4.2, 0.08, 1.9, scene);
    [[-0.45, 0.32, 0.2], [0.05, 0.32, 0.2], [0.5, 0.32, 0.2], [-0.4, 0.32, -0.25], [0.1, 0.32, -0.25], [-0.2, 0.72, 0.05], [0.25, 0.72, 0]].forEach(function (p, i) { box(0.42, 0.38, 0.4, i % 3 ? M.ora : M.ora2, -4.2 + p[0], p[1], 1.9 + p[2], scene); });

    /* press */
    var P = new T3.Group(); P.position.set(PRESS.x, 0, PRESS.z); scene.add(P);
    box(2.0, BED - 0.06, 1.4, M.frame, 0, (BED - 0.06) / 2, 0, P); box(1.5, 0.06, 1.2, M.steel, 0, BED - 0.03, 0, P);
    [[-0.88, -0.58], [0.88, -0.58], [-0.88, 0.58], [0.88, 0.58]].forEach(function (p) { box(0.2, 1.7, 0.2, M.frame, p[0], BED + 0.82, p[1], P); });
    box(2.1, 0.7, 1.5, M.crown, 0, 2.95, 0, P); box(2.12, 0.1, 1.52, M.clampM, 0, 2.72, 0, P);
    var ram = new T3.Group(); P.add(ram); box(1.1, 0.24, 0.9, M.steel, 0, 0.12, 0, ram); cyl(0.16, 1.1, M.steel, 0, 0.78, 0, ram);
    var beacon = mat(RUN, { e: RUN, ei: 0.75 }); cyl(0.04, 0.3, M.steel, 0.8, 3.45, 0.4, P); var lamp = cyl(0.13, 0.28, beacon, 0.8, 3.72, 0.4, P); lamp.castShadow = false;
    var glow = new T3.PointLight(RUN, 5, 5, 1.6); glow.position.set(0.2, 4.1, 1.0); P.add(glow);
    /* control screen on an arm */
    box(0.05, 0.05, 0.5, M.steel, 1.05, 1.75, 0.85, P); box(0.5, 0.36, 0.06, M.dark, 1.15, 1.75, 1.1, P);
    var screen = mat(0x0b1626, { e: RUN, ei: 0.7 }); box(0.42, 0.28, 0.02, screen, 1.15, 1.75, 1.14, P);
    /* four bolts before, four quick clamps after */
    var fix = [[-0.52, -0.2], [0.52, -0.2], [-0.52, 0.2], [0.52, 0.2]].map(function (p) {
      var g = new T3.Group(); g.position.set(p[0], BED, p[1]); P.add(g);
      if (after) { box(0.09, 0.24, 0.1, M.clampM, 0, 0.12, 0, g); var arm = new T3.Group(); arm.position.y = 0.22; g.add(arm); box(0.3, 0.06, 0.09, M.clampM, p[0] < 0 ? 0.12 : -0.12, 0, 0, arm); g.userData = { arm: arm, s: p[0] < 0 ? 1 : -1 }; }
      else { box(0.3, 0.05, 0.12, M.steel, p[0] < 0 ? 0.08 : -0.08, 0.2, 0, g); cyl(0.035, 0.42, M.dark, 0, 0.2, 0, g); mesh(new T3.CylinderGeometry(0.075, 0.075, 0.08, 6), M.red, 0, 0.28, 0, g); }
      return g;
    });

    /* conveyor, parts, QC bench */
    box(3.3, 0.1, 0.6, M.dark, 4.3, 0.75, PRESS.z, scene); [-0.31, 0.31].forEach(function (z) { box(3.3, 0.14, 0.05, M.steel, 4.3, 0.77, PRESS.z + z, scene); });
    [2.9, 4.3, 5.7].forEach(function (x) { box(0.07, 0.7, 0.5, M.steel, x, 0.35, PRESS.z, scene); });
    var GAP = 0.55, parts = [];
    for (var k = 0; k < 6; k++) parts.push(box(0.28, 0.18, 0.3, M.oldD, 0, 0.9, PRESS.z, scene));
    box(1.6, 0.08, 0.7, M.paper, 5, 0.9, 1.9, scene);
    [[-0.72, -0.28], [0.72, -0.28], [-0.72, 0.28], [0.72, 0.28]].forEach(function (p) { box(0.07, 0.88, 0.07, M.steel, 5 + p[0], 0.44, 1.9 + p[1], scene); });
    box(0.34, 0.3, 0.05, M.dark, 5.5, 1.12, 1.98, scene); box(0.5, 0.03, 0.4, M.steel, 4.85, 0.955, 1.85, scene);
    var sample = box(0.28, 0.18, 0.3, M.newD, 4.85, 1.06, 1.85, scene);

    /* operator */
    var skin = mat(0xd9a982), vest = mat(0xF0ABFC, { e: 0xF0ABFC, ei: 0.12 }), trouser = mat(0x2f4468), hat = mat(0xffffff, { r: 0.4 });
    var op = new T3.Group(); scene.add(op);
    var torso = mesh(new T3.CapsuleGeometry(0.21, 0.36, 6, 14), vest, 0, 1.13, 0, op); torso.scale.z = 0.72;
    mesh(new T3.SphereGeometry(0.145, 18, 14), skin, 0, 1.6, 0, op);
    mesh(new T3.SphereGeometry(0.165, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), hat, 0, 1.62, 0, op); box(0.24, 0.025, 0.12, hat, 0, 1.63, 0.16, op);
    function limb(x, y, len, r, m, tip) { var g = new T3.Group(); g.position.set(x, y, 0); op.add(g); mesh(new T3.CapsuleGeometry(r, len, 4, 10), m, 0, -len / 2, 0, g); if (tip) mesh(tip[0], tip[1], 0, -len - r * 0.6, tip[2], g); return g; }
    var boot = new T3.BoxGeometry(0.13, 0.1, 0.25), hand = new T3.SphereGeometry(0.065, 12, 10);
    var legL = limb(-0.11, 0.84, 0.66, 0.085, trouser, [boot, M.dark, 0.05]), legR = limb(0.11, 0.84, 0.66, 0.085, trouser, [boot, M.dark, 0.05]);
    var armL = limb(-0.28, 1.36, 0.46, 0.062, vest, [hand, skin, 0]), armR = limb(0.28, 1.36, 0.46, 0.062, vest, [hand, skin, 0]);
    /* what they carry back from each fetching job */
    var held = {}; function hold(i, g) { g.position.set(0, 1.12, 0.46); g.visible = false; op.add(g); held[i] = g; }
    var h0 = new T3.Group(); box(0.32, 0.03, 0.4, M.paper, 0, 0, 0, h0).rotation.x = 0.5; hold(0, h0);
    var h1 = new T3.Group(); if (after) { box(0.5, 0.2, 0.26, M.clampM, 0, 0, 0, h1); } else { box(0.5, 0.05, 0.07, M.steel, 0, 0, 0, h1); box(0.12, 0.05, 0.16, M.steel, 0.27, 0, 0, h1); } hold(1, h1);
    var h7 = new T3.Group(); box(0.42, 0.38, 0.4, M.ora, 0, 0, 0, h7); hold(7, h7);

    /* labels: page text laid over the picture, so it stays sharp */
    var labels = [['Docs', -6, 2.35, -2.7], ['Tools', -4.2, 2.35, -2.7], ['Die rack', RACK.x, 2.5, RACK.z], ['Material', -4.2, 1.4, 1.9], ['Press', PRESS.x, 3.75, PRESS.z], ['QC', 5, 0.3, 2.3]];
    if (after) labels.push(['Die cart', 0, 1.75, 0]);
    labels = labels.map(function (l) { var e = document.createElement('span'); e.textContent = l[0]; tags.appendChild(e); return { el: e, v: new T3.Vector3(l[1], l[2], l[3]), cart: l[0] === 'Die cart' }; });

    var SP = spots(after), L = { host: host, renderer: renderer, w: 0, h: 0, x: 0 }, v = new T3.Vector3();

    function progress(x, T) { return x.dur > 0 ? clamp((T - x.start) / x.dur) : (T >= x.start ? 1 : 0); }

    L.pose = function (T, S, takt) {
      var it = S.items, p = it.map(function (x) { return progress(x, T); });
      if (reduce) p = p.map(function (v, i) { return T >= it[i].start && v > 0 ? 1 : 0; });
      var running = T < 0 || T >= S.restart, i;

      /* operator: who is doing what, and where they came from */
      var seq = it.filter(function (x) { return x.dur > 0; }).sort(function (a, b) { return a.start - b.start; });
      var cur = null, prev = null, n;
      for (n = 0; n < seq.length; n++) if (T >= seq[n].start) { cur = seq[n]; prev = seq[n - 1] || null; }
      var active = !!cur && T < cur.end, q = cur ? p[cur.i] : 0;
      var staged = after && it[4].dur > 0 && it[4].start < it[3].start;   // the cart is brought over before the old die comes out
      var from = prev ? SP[prev.st] : SP.press, to = cur ? SP[cur.st] : SP.press;
      var win = [0, 0.35];
      if (cur && !after && (cur.i === 3 || cur.i === 5)) win = [0.18, 0.72];
      if (cur && after && cur.i === 5) win = [0.55, 0.8];
      var w = span(q, win[0], win[1]), pushing = false, at;
      if (cur && cur.i === 4 && staged) {
        /* pre-stage: load the cart at the rack, then push it to the press */
        var park = { at: [RACK.x - 1.0, -1.1], look: [RACK.x, -1.1] };
        if (q < 0.55) { at = along(route(from, park), span(q, 0, 0.25)); to = park; w = span(q, 0, 0.25); }
        else { w = span(q, 0.55, 1); at = { x: mix(park.at[0], DOCK_X - 0.95, w), z: mix(-1.1, PRESS.z - SLOT, w), dist: w * 2.2, dir: Math.PI / 2 }; to = { look: [at.x + 2, at.z] }; pushing = true; }
      } else {
        if (prev && prev.i === 4 && staged) from = { at: [DOCK_X - 0.95, PRESS.z - SLOT], via: SP.slot.via };
        at = along(route(from, to), w);
      }
      var walking = active && w > 0 && w < 1;
      var face = walking ? at.dir : Math.atan2(to.look[0] - at.x, to.look[1] - at.z);
      op.position.set(at.x, 0, at.z); op.rotation.y = face; L.x = at.x;
      var swing = walking ? Math.sin(at.dist * 4.4) * 0.6 : 0;
      legL.rotation.x = swing; legR.rotation.x = -swing; armL.rotation.x = -swing * 0.8; armR.rotation.x = swing * 0.8;
      op.position.y = walking ? Math.abs(Math.cos(at.dist * 4.4)) * 0.03 : 0;

      /* carried items: picked up half way through the fetching job, put down after the next walk */
      var item = null;
      if (active && held[cur.i] && q > 0.5) item = cur.i;
      else if (active && prev && held[prev.i] && q < win[1]) item = prev.i;
      for (i in held) held[i].visible = +i === item;

      /* dies */
      var press = [PRESS.x, BED, PRESS.z], hands = [at.x + Math.sin(face) * 0.62, 0.98, at.z + Math.cos(face) * 0.62];
      var shelfNew = [RACK.x - 0.55, BED, RACK.z], shelfOld = [RACK.x + 0.55, BED, RACK.z], a, b, c, carrying = false;
      if (after) {
        var roll = staged ? span(p[4], 0.55, 1) : 1, shift = span(p[5], 0, 0.18) * (p[3] >= 1 ? 1 : 0);
        var cx = mix(RACK.x, DOCK_X, roll), cz = mix(mix(-1.1, PRESS.z - SLOT, roll), PRESS.z + SLOT, shift);
        cart.position.set(cx, 0, cz);
        a = mix3(press, [cx, BED, cz + SLOT], span(p[3], 0.35, 0.95));
        b = staged ? mix3(shelfNew, [cx, BED, cz - SLOT], span(p[4], 0.25, 0.5)) : mix3(shelfNew, [cx, BED, cz - SLOT], p[4]);
        c = Math.min(span(p[5], 0.2, 0.52), p[3]); b = mix3(b, press, c);
        labels.forEach(function (l) { if (l.cart) l.v.set(cx, 1.75, cz); });
      } else {
        a = p[3]; carrying = active && cur.i === 3 && a > 0.12 && a < 0.8;
        a = a < 0.18 ? mix3(press, hands, span(a, 0, 0.18)) : a < 0.72 ? hands : mix3(hands, shelfOld, span(a, 0.72, 0.92));
        if (p[3] <= 0) a = press; if (p[3] >= 1) a = shelfOld;
        b = p[5]; if (active && cur.i === 5 && b > 0.05 && b < 0.85) carrying = true;
        b = b < 0.18 ? mix3(shelfNew, hands, span(b, 0, 0.18)) : b < 0.72 ? hands : mix3(hands, press, span(b, 0.72, 0.92));
        if (p[5] <= 0) b = shelfNew; if (p[5] >= 1) b = press;
      }
      oldDie.position.set(a[0], a[1], a[2]); newDie.position.set(b[0], b[1], b[2]);
      oldDie.rotation.y = !after && active && cur.i === 3 && q > 0.1 && q < 0.8 ? face : 0;
      newDie.rotation.y = !after && active && cur.i === 5 && q > 0.1 && q < 0.8 ? face : 0;

      /* arms: reach forward when carrying, pushing or working */
      var busy = active && !walking && q > 0.02;
      if (item !== null || carrying || pushing) { armL.rotation.x = armR.rotation.x = -1.05; }
      else if (busy) { var j = reduce ? 0 : Math.sin(T * 0.16) * 0.22; armL.rotation.x = -1.05 + j; armR.rotation.x = -1.05 - j; }

      /* bolts or clamps: one after another off, then back on */
      fix.forEach(function (g, n) {
        var off = span(p[2], n / 4, (n + 1) / 4), on = span(p[6], n / 4, (n + 1) / 4), open = off * (1 - on);
        if (after) g.userData.arm.rotation.z = g.userData.s * open * 1.5;
        else { g.visible = open < 0.98; g.position.y = BED + open * 0.3; g.rotation.y = open * 9; }
      });

      /* press stroke: one part each takt when running, a few trial strokes during the adjustment */
      var clock = running ? (T < 0 ? T : T - S.restart) / takt : 0, frac = clock - Math.floor(clock), down = 0;
      if (running) down = 1 - Math.min(1, Math.abs(frac - 0.5) / 0.22);
      else if (p[8] > 0.35 && p[8] < 1) down = Math.pow(Math.sin((p[8] - 0.35) / 0.65 * Math.PI * (after ? 1 : 4)), 2);
      ram.position.y = mix(1.86, BED + DIE_H, ease(down));
      zone.color.setHex(running ? RUN : STOP); beacon.color.setHex(running ? RUN : STOP); beacon.emissive.setHex(running ? RUN : STOP); glow.color.setHex(running ? RUN : STOP);
      screen.emissive.setHex(running ? RUN : p[8] > 0 && p[8] < 1 ? OLD : STOP);

      var since = T >= S.restart ? Math.floor(clock) : -1;
      parts.forEach(function (m, n) {
        m.position.x = 2.75 + (n + frac) * GAP; m.material = since - n >= 0 ? M.newD : M.oldD;
      });
      sample.visible = p[9] > 0.4;
    };

    L.draw = function () {
      if (!L.w) return;
      var t = Math.tan(FOV * Math.PI / 360), aspect = L.w / L.h, fit = 6.9 / (t * aspect), near = L.w < 430;   // small screens move in and follow the operator
      var dist = (near ? 13.5 : Math.max(fit, 12.5)) / orbit.zoom, tx = near || orbit.zoom > 1.3 ? Math.max(-4.6, Math.min(3.6, L.x)) : 0.2;
      cam.aspect = aspect;
      cam.position.set(tx + Math.sin(orbit.az) * Math.cos(orbit.el) * dist, 0.9 + Math.sin(orbit.el) * dist, -0.4 + Math.cos(orbit.az) * Math.cos(orbit.el) * dist);
      cam.lookAt(tx, 0.9, -0.4); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      renderer.render(scene, cam);
      labels.forEach(function (l) {
        v.copy(l.v).project(cam);
        l.el.style.transform = 'translate(' + ((v.x + 1) / 2 * L.w).toFixed(1) + 'px,' + ((1 - v.y) / 2 * L.h).toFixed(1) + 'px) translate(-50%,-100%)';
      });
    };
    L.size = function () {
      var w = host.clientWidth, h = host.clientHeight; if (!w || !h || (w === L.w && h === L.h)) return false;
      L.w = w; L.h = h; renderer.setSize(w, h); return true;
    };
    cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); if (!dead) { api.dispose(); if (opts.onLost) opts.onLost(); } });
    return L;
  }

  var queued = false;
  function redraw() { if (queued || dead) return; queued = true; requestAnimationFrame(function () { queued = false; if (!dead) lanes.forEach(function (l) { l.draw(); }); }); }
  function turn(az, el) { orbit.az += az; orbit.el = Math.max(0.12, Math.min(1.45, orbit.el + el)); redraw(); }
  function zoom(f) { orbit.zoom = Math.max(0.6, Math.min(3, orbit.zoom * f)); redraw(); }

  /* drag to turn, pinch or Ctrl + wheel to zoom. A plain wheel or an up-and-down swipe still scrolls the page. */
  function gestures(host) {
    var pts = {}, gap = 0;
    host.addEventListener('pointerdown', function (e) { pts[e.pointerId] = [e.clientX, e.clientY]; gap = 0; try { host.setPointerCapture(e.pointerId); } catch (x) {} });
    host.addEventListener('pointermove', function (e) {
      var o = pts[e.pointerId]; if (!o) return;
      var dx = e.clientX - o[0], dy = e.clientY - o[1], ids = Object.keys(pts);
      pts[e.pointerId] = [e.clientX, e.clientY];
      if (ids.length > 1) { var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap && d) zoom(d / gap); gap = d; return; }
      turn(-dx * 0.008, e.pointerType === 'touch' ? 0 : dy * 0.006);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { host.addEventListener(n, function (e) { delete pts[e.pointerId]; gap = 0; }); });
    host.addEventListener('wheel', function (e) { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.004)); }, { passive: false });
  }

  var ro = null;
  var api = {
    update: function (T, SB, SA, takt) { if (dead) return; lanes[0].pose(T, SB, takt); lanes[1].pose(T, SA, takt); redraw(); },
    turn: turn, zoom: zoom,
    resetView: function () { orbit.az = 0.22; orbit.el = 0.5; orbit.zoom = 1; redraw(); },
    dispose: function () { dead = true; if (ro) ro.disconnect(); lanes.forEach(function (l) { l.renderer.dispose(); l.host.textContent = ''; }); }
  };
  try { lanes.push(lane(opts.before, false)); lanes.push(lane(opts.after, true)); }
  catch (e) { api.dispose(); throw e; }
  lanes.forEach(function (l) { l.size(); gestures(l.host); });
  ro = new ResizeObserver(function () { var c = false; lanes.forEach(function (l) { c = l.size() || c; }); if (c) redraw(); });
  lanes.forEach(function (l) { ro.observe(l.host); });
  return api;
}

window.Smed3D = { create: create };
})();
