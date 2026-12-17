/** Game-time warning schedule and screen-space boss entrances. */
import { t } from './i18n.js';
import { bossColors, drawFoe } from './portraits.js';

const font = '"Microsoft YaHei", system-ui, sans-serif';
const tau = Math.PI * 2;
const clamp = (x) => Math.min(1, Math.max(0, x));

// The stage table need not be sorted. The elite has its own short warning and
// never replaces the countdown to the next full boss.
export function forecast(schedule, seconds) {
    let boss = null;
    let lastSpawn = 0;
    for (const b of schedule) {
        if (b.spawnAt <= seconds) lastSpawn = Math.max(lastSpawn, b.spawnAt);
        if (b.spawnAt > seconds && (!boss || b.spawnAt < boss.spawnAt)) boss = b;
    }
    if (!boss) return null;
    const left = boss.spawnAt - seconds;
    const whole = Math.ceil(left);
    const clock = [Math.floor(whole / 60), whole % 60].map((n) => String(n).padStart(2, '0')).join(':');
    // The entrance itself is the reminder when the boss lands on a minute.
    const minuteStart = Math.floor(seconds / 60) * 60;
    const minuteAge = minuteStart > lastSpawn ? seconds - minuteStart : Infinity;
    const alertAge = Math.min(minuteAge, ...[30, 10].map((n) => left <= n ? n - left : Infinity));
    const pressure = clamp(1 - left / (boss.spawnAt - lastSpawn));
    return { boss, left, whole, clock, pressure, alertAge, lastSpawn };
}

export function updateWarning(game, previousTime) {
    const next = forecast(game.stageBosses, game.gameTime);
    game.warning = next;
    if (!next || next.lastSpawn > previousTime) return;
    if (Math.ceil(next.boss.spawnAt - previousTime) === next.whole) return;
    const minute = Math.floor(previousTime / 60) < Math.floor(game.gameTime / 60);
    if (minute || next.whole === 30 || next.whole === 10) {
        game._announce(`${t('arrivalIn')} · ${t(`boss_${next.boss.id}_name`)} · ${next.clock}`);
    }
}

export function drawWarning(c, info, w, h, activeBoss, reduced) {
    if (!info) return;
    const { boss, clock, pressure } = info;
    const color = bossColors[boss.id];
    c.save();
    c.translate(w / 2, activeBoss ? 118 : 48);
    const scale = w < 1000 ? 1.13 : 0.78;
    c.scale(scale, scale);
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.font = `bold 19px ${font}`;
    const title = `${t(`boss_${boss.id}_name`)}  ·  ${t('arrivalIn')}`;
    const half = (c.measureText(title).width + 193) / 2;
    c.fillStyle = '#0c0919ef';
    c.strokeStyle = color;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-half - 15, 0);
    c.lineTo(-half, -26);
    c.lineTo(half, -26);
    c.lineTo(half + 15, 0);
    c.lineTo(half, 26);
    c.lineTo(-half, 26);
    c.closePath();
    c.fill();
    c.stroke();
    drawFoe(c, boss, -half + 24, 0, 26);
    c.fillStyle = '#fff1dd';
    c.fillText(title, -half + 58, 0);
    c.textAlign = 'right';
    c.font = 'bold 31px monospace';
    c.fillStyle = color;
    c.fillText(clock, half - 14, 1);
    c.fillRect(-half * pressure, 25, half * 2 * pressure, 3);
    c.restore();
}

export function drawArrival(c, arrival, w, h, reduced) {
    const { boss, age, duration } = arrival;
    const color = bossColors[boss.id];
    const fade = reduced ? 1 : Math.min(clamp(age / 0.13), clamp((duration - age) / 0.29));
    const time = reduced ? 0 : age;
    c.save();
    c.globalAlpha = fade;
    c.fillStyle = '#060411eb';
    c.fillRect(0, 0, w, h);
    c.translate(w / 2, h / 2 - 43);
    const aura = c.createRadialGradient(0, 0, 28, 0, 0, 390);
    aura.addColorStop(0, color + 'aa');
    aura.addColorStop(0.56, color + '39');
    aura.addColorStop(1, color + '00');
    c.fillStyle = aura;
    c.fillRect(-400, -400, 800, 800);
    // Two rotating rings and long compass points behind the silhouette.
    c.save();
    c.rotate(time * 0.12);
    for (let i = 0; i < 48; i++) {
        c.rotate(tau / 48);
        c.fillStyle = color + (i % 6 === 0 ? 'c0' : '6a');
        c.beginPath();
        c.moveTo(-3, -214);
        c.lineTo(0, i % 6 === 0 ? -260 : -228);
        c.lineTo(3, -214);
        c.lineTo(0, -205);
        c.fill();
    }
    c.rotate(-time * 0.32);
    for (const r of [185, 200, 232]) {
        c.beginPath();
        c.strokeStyle = color + (r === 200 ? 'be' : '57');
        c.lineWidth = r === 200 ? 2 : 1;
        c.arc(0, 0, r, 0, tau);
        c.stroke();
        c.setLineDash([22, 8]);
    }
    c.restore();
    for (let i = 0; i < 54; i++) {
        const x = (i * 137 % 1150) - 575;
        const y = 420 - (i * 83 + time * (40 + i % 7 * 15)) % 770;
        c.fillStyle = color + (i % 3 ? '75' : 'dd');
        c.fillRect(x, y, 2 + i % 3, 3 + i % 7);
    }
    const zoom = reduced ? 1 : 1 + 0.42 * (1 - clamp(age / 0.35)) ** 3 + age * 0.027;
    drawFoe(c, boss, 0, 0, 212 * zoom);
    c.textAlign = 'center';
    c.fillStyle = color;
    c.font = `bold 26px ${font}`;
    c.fillText(t(boss.elite ? 'eliteArrival' : 'bossArrival'), 0, -275);
    for (const side of [-1, 1]) {
        c.fillRect(side * 145, -285, side * 150, 2);
        c.fillRect(side * 175, 299, side * 214, 1);
    }
    c.shadowColor = color;
    c.shadowBlur = reduced ? 0 : 21;
    c.fillStyle = '#fff6e9';
    c.font = `900 62px ${font}`;
    c.fillText(t(`boss_${boss.id}_name`), 0, 281);
    c.restore();
}
