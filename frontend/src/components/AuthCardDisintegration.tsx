import { useEffect, useRef, type RefObject } from "react";

type Props = {
  active: boolean;
  targetRef: RefObject<HTMLElement | null>;
  onComplete: () => void;
};

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  spin: number;
  delay: number;
  duration: number;
  color: string;
};

const DURATION_MS = 2200;
const isVisibleColor = (color: string) => !/rgba?\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(color) && color !== "transparent";

function getCardPalette(element: HTMLElement) {
  const colors = new Set<string>();
  const nodes = [element, ...element.querySelectorAll<HTMLElement>("*")];
  for (const node of nodes) {
    const style = window.getComputedStyle(node);
    for (const color of [style.backgroundColor, style.color, style.borderTopColor]) {
      if (isVisibleColor(color)) colors.add(color);
    }
  }
  return colors.size ? [...colors] : ["#ffffff", "#0e7c86", "#203746"];
}

function createParticles(width: number, height: number, palette: string[]): Particle[] {
  const step = Math.max(9, Math.sqrt((width * height) / 620));
  const columns = Math.ceil(width / step);
  const rows = Math.ceil(height / step);
  const particles: Particle[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = (column + 0.5) / columns;
      const y = (row + 0.5) / rows;
      const angle = Math.atan2(y - 0.5, x - 0.5) + (Math.random() - 0.5) * 1.5;
      const speed = 25 + Math.random() * 150;
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        size: step * (0.4 + Math.random() * 0.22),
        rotation: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 5,
        // Start at the card's bottom edge, then release each higher row in sequence.
        delay: (1 - y) * 0.78 + Math.random() * 0.1,
        duration: 0.98 + Math.random() * 0.25,
        color: palette[Math.floor(Math.random() * palette.length)],
      });
    }
  }
  return particles;
}

/** Runs a one-shot, decorative effect after the parent confirms auth success. */
export default function AuthCardDisintegration({ active, targetRef, onComplete }: Props) {
  const onCompleteRef = useRef(onComplete);
  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  useEffect(() => {
    if (!active) return;
    const target = targetRef.current;
    if (!target) { onCompleteRef.current(); return; }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      const timer = window.setTimeout(() => onCompleteRef.current(), 0);
      return () => window.clearTimeout(timer);
    }

    const bounds = target.getBoundingClientRect();
    const canvas = document.createElement("canvas");
    const aurora = document.createElement("div");
    canvas.className = "auth-disintegration-canvas";
    aurora.className = "auth-aurora-flood";
    const context = canvas.getContext("2d");
    if (!context) {
      const timer = window.setTimeout(() => onCompleteRef.current(), 0);
      return () => window.clearTimeout(timer);
    }
    document.body.append(aurora, canvas);
    target.classList.add("auth-card--disintegrating");

    const palette = getCardPalette(target);
    const particles = createParticles(bounds.width, bounds.height, palette);
    const startedAt = performance.now();
    let frame = 0;
    let finished = false;

    const syncCanvas = () => {
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.left = "0";
      canvas.style.top = "0";
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      canvas.width = Math.max(1, Math.round(window.innerWidth * pixelRatio));
      canvas.height = Math.max(1, Math.round(window.innerHeight * pixelRatio));
      context?.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    };
    syncCanvas();

    const draw = (now: number) => {
      if (finished) return;
      const elapsed = (now - startedAt) / 1000;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const cardBounds = target.getBoundingClientRect();
      context.clearRect(0, 0, width, height);
      for (const particle of particles) {
        const life = (elapsed - particle.delay) / particle.duration;
        if (life <= 0 || life >= 1) continue;
        const eased = life * (0.45 + life * 0.55);
        const x = cardBounds.left + particle.x * cardBounds.width + particle.vx * eased;
        const y = cardBounds.top + particle.y * cardBounds.height + particle.vy * eased + 95 * life * life;
        const size = particle.size * (1 - life * 0.52);
        context.save();
        context.globalAlpha = (1 - life) * Math.min(1, (life + 0.08) * 5);
        context.translate(x, y);
        context.rotate(particle.rotation + particle.spin * life);
        context.fillStyle = particle.color;
        context.shadowColor = particle.color;
        context.shadowBlur = size * 0.65;
        context.fillRect(-size / 2, -size / 2, size, size);
        context.restore();
      }
      if (now - startedAt >= DURATION_MS) {
        finished = true;
        onCompleteRef.current();
        return;
      }
      frame = window.requestAnimationFrame(draw);
    };

    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(syncCanvas);
    observer?.observe(target);
    window.addEventListener("resize", syncCanvas);
    window.addEventListener("scroll", syncCanvas, { passive: true });
    frame = window.requestAnimationFrame(draw);

    return () => {
      finished = true;
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", syncCanvas);
      window.removeEventListener("scroll", syncCanvas);
      target.classList.remove("auth-card--disintegrating");
      aurora.remove();
      canvas.remove();
    };
  }, [active, targetRef]);

  return null;
}
