import { useEffect, useRef } from "react";

/**
 * Signal Particles background (ThreeUI Predictive Arc, variant "signal-particles",
 * source revision fa86582fc870).
 *
 * The wave pattern below is the authored canvas logic from
 * src/shaders/neuform-isolated/sources/signal-particles.html with the host patch
 * applied at the configured defaults (mode="dark", speed=1, size=1, length=1,
 * hue=0, saturation=1, brightness=1 → no CSS filter).
 * mode="light" swaps in the host's light-mode patch colours (#1d4ed8, #5b21b6,
 * rgba(36, 48, 68, a) on #eef1f6) without restarting the loop.
 *
 * The ThreeUI host loads the whole demo page in an iframe and isolates
 * #particle-canvas as a fixed full-viewport layer over #0a0a0a. Here the canvas is
 * rendered directly with the same result, without the demo page's Tailwind CDN,
 * GSAP and Iconify scripts.
 *
 * Performance changes from the source: dots are stamped from pre-drawn sprites, the loop
 * is capped at FPS whatever the display's refresh rate, and it holds still during scroll.
 */
type Mode = "dark" | "light";

type Props = {
  speed?: number;
  mode?: Mode;
};

const PALETTE = {
  dark: { blue: "#3b82f6", purple: "#8b5cf6", dot: "148, 163, 184" },
  light: { blue: "#1d4ed8", purple: "#5b21b6", dot: "36, 48, 68" },
} as const;

const FPS = 30;
const FRAME_MS = 1000 / FPS;
const TIME_PER_MS = 0.0012; // the authored 0.02 per frame at 60 Hz
const SCROLL_IDLE_MS = 150;

function dotSprite(color: string, radius: number) {
  const sprite = document.createElement("canvas");
  const size = Math.ceil(radius * 2) + 1;
  sprite.width = sprite.height = size;
  const ctx = sprite.getContext("2d");
  if (ctx) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  return sprite;
}

export function SignalParticles({ speed = 1, mode = "dark" }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const speedRef = useRef(speed);
  const paletteRef = useRef<(typeof PALETTE)[Mode]>(PALETTE[mode]);
  const redrawRef = useRef<() => void>(() => {});

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    paletteRef.current = PALETTE[mode];
    redrawRef.current();
  }, [mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;

    const spacing = 16;
    const dotRadius = 1.5;
    let time = 0;
    let frame = 0;
    let dirty = false;

    let palette: (typeof PALETTE)[Mode] | null = null;
    let sprites: Record<"blue" | "purple" | "dot", HTMLCanvasElement>;

    function resize() {
      // Resizing a canvas reallocates it; skip no-op resizes (mobile fires many while scrolling).
      const w = canvas!.offsetWidth;
      const h = canvas!.offsetHeight;
      if (w === width && h === height) return false;
      width = canvas!.width = w;
      height = canvas!.height = h;
      return true;
    }

    function render() {
      ctx!.clearRect(0, 0, width, height);

      if (palette !== paletteRef.current) {
        palette = paletteRef.current;
        sprites = {
          blue: dotSprite(palette.blue, dotRadius),
          purple: dotSprite(palette.purple, dotRadius),
          dot: dotSprite(`rgb(${palette.dot})`, dotRadius),
        };
      }
      const half = sprites.dot.width / 2;

      const cols = Math.floor(width / spacing);
      const rows = Math.floor(height / spacing);

      const offsetX = (width - cols * spacing) / 2;
      const offsetY = (height - rows * spacing) / 2;

      for (let i = 0; i <= cols; i++) {
        for (let j = 0; j <= rows; j++) {
          const x = offsetX + i * spacing;
          const y = offsetY + j * spacing;

          const nx = i * 0.1;
          const ny = j * 0.1;

          const wave1 = Math.sin(nx + time * 0.5) * Math.cos(ny - time * 0.3);
          const wave2 = Math.sin(nx * 0.5 - ny * 0.5 + time * 0.8);
          const value = wave1 + wave2;

          if (value > 0.1) {
            const highlightCheck = Math.sin(i * 12.34) * Math.cos(j * 56.78);

            let sprite = sprites.dot;
            let alpha = 1;
            if (highlightCheck > 0.98) {
              sprite = sprites.blue; // Blue highlight
            } else if (highlightCheck < -0.98) {
              sprite = sprites.purple; // Purple highlight
            } else {
              alpha = Math.min(0.6, (value - 0.1) * 0.8);
            }

            ctx!.globalAlpha = alpha;
            ctx!.drawImage(sprite, x - half, y - half);
          }
        }
      }
      ctx!.globalAlpha = 1;
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    let due = 0; // earliest timestamp for the next paint
    let lastPaint = 0;
    let lastScroll = -SCROLL_IDLE_MS;

    function draw(now: number) {
      frame = requestAnimationFrame(draw);
      // A freshly resized canvas is blank, so scrolling never blocks that repaint.
      if (!dirty && (now - lastScroll < SCROLL_IDLE_MS || now < due)) return;
      dirty = false;
      due += FRAME_MS;
      if (due <= now) due = now + FRAME_MS;
      // Clamped so the waves resume where they paused instead of jumping ahead.
      time += Math.min(now - lastPaint, 50) * TIME_PER_MS * (speedRef.current || 1);
      lastPaint = now;
      render();
    }

    function onScroll() {
      lastScroll = performance.now();
    }

    function start() {
      cancelAnimationFrame(frame);
      if (reducedMotion.matches) {
        render(); // single still frame
      } else {
        render();
        frame = requestAnimationFrame(draw);
      }
    }

    function onResize() {
      if (!resize()) return;
      if (reducedMotion.matches) render();
      else dirty = true;
    }

    // Repaint immediately on theme change when the loop is not running (reduced motion).
    redrawRef.current = () => {
      if (reducedMotion.matches) render();
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    reducedMotion.addEventListener("change", start);
    resize();
    start();

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      reducedMotion.removeEventListener("change", start);
      redrawRef.current = () => {};
    };
  }, []);

  return (
    <div className="signal-particles" aria-hidden="true">
      <canvas ref={canvasRef} className="signal-particles__canvas" />
    </div>
  );
}
