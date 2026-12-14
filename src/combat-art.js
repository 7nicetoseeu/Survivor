/** Player attack art. All coordinates are world-space, before camera translation. */
/* global Path2D */
const tau = Math.PI * 2;
const trailColors = {
    magic_wand: '#c988ff',
    knife: '#90e6ff',
    axe: '#ffbd68',
    boomerang: '#ffe596',
    retro_blaster: '#ff75ec'
};

// World-space whip strokes sit above enemies but below the hero. The damage
// check is instantaneous, so the first contact frame already spans the reach.
export const WHIP_DURATION = 0.30;
const WHIP_WINDUP = 0.10;

export function drawWhip(ctx, player, weapon, reduced) {
    const swing = weapon.swing;
    if (!swing && (reduced || weapon.cooldown <= 0 || weapon.cooldown > WHIP_WINDUP)) return;
    const age = swing ? swing.age : 0;
    const t = age / WHIP_DURATION;
    const turn = reduced ? 0.45 : 1 - (1 - Math.min(1, age / 0.19)) ** 2;
    const reach = swing ? swing.range : weapon.getRange(player);
    const gather = swing ? 0 : 1 - weapon.cooldown / WHIP_WINDUP;
    const fade = swing ? Math.min(1, (1 - t) * 1.65) : gather * 0.75;
    ctx.save();
    ctx.translate(swing ? swing.x : player.x, swing ? swing.y : player.y);
    ctx.globalAlpha *= fade;
    for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(side, 1);
        ctx.translate(13, 4);
        // A short upswing, then a bright, tapered lash with a curved follow-through.
        const length = swing ? reach - 13 : 12 + gather * 18;
        const y = swing ? -8 + 39 * turn : -8 - 23 * gather;
        const bend = swing ? 12 - 43 * turn : 0;
        if (swing) {
            // The tapered crescent cuts down the outer edge of the hit box.
            const trail = ctx.createLinearGradient(0, -44, 0, y);
            trail.addColorStop(0, '#ff782000');
            trail.addColorStop(0.7, '#ff831e66');
            trail.addColorStop(1, '#ffda5599');
            ctx.fillStyle = trail;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(length * 0.25, -28, length * 0.61, -44);
            ctx.quadraticCurveTo(length, -31, length, y);
            ctx.quadraticCurveTo(length * 0.57, bend, 0, 0);
            ctx.fill();
            ctx.fillStyle = '#ffb326';
            ctx.beginPath();
            ctx.moveTo(length * 0.49, -44);
            ctx.quadraticCurveTo(length * 1.06, -30, length, y + 4);
            ctx.quadraticCurveTo(length * 0.81, -28, length * 0.49, -44);
            ctx.fill();
            ctx.fillStyle = '#fff9c3';
            ctx.beginPath();
            ctx.moveTo(length * 0.73, -32);
            ctx.quadraticCurveTo(length * 0.97, -22, length, y + 4);
            ctx.lineTo(length * 0.86, y - 12);
            ctx.fill();
            if (!reduced) {
                ctx.fillStyle = '#ffda69';
                for (let i = 0; i < 4; i++) {
                    const x = length * (0.36 + 0.14 * i + t * 0.16);
                    const sy = (i % 2 ? -23 : 13) + i * 3 - t * 12;
                    ctx.beginPath();
                    ctx.moveTo(x, sy);
                    ctx.lineTo(x - 10, sy + 5);
                    ctx.lineTo(x - 4, sy);
                    ctx.fill();
                }
            }
        }
        // Gold cord with a white core and a hooked, pointed tip.
        ctx.beginPath();
        ctx.moveTo(0, -2);
        ctx.bezierCurveTo(length * 0.46, bend, length * 0.75, y - 31, length, y + 4);
        ctx.lineTo(length * 0.79, y - 5);
        ctx.bezierCurveTo(length * 0.55, y - 12, length * 0.41, bend + 9, 0, 3);
        ctx.closePath();
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#be4d0c';
        ctx.stroke();
        ctx.fillStyle = '#ffbd26';
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(length * 0.46, bend, length * 0.77, y - 27, length, y + 4);
        ctx.bezierCurveTo(length * 0.7, y - 19, length * 0.39, bend + 7, 0, 1);
        ctx.fillStyle = '#fffce3';
        ctx.fill();
        ctx.restore();
    }
    if (swing && age < 0.18) {
        const size = reduced ? 8 : 17 * (1 - age / 0.18);
        ctx.fillStyle = '#fffde6';
        ctx.strokeStyle = '#ffab21';
        ctx.lineWidth = 1.8;
        for (const hit of swing.hits) {
            ctx.save();
            ctx.translate(hit.x, hit.y);
            ctx.rotate(hit.x < 0 ? -0.5 : 0.5);
            ctx.beginPath();
            for (let i = 0; i < 16; i++) {
                const angle = i * Math.PI / 8;
                const r = size * (i % 2 ? 0.22 : i % 4 ? 0.52 : 1);
                ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
            }
            ctx.closePath();
            ctx.stroke();
            ctx.fill();
            ctx.restore();
        }
    }
    ctx.restore();
}

// These small silhouettes are reused across volleys. Construct each path only
// once, on first draw, so loading game logic in Node never needs a DOM.
const shapes = new Map();
function paint(c, d, fill, outline, width = 1.5) {
    if (!shapes.has(d)) shapes.set(d, new Path2D(d));
    const shape = shapes.get(d);
    if (outline) {
        c.strokeStyle = outline;
        c.lineWidth = width;
        c.stroke(shape);
    }
    c.fillStyle = fill;
    c.fill(shape);
}

export function drawShot(c, shot, reduced) {
    const { id, travelDist, vx, vy } = shot;
    c.save();
    c.translate(shot.x, shot.y);
    if(shot.id==='axe'&&shot.mutation===2)c.scale(2.5,2.5);
    c.rotate(Math.atan2(vy, vx));
    c.lineJoin = 'round';
    const tail = Math.min(1, travelDist / 38);
    if (!reduced && tail > 0) {
        c.save();
        c.scale(tail, 1);
        const color = trailColors[id];
        paint(c, 'M-39 0L-3 -4V4Z', color + '56');
        paint(c, 'M-27 0L-2 -1.5V1.5Z', color + 'ab');
        c.restore();
    }
    switch (id) {
        case 'knife':
            paint(c, 'M-14 -2H-6V-5L5 -4 16 0 5 4 -6 5V2H-14Z', '#7ac2ea', '#132745', 2.5);
            paint(c, 'M-5 -4H4L16 0H-5Z', '#ffffff');
            paint(c, 'M-9 -6H-6V6H-9Z', '#ffcb69');
            break;
        case 'magic_wand':
            paint(c, 'M-18 0L-6 -4 -2 -11 2 -5 11 0 2 5 -2 11 -6 4Z', '#a367fa', '#dfafff', 2);
            paint(c, 'M-12 0L-2 -2 -1 -7 1 -2 8 0 1 2 -1 7 -2 2Z', '#fffaff');
            break;
        case 'retro_blaster':
            c.fillStyle = '#c329c5';
            c.fillRect(-12, -4, 21, 8);
            c.fillRect(9, -2, 4, 4);
            c.fillStyle = '#fff0fc';
            c.fillRect(-8, -2, 17, 4);
            c.fillStyle = '#ff77d7';
            c.fillRect(-18, -2, 4, 4);
            break;
        case 'axe':
            if (!reduced) c.rotate(travelDist / 22);
            paint(c, 'M-14 -2H11V2H-14Z', '#ffa853', '#3b1a20', 3);
            paint(c, 'M1 0L-4 -10Q5 -17 15 -9L10 0 15 9Q5 17 -4 10Z', '#94a9db', '#171635', 3);
            paint(c, 'M-4 -10Q5 -17 15 -9L13 -6Q5 -12 -3 -7ZM-4 10Q5 17 15 9L13 6Q5 12 -3 7Z', '#fffbd5');
            paint(c, 'M1 0L5 -4 9 0 5 4Z', '#ffc358', '#734431');
            break;
        case 'boomerang':
            if (!reduced) c.rotate(travelDist / 20);
            paint(c, 'M-10 -14L7 -6Q14 0 7 6L-10 14 -5 5 2 0 -5 -5Z', '#ffb746', '#442444', 3);
            paint(c, 'M-10 -14L6 -7 10 0 6 7 -10 14 -4 8 5 4 6 0 5 -4 -4 -8Z', '#fff7bf');
            break;
    }
    c.restore();
}

export function drawShard(c, shard, reduced) {
    c.save();
    c.translate(shard.x, shard.y);
    c.rotate(shard.angle + Math.PI / 2);
    if (!reduced) paint(c, 'M-36 5Q-20 -4 1 -6L0 4Q-11 0 -36 5Z', '#ffdd755a');
    paint(c, 'M-10 -9L4 -6 14 0 4 6 -10 9 -3 0Z', '#eca339', '#4b2f3a', 2);
    paint(c, 'M-10 -9L5 -6 14 0 -3 -3ZM-10 9L5 6 14 0 -3 3Z', '#fff3bc');
    paint(c, 'M-3 0L2 -3 7 0 2 3Z', '#fff');
    c.restore();
}

function ring(c, radius, color, width, start = 0, end = tau) {
    c.beginPath();
    c.arc(0, 0, radius, start, end);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
}

export function drawMine(c, mine) {
    const armed = 1 - Math.max(0, mine.fuse / mine.maxFuse);
    c.save();
    c.translate(mine.x, mine.y);
    c.setLineDash([7, 6]);
    ring(c, mine.radius, '#fac45c80', 1.5);
    c.setLineDash([]);
    paint(c, 'M-12 -6L-6 -12H6L12 -6V6L6 12H-6L-12 6Z', '#442d39', '#ffbb46', 3);
    paint(c, 'M-6 -7H6L0 7Z', '#ffca4d');
    ring(c, 17, '#ffe487', 3, -Math.PI / 2, armed * tau - Math.PI / 2);
    c.restore();
}

export function drawAura(c, player, garlic, reduced) {
    const r = garlic.getRange(player);
    const beat = reduced ? 0 : Math.max(0, 1 - garlic.cooldown / garlic.getCooldown(player));
    if (garlic.isEvolved?.()) {
        c.save();c.strokeStyle='#ffdf84';c.lineWidth=2;c.setLineDash([12,5,2,5]);
        c.beginPath();c.arc(player.x,player.y,r*0.95,0,Math.PI*2);c.stroke();c.restore();
    }
    c.save();
    c.translate(player.x, player.y);
    ring(c, r - 5, '#b2ff7425', 10);
    ring(c, r, '#c7ff8c9a', 1.6);
    for (let i = 0; i < 12; i++) {
        c.rotate(tau / 12);
        c.save();
        c.translate(r - 11 + beat * 5, 0);
        paint(c, 'M-8 -5L2 0 -8 5 -4 0Z', '#cdff90b0');
        c.restore();
    }
    c.restore();
}

// Bounded world-space events. Capture instantaneous strikes at their hit
// positions. Only drain follows live entities while energy flows back.
export class AttackEffects {
    constructor() {
        this.events = [];
    }
    emit(kind, origin, target, duration) {
        if (this.events.length >= 64) this.events.shift();
        this.events.push({ kind, x: origin.x, y: origin.y, target, duration, age: 0 });
    }
    update(dt) {
        for (let i = this.events.length - 1; i >= 0; i--) {
            const e = this.events[i];
            e.age += dt;
            if (e.age >= e.duration) this.events.splice(i, 1);
        }
    }
    render(c, player, reduced) {
        for (const e of this.events) {
            const t = e.age / e.duration;
            c.save();
            c.globalAlpha *= Math.min(1, (1 - t) * 1.8);
            if (e.kind === 'drain') {
                drawDrain(c, e.target, player, reduced ? 0.45 : t);
            } else {
                c.translate(e.x, e.y);
                if (e.kind === 'bolt') drawBolt(c, e.target);
                else drawBlast(c, e.kind, e.target, reduced ? 1 : Math.min(1, t * 2.6), reduced);
            }
            c.restore();
        }
    }
}

function drawBolt(c, end) {
    const dx = end.x, dy = end.y;
    const distance = Math.hypot(dx, dy);
    c.rotate(Math.atan2(dy, dx));
    c.beginPath();
    c.moveTo(0, 0);
    for (let i = 1; i <= 7; i++) {
        c.lineTo(distance * i / 8, [0, 5, -7, 2, -10, 8, -3, 6][i]);
    }
    c.lineTo(distance, 0);
    c.lineJoin = 'round';
    c.strokeStyle = '#9377ffaa';
    c.lineWidth = 8;
    c.stroke();
    c.strokeStyle = '#fffbb6';
    c.lineWidth = 2.8;
    c.stroke();
    c.translate(distance, 0);
    paint(c, 'M-16 0L-4 -3 0 -14 3 -3 16 0 3 3 0 14 -4 3Z', '#fff9b1');
}

function drawDrain(c, enemy, player, t) {
    const dx = player.x - enemy.x, dy = player.y - enemy.y;
    c.translate(enemy.x, enemy.y);
    c.rotate(Math.atan2(dy, dx));
    const length = Math.hypot(dx, dy);
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(length / 2, -22, length, 0);
    c.strokeStyle = '#af247880';
    c.lineWidth = 7;
    c.stroke();
    c.strokeStyle = '#ff8acb';
    c.lineWidth = 2;
    c.stroke();
    c.translate(t * length, -44 * t * (1 - t));
    paint(c, 'M-11 0L0 -4 7 0 0 4Z', '#fff3fc', '#ff68bf', 2);
}

function drawBlast(c, kind, radius, progress, reduced) {
    const frost = kind === 'frost';
    const sweep = kind === 'sweep';
    const color = frost ? '#83dcff' : sweep ? '#ff517a' : '#ffb038';
    const r = radius * (0.42 + 0.58 * progress);
    ring(c, radius, color + '90', 1.5);
    ring(c, r - 4, color + '50', 9);
    if (sweep) {
        if (!reduced) c.rotate(progress * Math.PI);
        for (let i = 0; i < 3; i++) {
            c.rotate(tau / 3);
            ring(c, r, color, 8, 0, 1.88);
            ring(c, r + 2, '#fff6dd', 3, 0.4, 1.88);
        }
        return;
    }
    ring(c, r, '#fffce4', 2);
    for (let i = 0; i < 16; i++) {
        c.rotate(tau / 16);
        c.save();
        c.translate(r, 0);
        if (frost) {
            paint(c, 'M-25 0L-8 -5 3 0 -8 5Z', '#7edbff', '#dfffff');
            paint(c, 'M-25 0L-8 -5 3 0Z', '#e9ffff');
        } else {
            paint(c, 'M-30 -7L3 0 -22 6 -13 0Z', '#ffb13c');
        }
        c.restore();
    }
}
