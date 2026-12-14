/** The 15-minute checkpoint and its continuous, reward-free boss waves. */
import { CONFIG } from './config.js';
import { BOSSES } from './data.js';
import { Enemy } from './entities.js';
import { sample, text } from './run-rules.js';

const roster = Object.values(BOSSES);
const tau = 2 * Math.PI;

export function roundStats(round) {
    // Keep bosses comparable across random draws. Escalate even when a weaker
    // archetype follows the lich. Bound runaway values and simulation step size.
    const step = Math.min(round - 1, 60);
    return {
        count: round <= 3 ? 2 : 3,
        hp: 1.8 ** step,
        damage: 1.55 ** step,
        speed: Math.min(330, 145 + 38 * step),
        interval: Math.max(1.45, 3.4 * 0.8 ** step)
    };
}

// Greedy angular spacing also works when the player is backed into a corner.
function spawnPoints(p, count) {
    const points = [];
    const start = Math.random() * tau;
    const candidates = [];
    for (let i = 0; i < 48; i++) {
        const angle = start + i * tau / 48;
        const x = p.x + 335 * Math.cos(angle), y = p.y + 335 * Math.sin(angle);
        if (x >= 76 && y >= 76 && x <= CONFIG.ARENA_WIDTH-76 && y <= CONFIG.ARENA_HEIGHT-76) {
            candidates.push({x, y});
        }
    }
    while (points.length < count) {
        let best = -1, choice;
        for (const candidate of candidates) {
            const gap = Math.min(...points.map(q => Math.hypot(q.x-candidate.x, q.y-candidate.y)));
            if (gap > best) { best = gap; choice = candidate; }
        }
        points.push(choice);
    }
    return points;
}

export function enterEndless(g) {
    // Retire old bosses without triggering kills, drops or queued attacks.
    g.enemies = g.enemies.filter(e => !e.boss && !e.elite);
    g.enemyProjectiles.length = 0;
    g.telegraphs.length = 0;
    g.arrival = g.warning = g.domain = null;
    g.endless = { round: 0, kills: 0, bosses: [], startedAt: g.gameTime, rage: 0 };
    // Let the previous event finish (notably the sixth warp) before placing bosses.
    g.events?.tick(g, 0);
    nextRound(g);
    g.spatial.insertAll(g.enemies);
}

// A new round must never reset pressure for a build that can out-heal contact damage.
function empower(boss, stats, rage) {
    const power = stats.damage * 1.8 ** Math.min(rage, 60);
    boss.damage = Math.round(36 * power);
    boss.skillDamage = Math.round(52 * power);
    boss.speed = Math.min(360, stats.speed + 35 * rage);
    boss.abilityInterval = Math.max(1.35, stats.interval * 0.82 ** rage);
    boss.abilityTimer = Math.min(boss.abilityTimer, boss.abilityInterval);
}

function nextRound(g) {
    const run = g.endless;
    run.round++;
    const stats = roundStats(run.round);
    const positions = spawnPoints(g.player, stats.count);
    const hpScale = g._computeDifficultyMults().hpMult * stats.hp;
    run.bosses = sample(roster, stats.count).map((def, i) => {
        const {x,y} = positions[i];
        const boss = new Enemy(x, y, def, hpScale, 1);
        boss.endlessRound = run.round;
        boss.hp = boss.maxHp = Math.round(Math.max(7500, def.hp) * hpScale);
        boss.abilityTimer = 1.1 + i * 0.45;
        empower(boss, stats, run.rage);
        boss.expValue = 0;
        g.createParticles(x, y, def.color, 12);
        return boss;
    });
    g.enemies.push(...run.bosses);
    g.audio.bossSpawn();
    g._announce(text(`无尽第 ${run.round} 轮，${stats.count} 位首领`, `Endless wave ${run.round}, ${stats.count} bosses`));
}

export function updateEndless(g) {
    const run = g.endless;
    // Wait for the normal kill pass so simultaneous kills only advance once.
    if (run.bosses.every(e => !g.enemies.includes(e))) {
        nextRound(g);
        return;
    }
    const rage = Math.floor((g.gameTime - run.startedAt) / 12);
    if (rage <= run.rage) return;
    run.rage = rage;
    const stats = roundStats(run.round);
    for (const boss of run.bosses) {
        if (boss.hp > 0) empower(boss, stats, rage);
    }
    g.audio.bossWarn();
}
