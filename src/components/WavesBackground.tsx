import { useEffect, useRef } from "react";
import fragmentShaderSource from "./waves.frag.glsl?raw";
import {
  capDevicePixelRatio,
  packWavesUniforms,
  shouldAnimateWaves,
  wavesFrameInterval,
  wavesPalette,
} from "./wavesConfig";
import { createScrollPauseController, createVisibilityAwareLoop } from "./wavesAnimationLoop";

const vertexShaderSource = `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

type WavesUniforms = ReturnType<typeof packWavesUniforms>;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createRenderer(canvas: HTMLCanvasElement, coarsePointer: boolean) {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;

  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource);
  if (!vertexShader || !fragmentShader) {
    if (vertexShader) gl.deleteShader(vertexShader);
    if (fragmentShader) gl.deleteShader(fragmentShader);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    return null;
  }
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const positionBuffer = gl.createBuffer();
  if (!positionBuffer) {
    gl.deleteProgram(program);
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  gl.useProgram(program);
  const position = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const colors = new Float32Array(wavesPalette.flat());
  gl.uniform3fv(gl.getUniformLocation(program, "u_colors[0]"), colors);
  const locations = {
    scene: gl.getUniformLocation(program, "u_scene"),
    shape: gl.getUniformLocation(program, "u_shape"),
    surface: gl.getUniformLocation(program, "u_surface"),
    finish: gl.getUniformLocation(program, "u_finish"),
    transform: gl.getUniformLocation(program, "u_transform"),
    space: gl.getUniformLocation(program, "u_space"),
    cursor: gl.getUniformLocation(program, "u_cursor"),
  };
  const start = performance.now();

  const resize = () => {
    const ratio = capDevicePixelRatio(window.devicePixelRatio, coarsePointer);
    const width = Math.max(1, Math.round(window.innerWidth * ratio));
    const height = Math.max(1, Math.round(window.innerHeight * ratio));
    if (canvas.width === width && canvas.height === height) return false;
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
    return true;
  };

  const draw = (now: number) => {
    resize();
    const values: WavesUniforms = packWavesUniforms(
      canvas.width,
      canvas.height,
      (now - start) / 1000,
    );
    gl.uniform4fv(locations.scene, values.scene);
    gl.uniform4fv(locations.shape, values.shape);
    gl.uniform4fv(locations.surface, values.surface);
    gl.uniform4fv(locations.finish, values.finish);
    gl.uniform4fv(locations.transform, values.transform);
    gl.uniform4fv(locations.space, values.space);
    gl.uniform4fv(locations.cursor, values.cursor);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  return {
    draw,
    resize,
    dispose: () => {
      gl.deleteBuffer(positionBuffer);
      gl.deleteProgram(program);
    },
  };
}

export function WavesBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarsePointer =
      window.matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
    let renderer = createRenderer(canvas, coarsePointer);
    const loop = createVisibilityAwareLoop({
      document,
      requestFrame: (callback) => window.requestAnimationFrame(callback),
      cancelFrame: (id) => window.cancelAnimationFrame(id),
      draw: (now) => renderer?.draw(now),
      animate: shouldAnimateWaves(reducedMotion),
      frameInterval: wavesFrameInterval(coarsePointer),
    });
    const scrollPause = createScrollPauseController({
      start: () => loop.start(),
      stop: () => loop.stop(),
      setTimeout: (callback, delay) => window.setTimeout(callback, delay),
      clearTimeout: (id) => window.clearTimeout(id),
      delay: 160,
    });
    const onResize = () => {
      renderer?.resize();
      if (!document.hidden && renderer) renderer.draw(performance.now());
    };
    const onContextLost = (event: Event) => {
      event.preventDefault();
      loop.stop();
      renderer?.dispose();
      renderer = null;
      canvas.classList.add("waves-background__canvas--fallback");
    };
    const onContextRestored = () => {
      renderer = createRenderer(canvas, coarsePointer);
      canvas.classList.toggle("waves-background__canvas--fallback", !renderer);
      if (renderer) {
        renderer.draw(performance.now());
        loop.start();
      }
    };

    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("scroll", scrollPause.onScroll, { passive: true });

    if (renderer) {
      canvas.classList.remove("waves-background__canvas--fallback");
      renderer.draw(performance.now());
      loop.start();
    } else {
      canvas.classList.add("waves-background__canvas--fallback");
    }

    return () => {
      loop.dispose();
      scrollPause.dispose();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", scrollPause.onScroll);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      renderer?.dispose();
    };
  }, []);

  return (
    <div className="waves-background" aria-hidden="true">
      <canvas ref={canvasRef} className="waves-background__canvas" />
    </div>
  );
}
