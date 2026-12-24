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

export function paintArc(ctx: CanvasRenderingContext2D, x: number, y: number, ex: number, ey: number, scale: number, age = 0, surge = false) {
  const dx = ex - x;
  const dy = ey - y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return;
  const width = Math.max(1, Math.min(3, scale * .20)) * (surge ? 1.45 : 1);
  const spread = Math.min(scale * (surge ? 1.2 : .95), length * .22);
  const phase = length * .17;
  const count = Math.max(5, Math.min(12, Math.ceil(length / Math.max(5, scale * 1.2))));
  const fade = Math.max(0, 1 - age);
  const point = (t: number, offset: number) => ({
    x: x + dx * t - dy * offset / length,
    y: y + dy * t + dx * offset / length,
  });
  const offset = (i: number) => Math.sin(i * 2.92 + phase) * spread * Math.sin(Math.PI * i / count);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.globalAlpha *= fade * (.65 + fade * .35);
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 1; i < count; i++) {
    const p = point(i / count, offset(i));
    ctx.lineTo(p.x, p.y);
  }
  ctx.lineTo(ex, ey);
  ctx.lineWidth = width * 5;
  ctx.strokeStyle = surge ? "#a36aff4a" : "#488cff44";
  ctx.stroke();
  ctx.lineWidth = width * 2.25;
  ctx.strokeStyle = surge ? "#c9a7ff" : "#76dfff";
  ctx.stroke();
  ctx.lineWidth = width * (.55 + fade * .45);
  ctx.strokeStyle = "#eefeff";
  ctx.stroke();

  ctx.beginPath();
  for (let i = 0; i < (surge ? 3 : 2); i++) {
    const step = Math.round(count * (.28 + i * .2));
    const t = step / count;
    const side = i % 2 ? -1 : 1;
    const base = point(t, offset(step));
    const elbow = point(t + .06, spread * side * 1.1);
    const tip = point(t + .20, spread * side * (1.55 + age));
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(elbow.x, elbow.y);
    ctx.lineTo(tip.x, tip.y);
  }
  for (let i = 0; i < 5; i++) {
    const angle = Math.atan2(-dy, -dx) + (i - 2) * .49;
    const reach = spread * (.9 + age * 2 + (i % 3) * .3);
    ctx.moveTo(ex + Math.cos(angle) * reach * age, ey + Math.sin(angle) * reach * age);
    ctx.lineTo(ex + Math.cos(angle) * reach, ey + Math.sin(angle) * reach);
  }
  ctx.lineWidth = width * .65;
  ctx.strokeStyle = surge ? "#e4caff" : "#b2f3ff";
  ctx.stroke();
  if (fade > .35) {
    ctx.globalAlpha *= fade * .7;
    ctx.beginPath();
    ctx.ellipse(ex, ey, width * (2 + 3 * age), width * (1.25 + 2 * age), Math.atan2(dy, dx), 0, Math.PI * 2);
    ctx.fillStyle = surge ? "#ddafff72" : "#91eaff65";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex, ey, width * fade, 0, Math.PI * 2);
    ctx.fillStyle = "#fffdfb";
    ctx.fill();
  }
  ctx.restore();
}

export function paintPoison(ctx: CanvasRenderingContext2D, x: number, y: number, ex: number, ey: number, scale: number, age: number) {
  const size = Math.max(2, Math.min(20, scale * .72));
  const fade = Math.max(0, 1 - age);
  ctx.save();
  ctx.globalAlpha *= fade;
  ctx.lineWidth = Math.max(1, size * .15);
  ctx.strokeStyle = "#b9f45e";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo((x + ex) / 2 + size * .15, (y + ey) / 2 - size * .27, ex, ey);
  for (let i = 0; i < 5; i++) {
    const angle = i * 2.4 + (ex + ey) * .09;
    const dx = Math.cos(angle) * size;
    const dy = Math.sin(angle) * size;
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex + dx * .34 + dy * .12, ey + dy * .34 - dx * .12);
    ctx.lineTo(ex + dx * (.42 + age * .43), ey + dy * (.42 + age * .43));
  }
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const angle = i * 2.4;
    const px = ex + size * Math.cos(angle) * (.25 + age);
    const py = ey + size * (Math.sin(angle) * (.25 + age) - age * .8);
    const radius = Math.max(.7, size * (.12 + (i % 3) * .06));
    ctx.fillStyle = i % 2 ? "#79e044" : "#c2ef85";
    ctx.beginPath();
    ctx.arc(px, py, radius * fade, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function paintVortex(ctx: CanvasRenderingContext2D, x: number, y: number, reach: number, age: number) {
  const radius = Math.max(4, reach * .79);
  const fade = Math.max(0, 1 - age);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-.27);
  ctx.globalAlpha *= fade;
  ctx.lineCap = "round";
  for (let arm = 0; arm < 3; arm++) {
    ctx.beginPath();
    for (let i = 0; i <= 21; i++) {
      const progress = i / 21;
      const distance = radius * (.15 + progress * (.72 - .24 * age));
      const angle = arm * Math.PI * 2 / 3 + progress * 2.8 - age * 3.2;
      const px = Math.cos(angle) * distance;
      const py = Math.sin(angle) * distance * .62;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = "#904ff56b";
    ctx.lineWidth = Math.max(2, radius * .14);
    ctx.stroke();
    ctx.strokeStyle = arm === 0 ? "#ddbeff" : "#6ce9f4";
    ctx.lineWidth = Math.max(.75, radius * .035);
    ctx.stroke();
  }
  ctx.fillStyle = "#090414";
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * .18, radius * .14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#e7bbfd";
  ctx.lineWidth = Math.max(.8, radius * .037);
  ctx.stroke();
  ctx.restore();
}

export function appendVortexLens(lenses: number[], x: number, y: number, radius: number, age: number) {
  if (lenses.length >= 16 || age >= .8) return;
  for (let i = 0; i < lenses.length; i += 4) {
    if (Math.hypot(x - lenses[i]!, y - lenses[i + 1]!) < radius * .7) return;
  }
  lenses.push(x, y, radius, Math.max(0, 1 - age));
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
