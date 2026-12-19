const $ = (s) => document.querySelector(s),
  world = $("#world"),
  go = $("#go"),
  slider = $("input"),
  statusText = $("#status"),
  view = $("#view"),
  specs = $("dialog");
let t = 0,
  playing = !matchMedia("(prefers-reduced-motion: reduce)").matches,
  prev = 0,
  broken = false,
  wide = true,
  draw,
  resize,
  stage = -1,
  stopAt = 21,
  prevPlay = null;
const stages = [
  [
    "Home the arms",
    "Each arm touches its limit switch to set a known starting position.",
    "Homing",
    0,
  ],
  [
    "Align the board",
    "The overhead ESP32S-CAM locates the PCB so the controller can map the target pads.",
    "Aligning",
    3,
  ],
  [
    "Position both probes",
    "A stepper turns each arm. A servo adjusts its reach to center each pin over a pad.",
    "Positioning",
    6,
  ],
  [
    "Lift the PCB",
    "A servo turns the crank to lift the tray 3.08 cm until both pads touch the pins.",
    "Lifting",
    10.6,
  ],
  [
    "Check continuity",
    "The copper trace connects the pads. The OLED shows PASS.",
    "PASS",
    14.7,
  ],
];
const rows = stages.map(([title, copy, , start], i) => {
  let b = document.createElement("button");
  b.className = "row";
  b.innerHTML =
    '<span class="num">0' +
    (i + 1) +
    "</span><span><strong>" +
    title +
    "</strong><small>" +
    copy +
    "</small></span>";
  $("#steps").appendChild(b);
  b.onclick = () => seek(start, true, stages[i + 1]?.[3] || 21);
  if (i) {
    let tick = document.createElement("i");
    tick.className = "tick";
    tick.style.left = (start / 21) * 100 + "%";
    $(".track").append(tick);
  }
  return b;
});
function idx(t) {
  return t < 3 ? 0 : t < 6 ? 1 : t < 10.6 ? 2 : t < 14.7 ? 3 : 4;
}
function fit() {
  return [world.clientWidth, world.clientHeight];
}
{
  // Geometry, linkages and motion in millimeters.
  const T = THREE,
    pi = Math.PI,
    rad = pi / 180,
    V = (...a) => new T.Vector3(...a),
    scene = new T.Scene(),
    cam = new T.PerspectiveCamera(28, 1, 1, 2200);
  let renderer;
  try {
    renderer = new T.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
  } catch {
    renderer = softwareRenderer(T);
  }
  document.querySelector("#world").append(renderer.domElement);
  function group(p, x = 0, y = 0, z = 0) {
    let o = new T.Group();
    p.add(o);
    o.position.set(x, y, z);
    return o;
  }
  function mat(color, roughness = 0.36, metalness = 0.24) {
    return new T.MeshStandardMaterial({ color, roughness, metalness });
  }
  function flat(color) {
    return new T.MeshBasicMaterial({ color });
  }
  const steel = mat(0x99b7cd, 0.29, 0.54),
    silver = mat(0xd5e8ef, 0.25, 0.54),
    dusk = mat(0x304056),
    black = mat(0x101824, 0.4, 0.15),
    blue = mat(0x154997),
    teal = mat(0x0089b5),
    green = mat(0x007553),
    gold = mat(0xffb540, 0.26, 0.56),
    white = mat(0xdfeaf3),
    red = mat(0xec513f),
    orange = mat(0xff9722),
    bright = flat(0x38bdf8),
    lit = flat(0x22ff9a),
    pcbcolor = mat(0x04553d, 0.69, 0.03),
    edge = flat(0x9eeaff),
    acryl = new T.MeshPhongMaterial({
      color: 0x88d7f4,
      transparent: true,
      opacity: 0.169,
      shininess: 88,
      specular: 0xd3f6ff,
      side: T.DoubleSide,
      depthWrite: false,
    });
  const base = group(scene),
    geo = new Map();
  function cache(key, fn) {
    if (!geo.has(key)) geo.set(key, fn());
    return geo.get(key);
  }
  let partKey = "frame";
  const solids = [];
  function mesh(p, g, m, x, y, z) {
    let a = new T.Mesh(g, m);
    a.userData.part = partKey;
    if (partKey) solids.push(a);
    p.add(a);
    a.position.set(x, y, z);
    return a;
  }
  function rim(o) {
    let l = new T.LineSegments(
      cache("e" + o.geometry.uuid, () => new T.EdgesGeometry(o.geometry, 26)),
      new T.LineBasicMaterial({
        color: 0xa2edff,
        transparent: true,
        opacity: 0.7,
      }),
    );
    o.add(l);
    l.renderOrder = 3;
  }
  function box(p, m, x, y, z, w, h, d) {
    let o = mesh(
      p,
      cache("b" + [w, h, d], () => new T.BoxGeometry(w, h, d)),
      m,
      x,
      y,
      z,
    );
    if (m === acryl) rim(o);
    return o;
  }
  function cyl(p, m, x, y, z, r, h, axis = "y", n = 28) {
    let o = mesh(
      p,
      cache("c" + [r, h, n], () => new T.CylinderGeometry(r, r, h, n)),
      m,
      x,
      y,
      z,
    );
    if (axis == "x") o.rotation.z = pi / 2;
    if (axis == "z") o.rotation.x = pi / 2;
    if (m === acryl) rim(o);
    return o;
  }
  function tube(p, m, pts, r) {
    let curve = new T.CatmullRomCurve3(pts.map((a) => V(...a)));
    return mesh(p, new T.TubeGeometry(curve, 24, r, 7, false), m, 0, 0, 0);
  }
  function bolt(p, x, y, z, r = 2) {
    cyl(p, silver, x, y, z, r, 1.5);
    cyl(p, black, x, y + 0.81, z, r * 0.57, 0.25, "y", 6);
  }
  function bar(p, len, w, thick, m = acryl) {
    let a = w / 2,
      s = new T.Shape();
    s.absarc(0, 0, a, pi / 2, 1.5 * pi);
    s.absarc(len, 0, a, -pi / 2, pi / 2);
    s.closePath();
    for (let i of [0, len]) {
      let h = new T.Path();
      h.absarc(i, 0, 2.1, 0, 2 * pi, true);
      s.holes.push(h);
    }
    let g = cache(
      "bar" + [len, w, thick],
      () =>
        new T.ExtrudeGeometry(s, {
          depth: thick,
          bevelThickness: 0.35,
          bevelSize: 0.35,
          bevelSegments: 2,
          curveSegments: 14,
        }),
    );
    let o = mesh(p, g, m, 0, 0, -thick / 2);
    if (m === acryl) rim(o);
    return o;
  }
  function hub(p, x, y, z, len = 29) {
    cyl(p, steel, x, y, z, 2.2, len, "z");
    for (let s of [-1, 1]) {
      cyl(p, dusk, x, y, z + (s * len) / 2, 5, 1.5, "z");
      cyl(p, silver, x, y, z + s * (len / 2 + 1), 3.9, 2, "z", 6);
      cyl(p, black, x, y, z + s * (len / 2 + 2.1), 1.6, 0.3, "z", 6);
    }
  }
  function board(p, x, z, w, d, m = blue) {
    let b = group(p, x, 6, z);
    box(b, m, 0, 0, 0, w, 1.5, d);
    for (let i of [-1, 1])
      for (let j of [-1, 1]) {
        cyl(b, steel, i * (w / 2 - 3), -3, j * (d / 2 - 3), 1.7, 6);
        bolt(b, i * (w / 2 - 3), 1, j * (d / 2 - 3), 1.4);
      }
    return b;
  }
  function pins(p, x, z, N) {
    box(p, black, x, 1.5, z, 2.54 * N, 2.1, 2.6);
    for (let i = 0; i < N; i++)
      box(p, gold, x + (i - (N - 1) / 2) * 2.54, 3, z, 0.65, 5, 0.65);
  }
  function chip(p, x, z, w, d) {
    box(p, black, x, 2, z, w, 2.7, d);
    for (let s of [-1, 1])
      for (let j = 0; j < Math.floor(w / 2); j++)
        box(p, silver, x - w / 2 + 1 + j * 2, 1.35, z + (s * d) / 2, 1, 0.7, 3);
  }
  function servo(p, x, y, z) {
    let o = group(p, x, y, z);
    box(o, black, 0, 0, 0, 23, 25, 12);
    box(o, dusk, 0, 7, 0, 32, 2, 12.5);
    box(o, blue, 0, 0, 0, 22.4, 12, 12.2);
    box(o, steel, 0, 0, 0, 16, 6, 12.6);
    cyl(o, black, 5, 13, 0, 6, 3);
    cyl(o, gold, 5, 16, 0, 2.8, 4);
    return o;
  }
  function label(p, text, x, y, z, w, h, color = "#fff", bg = "#0d192d") {
    let c = document.createElement("canvas");
    c.width = 512;
    c.height = 144;
    let ctx = c.getContext("2d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 144);
    ctx.fillStyle = color;
    ctx.font = "bold 104px Arial";
    ctx.textAlign = "center";
    ctx.fillText(text, 256, 111, 480);
    let map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    let obj = mesh(
      p,
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map }),
      x,
      y,
      z,
    );
    obj.rotation.x = -pi / 2;
    return obj;
  }
  scene.add(new T.HemisphereLight(0xeefaff, 0x698abb, 1.75));
  for (let [x, y, z, c, p] of [
    [200, 500, 240, 0xffffff, 2.1],
    [-240, 160, -240, 0x66d9fe, 1.65],
    [80, 80, -330, 0x97baff, 0.87],
  ]) {
    let light = new T.DirectionalLight(c, p);
    light.position.set(x, y, z);
    scene.add(light);
  }
  box(base, acryl, 0, -1.5, 0, 300, 3, 300);

  partKey = "feet";
  for (let i of [-1, 1])
    for (let j of [-1, 1]) {
      let x = i * 138,
        z = j * 138;
      cyl(base, black, x, -29, z, 8, 6);
      cyl(base, steel, x, -15, z, 5, 24, "y", 6);
      bolt(base, x, 1, z, 4);
      for (let q of [20, 30, 40])
        cyl(base, dusk, x - i * q, 0.12, z, 1.65, 0.3);
    }

  partKey = "battery";
  const pack = group(base, 52, -15, 57);
  box(pack, black, 0, -10, 0, 76, 2, 44);
  for (let x of [-35, 35]) box(pack, black, x, 1, 0, 4, 21, 44);
  for (let j of [-1, 1]) {
    cyl(pack, teal, 0, 0, j * 10.5, 9, 65, "x");
    for (let k of [-1, 1]) cyl(pack, silver, k * 32, 0, j * 10.5, 8, 2, "x");
    cyl(pack, white, 25, 0, j * 10.5, 9.2, 3, "x");
    label(pack, "18650", -2, 9.2, j * 10.5, 27, 6);
  }

  partKey = "controller";
  const c5 = board(base, 31, 102, 55, 27, dusk);
  box(c5, steel, 6, 3, 0, 20, 5, 15);
  box(c5, silver, -25, 2, 0, 9, 4, 10);
  label(c5, "C5", 6, 5.6, 0, 11, 5, "#d4faff");
  pins(c5, 1, -11, 15);
  pins(c5, 1, 11, 15);
  chip(c5, -13, 0, 8, 7);
  box(c5, lit, -19, 3, -7, 3, 2, 2);

  partKey = "buck";
  let buck = board(base, 102, 20, 45, 25);
  box(buck, teal, -3, 4, 6, 12, 7, 6);
  cyl(buck, dusk, 5, 5, -3, 6, 8);
  cyl(buck, black, 5, 9, -3, 4, 1);
  for (let s of [-1, 1]) {
    cyl(buck, black, 15 * s, 6, 0, 4.5, 11);
    cyl(buck, silver, 15 * s, 11.7, 0, 4, 0.6);
  }

  partKey = "screen";
  let screen = board(base, 96, 101, 29, 29);
  box(screen, black, 0, 2, 0, 26, 3, 17);
  pins(screen, 0, -12, 4);
  let displays = ["HOME", "ALIGN", "MOVE", "LIFT", "PASS"].map((t, i) =>
    label(
      screen,
      t,
      0,
      3.7,
      0,
      23,
      9,
      i == 4 ? "#42ff91" : "#64ddff",
      "#020808",
    ),
  );

  partKey = "cables";
  for (let j = 0; j < 3; j++)
    tube(
      base,
      [red, black, orange][j],
      [
        [46, 12, 91 + j * 2],
        [59, 5, 78 + j * 2],
        [82, 3, 74 + j * 2],
        [103, 5, 53 + j * 2],
        [108, 10, 28 + j * 2],
      ],
      0.85,
    );
  for (let j = 0; j < 4; j++)
    tube(
      base,
      [red, black, blue, white][j],
      [
        [42 + j * 2, 10, 109],
        [63 + j * 2, 5, 117],
        [75 + j * 2, 5, 91],
        [92 + j * 2, 11, 89],
      ],
      0.7,
    );

  partKey = "mast";
  const mast = group(base, -99, 0, -99);
  mast.rotation.y = pi / 4;
  for (let i of [-1, 1]) {
    box(mast, acryl, i * 13, 101, 0, 3, 202, 27);
    box(mast, acryl, i * 13, 190, 57, 3, 20, 140);
    let brace = group(mast, 13 * i, 132, 0);
    brace.rotation.y = -pi / 2;
    bar(brace, 81, 10, 3).rotation.z = pi / 4;
    box(mast, acryl, 0, 95, i * 12, 24, 188, 3);
    box(mast, acryl, i * 16, 2, 0, 16, 3, 45);
    bolt(mast, i * 18, 4, 14, 3);
  }
  for (let y of [12, 131, 191]) cyl(mast, steel, 0, y, 0, 3, 35, "x");
  let camera = group(mast, 0, 188, 125);
  camera.rotation.x = -0.13;

  partKey = "bracket";
  box(camera, teal, 0, 0, 0, 36, 8, 37);
  partKey = "camera";
  box(camera, dusk, 0, -6, 0, 28, 2, 40);
  box(camera, black, 0, -10, 0, 14, 8, 14);
  cyl(camera, black, 0, -16, 0, 7, 8);
  cyl(camera, steel, 0, -20, 0, 5.5, 1);
  cyl(camera, blue, 0, -21, 0, 4.5, 1.5);
  box(camera, lit, 10, -8, 10, 3, 2, 3);

  partKey = "bracket";
  for (let i of [-1, 1]) {
    box(camera, teal, i * 15, 3, -8, 4, 16, 23);
    cyl(camera, silver, i * 17, 4, -9, 3, 3, "x");
  }

  partKey = "mastWire";
  tube(
    mast,
    black,
    [
      [0, 0, 0],
      [0, 83, 0],
      [0, 192, 0],
      [0, 201, 48],
      [0, 195, 115],
    ],
    2.4,
  );
  function shade(p, x, y, z, w, d, a) {
    let c = document.createElement("canvas");
    c.width = c.height = 128;
    let k = c.getContext("2d"),
      r = k.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, "#010919");
    r.addColorStop(0.57, "#01091997");
    r.addColorStop(1, "#01091900");
    k.fillStyle = r;
    k.fillRect(0, 0, 128, 128);
    let m = new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c),
      opacity: a,
      transparent: true,
      depthWrite: false,
    });
    let o = mesh(p, new T.PlaneGeometry(w, d), m, x, y, z);
    o.rotation.x = -pi / 2;
    o.renderOrder = 1;
  }

  partKey = null;
  for (let s of [-1, 1]) {
    shade(base, 110 * s, 0.1, -110 * s, 96, 91, 0.8);
    shade(base, 108 * s, 0.15, -55 * s, 66, 59, 0.72);
    for (let j of [-1, 1]) shade(base, 56 * s, 0.15, j * 56, 32, 32, 0.85);
  }
  shade(base, 0, 0.14, 0, 207, 201, 0.62);
  shade(base, 31, 0.16, 103, 107, 58, 0.72);
  shade(base, 96, 0.14, 101, 66, 55, 0.67);
  shade(base, 102, 0.14, 20, 82, 58, 0.68);

  partKey = "tray";
  const bed = group(base);
  box(bed, acryl, 0, 0, 0, 124, 3, 124);
  for (let s of [-1, 1])
    for (let j of [-1, 1]) {
      let x = s * 56,
        z = j * 56;
      partKey = "guide" + s + "," + j;
      cyl(base, steel, x, 32, z, 3, 64);
      cyl(base, dusk, x, 3, z, 6, 6);
      bolt(base, x, 64, z, 4);
      cyl(bed, dusk, x, -2, z, 5, 9);
      cyl(bed, silver, x, 2, z, 6, 2);
      cyl(bed, black, x, 3.1, z, 3.7, 0.5);
    }

  partKey = "pcb";
  box(bed, pcbcolor, 0, 2.5, 0, 98, 2, 87);
  for (let i of [-1, 1])
    for (let j of [-1, 1]) {
      partKey = "clip" + i + "," + j;
      box(bed, teal, i * 56, 1, j * 26, 13, 6, 10);
      box(bed, teal, i * 53, 5, j * 26, 19, 3, 10);
      box(bed, teal, i * 56, -2, j * 26, 13, 2, 10);
      partKey = "pcb";
      cyl(bed, gold, i * 42, 3.6, j * 37, 3, 0.4);
      cyl(bed, black, i * 42, 3.85, j * 37, 1.6, 0.2);
    }

  partKey = "pcb";
  for (let i of [-1, 1]) {
    partKey = "pcb";
    for (let j = 0; j < 15; j++) {
      let x = -34 + j * 4.7,
        z = i * 37;
      cyl(bed, gold, x, 3.7, z, 1.42, 0.4);
      cyl(bed, black, x, 3.95, z, 0.76, 0.2);
      box(bed, green, x, 3.56, i * 30, 0.6, 0.1, 12);
    }
    for (let j = 0; j < 9; j++) {
      box(bed, green, i * (35 + j * 1.35), 3.57, 0, 0.65, 0.1, 41 - j * 3);
      box(bed, silver, i * (5 + j * 3.6), 4.1, 27 * i, 2, 1.2, 4);
      box(bed, black, i * (5 + j * 3.6), 4.2, 27 * i, 2.2, 1.4, 2);
    }
    chip(group(bed, 0, 3, 0), i * 21, -i * 17, 17, 9);
    chip(group(bed, 0, 3, 0), i * 7, i * 16, 9, 8);
    partKey = "pads";
    cyl(bed, gold, 21 * i, 3.9, -6 * i, 3, 0.8);
    box(bed, gold, 10.5 * i, 3.59, -6 * i, 21, 0.15, 0.7);
  }
  const trace = box(bed, gold, 0, 3.59, 0, 0.7, 0.15, 12);

  partKey = "lift";
  const pivot = group(base, -10, 21.6, 9);
  servo(pivot, -5, 0, -17).rotation.x = pi / 2;
  for (let s of [-1, 1]) {
    box(pivot, acryl, -5 + s * 13, -11, -17, 3, 21, 25);
    box(pivot, acryl, -5 + s * 17, -20, -17, 11, 3, 27);
    bolt(pivot, -5 + s * 19, -18, -14, 2);
  }
  partKey = "crank";
  const crank = group(pivot),
    rod = group(pivot);
  bar(crank, 18, 6, 3, white);
  partKey = "link";
  bar(rod, 22, 6, 3, acryl);
  partKey = "crank";
  hub(crank, 0, 0, 0, 5);
  hub(crank, 18, 0, 2, 7);
  partKey = "link";
  box(bed, acryl, 15.915, -5, 12, 11, 10, 3);
  hub(bed, 15.915, -8, 12, 6);
  function lift(f) {
    let a = (-60 + 95 * f) * rad,
      x = 18 * Math.cos(a),
      y = 18 * Math.sin(a),
      b = Math.acos((25.915 - x) / 22);
    crank.rotation.z = a;
    rod.position.set(x, y, 3);
    rod.rotation.z = b;
    bed.position.y = 21.6 + 8 + y + 22 * Math.sin(b);
  }
  lift(1);
  const hit = bed.position.y + 4.3;
  lift(0);
  function arm(s) {
    partKey = "stepper" + s;
    let mount = group(base, s * 110, 0, -s * 110),
      yaw = group(mount, 0, 27, 0);
    cyl(mount, acryl, 0, 2, 0, 29, 3);
    cyl(mount, steel, 0, 12, 0, 14, 18);
    cyl(mount, silver, 0, 21, 0, 14.4, 2);
    cyl(mount, gold, 0, 24, 0, 4, 5);
    box(mount, blue, 9, 12, 9, 13, 15, 12);
    for (let i of [-1, 1]) {
      partKey = "stepper" + s;
      bolt(mount, i * 20, 4, 0, 3);
      partKey = "arm" + s;
      box(yaw, acryl, 0, 15, i * 12, 31, 31, 3);
      box(yaw, acryl, 0, 5, i * 14, 36, 6, 3);
    }
    cyl(yaw, acryl, 0, 0, 0, 24, 3);
    cyl(yaw, dusk, 0, -1, 0, 21, 2);

    partKey = "home" + s;
    let stop = group(mount, -s * 23, 22, -s * 10);
    box(stop, black, 0, 0, 0, 6, 9, 16);
    box(stop, red, 0, 4, 0, 6, 3, 4);
    box(stop, steel, 0, 6, 1, 5, 1, 15).rotation.x = 0.16;
    let flag = cyl(stop, lit, 0, 6, 5, 2, 2);

    partKey = "driver" + s;
    let driver = board(base, s * 108, -s * 55, 34, 31, green);
    chip(driver, 1, 1, 18, 8);
    pins(driver, 0, 11, 6);
    box(driver, white, 0, 3, -10, 16, 6, 5);
    for (let i = 0; i < 4; i++) {
      partKey = "driver" + s;
      box(driver, lit, -12, 2, -4 + 3 * i, 2, 1, 1.4);
      partKey = "wires" + s;
      tube(
        base,
        [red, orange, blue, white][i],
        [
          [s * (100 + i * 2), 10, -s * 64],
          [s * (90 + i * 2), 8, -s * 77],
          [s * (95 + i * 2), 13, -s * 99],
          [s * 110, 14, -s * 108],
        ],
        0.83,
      );
    }

    partKey = "servo" + s;
    let shoulder = group(yaw, 0, 26, 0);
    servo(shoulder, -5, 0, -16).rotation.x = pi / 2;

    partKey = "arm" + s;
    let elbow = group(shoulder),
      hand = group(shoulder),
      upper = group(shoulder),
      fore = group(elbow);
    let up2 = group(shoulder, -14, 0, 0),
      fore2 = group(elbow, 0, -13, 0);
    for (let i of [-1, 1]) {
      bar(group(upper, 0, 0, i * 15), 87, 13, 3);
      bar(group(fore, 0, 0, i * 10), 92, 12, 3);
      bar(group(up2, 0, 0, i * 9), 87, 7, 3);
      bar(group(fore2, 0, 0, i * 5), 92, 7, 3);
      bar(group(elbow, 0, 0, i * 12), 14, 12, 3).rotation.z = pi;
      bar(group(elbow, 0, 0, i * 12), 13, 12, 3).rotation.z = -pi / 2;
      bar(group(hand, 0, 0, i * 7), 13, 11, 3).rotation.z = -pi / 2;
    }
    hub(shoulder, 0, 0, 0, 34);
    hub(shoulder, -14, 0, 0, 25);
    hub(elbow, 0, 0, 0, 34);
    hub(elbow, -14, 0, 0, 28);
    hub(elbow, 0, -13, 0, 28);
    partKey = "probe" + s;
    hub(hand, 0, 0, 0, 24);
    hub(hand, 0, -13, 0, 19);
    box(hand, black, 0, -20, 0, 8, 9, 9);
    box(hand, teal, 0, -22, 0, 8.6, 2, 9.5);
    box(hand, gold, 0, -30.25, 0, 1.65, 11.5, 1.65);

    partKey = "wires" + s;
    let wire = tube(
      upper,
      black,
      [
        [0, 1, 0],
        [18, 9, 0],
        [71, 8, 0],
        [87, 1, 0],
      ],
      1.1,
    );
    tube(
      fore,
      s == 1 ? red : blue,
      [
        [0, 0, 0],
        [20, 7, 0],
        [70, 7, 0],
        [92, 0, 0],
      ],
      1.15,
    );
    tube(
      hand,
      s == 1 ? red : blue,
      [
        [0, 0, 0],
        [8, -3, 0],
        [7, -14, 0],
        [0, -19, 0],
      ],
      1.15,
    );
    return (home, f) => {
      let X = 21 - 110,
        Z = -6 + 110,
        L = Math.hypot(X, Z),
        dist = L - 39 * (1 - f),
        angle =
          Math.atan2(-Z, X) + (s < 0 ? pi : 0) + (1 - f) * (0.19 + 0.48 * home);
      yaw.rotation.y = angle;
      let dh = hit + 36 - 53,
        d = Math.hypot(dist, dh),
        a =
          Math.atan2(dh, dist) +
          Math.acos((d * d + 87 * 87 - 92 * 92) / (2 * d * 87));
      upper.rotation.z = up2.rotation.z = a;
      elbow.position.set(87 * Math.cos(a), 87 * Math.sin(a), 0);
      fore.rotation.z = fore2.rotation.z = Math.atan2(
        dh - elbow.position.y,
        dist - elbow.position.x,
      );
      hand.position.set(dist, dh, 0);
      flag.visible = home > 0.97;
    };
  }
  let arms = [arm(1), arm(-1)];

  partKey = null;
  const optics = group(base);
  let rayMesh = mesh(
    optics,
    new T.CylinderGeometry(1, 63, 132, 4, 1, true),
    new T.MeshBasicMaterial({
      color: 0x38bdf8,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      opacity: 0.13,
    }),
    -4,
    102,
    -4,
  );
  rayMesh.rotation.y = pi / 4;
  const scan = box(optics, bright, 0, 39, 0, 98, 0.65, 1);

  partKey = "pads";
  const targets = group(bed),
    rings = [-1, 1].map((s) => {
      let o = mesh(
        targets,
        new T.RingGeometry(4.6, 5.3, 42),
        bright,
        21 * s,
        4.7,
        -6 * s,
      );
      o.rotation.x = -pi / 2;
      return o;
    });
  let pulse = group(bed);
  for (let s of [-1, 1]) {
    box(pulse, lit, 10.5 * s, 3.75, -6 * s, 21, 0.23, 1.3);
    cyl(pulse, lit, 21 * s, 4.1, -6 * s, 3, 0.45);
  }
  box(pulse, lit, 0, 3.75, 0, 1.3, 0.23, 12);
  const ease = (x) => ((x = Math.min(1, Math.max(0, x))), x * x * (3 - 2 * x)),
    step = (x, a, b) => ease((x - a) / (b - a));
  function pose(t) {
    let f = step(t, 6.4, 10.1),
      h = step(t, 0.2, 2.4),
      z = step(t, 11.1, 14.2);
    for (let fn of arms) fn(h, f);
    lift(z);
    let st = t < 3 ? 0 : t < 6 ? 1 : t < 10.6 ? 2 : t < 14.7 ? 3 : 4;
    displays.forEach((o, i) => (o.visible = i === st));
    optics.visible = st === 1;
    scan.position.z = -42 + 84 * step(t, 3.1, 5.8);
    targets.visible = t >= 5 && t < 14.7;
    rings.forEach((o) => o.scale.setScalar(1 + 0.14 * Math.sin(t * 6)));
    pulse.visible = st === 4;
    return st;
  }
  function size(w, h, k = 1) {
    renderer.setPixelRatio(k);
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }
  function look(ang, el, d, x = 0, y = 60, z = 0) {
    cam.position.set(
      x + d * Math.sin(ang * rad) * Math.cos(el * rad),
      y + d * Math.sin(el * rad),
      z + d * Math.cos(ang * rad) * Math.cos(el * rad),
    );
    cam.lookAt(x, y, z);
    cam.updateMatrixWorld();
    renderer.render(scene, cam);
  }
  function sample(m) {
    pose(10.4);
    targets.visible = false;
    optics.visible = false;
    if (m === "hero") {
      look(32, 26, 850, 0, 52, 0);
    }
    if (m === "mech") {
      mast.visible = false;
      look(36, 24, 763, 0, 42, 0);
    }
    if (m === "detail") {
      pose(16);
      mast.visible = false;
      look(9, 4, 285, 0, 40, 0);
    }
    if (m === "power") {
      look(26, 55, 247, 62, 7, 98);
    }
    if (m === "grid") {
      base.visible = false;
      look(30, 26, 810);
    }
  }
  function animateTo(t) {
    let stage = pose(t);
    let a = step(t, 2.5, 4),
      b = step(t, 5.2, 7),
      c = step(t, 9, 11.5),
      d = step(t, 14.9, 16.8);
    look(
      39 - 14 * a + 12 * b - 10 * c + 5 * d,
      25 + 33 * a - 26 * b - 21 * c + 47 * d,
      702 - 222 * a + 117 * b - 342 * c - 142 * d,
      96 * d,
      65 - 26 * a + 27 * b - 11 * c - 46 * d,
      101 * d,
    );
    return stage;
  }

  const lowY = bed.position.y;
  partKey = "screen";
  const brokenDisplay = label(
      screen,
      "OPEN",
      0,
      3.72,
      0,
      23,
      9,
      "#ffbc54",
      "#020808",
    ),
    faultMat = flat(0xffac47);
  partKey = "pads";
  const gap = group(bed);
  for (let j of [-1, 1]) {
    box(gap, faultMat, 10.5 * j, 3.765, -6 * j, 21, 0.22, 1.25);
    box(gap, faultMat, 0, 3.77, 4 * j, 1.2, 0.23, 4);
    cyl(gap, faultMat, 21 * j, 4.13, -6 * j, 3, 0.4);
  }
  resize = () => {
    let [w, h] = fit();
    size(w, h, Math.min(devicePixelRatio, 1.65));
  };
  // Component catalog and mesh ownership.
  const parts = new Map(),
    picker = $("#parts"),
    panel = $("#inspector"),
    tip = $("#tooltip");
  function add(key, name, spec, how, watch, step, az, el, dist) {
    const data = { key, name, spec, how, watch, step, az, el, dist, items: [] };
    parts.set(key, data);
    let opt = new Option(name, key);
    category.appendChild(opt);
  }
  let category;
  function section(name) {
    category = document.createElement("optgroup");
    category.label = name;
    picker.appendChild(category);
  }
  section("Vision and alignment");
  add(
    "camera",
    "Overhead camera",
    "ESP32S-CAM (RHYX-M21-45)",
    "The camera looks down at the PCB. The controller uses the board’s position to line up the two test points with the machine’s coordinates.",
    "The blue sweep represents the camera locating the board. Switch to the full view to see both target pads.",
    1,
    28,
    -28,
    157,
  );
  add(
    "bracket",
    "Angled camera mount",
    "3D-printed bracket",
    "The bracket holds the camera at an angle to the mast so its lens faces the tray. A fixed viewing angle lets the controller relate positions in the image to positions on the board.",
    "The bracket stays fixed while the arms move into place.",
    1,
    66,
    10,
    151,
  );
  add(
    "mast",
    "Vision mast",
    "3 mm laser-cut acrylic",
    "Upright plates and a diagonal brace support the overhead camera. The mast keeps the camera above the arms and clear of the test area.",
    "The camera stays in place as the arms move underneath it.",
    2,
    98,
    14,
    582,
  );
  add(
    "mastWire",
    "Camera cable",
    "Overhead vision system",
    "The cable follows the mast to the camera. Routing it along the fixed support keeps it out of the moving linkages.",
    "Watch the clearance between the arms and the overhead cable.",
    2,
    110,
    14,
    550,
  );
  for (const s of [-1, 1]) {
    const id = s === -1 ? "A" : "B",
      prefix = "Arm " + id + " · ";
    section("Arm " + id);
    add(
      "arm" + s,
      prefix + "Parallel linkage",
      "MeArm-style vertical linkage",
      "Paired acrylic links form a parallelogram. As the servo changes the reach of the arm, the end bracket stays upright so the pin points down at the board.",
      "Watch the links pivot together while the probe stays vertical.",
      2,
      s === -1 ? 38 : -151,
      17,
      434,
    );
    add(
      "stepper" + s,
      prefix + "Stepper motor",
      "28BYJ-48 with 64:1 gearbox",
      "The stepper turns the base in small increments. The gearbox reduces the output rotation for each motor step. Together with servo reach, this motion positions the pin in XY.",
      "The motor housing stays still while the platform above it turns.",
      0,
      s === -1 ? -36 : 110,
      9,
      166,
    );
    add(
      "driver" + s,
      prefix + "Motor driver",
      "ULN2003",
      "The controller sends a sequence of low-current signals to the driver. Its transistors switch current through the stepper coils in order, turning the arm base.",
      "Follow the colored leads from the driver board to the stepper.",
      2,
      s === -1 ? -120 : 20,
      55,
      146,
    );
    add(
      "servo" + s,
      prefix + "Reach servo",
      "MG90S · 180° travel · 90° center",
      "This servo changes the angle of the parallel linkage. That moves the pin closer to or farther from the arm base while the stepper sets its direction.",
      "The linkage pivots at the servo shaft to adjust the reach.",
      2,
      s === -1 ? -143 : 34,
      16,
      160,
    );
    add(
      "home" + s,
      prefix + "Limit switch",
      "Micro limit switch",
      "The switch trips at a known angle. The controller uses this reference to count the steps needed to reach each target.",
      "A green indicator marks the home position in this simulation.",
      0,
      s === -1 ? 74 : -108,
      24,
      104,
    );
    add(
      "probe" + s,
      prefix + "Probe",
      "Rigid male header pin",
      "This pin forms one end of the continuity test. The arm positions it above a pad, then the tray lifts the PCB into contact. The pin itself has no spring.",
      "Watch the gap between the gold tip and the PCB close.",
      3,
      24,
      4,
      156,
    );
    add(
      "wires" + s,
      prefix + "Wiring",
      "Stepper and probe leads",
      "Leads at the base connect the driver to the motor. A separate lead runs along the linkage to carry the probe signal as the arm moves.",
      "The lead follows the rotating links without crossing the test area.",
      2,
      32,
      26,
      431,
    );
  }
  section("Board and lift");
  add(
    "pcb",
    "PCB under test",
    "Prototype circuit board",
    "The clips hold the board flat on the moving tray. The controller checks whether a copper trace electrically connects the two selected pads.",
    "Try Intact and Broken to compare how the same pair of pads tests.",
    4,
    21,
    50,
    284,
  );
  add(
    "pads",
    "Test pads and trace",
    "Two probe contact points",
    "A pin touches each gold pad. An intact copper trace gives the test current a path between them. A break interrupts that path, so the display reads OPEN.",
    "The simulated path turns green for continuity and amber for a break.",
    4,
    6,
    61,
    146,
  );
  add(
    "tray",
    "Z-lift tray",
    "124 × 124 mm · 3.08 cm travel",
    "The central tray carries the PCB upward while both pins stay at a fixed height. Four pillars guide the tray so the board stays level.",
    "The tray and PCB rise together after both arms reach their targets.",
    3,
    33,
    14,
    373,
  );
  add(
    "lift",
    "Under-bed servo",
    "MG90S · 20° to 115°",
    "The servo turns the crank beneath the tray. Reversing it pulls the board away from the probes through the same linkage, without return springs.",
    "The crank rotates while the servo body stays mounted to the base.",
    3,
    3,
    4,
    134,
  );
  add(
    "crank",
    "Lift crank",
    "1.8 cm crank",
    "The short arm rotates with the servo shaft. Its outer joint sweeps an arc, moving the connecting link up or down.",
    "Watch the outer joint rise as the crank turns.",
    3,
    1,
    1,
    132,
  );
  add(
    "link",
    "Connecting link",
    "2.2 cm rigid link",
    "The link joins the crank to the tray. Its pivots let it change angle as the crank rotates, transmitting both the upward push and the downward pull.",
    "Watch the lower pivot swing while the upper pivot travels vertically.",
    3,
    7,
    1,
    157,
  );
  for (let kind of ["guide", "clip"])
    for (let s of [-1, 1])
      for (let j of [1, -1]) {
        let corner =
            (j === 1 ? "Front" : "Rear") + " " + (s === 1 ? "right" : "left"),
          angle = (Math.atan2(s, j) * 180) / Math.PI;
        if (kind === "guide")
          add(
            "guide" + s + "," + j,
            corner + " guide pillar",
            "64 mm · one of four guides",
            "The pillar stays fixed to the base. A sleeve on the tray slides along it, restricting sideways motion while the PCB rises.",
            "Watch the sleeve move upward along the post.",
            3,
            angle,
            8,
            193,
          );
        else
          add(
            "clip" + s + "," + j,
            corner + " hold-down clip",
            "3D-printed slide-on clip",
            "The clip slides over the edge of the tray and presses the board down. This keeps the PCB in the position the camera measured.",
            "The clip travels with the board when the bed rises.",
            3,
            angle,
            24,
            109,
          );
      }
  section("Power and control");
  add(
    "controller",
    "Main controller",
    "GLYPH C5 (ESP32-C5)",
    "The controller uses switch and camera information to position the arms. It commands the lift and sends the continuity result to the display.",
    "The arms move into position before the controller raises the bed.",
    2,
    17,
    51,
    155,
  );
  add(
    "screen",
    "OLED display",
    "0.96″ I2C OLED",
    "The controller sends status text to this display over I2C. PASS means the two pads have continuity. OPEN means the expected connection is missing.",
    "Change the PCB trace setting to compare both readings.",
    4,
    6,
    68,
    101,
  );
  add(
    "buck",
    "Buck converter",
    "LM2596 · 7.4 V to 5.0 V",
    "The converter switches the battery input on and off rapidly. An inductor and capacitor smooth the output to provide a regulated 5.0 V supply.",
    "The converter stays fixed while the motors draw power during movement.",
    2,
    30,
    48,
    143,
  );
  add(
    "battery",
    "Battery pack",
    "2 × 18650 cells · 7.4 V",
    "The two cells supply the LM2596 converter. Mounting their mass below the acrylic plate helps keep the machine stable as the arms turn.",
    "Rotate beneath the base to see how the pack fits between the feet.",
    2,
    14,
    -13,
    230,
  );
  add(
    "cables",
    "Control and power leads",
    "Controller, converter and OLED",
    "These leads connect the supply and display to the main controller. The display uses I2C signals to receive the result.",
    "Follow the leads across the front of the base to the OLED.",
    4,
    30,
    49,
    295,
  );
  section("Frame");
  add(
    "frame",
    "Acrylic base plate",
    "300 × 300 mm · 3 mm clear acrylic",
    "The square plate holds the two arms at opposite corners and the tray in the center. Their common mounting surface provides a fixed reference for positioning.",
    "The plate stays fixed while the two arm bases rotate.",
    2,
    35,
    32,
    782,
  );
  add(
    "feet",
    "Base supports",
    "Four corner supports",
    "The supports raise the acrylic base above the bench, leaving clearance underneath for the two cells.",
    "Rotate below the plate to see the clearance for the battery pack.",
    2,
    31,
    -15,
    804,
  );
  for (let m of solids) {
    let p = parts.get(m.userData.part);
    if (!p) throw Error("Unmapped part " + m.userData.part);
    p.items.push(m);
    m.userData.normal = m.material;
  }

  // Orbit camera, part isolation and pointer selection.
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
    keys = [...parts.keys()],
    ray = new T.Raycaster(),
    mouse = new T.Vector2(),
    center = V(),
    list = $(".layout");
  let selected = null,
    hover = null,
    isolated = false,
    manual = null,
    transition = null,
    tracking = false,
    actual = null,
    renderID = 0;
  const eased = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  function paint() {
    if (!renderID)
      renderID = requestAnimationFrame(() => {
        renderID = 0;
        if (!playing) render();
      });
  }
  function bounds(key) {
    let box = new T.Box3();
    for (let m of parts.get(key).items) {
      if (m.material === undefined || m.geometry.type === "PlaneGeometry")
        continue;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld));
    }
    return box.getCenter(V());
  }
  function cameraFrame(az, el, d, x, y, z) {
    let a = { az, el, d, point: V(x, y, z) };
    if (manual) {
      if (tracking && selected) {
        base.updateMatrixWorld(true);
        manual.point = bounds(selected);
      }
      a = { ...manual, point: manual.point.clone() };
      if (transition) {
        let fraction = clamp(
            (performance.now() - transition.start) / 430,
            0,
            1,
          ),
          k = ease(fraction),
          v = transition.from;
        a.point.lerp(v.point, 1 - k);
        a.d = v.d + (a.d - v.d) * k;
        a.az = v.az + (a.az - v.az - 360 * Math.round((a.az - v.az) / 360)) * k;
        a.el = v.el + (a.el - v.el) * k;
        if (fraction >= 1) transition = null;
        else paint();
      }
    }
    actual = a;
    if (isolated && selected) {
      for (let m of solids) m.layers.set(m.userData.part === selected ? 0 : 1);
      base.traverse((m) => {
        if (m.isLineSegments)
          m.layers.set(m.parent.userData.part === selected ? 0 : 1);
        if (m.isMesh && !m.userData.part) m.layers.set(1);
      });
    }
    look(a.az, a.el, a.d, ...a.point.toArray());
  }
  function clearLayers() {
    base.traverse((m) => m.layers.set(0));
  }
  function refreshColors() {
    for (let m of solids) {
      const id = m.userData.part,
        orig = m.userData.normal,
        lit = (id === selected && !isolated) || id === hover;
      if (!lit) {
        m.material = orig;
        continue;
      }
      if (!m.userData.glow) {
        let mat = orig.clone();
        if (mat.emissive) {
          mat.emissive.setHex(0x0079b4);
          mat.emissiveIntensity = 0.7;
        }
        if (orig === acryl) {
          mat.color.setHex(0x39ccff);
          mat.opacity = 0.37;
        }
        if (mat.isMeshBasicMaterial && !mat.map)
          mat.color.lerp(new T.Color(0x75ecff), 0.32);
        m.userData.glow = mat;
      }
      m.material = m.userData.glow;
    }
  }
  function setHover(key, e) {
    if (hover !== key) {
      hover = key;
      refreshColors();
      paint();
    }
    tip.hidden = !key;
    world.style.cursor = key ? "pointer" : "";
    if (key && e) {
      tip.textContent = parts.get(key).name;
      let r = world.getBoundingClientRect();
      tip.style.left =
        clamp(e.clientX - r.left + 14, 4, r.width - tip.offsetWidth - 5) + "px";
      tip.style.top = clamp(e.clientY - r.top - 38, 5, r.height - 36) + "px";
    }
  }
  function focus(key) {
    const p = parts.get(key);
    base.updateMatrixWorld(true);
    tracking = true;
    manual = {
      az: p.az,
      el: p.el,
      d: p.dist * Math.max(1, 1.2 / cam.aspect),
      point: bounds(key),
    };
    transition =
      eased && actual ? { from: actual, start: performance.now() } : null;
    paint();
  }
  function updateMode() {
    view.lastElementChild.textContent =
      manual || wide ? "Follow action" : "Full machine";
    view.title =
      manual || wide
        ? "Use the automatic camera"
        : "Hold the full machine in view";
  }
  function showPanel() {
    let on = !!selected;
    list.classList.toggle("inspecting", on);
    panel.hidden = !on;
    for (let e of document.querySelectorAll(
      "aside>h2,aside>.lead,aside>#steps",
    ))
      e.hidden = on;
    picker.value = selected || "";
    if (on) {
      let p = parts.get(selected);
      $("#partTitle").textContent = p.name;
      $("#specLine").textContent = p.spec;
      $("#explanation").textContent = p.how;
      $("#observation").textContent = p.watch;
      $("#counter").textContent =
        keys.indexOf(selected) + 1 + " / " + keys.length;
      $("#watch span").textContent = [
        "Watch homing",
        "Watch alignment",
        "Watch positioning",
        "Watch lift",
        "Watch test",
      ][p.step];
      $("#solo").setAttribute("aria-pressed", String(isolated));
      $("#solo span").textContent = isolated ? "Show assembly" : "Isolate part";
    }
  }
  function inspect(key) {
    if (!key) return reset();
    if (key !== selected) isolated = false;
    selected = key;
    clearLayers();
    playing = false;
    setHover(null);
    showPanel();
    refreshColors();
    focus(key);
    updateMode();
    render();
  }
  function reset(follow = false) {
    selected = null;
    manual = transition = null;
    isolated = tracking = false;
    wide = !follow;
    clearLayers();
    setHover(null);
    refreshColors();
    showPanel();
    updateMode();
    render();
  }
  function grab() {
    if (!manual || transition)
      manual = { ...actual, point: actual.point.clone() };
    transition = null;
    updateMode();
  }
  function zoom(f, x = 0.5, y = 0.5) {
    if (!Number.isFinite(f)) return;
    grab();
    let old = manual.d;
    manual.d = clamp(old * f, 32, 1490);
    if (!tracking && old !== manual.d) {
      let amt = (old - manual.d) * 2 * Math.tan((cam.fov * rad) / 2);
      manual.point
        .addScaledVector(
          V(1, 0, 0).applyQuaternion(cam.quaternion),
          (x - 0.5) * amt * cam.aspect,
        )
        .addScaledVector(
          V(0, 1, 0).applyQuaternion(cam.quaternion),
          (0.5 - y) * amt,
        );
    }
    paint();
  }
  function pan(dx, dy) {
    grab();
    tracking = false;
    let amt =
      (manual.d * 2 * Math.tan((cam.fov * rad) / 2)) / world.clientHeight;
    manual.point
      .addScaledVector(V(1, 0, 0).applyQuaternion(cam.quaternion), -dx * amt)
      .addScaledVector(V(0, 1, 0).applyQuaternion(cam.quaternion), dy * amt);
    paint();
  }
  function orbit(dx, dy) {
    grab();
    manual.az -= dx * 0.37;
    manual.el = clamp(manual.el + dy * 0.32, -88.7, 88.7);
    paint();
  }
  function pick(e) {
    let b = world.getBoundingClientRect();
    mouse.set(
      (2 * (e.clientX - b.left)) / b.width - 1,
      1 - (2 * (e.clientY - b.top)) / b.height,
    );
    ray.setFromCamera(mouse, cam);
    const hits = ray.intersectObjects(solids, false);
    let back = null;
    for (let h of hits) {
      let m = h.object;
      while (m && m.visible) m = m.parent;
      if (m) continue;
      let key = h.object.userData.part;
      if (key === "frame" || key === "tray") {
        if (!back) back = key;
        continue;
      }
      if (
        back &&
        !(
          key === "battery" ||
          key === "lift" ||
          key === "link" ||
          key === "crank" ||
          key === "feet" ||
          key === "pcb" ||
          key === "clip" ||
          key === "pads" ||
          key.startsWith("guide") ||
          key.startsWith("clip")
        )
      )
        return back;
      return key;
    }
    return back;
  }
  const pointers = new Map();
  let skip = false,
    mode = "",
    origin = null,
    hoverEvent = 0;
  const span = () => {
    let [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  world.addEventListener("pointerdown", (e) => {
    if (e.button > 2) return;
    world.setPointerCapture(e.pointerId);
    world.focus({ preventScroll: true });
    let p = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, p);
    origin = p;
    skip = pointers.size !== 1 || e.button !== 0;
    mode = e.button !== 0 || e.shiftKey ? "pan" : "rotate";
    setHover(null);
  });
  world.addEventListener("pointermove", (e) => {
    let old = pointers.get(e.pointerId);
    if (!old) {
      if (e.pointerType === "mouse" && !hoverEvent && !pointers.size)
        hoverEvent = requestAnimationFrame(() => {
          hoverEvent = 0;
          if (!pointers.size && world.matches(":hover")) setHover(pick(e), e);
        });
      return;
    }
    let x = e.clientX,
      y = e.clientY,
      dx = x - old.x,
      dy = y - old.y;
    if (!skip && Math.hypot(x - origin.x, y - origin.y) < 5) return;
    const prevSpan = pointers.size === 2 ? span() : 0;
    skip = true;
    pointers.set(e.pointerId, { x, y });
    world.classList.add("drag");
    if (pointers.size === 2) {
      if (prevSpan > 5 && span() > 5) zoom(prevSpan / span());
      return;
    }
    if (mode === "pan") pan(dx, dy);
    else orbit(dx, dy);
  });
  function finish(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (
      !skip &&
      e.type === "pointerup" &&
      Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < 6
    ) {
      const key = pick(e);
      if (key) inspect(key);
      else if (selected) reset();
    }
    if (!pointers.size) world.classList.remove("drag");
  }
  for (let ev of ["pointerup", "pointercancel", "lostpointercapture"])
    world.addEventListener(ev, finish);
  world.onpointerleave = () => setHover(null);
  world.oncontextmenu = (e) => e.preventDefault();
  world.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      setHover(null);
      let r = world.getBoundingClientRect();
      zoom(
        Math.exp(
          clamp(e.deltaY * (e.deltaMode === 1 ? 0.045 : 0.0016), -0.48, 0.48),
        ),
        (e.clientX - r.left) / r.width,
        (e.clientY - r.top) / r.height,
      );
    },
    { passive: false },
  );
  $("#plus").onclick = () => zoom(0.79);
  $("#minus").onclick = () => zoom(1.26);
  $("#reset").onclick = () => reset();
  $("#back").onclick = () => reset();
  picker.onchange = () => inspect(picker.value);
  for (let [id, delta] of [
    ["#prior", -1],
    ["#next", 1],
  ])
    $(id).onclick = () =>
      inspect(
        keys[(keys.indexOf(selected) + delta + keys.length) % keys.length],
      );
  $("#watch").onclick = () => {
    let p = parts.get(selected);
    if (isolated) {
      isolated = false;
      clearLayers();
      refreshColors();
      showPanel();
    }
    let i = p.step;
    seek(stages[i][3], true, stages[i + 1]?.[3] || 21);
  };
  $("#solo").onclick = () => {
    isolated = !isolated;
    clearLayers();
    showPanel();
    refreshColors();
    render();
  };
  view.onclick = () => reset(!!manual || wide);
  addEventListener("keydown", (e) => {
    if (
      specs.open ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.target.matches("select,input")
    )
      return;
    if ((e.key === "Escape" && selected) || e.key.toLowerCase() === "r")
      reset();
    if (e.key === "+" || e.key === "=") zoom(0.8);
    if (e.key === "-") zoom(1.25);
    if (e.target === world && e.key.startsWith("Arrow")) {
      e.stopImmediatePropagation();
      e.preventDefault();
      orbit(
        e.key === "ArrowLeft" ? -26 : e.key === "ArrowRight" ? 26 : 0,
        e.key === "ArrowUp" ? 26 : e.key === "ArrowDown" ? -26 : 0,
      );
    }
  });
  updateMode();

  draw = (t) => {
    const st = pose(t),
      end = step(t, 18.6, 20.95);
    brokenDisplay.visible = broken && st === 4;
    displays[4].visible = !broken && st === 4;
    trace.visible = !broken;
    pulse.visible = !broken && st === 4;
    gap.visible = broken && st === 4;
    let a = step(t, 2.5, 4),
      b = step(t, 5.2, 7),
      c = step(t, 9, 11.5),
      d = step(t, 15.3, 16.85),
      aspect = cam.aspect;
    let dist = 784 - 313 * a + 203 * b - 408 * c - 159 * d;
    let az = 36 - 12 * a + 13 * b - 17 * c - 11 * d;
    let el = 26 + 32 * a - 27 * b - 19 * c + 54 * d;
    let w = wide ? 1 : end;
    let scale = Math.max(1, 1.2 / aspect),
      zoom = 1 + Math.min(0.16, Math.max(0, 1.55 - aspect) * 0.35);
    cameraFrame(
      az * (1 - w) + 32 * w,
      el * (1 - w) + 26 * w,
      dist * (1 - w) * scale + 845 * w * scale + (1 - a) * 60 * zoom * (1 - w),
      96 * d * (1 - w),
      (54 - 15 * a + 27 * b - 12 * c - 45 * d) * (1 - w) + 52 * w,
      101 * d * (1 - w),
    );
    return Math.max(0, bed.position.y - lowY) / 10;
  };
  resize();
}
// Test cycle timeline and display state.
const check = '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 10-11"/></svg>';
function render() {
  let st = idx(t),
    z = draw(t);
  if (st !== stage) {
    stage = st;
    rows.forEach((r, i) => {
      r.classList.toggle("active", i === st);
      r.classList.toggle("done", i < st);
      r.setAttribute("aria-current", i === st ? "step" : "false");
      r.firstChild.innerHTML = i < st ? check : "0" + (i + 1);
    });
    statusText.textContent =
      st === 4 ? (broken ? "OPEN" : "PASS") : stages[st][2];
    statusText.className = st === 4 ? (broken ? "open" : "pass") : "";
  }
  $("#height").textContent = "Z +" + z.toFixed(2) + " cm";
  slider.value = t;
  $(".rail span").style.width = (t / 21) * 100 + "%";
  $("time b").textContent = "00:" + String(Math.floor(t)).padStart(2, "0");
  let action = t >= 21 ? "Replay" : playing ? "Pause" : "Play";
  if (prevPlay !== action) {
    go.title = action;
    go.setAttribute("aria-label", action);
    go.innerHTML =
      '<svg viewBox="0 0 24 24">' +
      (playing
        ? '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>'
        : '<path d="M7 4v16l13-8z"/>') +
      "</svg>";
    prevPlay = action;
  }
}
function seek(v, play = false, stop = 21) {
  t = Math.max(0, Math.min(21, v));
  playing = play && t < 21;
  stopAt = stop;
  prev = performance.now();
  render();
}
function loop(now) {
  if (playing) {
    let delta = Math.min(0.25, Math.max(0, (now - prev) / 1000));
    t += delta * Number($(".bar select").value);
    if (t >= stopAt) {
      t = stopAt === 21 ? 21 : stopAt - 0.01;
      playing = false;
    }
    render();
  }
  prev = now;
  requestAnimationFrame(loop);
}
function toggle() {
  seek(t >= 21 ? 0 : t, !playing);
}
go.onclick = toggle;
$("#restart").onclick = () => seek(0, true);
slider.oninput = () => seek(+slider.value);

function change(flag) {
  if (broken === flag) return;
  broken = flag;
  stage = -1;
  $("#broken").setAttribute("aria-pressed", String(flag));
  $("#intact").setAttribute("aria-pressed", String(!flag));
  rows[4].querySelector("small").textContent = flag
    ? "A gap in the trace breaks the electrical path. The OLED shows OPEN."
    : stages[4][1];
  if (t >= 14.7) seek(14.7, true);
  else render();
}
$("#intact").onclick = () => change(false);
$("#broken").onclick = () => change(true);
let resume = false;
$("#specs").onclick = () => {
  resume = playing;
  playing = false;
  render();
  specs.showModal();
};
$("#close").onclick = () => specs.close();
specs.onclick = (e) => {
  if (e.target === specs) {
    let r = specs.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      specs.close();
  }
};
specs.onclose = () => seek(t, resume, stopAt);
const full = $("#full");
if (!document.fullscreenEnabled) full.style.display = "none";
full.onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : $(".layout").requestFullscreen();
document.onfullscreenchange = () => {
  full.title = document.fullscreenElement ? "Exit full screen" : "Full screen";
  full.setAttribute("aria-label", full.title);
};
addEventListener("keydown", (e) => {
  if (
    specs.open ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    e.target.matches("select,input")
  )
    return;
  if (e.code === "Space" && !e.target.matches("button")) {
    e.preventDefault();
    toggle();
  }
  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    seek(t + (e.key === "ArrowLeft" ? -1 : 1));
  }
});
new ResizeObserver(() => {
  resize();
  render();
}).observe(world);
render();
requestAnimationFrame(loop);
