// renderer.js — the WebGL2 renderer: one real 3D pipeline for everything.
// A single lambert-style shader with a warm directional sun, hemisphere
// ambient, distance fog and a travelling-wave water variant. Cameras are
// true perspective cameras looking at a true 3D world.
export function matIdentity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

export function matMultiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

export function matTranslate(x, y, z) {
  const m = matIdentity();
  m[12] = x; m[13] = y; m[14] = z;
  return m;
}

export function matScale(x, y, z) {
  const m = matIdentity();
  m[0] = x; m[5] = y; m[10] = z;
  return m;
}

export function matRotX(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}

export function matRotY(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}

export function matRotZ(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

// Rotation from yaw (about Y), pitch (about X) and roll (about Z), in that
// order, matching the flight model: forward is -Z when all angles are zero.
export function matYawPitchRoll(yaw, pitch, roll) {
  return matMultiply(matRotY(yaw), matMultiply(matRotX(pitch), matRotZ(roll)));
}

export function matPerspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f;
  m[10] = (far + near) / (near - far); m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

export function matLookAt(eye, target, up) {
  const zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let zl = Math.hypot(zx, zy, zz) || 1;
  const z = [zx / zl, zy / zl, zz / zl];
  let xx = up[1] * z[2] - up[2] * z[1], xy = up[2] * z[0] - up[0] * z[2], xz = up[0] * z[1] - up[1] * z[0];
  const xl = Math.hypot(xx, xy, xz) || 1;
  const x = [xx / xl, xy / xl, xz / xl];
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const m = new Float32Array(16);
  m[0] = x[0]; m[4] = x[1]; m[8] = x[2];
  m[1] = y[0]; m[5] = y[1]; m[9] = y[2];
  m[2] = z[0]; m[6] = z[1]; m[10] = z[2];
  m[12] = -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]);
  m[13] = -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]);
  m[14] = -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]);
  m[15] = 1;
  return m;
}

const VERT = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec3 aCol;
uniform mat4 uProj, uView, uModel;
uniform float uTime;
uniform float uWaveAmp;
uniform float uIsWater;
out vec3 vCol;
out vec3 vNorm;
out float vFog;
out float vWave;
void main() {
  vec3 p = aPos;
  float wave = 0.0;
  vec3 n = aNorm;
  if (uIsWater > 0.5) {
    vec4 wp = uModel * vec4(p, 1.0);
    wave = sin(wp.x * 0.021 + uTime * 1.1) * 0.7
         + sin(wp.z * 0.017 - uTime * 0.8) * 0.6
         + sin((wp.x + wp.z) * 0.008 + uTime * 0.5) * 0.9;
    p.y += wave * uWaveAmp;
    float dx = cos(wp.x * 0.021 + uTime * 1.1) * 0.021 * 0.7 * uWaveAmp
             + cos((wp.x + wp.z) * 0.008 + uTime * 0.5) * 0.008 * 0.9 * uWaveAmp;
    float dz = cos(wp.z * 0.017 - uTime * 0.8) * 0.017 * 0.6 * uWaveAmp
             + cos((wp.x + wp.z) * 0.008 + uTime * 0.5) * 0.008 * 0.9 * uWaveAmp;
    n = normalize(vec3(-dx, 1.0, -dz));
  }
  vec4 world = uModel * vec4(p, 1.0);
  vec4 view = uView * world;
  gl_Position = uProj * view;
  vCol = aCol;
  vNorm = normalize(mat3(uModel) * n);
  vFog = clamp((-view.z - 120.0) / 5200.0, 0.0, 1.0);
  vWave = wave;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec3 vCol;
in vec3 vNorm;
in float vFog;
in float vWave;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uFogColor;
uniform float uEmissive;
uniform float uAlpha;
uniform float uIsWater;
uniform float uGlint;
uniform float uFlash;
uniform float uNoFog;
out vec4 fragColor;
void main() {
  vec3 n = normalize(vNorm);
  float diff = max(dot(n, normalize(uSunDir)), 0.0);
  vec3 light = uAmbient + uSunColor * diff + uSunColor * uFlash;
  vec3 col = vCol * light;
  if (uIsWater > 0.5) {
    float crest = clamp(vWave * 0.5 + 0.5, 0.0, 1.0);
    col = mix(col, vec3(0.45, 0.65, 0.72), crest * 0.55);
    float glint = pow(max(dot(n, normalize(uSunDir)), 0.0), 24.0) * uGlint;
    col += vec3(1.0, 0.85, 0.55) * glint;
  }
  // Emissive is a straight blend toward the raw vertex colour: at 1 the
  // surface is unlit (sky, sun, rings), at 0 it is fully lit.
  col = mix(col, vCol, uEmissive);
  col = mix(col, uFogColor, vFog * 0.85 * (1.0 - uNoFog));
  fragColor = vec4(col, uAlpha);
}`;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!this.gl) throw new Error('WebGL2 unavailable');
    const gl = this.gl;
    const vs = this.compile(gl.VERTEX_SHADER, VERT);
    const fs = this.compile(gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('shader link: ' + gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    this.prog = prog;
    this.u = {};
    for (const name of ['uProj', 'uView', 'uModel', 'uTime', 'uWaveAmp', 'uIsWater', 'uSunDir', 'uSunColor', 'uAmbient', 'uFogColor', 'uEmissive', 'uAlpha', 'uGlint', 'uFlash', 'uNoFog']) {
      this.u[name] = gl.getUniformLocation(prog, name);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.buffers = new Map();
  }

  compile(type, src) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(sh));
    return sh;
  }

  upload(name, mesh) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const count = mesh.pos.length / 3;
    const interleaved = new Float32Array(count * 9);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) {
        interleaved[i * 9 + k] = mesh.pos[i * 3 + k];
        interleaved[i * 9 + 3 + k] = mesh.norm[i * 3 + k];
        interleaved[i * 9 + 6 + k] = mesh.col[i * 3 + k];
      }
    }
    gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 24);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.buffers.set(name, { vao, vbo, ibo, count: mesh.idx.length });
    return name;
  }

  // A mesh whose vertices change every frame (tracers, smoke, spray).
  // The old GPU buffers are deleted first so a per-frame rebuild leaks nothing.
  uploadDynamic(name, mesh) {
    const old = this.buffers.get(name);
    if (old) {
      this.gl.deleteVertexArray(old.vao);
      this.gl.deleteBuffer(old.vbo);
      this.gl.deleteBuffer(old.ibo);
      this.buffers.delete(name);
    }
    return this.upload(name, mesh);
  }

  draw(name, model, opts = {}) {
    const gl = this.gl;
    const b = this.buffers.get(name);
    if (!b) return;
    gl.uniformMatrix4fv(this.u.uModel, false, model);
    gl.uniform1f(this.u.uEmissive, opts.emissive || 0);
    gl.uniform1f(this.u.uAlpha, opts.alpha === undefined ? 1 : opts.alpha);
    gl.uniform1f(this.u.uIsWater, opts.water ? 1 : 0);
    gl.uniform1f(this.u.uGlint, opts.glint || 0);
    gl.uniform1f(this.u.uNoFog, opts.fogOff ? 1 : 0);
    gl.bindVertexArray(b.vao);
    gl.drawElements(gl.TRIANGLES, b.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }

  beginFrame(w, h, proj, view, env, time, flash) {
    const gl = this.gl;
    gl.viewport(0, 0, w, h);
    gl.clearColor(env.fog[0], env.fog[1], env.fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(this.u.uProj, false, proj);
    gl.uniformMatrix4fv(this.u.uView, false, view);
    gl.uniform1f(this.u.uTime, time);
    gl.uniform1f(this.u.uWaveAmp, env.waveAmp || 1.6);
    gl.uniform3fv(this.u.uSunDir, env.sunDir);
    gl.uniform3fv(this.u.uSunColor, env.sunColor);
    gl.uniform3fv(this.u.uAmbient, env.ambient);
    gl.uniform3fv(this.u.uFogColor, env.fog);
    gl.uniform1f(this.u.uFlash, flash || 0);
  }
}
