// Doubles the size of a video frame with a small neural network, as WebGL2
// fragment shaders: WebSR's cnn-s, a convolutional network with the design of
// Anime4K's "Upscale CNN x2 L", trained on more kinds of video.
//
// Seven 3×3 convolutions of 8 channels (two RGBA textures) each; the last
// step reads all of them, and predicts what to add to a bicubic enlargement.
// The weights (cnn-s.bin) are constants in the shaders: that is faster than
// uniforms, and there are more than some graphics cards allow.

const CONVOLUTIONS = 7;
// The neighbours of a pixel, in the order of the weights.
const OFFSETS = [-1, 0, 1].flatMap(x => [-1, 0, 1].map(y => [x, y]));

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const HEADER = `#version 300 es
precision highp float;
precision highp sampler2D;
vec4 fetch(sampler2D source, ivec2 offset) {
  ivec2 p = ivec2(gl_FragCoord.xy) + offset;
  return texelFetch(source, clamp(p, ivec2(0), textureSize(source, 0) - 1), 0);
}
`;

// The weights file: "A4K\0", a version and the number of layers; then for
// each layer its name, the number of weights and biases, and their values.
export function parseWeights(buffer) {
  const view = new DataView(buffer);
  let offset = 0;
  const uint = () => view.getUint32((offset += 4) - 4, true);
  const floats = count =>
    Array.from({ length: count }, () =>
      view.getFloat32((offset += 4) - 4, true),
    );
  if (uint() !== 0x4b3441 || uint() !== 1)
    throw new Error('Unknown neural network format');
  const layers = {};
  for (let count = uint(); count > 0; count--) {
    const length = uint();
    const name = new TextDecoder().decode(
      new Uint8Array(buffer, offset, length),
    );
    offset += length;
    const weights = uint();
    const biases = uint();
    layers[name] = { weights: floats(weights), bias: floats(biases) };
  }
  return layers;
}

// Read with texelFetch(), so without filtering.
function createTexture(gl) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  return texture;
}

const literals = values => values.map(v => v.toExponential(7)).join(',');
const vec4 = values => `vec4(${literals(values)})`;
// The 4×4 matrix at `index`.
const mat4 = ({ weights }, index) =>
  `mat4(${literals(weights.slice(index * 16, index * 16 + 16))})`;

const outputs = count =>
  Array.from(
    { length: count },
    (_, i) => `layout(location = ${i}) out vec4 o${i};\n`,
  ).join('');

// From the RGB frame to the first 8 channels.
function firstShader(layers) {
  let body = '';
  OFFSETS.forEach(([x, y], i) => {
    body += `p = fetch(frame, ivec2(${x}, ${y}));\n`;
    layers.forEach((layer, o) => (body += `o${o} += ${mat4(layer, i)} * p;\n`));
  });
  return `${HEADER}uniform sampler2D frame;
${outputs(2)}void main() {
vec4 p;
o0 = ${vec4(layers[0].bias)};
o1 = ${vec4(layers[1].bias)};
${body}}`;
}

// From 8 channels to the next 8. Positive and negative values have their own
// weights (CReLU).
function convolutionShader(layers) {
  let body = '';
  OFFSETS.forEach(([x, y], i) => {
    for (const s of [0, 1]) {
      body += `p = fetch(s${s}, ivec2(${x}, ${y}));
a = max(p, 0.0); b = max(-p, 0.0);\n`;
      layers.forEach((layer, o) => {
        body += `o${o} += ${mat4(layer, i + s * 9)} * a + ${mat4(layer, i + s * 9 + 18)} * b;\n`;
      });
    }
  });
  return `${HEADER}uniform sampler2D s0, s1;
${outputs(2)}void main() {
vec4 p, a, b;
o0 = ${vec4(layers[0].bias)};
o1 = ${vec4(layers[1].bias)};
${body}}`;
}

// From all convolutions to the correction for the 2×2 pixels that replace
// each pixel: one output per colour.
function lastShader(layers) {
  let body = '';
  for (let i = 0; i < CONVOLUTIONS * 2; i++) {
    // Per convolution: positive for both textures, then negative.
    const index = Math.floor(i / 2) * 4 + (i % 2);
    body += `p = fetch(s${i}, ivec2(0));
a = max(p, 0.0); b = max(-p, 0.0);\n`;
    layers.forEach((layer, o) => {
      body += `o${o} += ${mat4(layer, index)} * a + ${mat4(layer, index + 2)} * b;\n`;
    });
  }
  const samplers = Array.from(
    { length: CONVOLUTIONS * 2 },
    (_, i) => `uniform sampler2D s${i};\n`,
  ).join('');
  return `${HEADER}${samplers}${outputs(3)}void main() {
vec4 p, a, b;
${layers.map((layer, o) => `o${o} = ${vec4(layer.bias)};\n`).join('')}${body}}`;
}

// The bicubic (Catmull-Rom) enlargement plus the correction. Each output
// pixel lies a quarter pixel from the middle of its source pixel, so the
// bicubic weights are constants, mirrored for the right and lower half.
const COMBINE = `${HEADER}uniform sampler2D frame, red, green, blue;
out vec4 color;
void main() {
  ivec2 position = ivec2(gl_FragCoord.xy);
  ivec2 p = position / 2;
  ivec2 half2 = position - p * 2;
  ivec2 side = half2 * 2 - 1;
  ivec2 last = textureSize(frame, 0) - 1;
  // For the pixel itself, its nearest neighbour, the next, and the opposite.
  const float w[4] = float[4](0.8671875, 0.2265625, -0.0234375, -0.0703125);
  const int at[4] = int[4](0, 1, 2, -1);
  vec3 sum = vec3(0.0);
  for (int y = 0; y < 4; y++)
    for (int x = 0; x < 4; x++)
      sum += w[x] * w[y] *
        texelFetch(frame, clamp(p + side * ivec2(at[x], at[y]), ivec2(0), last), 0).rgb;
  int i = half2.x + half2.y * 2;
  color = vec4(sum + vec3(texelFetch(red, p, 0)[i], texelFetch(green, p, 0)[i],
                          texelFetch(blue, p, 0)[i]), 1.0);
}`;

/*! The neural network and its weights (cnn-s.bin) are from WebSR
 * (https://github.com/sb2702/websr, https://github.com/sb2702/websr-webgl),
 * its design from Anime4K (https://github.com/bloc97/Anime4K).
 * MIT License
 * Copyright (c) 2023, 2025-2026 Sam Bhattacharyya
 * Copyright (c) 2019 bloc97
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
export class NeuralNetwork {
  #gl;
  #passes;
  #width = 0;
  #height = 0;

  // Returns the network, or null if the graphics card can't run it.
  static create(gl, buffer) {
    if (!gl.getExtension('EXT_color_buffer_float')) return null;
    return new NeuralNetwork(gl, parseWeights(buffer));
  }

  // Each pass draws to its own textures, from those of the passes before.
  constructor(gl, layers) {
    this.#gl = gl;
    const pair = name => [layers[name], layers[`${name}1`]];
    const passes = [this.#pass(firstShader(pair('conv2d_tf')), ['frame'], 2)];
    for (let i = 1; i < CONVOLUTIONS; i++)
      passes.push(
        this.#pass(
          convolutionShader(pair(`conv2d_${i}_tf`)),
          ['s0', 's1'],
          2,
          passes[i - 1].textures,
        ),
      );
    const last = this.#pass(
      lastShader([
        layers.conv2d_last_tf,
        layers.conv2d_last_tf1,
        layers.conv2d_last_tf2,
      ]),
      Array.from({ length: CONVOLUTIONS * 2 }, (_, i) => `s${i}`),
      3,
      passes.flatMap(pass => pass.textures),
    );
    const combine = this.#pass(
      COMBINE,
      ['red', 'green', 'blue', 'frame'],
      1,
      last.textures,
      { scale: 2, format: gl.RGBA8 },
    );
    this.#passes = [...passes, last, combine];
    // Compiled at the same time; only now wait for the results.
    for (const { program, samplers } of this.#passes) {
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw new Error(gl.getProgramInfoLog(program) || 'Shader error');
      gl.useProgram(program);
      samplers.forEach((name, unit) =>
        gl.uniform1i(gl.getUniformLocation(program, name), unit),
      );
    }
  }

  #pass(
    fragment,
    samplers,
    outputCount,
    inputs = [],
    { scale = 1, format = this.#gl.RGBA16F } = {},
  ) {
    const gl = this.#gl;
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
    return {
      program,
      samplers,
      inputs,
      scale,
      format,
      textures: Array.from({ length: outputCount }, () => createTexture(gl)),
      framebuffer: gl.createFramebuffer(),
    };
  }

  #resize(width, height) {
    if (width === this.#width && height === this.#height) return;
    const gl = this.#gl;
    this.#width = width;
    this.#height = height;
    for (const { scale, format, textures, framebuffer } of this.#passes) {
      const type = format === gl.RGBA8 ? gl.UNSIGNED_BYTE : gl.HALF_FLOAT;
      const size = [width * scale, height * scale];
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      const attachments = textures.map((texture, i) => {
        const attachment = gl.COLOR_ATTACHMENT0 + i;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          format,
          ...size,
          0,
          gl.RGBA,
          type,
          null,
        );
        gl.framebufferTexture2D(
          gl.FRAMEBUFFER,
          attachment,
          gl.TEXTURE_2D,
          texture,
          0,
        );
        return attachment;
      });
      gl.drawBuffers(attachments);
    }
  }

  // Frees the textures: they take much more memory than the video's frames.
  release() {
    this.#resize(1, 1);
  }

  // Returns a texture with the frame at twice its size.
  run(frame, width, height) {
    const gl = this.#gl;
    this.#resize(width, height);
    for (const { program, inputs, scale, framebuffer } of this.#passes) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.viewport(0, 0, width * scale, height * scale);
      gl.useProgram(program);
      // The first and the last pass also read the frame, after their inputs.
      [...inputs, frame].forEach((texture, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.activeTexture(gl.TEXTURE0);
    return this.#passes.at(-1).textures[0];
  }
}
