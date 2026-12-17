import { GameState } from './config.js';
import { t } from './i18n.js';
import { saveSave } from './storage.js';
import { ENEMIES } from './data.js';
import { drawHero,drawFoe,bossColors } from './portraits.js';
import { weaponPreview } from './upgrade-preview.js';
import { text, blessings, bless, sample, skillName,skillDesc,extras,mutationName } from './run-rules.js';

const tau=Math.PI*2;
function titleArt(c) {
    const sky=c.createRadialGradient(856,282,80,800,350,757);
    ['#d3a39a','#7f6684','#403b66','#191d39','#0a1225'].forEach((v,i)=>sky.addColorStop(i/4,v));
    c.fillStyle=sky;c.fillRect(0,0,1200,800);
    c.fillStyle='#ffe8b9';c.beginPath();c.arc(852,260,137,0,tau);c.fill();
    c.strokeStyle='#ffe4b265';c.lineWidth=1.5;
    for(const r of [151,155,192]){c.beginPath();c.arc(852,260,r,0,tau);c.stroke();}
    for(let i=0;i<180;i++){
        const x=i*347%1200,y=i*i*17%445;c.fillStyle='#fff2bf9a';c.fillRect(x,y,1+i%3,1+i%3);
    }
    for(let i=0;i<4;i++) {
        c.fillStyle=['#605471','#423e60','#282d4c','#141d36'][i];
        c.beginPath();c.moveTo(0,800);
        for(let x=0;x<=1250;x+=50)c.lineTo(x,350+i*86+67*Math.sin(x*0.013+i*2.12)+Math.sin(x*0.041)*23);
        c.lineTo(1250,800);c.fill();
        for(let x=0;x<1240;x+=17){
            const y=362+i*86+67*Math.sin(x*0.013+i*2.12)+Math.sin(x*0.041)*23;
            const h=(22+i*15)*(1.5+Math.sin(x*22.5));
            for(let j=0;j<4;j++){
                const r=h*(0.064+j*0.036),b=y-h+j*h*0.2;c.beginPath();c.moveTo(x,b);c.lineTo(x-r,b+0.48*h);c.lineTo(x+r,b+0.48*h);c.fill();
            }
        }
    }
    c.fillStyle='#0e1326';c.fill(new Path2D('M0 670L430 711L598 678L716 625L793 613L980 620L1100 667L1200 620V800H0Z'));
    c.fillStyle='#282a45';c.fill(new Path2D('M625 667L716 625L793 613L980 620L900 638L756 635Z'));
    c.fillStyle='#fff2aa';for(let i=0;i<62;i++){c.globalAlpha=0.3+i%6/10;c.fillRect(470+((i*271)%725),375+i*177%374,3,4);}c.globalAlpha=1;
    drawHero(c,'standard',854,509,130);
    const fade=c.createLinearGradient(0,0,780,0);fade.addColorStop(0,'#060c1bef');fade.addColorStop(.63,'#0c1024ba');fade.addColorStop(1,'#0c102400');c.fillStyle=fade;c.fillRect(0,0,800,800);
}
export function setupMenu(g){
    const root=document.getElementById('startScreen');
    const q=id=>document.getElementById(id);
    titleArt(q('titleArt').getContext('2d'));
    function page(id){
        for(const pane of root.querySelectorAll('section'))pane.hidden=pane.id!==id;
        root.classList.toggle('preparing',id==='deploy');
        q('btnSettings').hidden=id==='deploy';
        (id==='deploy'?q('btnDeploy'):q(id).querySelector('button')).focus({preventScroll:true});
    }
    g.home=()=>page('landing');
    q('btnStart').onclick=()=>page('deploy');
    for(const el of root.querySelectorAll('[data-panel]'))el.onclick=()=>page(el.dataset.panel);
    const modes=root.querySelectorAll('[data-run]');
    const paint=()=>modes.forEach(b=>b.setAttribute('aria-pressed',b.dataset.run===(g.save.settings.runMode||'classic')));
    paint();
    for(const b of modes)b.onclick=()=>{g.save.settings.runMode=b.dataset.run;saveSave(g.save);paint();};
    g.scoreMode='classic';
    q('btnLeaderboard').addEventListener('click',()=>g.scoreMode='classic',true);
    q('chaosBoard').onclick=()=>{g.scoreMode='chaos';g.openLeaderboard();};
    window.addEventListener('keydown',e=>{
        if(g.state!==GameState.MENU||e.defaultPrevented||e.repeat||[...document.querySelectorAll('.overlay')].some(o=>o!==root&&o.offsetWidth))return;
        const buttons=[...root.querySelectorAll('button')].filter(b=>b.offsetWidth);
        if(e.key==='Escape'){e.preventDefault();g.home();}
        if(e.key==='Enter'&&!buttons.includes(document.activeElement)){e.preventDefault();q(q('deploy').hidden?'btnStart':'btnDeploy').click();}
        if(e.key.startsWith('Arrow')){e.preventDefault();const delta=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1;
            buttons[(buttons.indexOf(document.activeElement)+delta+buttons.length)%buttons.length]?.focus();}
    });
}
function skillPreview(canvas,id,mode,reduced){
    const c=canvas.getContext('2d'),color=bossColors[extras[id]?.source||id];let raf;
    function frame(k){
        c.setTransform(2,0,0,2,280,136);c.clearRect(-140,-68,280,136);c.strokeStyle=color;c.fillStyle=color;c.lineWidth=2;
        function orb(x,y,r){c.beginPath();c.arc(x,y,r,0,tau);c.stroke();c.fillStyle=color+'30';c.fill();}
        const n=id==='rift'?3:id==='necromancer'?2:1;
        for(let j=0;j<6;j++){const a=j*tau/6;drawFoe(c,ENEMIES.BAT,Math.cos(a)*(98-(id==='rift'?k*34:0)),Math.sin(a)*45,14);}
        if(['reaper','wheel'].includes(id)) {
            const count=id==='wheel'?3:8;
            for(let i=0;i<count;i++){
                c.save();c.rotate(tau*(i/count+(count===3?k:0)));c.translate(count===3?47:100*k,0);c.beginPath();c.arc(-7,0,13,-1.3,1.3);c.lineWidth=5;c.stroke();c.restore();
            }
        }else if(id==='army')for(let i=-1;i<=1;i++)drawFoe(c,ENEMIES.SKELETON,(41+k*64)*Math.cos(i),i*37,18,'#74ffc6');
        else if(id==='trail'){for(let i=0;i<6;i++)orb(-110+21*i+15*k,0,12+4*k);}
        else for(let i=0;i<n;i++){
            const x=(i-(n-1)/2)*78+(id==='elite_warden'?86:0),y=n===3?(i===1?38:-18):0;
            orb(x,y,10+k*(n>1?28:64));orb(x,y,6+k*(n>1?22:55));
            if(id==='rift'){c.fillStyle='#05051d';c.beginPath();c.arc(x,y,16,0,tau);c.fill();}
            if(id==='stop'||id==='chrono_lich'){c.beginPath();c.moveTo(0,-48);c.lineTo(0,0);c.lineTo(38*Math.sin(k*tau),-38*Math.cos(k*tau));c.stroke();}
            if(id==='freeze'||id==='ice_queen')for(let j=0;j<10;j++){c.save();c.rotate(j*tau/10);c.fillStyle=color;c.fillRect(42*k,-2,17,4);c.restore();}
        }
        drawHero(c,mode,0,0,22);
    }
    frame(0.7);
    return {play(){if(reduced||raf)return;const loop=now=>{frame(now%1250/1250);raf=requestAnimationFrame(loop);};raf=requestAnimationFrame(loop);},stop(){cancelAnimationFrame(raf);raf=null;frame(0.7);}};
}
export function showReward(g,request){
    const box=document.getElementById('runReward'),p=g.player;
    const {kind,weapon:w,skills,source}=request;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    const isBless=kind==='bless',isMutation=kind==='mutation',isBoss=kind==='boss';
    const list=isBless?sample(Object.keys(blessings),3):isMutation?[0,1,2]:skills;
    const started=performance.now(),reduced=g._reducedMotion();
    g.state=GameState.LEVEL_UP;g.ui.hudInfo?.hide();box.hidden=false;box.className=kind;
    const title=isBless?text('选择开局祝福','Choose a blessing'):isMutation?text('武器变异','Mutation'):isBoss?text('选择首领秘技','Choose a power'):text('获得首领秘技','Power acquired');
    const sub=isBless?`${t(`stage_${g.stageId}_name`)} · ${t(`stage_${g.stageId}_desc`)}`:isMutation?`${t(`weapon_${w.id}_name`)}   Lv.3`:t(`boss_${source}_name`);
    const selectable=isBless||isBoss;
    box.innerHTML=`<div class="reward-content"><div class="engrave">◆　${sub}　◆</div><h2>${title}</h2><div class="rewards"></div><div class="reward-note"></div></div>`;
    const row=box.querySelector('.rewards'),note=box.querySelector('.reward-note');
    let done=false,timeout,reveal;
    const previews=[];
    function revealResult(){
        clearTimeout(reveal);
        row.classList.add('revealed');
        const chosen=row.children[w.mutation];chosen.classList.add('chosen');
        chosen.lastChild.textContent=text('✦ 本局已激活','✦ Activated');
        previews.forEach((fx,i)=>{if(i!==w.mutation)fx.stop();});
    }
    function finish(i){
        if(done||(selectable&&!list[i]))return;
        if(isMutation&&!row.classList.contains('revealed')){revealResult();return;}
        done=true;clearTimeout(timeout);clearTimeout(reveal);window.removeEventListener('keydown',onKey,true);
        for(const preview of previews)preview.stop();
        box.hidden=true;box.replaceChildren();
        const elapsed=performance.now()-started;
        if(g.speedrunStart)g.speedrunStart+=elapsed;
        if(g._runStartWallClock)g._runStartWallClock+=elapsed;
        if(isBless){bless(p,list[i]);if(list[i]==='heir')g._applyHeirBlessing?.();}
        if(isBoss){p.addBossSkill(list[i]);g.audio.achievement();showReward(g,{kind:'learn',skills:[list[i]],source:list[i].source||list[i].id});return;}
        g.lastTime=performance.now();g.state=GameState.PLAYING;g.ui.updateHud(g);g._maybeTriggerLevelUp();
    }
    for(const [i,d] of list.entries()){
        const card=document.createElement(selectable?'button':'div');card.className='gift';row.append(card);
        const name=isBless?text(...blessings[d].slice(1,3)):isMutation?mutationName(w.id,i):skillName(d.id);
        const desc=isBless?text(...blessings[d].slice(3)):isMutation?'':skillDesc(d.id);
        card.innerHTML=`${selectable?`<kbd>${i+1}</kbd>`:''}${isBless?`<span class="sigil">${blessings[d][0]}</span>`:'<canvas width="560" height="272"></canvas>'}<strong>${name}</strong><span>${desc}</span>`;
        if(!isBless){
            const c=card.querySelector('canvas');
            const fx=isMutation?weaponPreview(c,w.def,3,p.buildMode,reduced,i):skillPreview(c,d.id,p.buildMode,reduced);
            previews.push(fx);
            if(selectable){card.onpointerenter=card.onfocus=()=>{for(const other of previews)if(other!==fx)other.stop();fx.play();};card.onpointerleave=card.onblur=()=>fx.stop();}
            else fx.play();
        }
        if (selectable) card.onclick = e => {
            if (touch && isBoss && e.target.tagName === 'CANVAS') {
                card.focus();
                previews[i].play();
                return;
            }
            finish(i);
        };
    }
    function onKey(e){
        if(e.ctrlKey||e.metaKey||e.altKey)return;
        e.stopImmediatePropagation();e.preventDefault();if(e.repeat)return;
        if(!selectable){if([' ','Enter'].includes(e.key))finish();return;}
        const index=[...row.children].indexOf(document.activeElement);
        if(e.key.startsWith('Arrow')||e.key==='Tab'){
            const step=e.shiftKey||e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;
            row.children[(index+step+list.length)%list.length].focus();
        }else if([' ','Enter'].includes(e.key))finish(index);
        else if(/^[123]$/.test(e.key))finish(Number(e.key)-1);
    }
    window.addEventListener('keydown',onKey,true);
    if(selectable){
        row.firstChild.focus({preventScroll:true});
        note.textContent = touch
            ? (isBoss ? text('点画面预览，点技能名称确认','Tap the preview to play. Tap the name to choose.')
                : text('点击卡片选择祝福','Tap a blessing to select'))
            : text('数字键快速选择　·　方向键切换　·　回车确认','Number to choose  /  Arrows to browse  /  Enter to confirm');}
    else {
        note.innerHTML=`<button>${touch ? text('点击继续','Tap to continue') : text('空格　继续','Space · Continue')}</button>`;note.firstChild.onclick=()=>finish();
        if(isMutation){
            note.insertAdjacentText('afterbegin',text('随机变异　·　','Random mutation  '));
            reveal=setTimeout(revealResult,reduced?0:780);
        }
        timeout=setTimeout(()=>finish(),3000);
    }
}
