const vertex = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0., 1.); }
`;

// A single triangle covering the viewport. Both scenes bind position at index 0.
export function screenTriangle(gl: WebGLRenderingContext, buffer: WebGLBuffer) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
}

export function screenProgram(gl: WebGLRenderingContext, source: string) {
  function attach(program: WebGLProgram, kind: number, source: string) {
    const shader = gl.createShader(kind);
    if (!shader) throw new Error("WebGL shader unavailable");
    try {
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) ?? "Shader failed");
      }
      gl.attachShader(program, shader);
    } finally {
      gl.deleteShader(shader);
    }
  }

  const program = gl.createProgram();
  if (!program) throw new Error("WebGL program unavailable");
  try {
    attach(program, gl.VERTEX_SHADER, vertex);
    attach(program, gl.FRAGMENT_SHADER, source);
    gl.bindAttribLocation(program, 0, "position");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "Shader link failed");
    }
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  }
}
