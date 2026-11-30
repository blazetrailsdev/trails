const PALETTE = [
  [232, 89, 12],
  [242, 176, 30],
  [240, 122, 26],
  [179, 38, 30],
];

interface Particle {
  x: number;
  y: number;
  px: number;
  py: number;
  life: number;
  color: number;
  width: number;
}

interface Node {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
}

interface Ring {
  x: number;
  y: number;
  r: number;
}

interface Comet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

/**
 * Draws the is-js-native page's background: particles following a drifting
 * flow field, pulsing nodes joined into a constellation, comets, a vortex
 * around the pointer and a shockwave on click. With `still`, it settles one
 * frame and draws no more.
 */
export function startFlowField(canvas: HTMLCanvasElement, still: boolean): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  let w = 0;
  let h = 0;
  let dpr = 1;
  let t = Math.random() * 1000;
  let particles: Particle[] = [];
  let nodes: Node[] = [];
  const rings: Ring[] = [];
  const comets: Comet[] = [];
  const pointer = { x: -9999, y: -9999, active: false };
  let scrollY = window.scrollY;
  let scrollV = 0;
  let frame = 0;
  let nextComet = 120;

  const spawn = (p?: Particle): Particle => {
    const q = p ?? ({} as Particle);
    q.x = q.px = Math.random() * w;
    q.y = q.py = Math.random() * h;
    q.life = 200 + Math.random() * 400;
    q.color = Math.random() < 0.55 ? 0 : Math.random() < 0.6 ? 1 : Math.random() < 0.7 ? 2 : 3;
    q.width = 0.6 + Math.random() * 1.4;
    return q;
  };

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(700, Math.floor((w * h) / 2200));
    particles = Array.from({ length: count }, () => spawn());
    nodes = Array.from({ length: 7 }, (_, i) => ({
      x: ((i + 0.5) / 7) * w,
      y: h * (0.2 + 0.6 * Math.random()),
      vx: (Math.random() - 0.5) * 0.25,
      vy: (Math.random() - 0.5) * 0.25,
      phase: Math.random() * Math.PI * 2,
    }));
  };

  const angle = (x: number, y: number) => {
    const s = 0.0018;
    const yy = y + scrollY * 0.35;
    return (
      Math.sin(x * s + t * 0.004) * Math.cos(yy * s * 1.3 - t * 0.003) * 2.4 +
      Math.sin((x + yy) * s * 0.55 + t * 0.006) * 1.3 +
      Math.cos(Math.hypot(x - w / 2, yy - h) * s * 0.8 - t * 0.005) * 0.9
    );
  };

  const step = () => {
    t += 1;
    frame += 1;
    scrollV *= 0.92;
    const pulse = 1 + 0.6 * Math.max(0, Math.sin(t * 0.012)) ** 6;

    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,0.07)";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";

    for (const n of nodes) {
      n.x += n.vx;
      n.y += n.vy;
      if (n.x < 0 || n.x > w) n.vx *= -1;
      if (n.y < 0 || n.y > h) n.vy *= -1;
    }

    for (const p of particles) {
      const a = angle(p.x, p.y);
      let vx = Math.cos(a) * 1.4 * pulse;
      let vy = Math.sin(a) * 1.4 * pulse - scrollV * 0.12;

      const dx = p.x - pointer.x;
      const dy = p.y - pointer.y;
      const d2 = dx * dx + dy * dy;
      if (pointer.active && d2 < 160 * 160) {
        const f = 1 - Math.sqrt(d2) / 160;
        vx += (-dy / 40) * f * 2.2;
        vy += (dx / 40) * f * 2.2;
      }
      for (const r of rings) {
        const rx = p.x - r.x;
        const ry = p.y - r.y;
        const d = Math.hypot(rx, ry) || 1;
        const band = Math.abs(d - r.r);
        if (band < 40) {
          const f = (1 - band / 40) * 5 * (1 - r.r / 600);
          vx += (rx / d) * f;
          vy += (ry / d) * f;
        }
      }
      for (const n of nodes) {
        const nx = n.x - p.x;
        const ny = n.y - p.y;
        const d = nx * nx + ny * ny;
        if (d < 120 * 120 && d > 100) {
          vx += (nx / Math.sqrt(d)) * 0.25;
          vy += (ny / Math.sqrt(d)) * 0.25;
        }
      }

      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy;
      p.life -= 1;
      if (p.life <= 0 || p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) {
        spawn(p);
        continue;
      }
      const [r, g, b] = PALETTE[p.color];
      const speed = Math.min(1, Math.hypot(vx, vy) / 4);
      ctx.strokeStyle = `rgba(${r},${g},${b},${0.18 + speed * 0.22})`;
      ctx.lineWidth = p.width;
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }

    ctx.lineWidth = 0.8;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
        if (d < w * 0.32) {
          ctx.strokeStyle = `rgba(242,176,30,${0.12 * (1 - d / (w * 0.32))})`;
          ctx.beginPath();
          ctx.moveTo(nodes[i].x, nodes[i].y);
          ctx.lineTo(nodes[j].x, nodes[j].y);
          ctx.stroke();
        }
      }
    }
    for (const n of nodes) {
      const glow = 3 + 2 * Math.sin(t * 0.03 + n.phase);
      const grad = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, glow * 6);
      grad.addColorStop(0, "rgba(242,176,30,0.5)");
      grad.addColorStop(1, "rgba(232,89,12,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(n.x, n.y, glow * 6, 0, Math.PI * 2);
      ctx.fill();
    }

    if (frame >= nextComet) {
      nextComet = frame + 180 + Math.random() * 240;
      const fromLeft = Math.random() < 0.5;
      comets.push({
        x: fromLeft ? -40 : w + 40,
        y: Math.random() * h * 0.6,
        vx: (fromLeft ? 1 : -1) * (7 + Math.random() * 4),
        vy: 2 + Math.random() * 2,
        life: 220,
      });
    }
    for (let i = comets.length - 1; i >= 0; i--) {
      const c = comets[i];
      const grad = ctx.createLinearGradient(c.x, c.y, c.x - c.vx * 14, c.y - c.vy * 14);
      grad.addColorStop(0, "rgba(255,226,160,0.55)");
      grad.addColorStop(1, "rgba(232,89,12,0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(c.x - c.vx * 14, c.y - c.vy * 14);
      ctx.stroke();
      c.x += c.vx;
      c.y += c.vy;
      c.life -= 1;
      if (c.life <= 0) comets.splice(i, 1);
    }

    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.r += 9;
      ctx.strokeStyle = `rgba(242,176,30,${0.35 * (1 - r.r / 600)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      if (r.r > 600) rings.splice(i, 1);
    }
  };

  resize();

  if (still) {
    for (let i = 0; i < 90; i++) step();
    return () => {};
  }

  let raf = 0;
  let visible = true;
  const loop = () => {
    if (visible && !document.hidden) step();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  const onMove = (e: PointerEvent) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
  };
  const onLeave = () => (pointer.active = false);
  const onDown = (e: PointerEvent) => rings.push({ x: e.clientX, y: e.clientY, r: 0 });
  const onScroll = () => {
    scrollV += window.scrollY - scrollY;
    scrollY = window.scrollY;
  };
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
  io.observe(canvas);

  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", onDown, { passive: true });
  document.addEventListener("pointerleave", onLeave);
  window.addEventListener("scroll", onScroll, { passive: true });

  return () => {
    cancelAnimationFrame(raf);
    io.disconnect();
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerdown", onDown);
    document.removeEventListener("pointerleave", onLeave);
    window.removeEventListener("scroll", onScroll);
  };
}
