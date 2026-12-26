import type { Particle } from "./cat";

/** What floats around the cat, drawn from where it stands. */

export function drawParticle(ctx: CanvasRenderingContext2D, { kind, x, y, age, life, drift }: Particle, ink: string) {
  if (age < 0) return;
  const t = age / life;
  ctx.save();
  ctx.globalAlpha = Math.min(1, t * 6, (1 - t) * 2.5);
  ctx.translate(x + drift * t, y - t * 34);
  if (kind === "z") {
    ctx.fillStyle = ink;
    ctx.font = `600 ${9 + t * 6}px ui-rounded, system-ui, sans-serif`;
    ctx.fillText("z", 0, 0);
  } else if (kind === "heart") {
    ctx.fillStyle = "#ef6a5b";
    ctx.beginPath();
    ctx.moveTo(0, 5);
    ctx.bezierCurveTo(-8, -1, -5, -7, 0, -3);
    ctx.bezierCurveTo(5, -7, 8, -1, 0, 5);
    ctx.fill();
  } else {
    ctx.fillStyle = "#f4c542";
    ctx.rotate(t * 3);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = (i * Math.PI) / 5;
      const radius = i % 2 ? 2.2 : 5;
      ctx.lineTo(Math.sin(angle) * radius, -Math.cos(angle) * radius);
    }
    ctx.fill();
  }
  ctx.restore();
}

/** Says something, to its right (1) or left (-1): towards the middle, so it is never cut off. */
export function drawBubble(ctx: CanvasRenderingContext2D, text: string, side: 1 | -1, { ink, panel, line }: Record<"ink" | "panel" | "line", string>) {
  ctx.save();
  ctx.font = "600 12px ui-rounded, system-ui, sans-serif";
  const width = ctx.measureText(text).width + 16;
  ctx.translate(side * 24, -94);
  ctx.beginPath();
  ctx.roundRect(-width / 2, -11, width, 22, 11);
  ctx.fillStyle = panel;
  ctx.fill();
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = line;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 0.5);
  ctx.restore();
}
