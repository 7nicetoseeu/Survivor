import { getLocale, t } from './i18n.js';
import { BOSS_SKILLS } from './data.js';

export const text = (zh, en) => getLocale() === 'en' ? en : zh;
export const pick = (list, rng = Math.random) => list[Math.floor(rng() * list.length)];
export function sample(list, n, rng = Math.random) {
    const rest = [...list], result = [];
    while (rest.length && result.length < n) result.push(rest.splice(Math.floor(rng() * rest.length), 1)[0]);
    return result;
}
export const blessings = {
    focus: ['III','极致专精','Mastery','武器伤害 +70%｜限 3 把武器，溢出卡位封锁','+70% weapon damage. After 3 weapons new weapon cards are sealed.'],
    greed: ['✧','贪婪之心','Greed','经验 +38%｜击杀小怪有 25% 概率增援一只','+38% XP. 25% chance of reinforcements on kill.'],
    glass: ['◇','玻璃大炮','Glass Cannon','全部伤害 +100%｜最大生命始终减半','Double damage. Halve final maximum HP.'],
    luck: ['✤','幸运眷顾','Fortune','每次升级提供 4 个选项｜升级所需经验 +15%','Choose from four upgrades per level. Level-up XP required +15%.'],
    life: ['♢','不死之身','Undying','复活 2 次，恢复 35% 生命并无敌 2 秒｜治疗减半','Revive twice at 35% HP with 2s immunity. Healing halved.'],
    hunter: ['⚔','首领猎手','Boss Hunter','对精英与首领伤害 +45%，击败首领回血 30%｜对小怪伤害 -12%','+45% damage to elites & bosses, heal 30% HP on boss kill. -12% damage to normal enemies.'],
    magnet: ['◎','磁暴拾荒','Scavenger Surge','拾取范围 +100%，移速 +12%｜经验晶体 12 秒后消失','+100% pickup range, +12% move speed. XP orbs expire after 12s.'],
    haste: ['⚡','高压试炼','Frenzy Trial','经验获取 +30%，刷怪频率 +20%｜敌人移速 +15%','+30% XP gain, +20% spawn rate. Enemy move speed +15%.'],
    heir: ['♛','秘技传承者','Heir of Secrets','开局随机获 1 个首领秘技且冷却 -25%｜开局即战双首领，仅首个阵亡首领掉落秘技','Start with 1 random boss power & -25% cooldown. Start against twin bosses; only the first slain grants a power.']
};
export const blessingName = id => text(blessings[id][1],blessings[id][2]);
export function bless(p, id) {
    p.blessing = id;
    p.lives = id === 'life' ? 2 : 0;
    if (id === 'luck') p.expToNext = Math.round(p.expToNext * 1.15);
    p.recalculateStats();
}
export const randomSkill = (p, rng = Math.random) => {
    const pool = [...Object.values(BOSS_SKILLS), ...Object.values(extras)].filter(
        d => !p?.bossSkills?.some(s => s.def.id === d.id)
    );
    return pool.length ? pick(pool, rng) : null;
};
export function locked(p, option) {
    return p.blessing === 'focus' && p.weapons.length >= 3 && option?.type === 'weapon' &&
        !p.weapons.some(w => w.id === option.data.id);
}
export const mutations = {
    whip: ['雷霆之鞭|Chain lightning','鲜血之鞭 · 击杀回血|Blood whip · heal on kill','幻影之鞭 · 二次挥击|Echo strike'],
    knife: ['弹射飞刀|Ricochet','分裂飞刀|Split blades','穿透爆炸|Blast piercing'],
    magic_wand: ['多重追踪|Multi homing','寒冰魔弹|Frost shot','黑洞魔弹|Gravity well'],
    lightning: ['额外连锁|Extra chains','持续电场|Static field','暴击追加落雷|Critical thunder'],
    garlic: ['剧毒叠加|Stacking poison','生命汲取|Leech','周期击退|Repulsion'],
    orbit: ['追加环绕层|Outer orbit','星刃分裂|Split stars','星刃外射|Star burst'],
    frost_nova: ['深度冻结|Deep freeze','冰晶碎裂|Shatter','多次扩散|Aftershocks'],
    axe: ['落地震荡|Ground slam','战斧召回|Recall','巨型战斧|Colossus'],
    mine: ['连环引爆|Chain reaction','燃烧地面|Fire patch','磁力吸附|Magnet'],
    soul_drain: ['多目标连接|Multi drain','生命护盾|Life barrier','灵魂爆炸|Soul burst'],
    boomerang: ['往返加速|Accelerate','分裂回旋|Fork','旋风吸附|Vortex'],
    retro_blaster: ['散射激光|Scatter','持续光束|Sustained beam','命中爆破|Detonate']
};
export const mutationName = (id, i) => text(...mutations[id][i].split('|'));
const branches = [
    ['elite_warden','trail','♨',1,32,'熔岩轨迹','Magma trail','移动留下持续灼烧的熔岩。','Leave burning ground as you move.'],
    ['reaper','wheel','☾',5,70,'死亡镰轮','Reaper wheel','每 5 秒召唤环绕收割的巨镰。','Summon orbiting scythes every 5s.'],
    ['necromancer','army','♙',1,36,'亡者军团','Legion','击杀有 25% 概率召唤友方亡灵追击。','Kills have a 25% chance to raise a ghost.'],
    ['void_lord','rift','◉',7,42,'虚空裂隙','Void rifts','每 7 秒生成三个黑洞，吸附并撕裂敌人。','Three gravity wells pull and damage foes every 7s.'],
    ['ice_queen','freeze','❄',6,110,'永冻领域','Permafrost','每 6 秒冻结周围敌人，解冻时引爆冰晶。','Freeze nearby foes every 6s, then shatter.'],
    ['chrono_lich','stop','◷',9,0,'时间停滞','Time stop','每 9 秒暂停敌人与敌方弹丸 3 秒。','Stop enemies and hostile shots for 3s every 9s.']
];
export const extras = Object.fromEntries(branches.map(([source,id,icon,cooldown,baseDamage,...label]) => [id,{source,id,icon,cooldown,baseDamage,label}]));
export const skillName = id => extras[id] ? text(...extras[id].label) : t(`boss_skill_${id}_name`);
export const skillDesc = id => extras[id] ? text(...extras[id].label.slice(2)) : t(`boss_skill_${id}_desc`);
export function rewards(p, source) {
    const available = [...Object.values(BOSS_SKILLS),...Object.values(extras)].filter(d=>!p.bossSkills.some(s=>s.def.id===d.id));
    const own = available.filter(d=>(d.source || d.id)===source);
    if (!p.chaos) return own;
    const first = pick(own);
    return first ? [first,...sample(available.filter(d=>d!==first),2)] : sample(available,3);
}
export const bossDamage = {elite_warden:[12,22],reaper:[18,30],necromancer:[22,36],void_lord:[28,46],ice_queen:[28,46],chrono_lich:[35,58]};
export function deathText(hit) {
    if (!hit) return '';
    const [id, kind] = hit.source.split(':');
    const cause = {contact:'身体碰撞|Contact',shot:'弹丸|Projectile',blast:'爆炸|Blast',dash:'冲锋|Dash',rune:'法阵|Rune',wave:'冲击波|Shockwave',zone:'生存禁区|Toxic zone',cold:'严寒|Cold'};
    const mobs = {bat:'蝙蝠',zombie:'僵尸',skeleton:'骷髅',mage:'法师',wolf:'恶狼',bomber:'爆破怪',slime:'史莱姆',slimeling:'小史莱姆',illusionist:'幻术师',ghost:'幽灵',golem:'魔像'};
    const name = bossDamage[id] ? t(`boss_${id}_name`) : text(mobs[id] || id,id);
    return `${name} ${text(...(cause[kind]||cause.contact).split('|'))}  ·  ${text('受击前生命','HP before hit')} ${+hit.hp.toFixed(1)}  ·  ${text('实际伤害','Damage')} ${+hit.taken.toFixed(1)}`;
}
