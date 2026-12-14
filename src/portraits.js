/** Vector portraits in a shared 120-unit square. Rasterize once per appearance,
 * so a full wave costs one blit per creature, even during hit flashes. */
/* global Path2D */
const ink = '#0b0a1c';
const sprites = new Map();

function brushes(c) {
    c.lineJoin = 'round';
    c.lineCap = 'round';
    function path(d, fill, stroke = null, width = 2) {
        const p = new Path2D(d);
        if (fill) {
            c.fillStyle = fill;
            c.fill(p);
        }
        if (stroke) {
            c.lineWidth = width;
            c.strokeStyle = stroke;
            c.stroke(p);
        }
    }
    function mirror(fn) {
        c.save();
        fn();
        c.scale(-1, 1);
        fn();
        c.restore();
    }
    function shade(top, bottom, y1 = -40, y2 = 40) {
        const g = c.createLinearGradient(0, y1, 0, y2);
        g.addColorStop(0, top);
        g.addColorStop(1, bottom);
        return g;
    }
    function gem(x, y, w, h, light, dark) {
        c.save();
        c.translate(x, y);
        c.scale(w, h);
        path('M0 -1L1 0 0 1 -1 0Z', dark);
        path('M0 -1L1 0 0 .4 -1 0Z', light);
        path('M0 -1V.4L-1 0Z', '#ffffffac');
        c.restore();
    }
    return { path, mirror, shade, gem };
}

const heroes = {
    standard: ['#8deaff', '#3282ef', '#172e75'],
    pact_glass_cannon: ['#97ffde', '#14c7a3', '#0c485b'],
    pact_frenzy: ['#fff295', '#ff8136', '#ac2352'],
    pact_juggernaut: ['#ffe294', '#dc9241', '#75414b']
};

function hero(c, id) {
    const { path: p, mirror, shade, gem } = brushes(c);
    const [hi, mid, dark] = heroes[id] || heroes.standard;
    const steel = shade('#fff9da', '#6e8bac');
    const wind = id === 'pact_glass_cannon';
    const heavy = id === 'pact_juggernaut';
    const storm = id === 'pact_frenzy';
    // Split mantle, boots, clasp and gauntlets.
    p('M-22 -4L-39 36 -9 30 0 42 11 28 40 35 23 -5Z', dark, ink, 5);
    mirror(() => {
        p('M3 21L23 20 26 37 30 40 29 45 6 45Z', '#354260', ink, 5);
        p('M8 34L22 32 24 37 8 39Z', steel);
        p('M0 3L25 2 23 26 0 35Z', mid, ink, 3);
        p('M0 18L20 10 17 23 0 31Z', dark);
        p('M22 6L32 5 39 20 31 29 22 26Z', steel, ink, 4);
    });
    if (wind) {
        p('M-13 1Q-34 -19 -57 -1L-39 0 -52 11Q-33 4 -19 16L-53 22 -41 26 -48 35Q-19 32 -9 16Z', mid, ink, 4);
        p('M-53 -3Q-29 -13 -18 5Q-34 -4 -53 -3M-45 24L-15 14 -25 23Z', hi);
        p('M-32 5Q-40 -30 3 -48L32 -44 20 -34Q38 -18 29 8L0 20Z', shade(hi, dark), ink, 5);
        p('M-30 2Q-26 -32 18 -40L-3 -27 22 -31 29 2Z', dark);
        p('M-24 1Q-22 -16 -2 -22Q23 -14 23 1L1 17Z', ink, hi, 3);
        p('M20 -25L48 -45 43 -28 26 -16 42 -20 31 -8 21 -6Z', hi, ink, 3);
    } else if (storm) {
        p('M-30 6L-43 -21 -26 -15 -31 -42 -10 -28 4 -55 11 -33 37 -47 30 -24 46 -29 29 8Z', shade(hi, mid), ink, 5);
        p('M-25 4L-27 -17 -13 -10 1 -36 5 -20 24 -30 21 3Z', '#fffac8');
        p('M-29 -7L-9 -15 0 -7 26 -19 29 1 16 14 -20 13Z', ink, dark, 4);
        mirror(() => p('M25 3L39 -9 37 9 51 5 35 34 37 17 26 20Z', hi, dark, 3));
    } else if (heavy) {
        p('M-31 2L-31 -27 -16 -39 16 -39 31 -27 31 2 0 17Z', shade('#a0b5cc', '#25304e'), ink, 5);
        mirror(() => {
            p('M22 -23L38 -31 42 -45 50 -25 32 -7Z', steel, ink, 4);
            p('M0 -27L30 -22 27 -12 0 -17Z', hi);
            p('M0 -12L26 -15 21 1 0 6Z', ink);
            p('M18 6L36 -5 48 4 51 21 29 23Z', shade(hi, dark, 0, 25), ink, 5);
            p('M27 9L37 3 44 10 32 15Z', hi);
        });
        p('M-6 -37H6L4 9 0 14 -4 9Z', hi, dark, 2);
    } else {
        p('M-12 -23Q-27 -52 8 -52Q33 -52 35 -31L16 -38 20 -29 0 -33Z', mid, ink, 4);
        p('M-29 2L-30 -19Q-24 -37 0 -35Q24 -37 30 -19L29 2 0 18Z', steel, ink, 5);
        mirror(() => {
            p('M20 -10L43 -31 40 -14 31 -7 40 -9 27 4Z', '#fffbdc', ink, 3);
            p('M0 -11L24 -15 21 1 0 11Z', ink);
        });
        p('M-5 -33L5 -33 7 -16 1 -8 -7 -16Z', hi, dark, 2);
    }
    mirror(() => p('M6 -6L19 -10 16 -2 8 0Z', hi));
    p('M-26 0L0 9 26 0 22 13 0 23 -22 13Z', mid, ink, 4);
    p('M-23 3L0 11 23 4 0 17Z', hi);
    gem(0, 18, 6, 9, '#ffffff', dark);
}

function minion(c, def) {
    const { path: p, mirror, shade, gem } = brushes(c);
    const coat = shade(def.color, '#281838');
    if (def.ranged) {
        // Triangular cowl, floating ember and an upright casting focus.
        p('M-44 42L-27 4 -32 -9 -8 -49 11 -38 23 -9 16 5 29 41 -3 32 -16 48Z', shade('#ff935a', '#9e1446'), ink, 6);
        p('M-30 -6L-9 -36 16 -5 6 14 -20 13Z', ink, '#ffcf83', 4);
        p('M-23 -8L-10 -3 4 -9 -1 3 -9 7 -17 3Z', '#fff9a5');
        p('M-27 13L-6 24 13 12 -5 35Z', '#ffce68');
        p('M33 42L36 -18', null, '#ffb857', 8);
        p('M19 -27L35 -48 53 -27 36 -6Z', '#eb2344', ink, 5);
        gem(36, -27, 10, 13, '#fffed0', '#ffb131');
    } else {
        p('M-37 -13Q-35 -35 0 -35Q35 -35 37 -13L32 23 17 42 0 33 -17 42 -32 23Z', coat, ink, 6);
        mirror(() => {
            p('M14 -22L44 -41 35 -4 19 2Z', def.color, ink, 5);
            p('M13 -21L37 -33 25 -17Z', '#ffffff77');
            p('M0 -4L30 -16 25 14 0 25Z', ink);
            p('M5 2L24 -7 18 7 7 10Z', '#fff2c4');
            p('M10 17L22 13 16 29Z', '#ffdad5');
            p('M29 5L43 10 47 29 31 21 26 32 22 18Z', def.color, ink, 4);
        });
        if (def.bomber) p('M-4 -25L-17 -44 1 -40 12 -55 17 -32 5 -23Z', '#ffda56', '#f33339', 5);
    }
}

export const bossColors = {
    elite_warden: '#ff753b', reaper: '#ff4166', necromancer: '#59ffc3',
    void_lord: '#c473ff', ice_queen: '#74eaff', chrono_lich: '#ffcb67'
};

function boss(c, id) {
    const { path: p, mirror, shade, gem } = brushes(c);
    const light = bossColors[id];
    const bone = shade('#fffbd9', '#846481', -22, 20);
    const gold = shade('#fff2ac', '#b56939', -24, 22);
    const cloak = shade('#52416e', '#100e25');
    const glow = shade('#ffffff', light, -12, 2);
    const eyes = () => mirror(() => {
        p('M2 -4L17 -10 12 0 5 1Z', light);
        p('M4 -4L13 -7 8 -2Z', '#fff');
    });
    function skull(x, y, scale) {
        c.save();
        c.translate(x, y);
        c.scale(scale, scale);
        p('M0 -22Q24 -22 19 -3L16 2 18 6 11 9 8 17 0 20 -8 17 -11 9 -18 6 -16 2 -19 -3Q-24 -22 0 -22Z', bone, ink, 2.4);
        mirror(() => {
            p('M1 -6L17 -11 14 0 6 4 2 2Z', ink);
            p('M4 -3L14 -7 9 -1 5 0Z', light);
            p('M1 3L5 8 1 7ZM3 11L6 17 3 18Z', ink);
            p('M12 3L18 1 14 6 8 7Z', '#fff3c3');
        });
        p('M-13 -15L-5 -18 -2 -11 0 -17 11 -18 3 -19 -6 -20Z', '#fffcdd');
        c.restore();
    }
    if (id === 'elite_warden') {
        // Furnace plate, paired horns, barred visor and a burning core.
        mirror(() => {
            p('M0 -25L25 -20 45 12 36 41 14 33 0 53Z', shade('#b12b22', '#3e1525'), ink, 3);
            p('M16 -13Q39 -26 39 -49Q54 -27 32 -5L22 0Z', gold, ink, 3);
            p('M29 -14L44 -32 36 -15 24 -5Z', '#b2341d');
            p('M16 7L38 -10 55 6 51 22 38 18 29 28Z', shade('#ed6631', '#50152b'), ink, 3);
            p('M25 7L38 -5 51 6 36 3 30 11Z', gold);
            p('M30 18L46 11 50 34 40 42 31 34 37 30Z', cloak, ink);
            p('M4 24L26 15 19 33 0 45Z', gold, ink);
        });
        p('M-24 2L-24 -22 -11 -34 11 -34 24 -22 24 2 0 23Z', shade('#912e30', ink), ink, 3);
        p('M-9 -23Q-23 -39 -8 -52Q-10 -40 -3 -39L4 -56Q18 -37 9 -24Z', light, ink);
        p('M-5 -26L1 -42 6 -28Z', '#fff68e');
        mirror(() => {
            p('M0 -26L20 -19 22 -11 0 -16Z', gold);
            p('M0 -6L20 -13 18 -3 0 3Z', '#ff4a14');
            p('M5 3L14 0 11 10 7 13Z', gold);
        });
        eyes();
        p('M0 -21L5 -8 0 16 -5 -8Z', gold);
        gem(0, 30, 9, 13, '#fff571', '#ff4a11');
    } else if (id === 'reaper') {
        // A ragged eclipse hood beneath a sweeping crescent.
        p('M-50 38Q-70 -18 -19 -44Q2 -56 35 -43L53 -24Q12 -46 -24 -20Q-46 -2 -50 38Z', bone, ink, 2.5);
        p('M-50 38Q-49 -20 -4 -31Q24 -39 53 -24Q16 -46 -22 -27Q-47 -13 -50 38Z', light);
        p('M45 -33L21 44', null, ink, 7);
        p('M45 -33L21 44', null, '#ba865b', 3);
        p('M-40 46L-34 12 -44 21 -29 -9Q-22 -39 4 -39L25 -27 36 6 24 17 32 49 10 38 7 53 -7 42 -27 50 -21 30Z', cloak, ink, 3);
        p('M-33 9L-21 -18 3 -36 17 -26 -1 -27 -14 -14 -7 -20 -24 10Z', '#967091');
        p('M-31 17Q-15 -18 1 -25Q19 -17 28 14L4 30Z', ink, '#921c46', 2);
        skull(0, 0, 0.85);
        p('M-27 -3L2 -26 25 -4 5 -12 -2 -8 -11 -12Z', '#18132d');
        p('M-34 5L-8 17 13 14 32 5 18 24 -9 32 -41 21 -19 22Z', shade('#fc4463', '#700c3f', 4, 29), ink);
        p('M-23 13L-5 20 24 12 7 22 -7 25Z', '#ff9379');
        p('M-9 24L-21 42 -34 38 -54 47 -40 30Z', light, ink);
        gem(3, 27, 6, 9, '#fff3bf', light);
    } else if (id === 'necromancer') {
        mirror(() => {
            p('M0 0L31 -19 36 15 47 48 24 35 22 51 0 43Z', shade('#327863', '#15132e'), ink, 3);
            p('M2 19L27 6 32 26 21 19 8 42Z', cloak, ink);
            p('M0 -13L21 -26 16 -40 28 -32 38 -47 36 -31 47 -36 34 -21 20 -11 12 5Z', bone, ink);
            p('M27 1Q15 -16 30 -26Q23 -11 35 -18L41 -33Q57 -9 40 5Z', light);
            skull(36, 9, 0.57);
            p('M4 23L27 12 21 23 8 32 8 46 0 53Z', gold, ink);
        });
        p('M-24 -8L-18 -28 0 -40 18 -28 24 -8 15 10 0 26 -15 10Z', cloak, ink, 3);
        skull(0, 1, 0.92);
        p('M-20 -23L-7 -18 0 -33 7 -18 20 -23 10 -10 0 -6 -10 -10Z', gold, ink);
        gem(0, -19, 5, 10, light, '#0c473f');
        gem(0, 31, 9, 15, light, '#006454');
        gem(0, -46, 5, 9, light, '#00977a');
    } else if (id === 'void_lord') {
        // Hollow star with a single cat's eye and a floating, broken shell.
        mirror(() => {
            p('M0 49Q38 32 35 -3L51 -15 43 16 30 21 33 31 11 35Z', shade('#bd65f5', '#3c1a76'), ink, 3);
            p('M10 -8L15 -35 25 -22 46 -49 40 -19 29 -4 21 19Z', cloak, ink, 3);
            p('M24 -16L40 -36 35 -20 27 -10Z', light);
            p('M14 9L38 -8 56 -1 42 3 51 9 35 15 29 25Z', shade('#653ba4', '#281950'), ink, 2);
            p('M24 10L40 1 32 12Z', '#ebbeff');
            gem(46, 26, 5, 10, light, '#542aa2');
        });
        p('M0 -39L24 -10 26 15 0 48 -26 15 -24 -10Z', ink, '#8340c9', 2.5);
        p('M0 -55L8 -34 0 -18 -8 -34Z', '#4a237c', light);
        p('M-29 -6Q-2 6 30 -7Q16 24 0 24Q-14 22 -29 -6Z', '#702fe8');
        p('M-25 -4Q0 -24 25 -4Q0 26 -25 -4Z', glow, light, 2);
        gem(0, -2, 10, 15, '#d735ff', '#9124ee');
        p('M0 -15Q9 -5 0 12Q-9 -5 0 -15Z', ink);
        gem(4, -7, 3, 4, '#fff', '#fff');
        p('M-12 20L0 25 12 20 0 37Z', light);
        gem(0, 47, 5, 10, '#fff', '#7d3de2');
    } else if (id === 'ice_queen') {
        const ice = shade('#f1ffff', '#3586d4', -25, 28);
        mirror(() => {
            p('M12 21L22 -19 40 -39 35 -10 54 -21 42 4 53 4 26 34Z', ice, '#102450', 2);
            p('M31 6L37 -31 29 -14 22 18 49 -15Z', '#4896cd');
            p('M0 4L21 -7 34 21 43 42 24 36 18 49 0 40Z', shade('#3278b3', '#161a4b'), ink, 2);
            p('M10 -30Q34 -21 24 0Q21 17 37 25Q17 24 11 9Z', ice, '#193964');
            p('M0 17L31 6 18 25 26 25 0 51Z', ice, '#122450');
            p('M2 21L22 12 9 27 1 45Z', '#235cb2');
        });
        p('M0 -32Q28 -26 16 0L11 9 0 16 -11 9 -16 0Q-28 -26 0 -32Z', shade('#1a1c4e', '#487ab8', -9, 16), ink);
        eyes();
        p('M-25 -43L-8 -28 0 -55 8 -28 25 -43 19 -15 0 -5 -19 -15Z', ice, '#162b60', 2);
        p('M-20 -33L-4 -20 0 -44 4 -20 20 -33 14 -17 0 -9 -14 -17Z', '#3282cb');
        gem(0, -21, 6, 13, '#fff', light);
        gem(0, 27, 8, 12, '#fff', '#087ca8');
        mirror(() => gem(47, 25, 4, 9, '#fff', light));
    } else {
        // The lich sits inside a brass escapement. The twelve ticks survive at arena scale.
        c.save();
        c.fillStyle = '#142343';
        c.strokeStyle = gold;
        c.lineWidth = 3;
        c.beginPath();
        c.arc(0, -6, 43, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.translate(0, -6);
        for (let i = 0; i < 12; i++) {
            p('M-2 -40H2L0 -31Z', '#ffdfa0');
            c.rotate(Math.PI / 6);
        }
        c.restore();
        mirror(() => {
            p('M0 48L30 31 27 15 46 13 54 -6 27 2 18 -8 0 18Z', shade('#5977aa', '#10213b'), ink, 3);
            p('M4 24L26 7 50 -1 39 9 29 10 18 25 8 40Z', gold, ink);
            p('M5 -17L22 -33 17 -2 25 2 12 18 0 22Z', cloak, ink);
            gem(35, 27, 4, 9, '#fff', '#51cded');
        });
        skull(0, -1, 0.82);
        p('M-20 -26L-7 -18 0 -39 7 -18 20 -26 13 -12 0 -7 -13 -12Z', gold, ink);
        gem(0, -20, 4, 8, '#89fbff', '#2169bf');
        p('M-13 19H13L5 34 13 49H-13L-5 34Z', '#0e2540', gold, 3);
        p('M-8 25H8L0 34 8 45H-8L0 34Z', '#7cf6ff');
        gem(0, -48, 5, 9, '#fff', light);
    }
}

function stamp(ctx, key, resolution, draw, x, y, radius, tint) {
    const variant = key + (tint || '');
    let image = sprites.get(variant);
    if (!image) {
        image = document.createElement('canvas');
        image.width = image.height = resolution;
        const c = image.getContext('2d');
        c.translate(resolution / 2, resolution / 2);
        c.scale(resolution / 120, resolution / 120);
        draw(c);
        if (tint) {
            c.globalCompositeOperation = 'source-atop';
            c.fillStyle = tint;
            c.fillRect(-60, -60, 120, 120);
        }
        sprites.set(variant, image);
    }
    ctx.drawImage(image, x - radius, y - radius, radius * 2, radius * 2);
}

export function drawHero(ctx, id, x, y, radius) {
    stamp(ctx, radius > 90 ? id + '-large' : id, radius > 90 ? 400 : 160, (c) => hero(c, id), x, y, radius);
}

export function drawFoe(ctx, def, x, y, radius, tint) {
    const major = def.boss || def.elite;
    stamp(ctx, def.id, major ? 480 : 80, (c) => {
        if (major) boss(c, def.id);
        else minion(c, def);
    }, x, y, radius, tint);
}

export function drawCrystal(ctx, x, y, size) {
    stamp(ctx, 'xp', 56, (c) => {
        const { path: p, gem } = brushes(c);
        p('M0 -52L35 -9 0 52 -35 -9Z', '#1bdaa9', '#052931', 9);
        gem(0, 0, 34, 51, '#73ffce', '#099887');
        p('M0 -50L-10 -12 0 42 -30 -9Z', '#edfff4');
    }, x, y, size * 1.45);
}

export function drawEmber(ctx, shot) {
    ctx.save();
    ctx.translate(shot.x, shot.y);
    ctx.rotate(Math.atan2(shot.vy, shot.vx));
    stamp(ctx, 'ember', 96, (c) => {
        const { path: p } = brushes(c);
        p('M24 -19Q54 0 24 19L-2 20 -43 11 -22 5 -58 -1 -12 -10 -34 -20 4 -18Z', '#ff3b31', '#570a28', 5);
        p('M23 -13Q46 0 23 13L-14 1Z', '#ff9b2a');
        p('M9 0A10 10 0 1 0 29 0A10 10 0 1 0 9 0', '#fffcdc');
    }, -shot.size * 0.9, 0, shot.size * 2.9);
    ctx.restore();
}
