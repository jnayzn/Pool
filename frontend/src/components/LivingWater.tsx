import { useEffect, useRef, useState } from "react";

/**
 * Fait onduler l'eau d'une photo (petit shader WebGL, sans bibliothèque).
 * L'image reste visible dessous : sans WebGL, sur un appareil modeste ou si l'utilisateur préfère
 * moins d'animations, on garde simplement la photo.
 */
export function LivingWater({
  src,
  focus,
  still,
}: {
  src: string;
  /** Même cadrage que `object-position` (0 à 1). */
  focus: [number, number];
  /** Ellipse qui ne bouge pas (le produit), en coordonnées d'image : centre x, y, rayons x, y. */
  still: [number, number, number, number];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!gl) return;
    const compile = (type: number, code: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, code);
      gl.compileShader(s);
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, "attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}"));
    gl.attachShader(
      program,
      compile(
        gl.FRAGMENT_SHADER,
        `precision highp float;varying vec2 v;uniform sampler2D img;uniform vec2 scale,offset;uniform vec4 still;uniform float t;
        void main(){
          vec2 uv=vec2(v.x,1.-v.y)*scale+offset;
          vec2 e=(uv-still.xy)/still.zw;
          float k=smoothstep(.85,1.5,length(e))*mix(.35,1.,uv.y);
          vec2 q=uv*vec2(26.,40.);
          vec2 d=vec2(sin(q.y*.9+t*1.1+sin(q.x*.5+t*.6)*1.4),cos(q.x*.7-t*.9+sin(q.y*.6-t*.5)*1.6));
          d+=.5*vec2(sin(q.x*1.9+q.y*1.3-t*1.7),cos(q.y*2.1-q.x*1.1+t*1.5));
          gl_FragColor=vec4(texture2D(img,uv+d*k*vec2(.0024,.0036)).rgb,1.);
        }`,
      ),
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(program, n);
    gl.uniform4f(u("still"), ...still);

    let raf = 0;
    let onScreen = true;
    let ready = false;
    const image = new Image();
    const layout = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      const k = Math.max(w / image.naturalWidth, h / image.naturalHeight); // équivalent d'object-fit: cover
      const sx = w / (image.naturalWidth * k);
      const sy = h / (image.naturalHeight * k);
      gl.uniform2f(u("scale"), sx, sy);
      gl.uniform2f(u("offset"), (1 - sx) * focus[0], (1 - sy) * focus[1]);
    };
    const time = u("t");
    const draw = (ms: number) => {
      raf = 0;
      gl.uniform1f(time, ms / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (onScreen && !document.hidden) raf = requestAnimationFrame(draw);
    };
    const wake = () => {
      if (ready && !raf && onScreen && !document.hidden) raf = requestAnimationFrame(draw);
    };
    const resize = new ResizeObserver(() => ready && layout());
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      wake();
    });
    image.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      ready = true;
      layout();
      wake();
      setVisible(true);
    };
    image.src = src;
    resize.observe(canvas);
    seen.observe(canvas);
    document.addEventListener("visibilitychange", wake);
    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      seen.disconnect();
      document.removeEventListener("visibilitychange", wake);
      image.onload = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  return <canvas ref={ref} aria-hidden className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${visible ? "opacity-100" : "opacity-0"}`} />;
}
