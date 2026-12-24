const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2. - 1., 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
uniform vec2 pointer;
in vec2 uv;
out vec4 color;

float grain(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float surfaceNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(grain(i), grain(i + vec2(1., 0.)), f.x),
    mix(grain(i + vec2(0., 1.)), grain(i + 1.), f.x), f.y);
}

void main() {
  vec2 p = (uv - .5) * vec2(.76, 1.);
  vec2 tilt = (pointer - .5) * vec2(1.35, 1.15);
  float paper = surfaceNoise(p * vec2(105., 168.));
  float fibers = surfaceNoise(vec2(p.x * 32. + p.y * 19., p.y * 210.));
  float tooth = paper * .67 + fibers * .33;
  vec2 relief = vec2(paper - .5, fibers - .5) * .075;
  vec3 n = normalize(vec3(p * .45 - tilt * .68 + relief, 1.));
  vec3 v = normalize(vec3(p * -.8, 1.));
  vec3 h = normalize(v + normalize(vec3(-.25, .48, .85)));
  float facing = max(dot(n, h), 0.);
  vec2 bands = normalize(vec2(.86, .51) + tilt * .42);
  float across = dot(p - tilt * .34, bands);
  float wavelength = across * 2.5 + tilt.x * .85 - tilt.y * .32 + (tooth - .5) * .013;
  vec3 spectrum = .59 + .41 * cos(6.28318 * (wavelength + vec3(.06, .38, .69)));
  float satin = exp(-across * across * 40.) * pow(facing, 11.);

  vec2 facets = p * 184.;
  vec2 cell = floor(facets);
  float flake = grain(cell);
  vec2 offset = fract(facets) - vec2(.27 + grain(cell + 17.) * .46, .26 + flake * .47);
  float pin = (1. - smoothstep(.055, .185, length(offset))) * step(.84, flake);
  float caustic = pow(.5 + .5 * cos(flake * 31. + tilt.x * 8. - tilt.y * 7.), 9.);
  float sparkle = pin * caustic * (.08 + satin * .70);
  float highlight = pow(facing, 48.) * exp(-across * across * 165.);
  vec3 foil = mix(spectrum, vec3(1., .94, .78), min(.72, highlight + sparkle));
  float coating = (.03 + tooth * .06) * pow(facing, 6.);
  color = vec4(foil, min(.38, coating + satin * (.12 + tooth * .1) + highlight * .12 + sparkle * .42));
}`;

export class CardFoil {
  private readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext | null = null;
  private pointer: WebGLUniformLocation | null = null;
  private ready = false;

  prepare() {
    if (this.ready) return;
    this.ready = true;
    this.canvas.className = "draft-foil";
    this.canvas.setAttribute("aria-hidden", "true");
    const gl = this.canvas.getContext("webgl2", {
      alpha: true, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true,
    });
    if (!gl) return;
    const program = gl.createProgram()!;
    const sources = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const;
    for (const [type, source] of sources) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return; }
    gl.useProgram(program);
    this.pointer = gl.getUniformLocation(program, "pointer");
    this.gl = gl;
  }

  paint(face: HTMLElement, x: number, y: number) {
    if (!this.gl) return;
    if (this.canvas.parentElement !== face) face.append(this.canvas);
    this.canvas.dataset.lit = "true";
    const width = Math.min(440, Math.max(1, face.offsetWidth));
    const height = Math.min(590, Math.max(1, face.offsetHeight));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.gl.viewport(0, 0, width, height);
    }
    this.gl.uniform2f(this.pointer, x, 1 - y);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  dim(face: HTMLElement) {
    if (this.canvas.parentElement === face) delete this.canvas.dataset.lit;
  }
}
