// Upscales video frames with WebGL2: AMD FidelityFX Super Resolution 1.0.
// Two passes: EASU enlarges the frame, following the direction of edges so
// they stay smooth and sharp; RCAS then sharpens it, less where it's noisy.
// Loaded on first use.

// How much RCAS sharpens, from 0 to 1.
const SHARPNESS = 0.85;

// WebGL without a GPU: far too slow for video.
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|basic render/i;

// One triangle that covers the viewport.
const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const EASU = `#version 300 es
precision highp float;
uniform highp sampler2D source;
uniform vec4 rect; // the whole video in output pixels: left, bottom, size
out vec4 color;

vec3 fetch(ivec2 p) {
  return texelFetch(source, clamp(p, ivec2(0), textureSize(source, 0) - 1), 0).rgb;
}
float luma(vec3 c) { return 0.5 * c.r + c.g + 0.5 * c.b; }

// Adds the edge direction and strength around one of the four nearest
// pixels (c), from its neighbours above, left, right and below.
void analyse(inout vec2 dir, inout float len, float w,
             float a, float b, float c, float d, float e) {
  vec2 delta = vec2(d - b, e - a);
  vec2 peak = max(abs(vec2(d, e) - c), abs(c - vec2(b, a)));
  vec2 strength = clamp(abs(delta) / max(peak, vec2(1.0 / 32768.0)), 0.0, 1.0);
  dir += delta * w;
  len += dot(strength, strength) * w;
}

// Adds one pixel, weighted by a Lanczos-like kernel turned along the edge.
void tap(inout vec3 sum, inout float weight, vec2 offset,
         vec2 dir, vec2 len, float lobe, float limit, vec3 c) {
  vec2 v = vec2(dot(offset, dir), dot(offset, vec2(-dir.y, dir.x))) * len;
  float d2 = min(dot(v, v), limit);
  float wb = 0.4 * d2 - 1.0;
  float wa = lobe * d2 - 1.0;
  float w = (1.5625 * wb * wb - 0.5625) * wa * wa;
  sum += c * w;
  weight += w;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - rect.xy) / rect.zw;
  uv.y = 1.0 - uv.y; // the first row of the texture is the top of the video
  vec2 pp = uv * vec2(textureSize(source, 0)) - 0.5;
  ivec2 ip = ivec2(floor(pp));
  pp = fract(pp);

  //   b c
  // e f g h
  // i j k l
  //   n o
  vec3 b = fetch(ip + ivec2(0, -1)), c = fetch(ip + ivec2(1, -1));
  vec3 e = fetch(ip + ivec2(-1, 0)), f = fetch(ip);
  vec3 g = fetch(ip + ivec2(1, 0)), h = fetch(ip + ivec2(2, 0));
  vec3 i = fetch(ip + ivec2(-1, 1)), j = fetch(ip + ivec2(0, 1));
  vec3 k = fetch(ip + ivec2(1, 1)), l = fetch(ip + ivec2(2, 1));
  vec3 n = fetch(ip + ivec2(0, 2)), o = fetch(ip + ivec2(1, 2));
  float bL = luma(b), cL = luma(c), eL = luma(e), fL = luma(f);
  float gL = luma(g), hL = luma(h), iL = luma(i), jL = luma(j);
  float kL = luma(k), lL = luma(l), nL = luma(n), oL = luma(o);

  vec2 dir = vec2(0.0);
  float len = 0.0;
  analyse(dir, len, (1.0 - pp.x) * (1.0 - pp.y), bL, eL, fL, gL, jL);
  analyse(dir, len, pp.x * (1.0 - pp.y), cL, fL, gL, hL, kL);
  analyse(dir, len, (1.0 - pp.x) * pp.y, fL, iL, jL, kL, nL);
  analyse(dir, len, pp.x * pp.y, gL, jL, kL, lL, oL);

  float d2 = dot(dir, dir);
  dir = d2 < 1.0 / 32768.0 ? vec2(1.0, 0.0) : dir / sqrt(d2);
  len = 0.25 * len * len;
  float stretch = 1.0 / max(abs(dir.x), abs(dir.y));
  vec2 len2 = vec2(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len);
  float lobe = 0.5 - 0.29 * len;
  float limit = 1.0 / lobe;

  vec3 sum = vec3(0.0);
  float weight = 0.0;
  tap(sum, weight, vec2(0, -1) - pp, dir, len2, lobe, limit, b);
  tap(sum, weight, vec2(1, -1) - pp, dir, len2, lobe, limit, c);
  tap(sum, weight, vec2(-1, 0) - pp, dir, len2, lobe, limit, e);
  tap(sum, weight, vec2(0, 0) - pp, dir, len2, lobe, limit, f);
  tap(sum, weight, vec2(1, 0) - pp, dir, len2, lobe, limit, g);
  tap(sum, weight, vec2(2, 0) - pp, dir, len2, lobe, limit, h);
  tap(sum, weight, vec2(-1, 1) - pp, dir, len2, lobe, limit, i);
  tap(sum, weight, vec2(0, 1) - pp, dir, len2, lobe, limit, j);
  tap(sum, weight, vec2(1, 1) - pp, dir, len2, lobe, limit, k);
  tap(sum, weight, vec2(2, 1) - pp, dir, len2, lobe, limit, l);
  tap(sum, weight, vec2(0, 2) - pp, dir, len2, lobe, limit, n);
  tap(sum, weight, vec2(1, 2) - pp, dir, len2, lobe, limit, o);
  // Within the range of the four nearest pixels, so edges don't ring.
  vec3 low = min(min(f, g), min(j, k)), high = max(max(f, g), max(j, k));
  color = vec4(clamp(sum / weight, low, high), 1.0);
}`;

// Fits the network's enlargement, which is always twice the video's size, to
// a smaller size: bilinear, or the average of 2×2 pixels for half the size.
const SHRINK = `#version 300 es
precision highp float;
uniform highp sampler2D source;
uniform vec4 rect;
out vec4 color;
void main() {
  vec2 uv = (gl_FragCoord.xy - rect.xy) / rect.zw;
  uv.y = 1.0 - uv.y;
  vec2 size = vec2(textureSize(source, 0));
  vec2 pp = uv * size - 0.5;
  ivec2 ip = ivec2(floor(pp)), last = ivec2(size) - 1;
  vec2 f = fract(pp);
  vec3 a = texelFetch(source, clamp(ip, ivec2(0), last), 0).rgb;
  vec3 b = texelFetch(source, clamp(ip + ivec2(1, 0), ivec2(0), last), 0).rgb;
  vec3 c = texelFetch(source, clamp(ip + ivec2(0, 1), ivec2(0), last), 0).rgb;
  vec3 d = texelFetch(source, clamp(ip + 1, ivec2(0), last), 0).rgb;
  color = vec4(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), 1.0);
}`;

// Writes the size of a texture as a colour: two bytes for each side.
const MEASURE = `#version 300 es
precision highp float;
uniform highp sampler2D source;
out vec4 color;
void main() {
  ivec2 size = textureSize(source, 0);
  color = vec4(size.x >> 8, size.x & 255, size.y >> 8, size.y & 255) / 255.0;
}`;

const RCAS = `#version 300 es
precision highp float;
uniform highp sampler2D source;
uniform vec4 bounds; // the visible part of the video: left, bottom, right, top
uniform float sharpness;
out vec4 color;

vec3 fetch(ivec2 offset) {
  ivec2 p = ivec2(gl_FragCoord.xy) + offset;
  return texelFetch(source, clamp(p, ivec2(bounds.xy), ivec2(bounds.zw) - 1), 0).rgb;
}
float luma(vec3 c) { return 0.5 * c.r + c.g + 0.5 * c.b; }

void main() {
  vec3 b = fetch(ivec2(0, 1)), d = fetch(ivec2(-1, 0)), e = fetch(ivec2(0));
  vec3 f = fetch(ivec2(1, 0)), h = fetch(ivec2(0, -1));
  vec3 low = min(min(b, d), min(f, h)), high = max(max(b, d), max(f, h));
  // The most sharpening that doesn't clip.
  vec3 hitMin = min(low, e) / max(4.0 * high, vec3(1.0 / 32768.0));
  vec3 hitMax = (1.0 - max(high, e)) / min(4.0 * low - 4.0, vec3(-1.0 / 32768.0));
  vec3 lobes = max(-hitMin, hitMax);
  float lobe = max(-0.1875, min(max(lobes.r, max(lobes.g, lobes.b)), 0.0));
  // Less for a pixel that stands out from all its neighbours: likely noise.
  float bL = luma(b), dL = luma(d), eL = luma(e), fL = luma(f), hL = luma(h);
  float range = max(max(max(bL, dL), max(fL, hL)), eL)
              - min(min(min(bL, dL), min(fL, hL)), eL);
  float noise = abs(0.25 * (bL + dL + fL + hL) - eL) / max(range, 1.0 / 32768.0);
  lobe *= sharpness * (1.0 - 0.5 * clamp(noise, 0.0, 1.0));
  color = vec4((lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0), 1.0);
}`;

function createProgram(gl, fragment) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program) || 'Shader error');
  return program;
}

function createTexture(gl) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
    [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ])
    gl.texParameteri(gl.TEXTURE_2D, name, value);
  return texture;
}

/*! The EASU and RCAS shaders are ported from AMD FidelityFX Super Resolution
 * 1.0 (https://github.com/GPUOpen-Effects/FidelityFX-FSR).
 * Copyright (c) 2021 Advanced Micro Devices, Inc. All rights reserved.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 */
export class Upscaler {
  #gl;
  #easu;
  #rcas;
  #shrink;
  #measure;
  #network = null;
  #frameSize = null;
  #uniforms;
  #frame;
  #enlarged;
  #framebuffer;
  #width = 0;
  #height = 0;
  #fence = null;

  // Returns an upscaler that draws on `canvas`, or null without a GPU.
  static create(canvas) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      depth: false,
      failIfMajorPerformanceCaveat: true,
      powerPreference: 'high-performance',
    });
    if (!gl || gl.isContextLost()) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = gl.getParameter(
      info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER,
    );
    if (SOFTWARE_RENDERER.test(name)) return null;
    try {
      return new Upscaler(gl);
    } catch {
      return null;
    }
  }

  constructor(gl) {
    this.#gl = gl;
    this.#easu = createProgram(gl, EASU);
    this.#rcas = createProgram(gl, RCAS);
    this.#shrink = createProgram(gl, SHRINK);
    this.#measure = createProgram(gl, MEASURE);
    this.#uniforms = {
      rect: gl.getUniformLocation(this.#easu, 'rect'),
      shrinkRect: gl.getUniformLocation(this.#shrink, 'rect'),
      bounds: gl.getUniformLocation(this.#rcas, 'bounds'),
      sharpness: gl.getUniformLocation(this.#rcas, 'sharpness'),
    };
    this.#frame = createTexture(gl);
    this.#enlarged = createTexture(gl);
    this.#framebuffer = gl.createFramebuffer();
  }

  // Loads the neural network (see ./neural/network.js) from its weights.
  // Returns whether the graphics card can run it.
  setNetwork(NeuralNetwork, weights) {
    this.#network ??= NeuralNetwork.create(this.#gl, weights);
    return this.#network !== null;
  }

  get hasNetwork() {
    return this.#network !== null;
  }

  releaseNetwork() {
    this.#network?.release();
  }

  // Whether the GPU is still busy with the frame drawn before.
  get busy() {
    const gl = this.#gl;
    return Boolean(
      this.#fence &&
      gl.getSyncParameter(this.#fence, gl.SYNC_STATUS) === gl.UNSIGNALED,
    );
  }

  #resize(width, height) {
    if (width === this.#width && height === this.#height) return;
    const gl = this.#gl;
    this.#width = gl.canvas.width = width;
    this.#height = gl.canvas.height = height;
    gl.bindTexture(gl.TEXTURE_2D, this.#enlarged);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#framebuffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.#enlarged,
      0,
    );
  }

  // Another video may have another frame size.
  resetSource() {
    this.#frameSize = null;
  }

  // The size of the frame's texture. That isn't always videoWidth by
  // videoHeight: anamorphic videos (many DVD rips) are stored narrower or
  // wider than they show. Only a shader can tell, and reading its answer
  // makes the browser wait for the GPU, so it's done once per video.
  // Uses the framebuffer of #resize(), which is at least one pixel.
  #measureFrame({ videoWidth, videoHeight }) {
    const known = this.#frameSize;
    if (known?.videoWidth === videoWidth && known.videoHeight === videoHeight)
      return known;
    const gl = this.#gl;
    const bytes = new Uint8Array(4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#framebuffer);
    gl.viewport(0, 0, 1, 1);
    gl.useProgram(this.#measure);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    this.#frameSize = {
      videoWidth,
      videoHeight,
      width: bytes[0] * 256 + bytes[1],
      height: bytes[2] * 256 + bytes[3],
    };
    return this.#frameSize;
  }

  // Draws the video's current frame, laid out by videoLayout(). With `neural`
  // the network doubles it first; FSR then only does what is left.
  draw(video, { width, height, rect }, { neural = false } = {}) {
    const gl = this.#gl;
    this.#resize(width, height);
    const left = Math.max(0, rect.x);
    const bottom = Math.max(0, rect.y);
    const right = Math.min(width, rect.x + rect.width);
    const top = Math.min(height, rect.y + rect.height);

    gl.bindTexture(gl.TEXTURE_2D, this.#frame);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    let frame = this.#frame;
    let shrink = false;
    if (neural) {
      const size = this.#measureFrame(video);
      frame = this.#network.run(frame, size.width, size.height);
      shrink = rect.width <= size.width * 2 && rect.height <= size.height * 2;
    }

    gl.bindTexture(gl.TEXTURE_2D, frame);
    gl.viewport(left, bottom, right - left, top - bottom);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#framebuffer);
    gl.useProgram(shrink ? this.#shrink : this.#easu);
    gl.uniform4f(
      shrink ? this.#uniforms.shrinkRect : this.#uniforms.rect,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // The black bars stay transparent: the page shows there.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, this.#enlarged);
    gl.useProgram(this.#rcas);
    gl.uniform4f(this.#uniforms.bounds, left, bottom, right, top);
    // The network's picture is sharp already.
    gl.uniform1f(this.#uniforms.sharpness, neural ? 0 : SHARPNESS);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (this.#fence) gl.deleteSync(this.#fence);
    this.#fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }
}
