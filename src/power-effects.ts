export function paintLaser(ctx: CanvasRenderingContext2D, x: number, y: number, ex: number, ey: number, scale: number, strength = 1) {
  if (Math.hypot(ex - x, ey - y) < 1) return;
  const width = Math.max(.8, Math.min(2.5, scale * .13)) * (.65 + strength * .35);
  ctx.save();
  ctx.globalAlpha *= strength;
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(ex, ey);
  ctx.lineWidth = width * 4.5;
  ctx.strokeStyle = "#ff14362a";
  ctx.stroke();
  ctx.lineWidth = width * 2.2;
  ctx.strokeStyle = "#ff284ddd";
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = "#fff6f1";
  ctx.stroke();
  ctx.restore();
}

export function paintArc(ctx: CanvasRenderingContext2D, x: number, y: number, ex: number, ey: number, scale: number) {
  const dx = ex - x;
  const dy = ey - y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return;
  const width = Math.max(.65, Math.min(2.2, scale * .15));
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 1; i < 6; i++) {
    const jitter = Math.sin(i * 2.8 + ex * .14) * Math.min(scale * .6, length * .18);
    ctx.lineTo(x + dx * i / 6 - dy * jitter / length, y + dy * i / 6 + dx * jitter / length);
  }
  ctx.lineTo(ex, ey);
  ctx.lineWidth = width * 3;
  ctx.strokeStyle = "#5cd9ff9e";
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = "#eefeff";
  ctx.stroke();
  ctx.fillStyle = "#d3f9ff";
  ctx.fillRect(ex - width, ey - width, width * 2, width * 2);
}
