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

export function paintShockWave(ctx: CanvasRenderingContext2D, x: number, y: number, reach: number, age: number, water: boolean) {
  const radius = Math.max(1, reach * (.12 + .88 * age));
  ctx.save();
  ctx.globalAlpha *= Math.max(0, 1 - age);
  ctx.beginPath();
  ctx.ellipse(x, y, radius, radius * (water ? .55 : 1), 0, 0, Math.PI * 2);
  ctx.strokeStyle = water ? "#59deff65" : "#ffb7506c";
  ctx.lineWidth = Math.max(2, Math.min(7, reach * .18));
  ctx.stroke();
  ctx.strokeStyle = water ? "#c7f7ff" : "#ffe7ad";
  ctx.lineWidth = Math.max(.8, Math.min(2.5, reach * .055));
  ctx.stroke();
  ctx.restore();
}
