import type { Director, Place } from '../render/director'
import { locations } from '../render/director'
import { hhmm, type Illumination, type Note } from '../life/cycles'
import { cohort, colonyMember, species, type Residents, type Resident } from '../life/residents'
import { Ant, Young } from '../life/ants/animals'
import { icon, insignia } from './etching'
import { gestures } from './gestures'
import './museum.css'

const periods={Dawn:'dawn',Day:'sun',Dusk:'dusk',Night:'moon'}
const small=(action:string,image:string,label:string,size=18)=>`<button class="round" data-act="${action}" title="${label}" aria-label="${label}">${icon(image,size)}</button>`
const text=(el:HTMLElement,value:string)=>{if(el.textContent!==value)el.textContent=value}

function display(seed:number) {
  const close=small('close','close','Close panel')
  const rows=Object.entries(locations).map(([id,name])=>
    `<button data-place="${id}">${icon(id,18)}<span>${name}</span>${icon('check',15)}</button>`).join('')
  const animals=[['frog','Dyeing dart frog'],['butterfly','Blue morpho'],['woodlouse','Pill woodlouse'],['ant','Big-headed ant']]
    .map(([type,name])=>`<button data-species="${type}">${icon(type,20)}<span>${name}</span><small></small>${icon('next',14)}</button>`).join('')
  return `
  <header>
    <button class="brand" data-act="home" aria-label="Cloud Forest, return to full exhibit" title="Return to full exhibit">
      ${insignia()}<span><b>Cloud Forest</b><span class="overline">Vivarium <i></i> N° 12</span></span>
    </button>
    <div class="readings">
      <button class="air" data-act="habitat" aria-controls="habitat" title="Habitat readings and controls">
        <span><i id="sky">${icon('sun')}</i><time id="clock"></time></span>
        <span>${icon('temperature')}<span id="temp"></span></span>
        <span>${icon('drop',18)}<span id="humid"></span></span>
      </button>
      ${small('pause','pause','Pause simulation',17)}
    </div>
  </header>
  <div class="mobile-label"><div>Sealed Montane Rainforest</div><small>Self-sustaining <i>·</i> Closed <span id="age">412</span> days</small></div>
  <div class="hint">Drag to orbit <i>·</i> Pinch to zoom <i>·</i> Tap an animal</div>
  <div id="target-tip" hidden></div>
  <div class="dock">
    <div class="help">${icon('mouse',17)} Drag to orbit <i>·</i> Scroll to zoom</div>
    <button class="return" data-act="home" hidden>${icon('back',18)}<span>Full exhibit</span></button>
    <nav aria-label="Exhibit controls">
      <button data-act="views" aria-controls="views">${icon('find')}<span>Views</span>${icon('up',12)}</button>
      <button data-act="tour">${icon('play')}<span>Auto tour</span></button>
      <button data-act="habitat" aria-controls="habitat">${icon('sliders')}<span>Habitat</span></button>
      <button data-act="journal" aria-controls="journal">${icon('journal')}<span>Journal</span><i class="pulse"></i></button>
    </nav>
    <div class="tools">${small('hide','eye','Hide controls (H)') }${small('full','expand','Full screen (F)',19)}</div>
  </div>
  <div id="sheets">
    <section id="views" class="sheet" hidden aria-label="Camera views" tabindex="-1">
      <div class="section-title"><h2>Views</h2><div class="compact-tools">${small('hide','eye','Hide controls until next tap')}${small('full','expand','Full screen',17)}</div>${close}</div>
      <div class="rows">${rows}</div>
      <h3 class="overline">Follow an inhabitant</h3>
      <div class="rows">${animals}</div>
    </section>
    <section id="habitat" class="sheet" hidden aria-label="Habitat controls" tabindex="-1">
      <div class="section-title"><h2>Habitat</h2>${close}</div>
      <div class="conditions"></div>
      <h3 class="overline">Time of day</h3>
      <div class="light-options">${Object.entries(periods).map(([name,sym])=>`<button data-light="${name}">${icon(sym)}${name}</button>`).join('')}</div>
      <div class="actions">
        <button data-act="rain">${icon('rain',21)}<span><b>Rain shower</b><small id="raining">Cool the air and wet the moss</small></span><i class="switch"></i></button>
        <button data-act="fruit">${icon('fig',20)}<span><b>Drop a fig</b><small id="fig">Release ripe fruit from the canopy</small></span>${icon('next',15)}</button>
      </div>
    </section>
    <section id="journal" class="sheet" hidden aria-label="Field journal" tabindex="-1">
      <div class="section-title"><h2>Field journal</h2>${close}</div>
      <p class="log-intro"></p>
      <ol class="log"></ol>
      <div class="seed"><span>Seed ${seed}</span><button data-act="reseed" title="Restart the ecosystem with a different seed">${icon('renew',16)} New seed</button></div>
    </section>
  </div>
  <aside class="follow" aria-label="Following an inhabitant" hidden>
    <div class="byline">
      <span class="overline"><i class="pulse"></i> Following <span id="individual"></span></span>
      <div class="cycle">${small('prev','prev','Previous individual',14)}${small('next','next','Next individual',14)}${small('home','close','Stop following')}</div>
    </div>
    <h2 id="who"></h2><i id="latin"></i>
    <div id="colony" role="group" aria-label="Follow the ant colony" hidden>
      <button data-role="queen">Queen</button><button data-role="nurse">Nurses</button>
      <button data-role="worker">Workers</button><button data-role="soldier">Soldiers</button>
      <button data-role="brood" title="Eggs, larvae and pupae">Brood</button>
    </div>
    <div class="behaviour"><strong id="state"></strong><p id="reason"></p></div>
  </aside>
  <p id="notice" role="status" hidden></p>
  `
}

export function mount(canvas:HTMLCanvasElement,d:Director,life:Residents) {
  const container=canvas.closest('main')!
  const ui=document.createElement('div')
  const {sim}=life,{weather:w}=sim
  ui.id='museum'
  ui.innerHTML=display(sim.seed)
  container.append(ui)
  const el=<T extends HTMLElement=HTMLElement>(s:string)=>ui.querySelector<T>(s)!
  const all=(s:string)=>Array.from(ui.querySelectorAll<HTMLElement>(s))
  const act=(key:string)=>el<HTMLButtonElement>('[data-act="'+key+'"]')
  const fields={
    sky:el('#sky'),time:el('#clock'),temp:el('#temp'),humid:el('#humid'),age:el('#age'),
    colony:el('#colony'),id:el('#individual'),who:el('#who'),latin:el('#latin'),state:el('#state'),reason:el('#reason'),
    msg:el('#notice'),log:el('.log'),tip:el('#target-tip'),follow:el('.follow'),pulse:el('nav .pulse'),
    help:el('.help'),back:el('.return'),rain:el('#raining'),fig:el('#fig'),intro:el('.log-intro')
  }
  let panel='',lastFocus:HTMLElement|undefined
  let shown=true,delay=0,msg=0,seedConfirm=0,quiet=0
  let last:Note|undefined,seen:Note|undefined,first:Note|undefined
  let paused=false,auto=false,home=true,sky='Day'
  let remember:Resident|undefined
  let revision=''
  const showMenu=(name='')=>{
    panel=name
    if(name){
      lastFocus=document.activeElement instanceof HTMLElement?document.activeElement:undefined
      fields.msg.hidden=true
    }
    for(const s of all('.sheet'))s.hidden=s.id!==name
    for(const b of all('[aria-controls]'))b.setAttribute('aria-expanded',String(name===b.getAttribute('aria-controls')))
    ui.classList.toggle('open',!!panel)
    if(name==='journal'){fields.log.scrollTop=0;last=undefined;seen=sim.notes[0]}
    if(name)el('#'+name).focus({preventScroll:true})
    if(seedConfirm){
      clearTimeout(seedConfirm)
      seedConfirm=0
      act('reseed').innerHTML=icon('renew',16)+' New seed'
    }
    delay=0
    fields.tip.hidden=true
  }
  function notify(s:string,duration=2920){
    text(fields.msg,s)
    fields.msg.hidden=false
    clearTimeout(msg)
    msg=window.setTimeout(()=>fields.msg.hidden=true,duration)
  }
  d.notify=notify
  function symbol(button:HTMLElement,key:string,label:string,size=18) {
    button.innerHTML=icon(key,size)
    button.title=label
    button.setAttribute('aria-label',label)
  }
  function log(){
    const log=fields.log,items=sim.notes
    text(fields.intro,`Closed ${w.days} days  ·  ${life.all().length} inhabitants`)
    if(items[0]===last&&log.childElementCount)return
    if(log.scrollTop>18&&log.childElementCount>1)return
    last=items[0]
    seen=last
    log.replaceChildren()
    const frag=document.createDocumentFragment()
    for(const entry of items.slice(0,30)){
      const li=document.createElement('li')
      const a=life.get(entry.subject)
      const row=document.createElement(a?'button':'div')
      row.innerHTML=`<time>${hhmm(entry.minute)}</time><span></span>${a?icon('next',13):''}`
      if(a){row.dataset.follow=a.id;row.title='Follow '+species(a).name.toLowerCase()}
      row.querySelector('span')!.textContent=entry.text
      li.append(row);frag.append(li)
    }
    if(!items.length){
      const empty=document.createElement('li')
      empty.className='empty'
      text(empty,'Listening for movement in the litter…')
      frag.append(empty)
    }
    log.append(frag)
  }
  function update(dt=0,force=false) {
    delay-=dt
    if(delay>0&&!force)return
    delay=.118
    const a=d.target,following=!!a&&!d.tour
    if(remember!==a){remember=a;fields.tip.hidden=true}
    ui.classList.toggle('tracking',following)
    fields.follow.hidden=!following
    if(a&&following){
      const info=species(a)
      const list=life.inspect(),family=cohort(a)
      const group=list.filter(b=>cohort(b)===family)
      fields.colony.hidden=!colonyMember(a)
      if(!fields.colony.hidden)for(const button of all('[data-role]')){
        const role=button.dataset.role
        button.setAttribute('aria-pressed',String(family===role))
        ;(button as HTMLButtonElement).disabled=!list.some(b=>cohort(b)===role)
      }
      act('prev').hidden=act('next').hidden=group.length<2
      text(fields.id,group.length<2?'':(group.indexOf(a)+1)+' / '+group.length)
      text(fields.who,info.name)
      text(fields.latin,info.latin)
      text(fields.state,a.state)
      text(fields.reason,a.reason)
    }
    if(d.tour!==auto){
      auto=d.tour
      act('tour').innerHTML=auto?icon('stop')+'<span>End tour</span>':icon('play')+'<span>Auto tour</span>'
      act('tour').setAttribute('aria-pressed',String(auto))
      ui.classList.toggle('tour',auto)
    }
    home=d.home
    ui.classList.toggle('near',!home)
    fields.help.hidden=!home||d.tour
    fields.back.hidden=home||following||d.tour
    const next=w.shower>0?'Rain':w.period
    if(sky!==next){
      sky=next;fields.sky.innerHTML=icon(sky==='Rain'?'rain':periods[w.period])
    }
    text(fields.time,hhmm(w.minute))
    text(fields.temp,w.temperature.toFixed(1)+' °C')
    text(fields.humid,Math.round(w.humidity)+'%')
    text(fields.age,String(w.days))
    if(paused!==d.paused){
      paused=d.paused
      symbol(act('pause'),paused?'play':'pause',paused?'Resume simulation':'Pause simulation',17)
      act('pause').setAttribute('aria-pressed',String(paused))
      ui.classList.toggle('paused',paused)
    }
    if(panel==='journal')log()
    const recent=sim.notes[0]
    fields.pulse.hidden=!recent||seen===recent
    if(first!==recent){
      first=recent
      if(!fields.pulse.hidden){
        fields.pulse.classList.remove('spark')
        requestAnimationFrame(()=>fields.pulse.classList.add('spark'))
      }
    }
    if(panel==='views'){
      const active=life.all()
      const key=active.length+'-'+d.place+'-'+(d.target?.id||'')
      if(revision!==key){
        revision=key
        for(const row of all('[data-place]'))row.setAttribute('aria-pressed',String(row.dataset.place===d.place))
        for(const row of all('[data-species]')){
          text(row.querySelector('small')!,String(active.filter(b=>species(b).type===row.dataset.species).length))
        }
      }
    }else if(panel==='habitat'){
      const raining=w.shower>0
      for(const row of all('[data-light]'))row.setAttribute('aria-pressed',String(row.dataset.light===w.period))
      act('rain').setAttribute('aria-pressed',String(raining))
      text(fields.rain,raining?'Raining for '+Math.ceil(w.shower)+' more seconds':'Cool the air and wet the moss')
      const fruit=sim.litter.ready
      act('fruit').disabled=!fruit
      text(fields.fig,fruit?'Release ripe fruit from the canopy':
        sim.litter.falling?'A fig is falling':'Waiting for another fig to ripen')
      text(el('.conditions'),hhmm(w.minute)+'   ·   '+fields.temp.textContent+'   ·   '+fields.humid.textContent+' humidity')
    }
  }
  function toggle(){
    showMenu()
    shown=!shown
    d.labels=shown
    ui.classList.toggle('concealed',!shown)
    ui.inert=!shown
    if(!shown)canvas.focus({preventScroll:true})
  }
  const exitScreen=()=>{
    for(const button of all('[data-act=full]'))symbol(button,document.fullscreenElement?'collapse':'expand',document.fullscreenElement?'Exit full screen (F)':'Full screen (F)',19)
  }
  async function fullscreen(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{notify('Full screen is unavailable in this window.')}
  }
  if(!document.fullscreenEnabled)for(const button of all('[data-act=full]'))button.hidden=true
  document.addEventListener('fullscreenchange',exitScreen)
  function action(key:string) {
    if(['habitat','views','journal'].includes(key)){
      showMenu(panel===key?'':key)
    }else if(key==='full'){showMenu();fullscreen()}
    else if(key==='hide'){toggle()}
    else if(key==='pause')d.paused=!d.paused
    else if(key==='rain'){d.paused=false;w.water();showMenu();notify(w.shower?'A shower passes through the canopy.':'The shower has passed.')}
    else if(key==='fruit'){
      const fruit=sim.release()
      if(fruit){
        d.paused=false;d.drop(fruit);showMenu();notify('A ripe fig falls to the forest floor.')
      }else {showMenu();notify('The ground below the ripe figs is occupied. Try again when it clears.')}
    }else if(key==='reseed'){
      if(!seedConfirm){
        text(act('reseed'),'Start a new ecosystem?')
        seedConfirm=window.setTimeout(()=>{
          seedConfirm=0;act('reseed').innerHTML=icon('renew',16)+' New seed'
        },3900)
      }else{
        const url=new URL(location.href)
        url.searchParams.delete('follow')
        const n=crypto.getRandomValues(new Uint32Array(1))[0]%999999
        url.searchParams.set('seed',String(n&&n!==sim.seed?n:sim.seed+1))
        location.assign(url)
      }
    }else{
      showMenu()
      if(key==='tour'){d.paused=false;d.auto()}
      if(key==='home')d.visit('home')
      if(key==='prev'||key==='next')d.cycle(key==='prev'?-1:1)
      if(key==='close')lastFocus?.focus({preventScroll:true})
    }
    update(0,true)
  }
  ui.addEventListener('click',e=>{
    const button=(e.target as Element).closest('button')
    if(!button)return
    const data=button.dataset
    if(data.act)action(data.act)
    if(data.light){
      d.paused=false; w.light(data.light as Illumination)
      showMenu()
    }
    if(data.place){showMenu();d.visit(data.place as Place)}
    if(data.role){
      const group=life.all().filter(a=>cohort(a)===data.role)
      const current=d.target,index=current?group.indexOf(current):-1
      let next=group[(index+1)%group.length]
      if(data.role==='brood'&&current instanceof Young){
        // The tab steps between life stages. The arrows still visit
        // every individual, including multiple eggs in the same clutch.
        for(let i=1;i<group.length;i++){
          const b=group[(index+i)%group.length]
          if(b instanceof Young&&b.stage!==current.stage){next=b;break}
        }
      }else if(index<0){
        const busy=group.find(b=>b instanceof Ant&&!b.captive&&(
          data.role==='worker'?!b.tunnel&&(b.load||b.task==='collect'):
          data.role==='soldier'?b.task==='open'||b.task==='probe':
          data.role==='nurse'&&(b.load||b.task==='nourish'||b.task==='offer')))
        next=busy??next
      }
      if(next&&next!==current)d.select(next)
    }
    if(data.species||data.follow){
      const group=life.all().filter(a=>a.id===data.follow||species(a).type===data.species)
      let a=group[0]
      if(group.length>1&&d.target&&group.includes(d.target))a=group[(group.indexOf(d.target)+1)%group.length]
      if(a){showMenu();d.select(a)}
      else notify('That animal is no longer in the case.')
    }
    update(0,true)
  })
  const input=gestures(canvas,d,{
    clear(){fields.tip.hidden=true;if(panel){showMenu();return true}return ui.classList.contains('idle')},
    hover(target,x,y){
      if(!target||target===d.target||panel||!shown){fields.tip.hidden=true;return}
      text(fields.tip,species(target).name)
      fields.tip.style.left=Math.max(15,Math.min(innerWidth-151,x+15))+'px'
      fields.tip.style.top=Math.max(13,y-36)+'px'
      fields.tip.hidden=false
    },
    tap(){if(!shown){toggle();return true}return false},
    select(a){d.select(a);update(0,true)}
  })
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.defaultPrevented)return
    const k=e.key.toLowerCase()
    if(k==='escape'){
      if(!shown)toggle()
      else if(panel)action('close')
      else d.visit('home')
    }else if(k==='h')toggle()
    else if(k==='f'&&document.fullscreenEnabled)fullscreen()
    else if(k===' '||k==='p'){
      if(k===' '&&document.activeElement?.tagName==='BUTTON'&&document.activeElement.matches(':focus-visible'))return
      action('pause')
    }else if(k==='0'||k==='home')action('home')
    else if(k==='t')action('tour')
    else if(k==='v'||k==='j'||k==='c'){if(!shown)toggle();action(k==='v'?'views':k==='j'?'journal':'habitat')}
    else if(k==='+'||k==='='||k==='-')d.zoom(k==='-'?.24:-.24,.5,.5)
    else if(k.startsWith('arrow')&&!panel){
      const x=k==='arrowleft'?-1:k==='arrowright'?1:0
      const y=k==='arrowdown'?-1:k==='arrowup'?1:0
      if(e.shiftKey)d.pan(-x*.074,-y*.074)
      else d.orbit(x*.117,y*.088)
    }else return
    e.preventDefault()
    update(0,true)
  })
  update(0,true)
  function wake(){
    quiet=0
    if(ui.classList.contains('idle'))ui.classList.remove('idle')
  }
  for(const entry of ['pointermove','pointerdown','keydown','wheel'])document.addEventListener(entry,wake,{passive:true})
  return (dt:number)=>{
    input(dt)
    update(dt)
    if(d.tour&&!d.paused&&!panel&&shown){
      quiet+=dt
      if(quiet>=3.5&&!ui.classList.contains('idle'))ui.classList.add('idle')
    }else if(quiet>0)wake()
  }
}

