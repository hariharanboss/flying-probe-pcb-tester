// CPU drawing path for local viewers that have disabled WebGL.
function softwareRenderer(T) {
  const domElement = document.createElement("canvas"),
    ctx = domElement.getContext("2d"),
    textures = new WeakMap(),
    materials = new WeakMap(),
    frustum = new T.Frustum(),
    vp = new T.Matrix4(),
    mvp = new T.Matrix4(),
    nm = new T.Matrix3(),
    norm = new T.Vector3(),
    sun = new T.Vector3(0.41, 0.81, 0.42).normalize(),
    backlight = new T.Vector3(-0.65, 0.55, -0.52);
  let W, H, frame, data, depth;
  function setSize(w, h) {
    const scale = Math.min(1.35, Math.sqrt(840000 / (w * h)));
    W = domElement.width = Math.max(1, Math.round(w * scale));
    H = domElement.height = Math.max(1, Math.round(h * scale));
    frame = ctx.createImageData(W, H);
    data = frame.data;
    depth = new Float32Array(W * H);
  }
  function color(m) {
    if (!materials.has(m)) {
      let c = m.color.clone();
      if (m.emissive)
        c.add(m.emissive.clone().multiplyScalar(m.emissiveIntensity));
      c.convertLinearToSRGB();
      materials.set(m, [c.r * 255, c.g * 255, c.b * 255]);
    }
    return materials.get(m);
  }
  function texture(map) {
    if (!map) return null;
    if (!textures.has(map)) {
      let c = map.image;
      textures.set(
        map,
        c.getContext("2d").getImageData(0, 0, c.width, c.height),
      );
    }
    return textures.get(map);
  }
  function drawMesh(o) {
    let m = o.material,
      g = o.geometry;
    if (m.opacity < 0.01 || (m.map && m.transparent)) return;
    let pos = g.attributes.position.array,
      normal = g.attributes.normal.array,
      idx = g.index?.array,
      uv = g.attributes.uv?.array,
      tex = texture(m.map),
      count = idx ? idx.length : pos.length / 3;
    let v = (g.userData.projections ??= new Float32Array(pos.length));
    let a = mvp.multiplyMatrices(vp, o.matrixWorld).elements;
    nm.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < pos.length; i += 3) {
      let x = pos[i],
        y = pos[i + 1],
        z = pos[i + 2],
        d = a[3] * x + a[7] * y + a[11] * z + a[15],
        q = d > 1 ? 1 / d : -1;
      v[i] = ((1 + (a[0] * x + a[4] * y + a[8] * z + a[12]) * q) * W) / 2;
      v[i + 1] = ((1 - (a[1] * x + a[5] * y + a[9] * z + a[13]) * q) * H) / 2;
      v[i + 2] = q;
    }
    const [r, gr, b] = color(m),
      alpha = m.opacity;
    for (let i = 0; i < count; i += 3) {
      const A = 3 * (idx ? idx[i] : i),
        B = 3 * (idx ? idx[i + 1] : i + 1),
        C = 3 * (idx ? idx[i + 2] : i + 2);
      let x = v[A],
        y = v[A + 1],
        z = v[A + 2],
        x1 = v[B],
        y1 = v[B + 1],
        z1 = v[B + 2],
        x2 = v[C],
        y2 = v[C + 1],
        z2 = v[C + 2];
      if (z < 0 || z1 < 0 || z2 < 0) continue;
      let X = x1 - x,
        Y = y1 - y,
        U = x2 - x,
        V = y2 - y,
        det = X * V - Y * U;
      if (det >= -0.015) continue;
      let l = Math.max(0, Math.ceil(Math.min(x, x1, x2))),
        right = Math.min(W - 1, Math.floor(Math.max(x, x1, x2))),
        top = Math.max(0, Math.ceil(Math.min(y, y1, y2))),
        bt = Math.min(H - 1, Math.floor(Math.max(y, y1, y2)));
      if (l > right || bt < top) continue;
      norm.fromArray(normal, A).applyMatrix3(nm).normalize();
      let f = m.isMeshBasicMaterial
        ? 1
        : 0.58 +
          0.54 * Math.max(0, norm.dot(sun)) +
          0.35 * Math.max(0, norm.dot(backlight));
      let R = r * f,
        G = gr * f,
        Blu = b * f;
      let ds = V / det,
        dt = -Y / det,
        sy = -U / det,
        ty = X / det;
      for (let py = top; py <= bt; py++) {
        let s = (l - x) * ds + (py - y) * sy,
          t = (l - x) * dt + (py - y) * ty;
        for (let px = l; px <= right; px++, s += ds, t += dt) {
          let u = 1 - s - t;
          if (u < -0.00001 || s < -0.00001 || t < -0.00001) continue;
          let k = py * W + px,
            q = z * u + z1 * s + z2 * t;
          if (q < depth[k]) continue;
          let j = k * 4;
          if (tex) {
            let i1 = (A / 3) * 2,
              i2 = (B / 3) * 2,
              i3 = (C / 3) * 2;
            let tx = Math.min(
                tex.width - 1,
                Math.max(
                  0,
                  Math.floor(
                    (tex.width *
                      (uv[i1] * z * u + uv[i2] * z1 * s + uv[i3] * z2 * t)) /
                      q,
                  ),
                ),
              ),
              ty0 = Math.min(
                tex.height - 1,
                Math.max(
                  0,
                  Math.floor(
                    tex.height *
                      (1 -
                        (uv[i1 + 1] * z * u +
                          uv[i2 + 1] * z1 * s +
                          uv[i3 + 1] * z2 * t) /
                          q),
                  ),
                ),
              );
            let p = (ty0 * tex.width + tx) * 4;
            R = tex.data[p];
            G = tex.data[p + 1];
            Blu = tex.data[p + 2];
          }
          if (alpha >= 1) {
            data[j] = R;
            data[j + 1] = G;
            data[j + 2] = Blu;
            data[j + 3] = 255;
            depth[k] = q;
          } else {
            let w = (data[j + 3] / 255) * (1 - alpha),
              tot = w + alpha;
            data[j] = (data[j] * w + alpha * R) / tot;
            data[j + 1] = (data[j + 1] * w + alpha * G) / tot;
            data[j + 2] = (data[j + 2] * w + alpha * Blu) / tot;
            data[j + 3] = tot * 255;
          }
        }
      }
    }
  }
  function lines(o) {
    let p = o.geometry.attributes.position.array,
      a = mvp.multiplyMatrices(vp, o.matrixWorld).elements;
    for (let i = 0; i < p.length; i += 6) {
      let x = p[i],
        y = p[i + 1],
        z = p[i + 2],
        d = a[3] * x + a[7] * y + a[11] * z + a[15],
        x2 = p[i + 3],
        y2 = p[i + 4],
        z2 = p[i + 5],
        d2 = a[3] * x2 + a[7] * y2 + a[11] * z2 + a[15];
      if (d < 3 || d2 < 3) continue;
      let X = ((1 + (a[0] * x + a[4] * y + a[8] * z + a[12]) / d) * W) / 2,
        Y = ((1 - (a[1] * x + a[5] * y + a[9] * z + a[13]) / d) * H) / 2,
        U = ((1 + (a[0] * x2 + a[4] * y2 + a[8] * z2 + a[12]) / d2) * W) / 2,
        V = ((1 - (a[1] * x2 + a[5] * y2 + a[9] * z2 + a[13]) / d2) * H) / 2;
      let len = Math.min(
        2800,
        Math.ceil(Math.max(Math.abs(U - X), Math.abs(V - Y))),
      );
      for (let j = 0; j <= len; j++) {
        let t = j / len,
          x = Math.round(X + (U - X) * t),
          y = Math.round(Y + (V - Y) * t);
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        let k = y * W + x;
        if ((1 - t) / d + t / d2 < depth[k]) continue;
        data[k * 4] = 147;
        data[k * 4 + 1] = 224;
        data[k * 4 + 2] = 248;
        data[k * 4 + 3] = 195;
      }
    }
  }
  function render(scene, cam) {
    scene.updateMatrixWorld();
    cam.updateMatrixWorld();
    data.fill(0);
    depth.fill(0);
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    let trans = [],
      edges = [];
    scene.traverseVisible((o) => {
      if (
        !o.layers.test(cam.layers) ||
        !o.geometry ||
        !frustum.intersectsObject(o)
      )
        return;
      if (o.isLineSegments) edges.push(o);
      else if (o.isMesh) {
        if (o.material.transparent) trans.push(o);
        else drawMesh(o);
      }
    });
    trans.forEach(drawMesh);
    edges.forEach(lines);
    ctx.putImageData(frame, 0, 0);
  }
  return { domElement, render, setSize, setPixelRatio() {} };
}
