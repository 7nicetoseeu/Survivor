/** Isolated, silent illustrations. Never call Weapon.fire, consume the game's
 * randomness, or touch live enemies while the upgrade menu is open. */
import { drawHero, drawFoe } from './portraits.js';
import { ENEMIES } from './data.js';
import { AttackEffects, drawWhip, drawShot, drawShard, drawMine, drawAura } from './combat-art.js';

const tau = Math.PI * 2;
const targets = [ENEMIES.BAT, ENEMIES.ZOMBIE, ENEMIES.SKELETON];

export function weaponPreview(canvas, def, level, mode, reduced, mutation) {
    const c = canvas.getContext('2d');
    const evolved = level >= def.evolveLevel;
    const fx = new AttackEffects();
    const player = { x: 0, y: 0 };
    const foe = (x, y, i = 0) => drawFoe(c, targets[i], x, y, 15);
    const hero = () => drawHero(c, mode, player.x, player.y, 24);
    const pulse = (kind, r, age) => {
        fx.emit(kind, player, r, 1);
        fx.events.at(-1).age = age;
    };
    function frame(phase) {
        c.setTransform(canvas.width / 280, 0, 0, canvas.height / 136, canvas.width / 2, canvas.height / 2);
        c.clearRect(-140, -68, 280, 136);
        const m=mutation==='cycle'?Math.floor(phase)%3:mutation;
        const t = phase % 1;
        fx.events.length = 0;
        player.x = 0;
        if (def.type === 'projectile') {
            player.x = -94;
            foe(94, 0, 1);
            let count = def.projectileCount + Math.floor((level - 1) / 2);
            if (evolved && def.id === 'knife') count = Math.max(5, count);
            if (evolved && ['axe', 'magic_wand'].includes(def.id)) count = Math.max(count, def.id === 'axe' ? 2 : 3);
            const travel = def.boomerang ? 1 - Math.abs(t * 2 - 1) : t;
            for (let i = 0; i < count; i++) {
                const spread = (i - (count - 1) / 2) * (evolved ? 26 : 19);
                const arc = def.arc ? -32 * Math.sin(travel * Math.PI) : 0;
                const y = arc + spread * (def.homing ? Math.sin(travel * Math.PI) : travel);
                drawShot(c, {
                    id: def.id, x: -76 + travel * 176, y, travelDist: t * (def.boomerang ? 352 : 176),
                    vx: def.boomerang && t > 0.5 ? -176 : 176, vy: spread - (def.arc ? 98 * Math.cos(t * Math.PI) : 0)
                }, reduced);
            }
        } else if (def.type === 'instant') {
            player.x = -84;
            const points = [[5, 20], [91, -9], [62, 37]];
            for (const [i, [x, y]] of points.entries()) {
                foe(x, y, i);
                if (i === 0 || evolved) fx.emit('bolt', { x, y: -68 }, { x: 0, y: y + 68 }, 1);
                if (level >= 3 && i > 0) {
                    const [px, py] = points[i - 1];
                    fx.emit('bolt', { x: px, y: py }, { x: x - px, y: y - py }, 1);
                }
            }
            fx.update(t);
        } else if (def.type === 'drain') {
            player.x = evolved ? 0 : -67;
            for (const x of evolved ? [-97, 97] : [80]) {
                foe(x, 2, 1);
                fx.emit('drain', player, { x, y: 2 }, 1);
            }
            fx.update(t);
        } else if (def.type === 'mine') {
            player.x = -94;
            foe(56, 0, 1);
            for (const x of evolved ? [5, 65] : [31]) {
                const radius = x === 65 ? 41 : 52;
                if (t < 0.66) drawMine(c, { x, y: 0, radius, fuse: 0.66 - t, maxFuse: 0.66 });
                else fx.emit('mine', { x, y: 0 }, radius, 0.34);
            }
            if (t >= 0.66) fx.update(t - 0.66);
        } else {
            const wide = def.type === 'melee' && !evolved;
            foe(wide ? -79 : -42, -10);
            foe(wide ? 74 : 41, 13, 1);
            if (wide) {
                const swing = t < 0.6 ? { x: 0, y: 0, range: 90, age: t / 2,
                    hits: [{ x: -79, y: -10 }, { x: 74, y: 13 }] } : null;
                drawWhip(c, player, { swing, cooldown: (1 - t) / 2, getRange: () => 90 }, reduced);
            } else if (def.type === 'orbit') {
                const n = (2 + Math.floor((level - 1) / 2)) * (evolved ? 2 : 1);
                for (let i = 0; i < n; i++) {
                    const angle = (i / n + t) * tau;
                    drawShard(c, { angle, x: 51 * Math.cos(angle), y: 51 * Math.sin(angle) }, reduced);
                }
            } else if (def.type === 'aura') {
                drawAura(c, player, { isEvolved:()=>evolved, getRange: () => 57, cooldown: 1 - t, getCooldown: () => 1 }, reduced);
            } else if (def.type === 'nova') {
                pulse('frost', 55, evolved ? (t * 2) % 1 : t);
            } else if (def.type === 'melee') pulse('sweep', 54, t);
        }
        fx.render(c, player, reduced);
        if(m!=null)variant(c,def.id,m,t,player);
        hero();
    }
    const still = def.type === 'melee' ? 0.14 : def.type === 'projectile' && def.boomerang ? 0.26 : 0.44;
    let raf = null;
    function stop() {
        if (raf !== null) cancelAnimationFrame(raf);
        raf = null;
        frame(still);
    }
    stop();
    return {
        stop,
        play() {
            if (reduced || raf !== null) return;
            const start = performance.now();
            const period = def.type === 'orbit' ? 2400 : def.type === 'mine' ? 1600 : 1100;
            function animate(now) {
                frame((now - start) / period + still);
                raf = requestAnimationFrame(animate);
            }
            raf = requestAnimationFrame(animate);
        }
    };
}

function variant(c,id,m,t,p){
    const effects={whip:['arc','heal','echo'],knife:['arc','split','blast'],magic_wand:['split','ice','well'],lightning:['arc','field','bolt'],garlic:['poison','heal','ring'],orbit:['ring','split','burst'],frost_nova:['ice','burst','ring'],axe:['blast','return','giant'],mine:['echo','fire','well'],soul_drain:['arc','shield','blast'],boomerang:['return','split','well'],retro_blaster:['split','beam','blast']};
    const kind=effects[id][m];c.save();c.translate(p.x?68:0,0);
    const color=({ice:'#91ebff',heal:'#85ff9b',fire:'#ff793f',blast:'#ffbb57',poison:'#90f55d',well:'#d198ff',beam:'#ff88fb',shield:'#65dfff'})[kind]||'#ffe58b';
    c.strokeStyle=color;c.fillStyle=color;c.lineWidth=2;
    if(['arc','bolt','beam'].includes(kind)){
        c.beginPath();c.moveTo(-120,0);for(let i=0;i<9;i++)c.lineTo(-95+i*22,kind==='beam'?0:Math.sin(i*4+t*19)*23);c.lineWidth=kind==='beam'?8:2;c.stroke();
    }else if(['split','burst','giant','return'].includes(kind)){
        for(let i=-2;i<=2;i++){if((kind==='giant'||kind==='return')&&i)continue;c.save();c.rotate(i*(kind==='burst'?1.25:0.5));if(kind==='giant')c.scale(2,2);
            drawShot(c,{id:id==='axe'?'axe':'knife',x:kind==='return'?55-108*t:55*t,y:0,vx:200,vy:0,travelDist:180*t},false);c.restore();}
    }else if(kind==='heal'){for(let i=0;i<4;i++){const x=(i-1.5)*52*(1-t);c.fillRect(x-6,-1,12,3);c.fillRect(x-1,-6,3,12);}}
    else {for(let i=0;i<3;i++){const k=(t+i/3)%1;c.globalAlpha=1-k;c.beginPath();c.arc(0,0,kind==='shield'?36:kind==='well'?56-51*k:57*k,0,tau);c.stroke();}}
    c.restore();
}
