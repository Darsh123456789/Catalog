export const LENSES = {
  none: "No filter",
  warm: "Golden",
  cool: "Moonlight",
  mono: "Black and white",
  booth: "Photo booth",
  film: "Old film",
  pop: "Pop",
  soft: "Soft",
  comic: "Comic",
  dusk: "Dusk",
  rose: "Rose",
  meadow: "Meadow",
  faded: "Faded",
  noir: "Midnight",
  print: "Two-color print",
} as const;
export type LensName = keyof typeof LENSES;

export const VERTEX = `
attribute vec2 at;
varying vec2 uv;
void main() { uv = vec2(at.x, 1.0 - at.y); gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0); }`;

// Each filter is a few lines that change `c`, the color of one dot.
export const LOOKS: Record<Exclude<LensName, "none">, string> = {
  warm: "c = grade(c, 1.12, 1.03); c *= vec3(1.10, 1.02, 0.84); c += vec3(0.03, 0.015, 0.0);",
  cool: "c = grade(c, 0.82, 1.06); c *= vec3(0.86, 0.98, 1.16);",
  mono: "c = vec3(luma(c)); c = (c - 0.5) * 1.18 + 0.5;",
  booth: "float l = (luma(c) - 0.5) * 1.35 + 0.53; c = vec3(l * 1.04, l * 0.98, l * 0.86); c *= vignette(0.55);",
  film: "c = grade(c, 0.72, 0.9); c = mix(c, vec3(luma(c)) * vec3(1.08, 0.98, 0.8), 0.45); c += (noise(uv + fract(time)) - 0.5) * 0.10; c += 0.035; c *= vignette(0.7);",
  pop: "c = grade(c, 1.75, 1.14);",
  soft: "vec3 b = vec3(0.0); for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) b += texture2D(pic, uv + vec2(float(x), float(y)) * 1.8 / size).rgb; b /= 25.0; c = mix(c, b, 0.62) * 1.04 + 0.025;",
  comic: "float gx = luma(near(-1.0, 0.0)) - luma(near(1.0, 0.0)); float gy = luma(near(0.0, -1.0)) - luma(near(0.0, 1.0)); c = grade(c, 1.5, 1.1); c = floor(c * 5.0 + 0.5) / 5.0; c *= 1.0 - smoothstep(0.12, 0.3, length(vec2(gx, gy)));",
  dusk: "c = grade(c, 0.95, 1.05); c = mix(c * vec3(0.86, 0.84, 1.12), c * vec3(1.18, 0.98, 0.88), smoothstep(0.25, 0.8, luma(c)));",
  rose: "c = grade(c, 0.92, 0.98); c *= vec3(1.08, 0.96, 0.99); c += vec3(0.035, 0.005, 0.018);",
  meadow: "c = grade(c, 1.1, 1.02); c *= vec3(0.98, 1.05, 0.9); c += vec3(0.0, 0.015, 0.02) * (1.0 - luma(c));",
  faded: "c = grade(c, 0.78, 0.8); c = c * 0.88 + vec3(0.10, 0.095, 0.085);",
  noir: "float l = (luma(c) - 0.5) * 1.6 + 0.46; c = vec3(l) + (noise(uv + fract(time)) - 0.5) * 0.07; c *= vignette(0.75);",
  print: "float l = smoothstep(0.12, 0.86, luma(c)); l = floor(l * 6.0 + 0.5) / 6.0; c = mix(vec3(0.106, 0.141, 0.125), vec3(0.83, 0.89, 0.58), l); c = mix(c, vec3(1.0), smoothstep(0.86, 1.0, l));",
};

/** `look` changes `c`. Anything in `inputs` is declared before it. */
export const fragment = (look: string, inputs = "") => `
precision mediump float;
${inputs}
varying vec2 uv;
uniform sampler2D pic;
uniform vec2 size;
uniform float time;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 grade(vec3 c, float color, float contrast) { return (mix(vec3(luma(c)), c, color) - 0.5) * contrast + 0.5; }
float vignette(float most) { return 1.0 - most * smoothstep(0.35, 0.85, distance(uv, vec2(0.5))); }
float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 near(float x, float y) { return texture2D(pic, uv + vec2(x, y) * 1.5 / size).rgb; }
void main() {
  vec3 c = texture2D(pic, uv).rgb;
  ${look}
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

/**
 * Draws a camera through a filter, on the phone's own graphics chip. What comes out is a
 * camera stream like any other, so the call doesn't know the difference.
 */
export class Lens {
  private stopped = false;

  private constructor(
    readonly stream: MediaStream,
    private video: HTMLVideoElement,
    private gl: WebGLRenderingContext,
  ) {}

  /** Null when this browser can't, and then the plain camera is used. */
  static make(camera: MediaStream, name: Exclude<LensName, "none">): Lens | null {
    const canvas = document.createElement("canvas");
    const { width = 640, height = 480 } = camera.getVideoTracks()[0]?.getSettings() ?? {};
    canvas.width = width;
    canvas.height = height;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
    if (!gl || !canvas.captureStream) return null;
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, fragment(LOOKS[name])],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = camera;
    void video.play().catch(() => {});
    const lens = new Lens(canvas.captureStream(30), video, gl);
    const size = gl.getUniformLocation(program, "size");
    const time = gl.getUniformLocation(program, "time");
    const draw = () => {
      if (lens.stopped) return;
      if (video.videoWidth) {
        // Turning a phone on its side changes the shape of the picture.
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(size, canvas.width, canvas.height);
        gl.uniform1f(time, (performance.now() / 1000) % 60);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      if ("requestVideoFrameCallback" in video) video.requestVideoFrameCallback(draw);
      else requestAnimationFrame(draw);
    };
    draw();
    return lens;
  }

  close() {
    this.stopped = true;
    this.stream.getTracks().forEach((track) => track.stop());
    this.video.srcObject = null;
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
