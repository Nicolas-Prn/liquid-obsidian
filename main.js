const {Plugin, PluginSettingTab, Setting, setIcon, getAllTags, Notice} = require('obsidian')

// A deterministic ridge line keeps the landscape still across refreshes.
function landscape(el, seed=0) {
  const svg=el.createSvg('svg',{attr:{viewBox:'0 0 1000 240',preserveAspectRatio:'none','aria-hidden':'true'}})
  for(let n=0;n<6;n++){
    let d='M0 250'
    for(let i=0;i<=1000;i+=2){
      const x=i+seed*179+n*98
      const y=141+n*17-95*Math.pow(i/1000,3)+
        [115,42,19,7,3,1].reduce((a,p)=>a+Math.sin(x/p+n)*Math.pow(p,.72),0)
      d+=' L'+i+' '+Math.round(y)
    }
    svg.createSvg('path',{attr:{d:d+' V250Z',fill:'currentColor',opacity:.14+n*.086}})
  }
}
function button(parent,label,icon,fn,cls=''){
  const b=parent.createEl('button',{cls,attr:{'aria-label':label,title:label}})
  if(icon)setIcon(b.createSpan(),icon)
  b.onclick=fn
  return b
}
module.exports=class Liquid extends Plugin{
  async onload(){
    this.cfg={clarity:50,home:'Home.md',folders:[],bases:[],...await this.loadData()}
    this.raw=new WeakSet()
    this.windows=new Map()
    const plugin=this
    this.addSettingTab(new class extends PluginSettingTab{
      display(){
        const el=this.containerEl
        el.empty()
        new Setting(el).setName('Transparence').addSlider(sl=>sl.setLimits(0,100,1)
          .setValue(plugin.cfg.clarity).setDynamicTooltip().onChange(value=>{
            plugin.cfg.clarity=value
            for(const win of plugin.windows.keys())plugin.tint(win)
            plugin.saveData(plugin.cfg)
          }))
        for(const [key,label] of [['name','Prénom'],['home','Note d’accueil (.md)'],['folders','Dossiers des sujets, séparés par |']]){
          new Setting(el).setName(label).addText(t=>t.setValue(key==='folders'?plugin.cfg.folders.join('|'):plugin.cfg[key]||'')
            .onChange(value=>{
              plugin.cfg[key]=key==='folders'?value.split('|').map(x=>x.trim()).filter(Boolean):value.trim()
              plugin.saveData(plugin.cfg)
              plugin.sync()
            }))
        }
      }
    }(this.app,this))
    let hour=new Date().getHours()
    this.registerInterval(window.setInterval(()=>{
      const now=new Date().getHours()
      if(hour!==now){hour=now;this.sync()}
    },60000))
    const {workspace:w,vault:v,metadataCache:m}=this.app
    this.addCommand({id:'toggle',name:'Alterner entre accueil et note',callback:()=>{
      const el=w.activeLeaf?.view.containerEl
      if(!el)return
      if(this.raw.has(el))this.raw.delete(el)
      else this.raw.add(el)
      this.sync()
    }})
    this.addCommand({id:'home',name:'Accueil',callback:()=>{
      const f=v.getFileByPath(this.cfg.home)
      if(!f)return new Notice('Fichier introuvable · '+this.cfg.home)
      const l=w.getLeavesOfType('markdown').find(l=>l.view.file===f)||w.getLeaf()
      this.raw.delete(l.view.containerEl)
      l.openFile(f,{state:{mode:'preview'}}).then(()=>w.setActiveLeaf(l,{focus:true}))
    }})
    const update=()=>{clearTimeout(this.timer);this.timer=setTimeout(()=>this.sync(),130)}
    for(const event of ['layout-change','active-leaf-change','file-open'])this.registerEvent(w.on(event,update))
    for(const event of ['rename','create','delete','modify'])this.registerEvent(v.on(event,update))
    this.registerEvent(m.on('resolved',update))
    this.registerEvent(w.on('window-open',(_,win)=>this.glass(win)))
    this.registerEvent(w.on('window-close',(_,win)=>this.windows.delete(win)))
    w.onLayoutReady(()=>{this.glass(window);this.sync()})
  }
  tint(win){
    win.document.body.style.setProperty('--clarity',this.cfg.clarity/100)
  }
  glass(win){
    if(this.windows.has(win)||process.platform!=='darwin')return
    const body=win.document.body, bw=win.electronWindow||win.electron.remote.getCurrentWindow()
    this.tint(win)
    const original=bw.getBackgroundColor(), media=win.matchMedia('(prefers-reduced-transparency: reduce)')
    let last
    const paint=()=>{
      const mode=media.matches?null:body.hasClass('theme-dark')?'menu':'hud'
      if(mode===last)return
      last=mode
      bw.setBackgroundColor('#00000000')
      bw.setVibrancy(mode)
      body.toggleClass('liq',!!mode)
    }
    const observer=new MutationObserver(paint)
    observer.observe(body,{attributes:true,attributeFilter:['class']})
    media.addEventListener('change',paint)
    this.windows.set(win,()=>{
      observer.disconnect()
      media.removeEventListener('change',paint)
      body.removeClass('liq')
      body.style.removeProperty('--clarity')
      bw.setVibrancy(body.hasClass('is-translucent')?'sidebar':null)
      bw.setBackgroundColor(original)
    })
    paint()
  }
  onunload(){
    clearTimeout(this.timer)
    for(const [win,restore] of this.windows)if(!win.closed)restore()
    this.app.workspace.iterateAllLeaves(l=>this.clear(l.view.containerEl))
  }
  clear(el){
    el.removeClass('liq-home')
    el.querySelector(':scope > .lq')?.remove()
  }
  sync(){
    this.app.workspace.iterateAllLeaves(({view})=>{
      const el=view.containerEl
      if(view.file?.path!==this.cfg.home||view.getMode?.()!=='preview'||this.raw.has(el))return this.clear(el)
      let root=el.querySelector(':scope > .lq')
      if(root){if(el.isShown())root.refresh();return}
      el.addClass('liq-home')
      root=el.createDiv('lq')
      try{this.build(root,el)}catch(e){this.clear(el);console.error(e)}
    })
  }
  build(root,el){
    const {vault:v,workspace:w,metadataCache:m}=this.app,c=this.cfg
    const open=(f,e)=>w.getLeaf(e.metaKey||e.ctrlKey?'tab':false).openFile(f)
    const page=root.createDiv('lq-page')
    const sky=page.createDiv('lq-sky')
    landscape(sky)
    const hero=page.createDiv('lq-hero')
    const date=hero.createDiv('lq-date')
    const title=hero.createDiv('lq-title')
    const tools=hero.createDiv('lq-tools')
    button(tools,'Recherche','search',()=>this.app.commands.executeCommandById('switcher:open')).createSpan({text:'Rechercher   ⌘ O'})
    button(tools,'Nouvelle note','plus',()=>this.app.commands.executeCommandById('file-explorer:new-file')).createSpan({text:'Nouvelle note'})
    button(tools,'Afficher la note originale','panels-top-left',()=>{this.raw.add(el);this.sync()})
    const heading=page.createDiv('lq-head')
    heading.createSpan({text:'Sujets actuels'})
    const rail=page.createDiv('lq-rail')
    for(const dir of [-1,1])button(heading,dir<0?'Précédent':'Suivant',dir<0?'chevron-left':'chevron-right',()=>rail.scrollBy({left:dir*rail.clientWidth*.8,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}))
    const tabs=page.createDiv('lq-tabs')
    const list=page.createDiv('lq-list')
    let index=0
    const base=(parent,i)=>{
      const f=v.getFileByPath(c.bases[i]||'')
      if(f)button(parent,'Ouvrir la Base','arrow-up-right',e=>open(f,e))
    }
    base(heading,0)
    const labels=['Épinglées','Aujourd’hui','Récentes','Images']
    const buttons=labels.map((t,i)=>{
      const b=button(tabs,t,null,()=>{index=i;root.refresh()})
      b.setText(t)
      return b
    })
    const more=tabs.createDiv()
    const recent=(a,b)=>b.stat.mtime-a.stat.mtime
    const clock=ms=>new Date(ms).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})
    root.refresh=()=>{
      const now=new Date(),h=now.getHours()
      date.setText(now.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}))
      title.setText((h<5||h>=18?'Bonsoir':'Bonjour')+(c.name?', '+c.name:'')+'.')
      const files=v.getMarkdownFiles().filter(f=>f.path!==c.home).sort(recent)
      const subjects=files.filter(f=>c.folders.some(p=>f.path.startsWith(p+'/')))
      const left=rail.scrollLeft
      rail.empty()
      for(const [i,f] of (subjects.length?subjects:files.slice(0,8)).entries()){
        const card=button(rail,f.basename,null,e=>open(f,e),'lq-card')
        card.style.setProperty('--tone',[195,22,157,236,338,42][i%6])
        const cover=m.getFileCache(f)?.frontmatter?.cover
        const img=typeof cover==='string'&&cover&&m.getFirstLinkpathDest(cover.replace(/^!?\[\[|\]\]$/g,'').split('|')[0],f.path)
        if(img&&/^(png|jpe?g|webp|avif)$/i.test(img.extension))card.createEl('img',{attr:{src:v.getResourcePath(img),loading:'lazy',alt:''}})
        else landscape(card,i+1)
        card.createSpan({text:f.basename===f.basename.toUpperCase()?f.basename[0]+f.basename.slice(1).toLowerCase():f.basename})
      }
      rail.scrollLeft=left
      more.empty()
      if(index!==2)base(more,[1,3,0,2][index])
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)))
      list.empty()
      list.toggleClass('photos',index===3)
      const rows=index===0?files.filter(f=>getAllTags(m.getFileCache(f)||{})?.includes('#pin')).sort((a,b)=>b.stat.ctime-a.stat.ctime)
        :index===1?files.filter(f=>new Date(f.stat.mtime).toDateString()===now.toDateString())
        :index===2?files.slice(0,24):v.getFiles().filter(f=>/^(png|jpe?g)$/i.test(f.extension)).sort(recent).slice(0,15)
      if(!rows.length)list.createDiv({cls:'lq-empty',text:index===0?'Ajoute #pin à une note pour la retrouver ici.':'Rien pour le moment.'})
      for(const f of rows){
        const row=button(list,f.path,index===3?null:index===0?'pin':'file-text',e=>open(f,e))
        if(index===3)row.createEl('img',{attr:{src:v.getResourcePath(f),alt:f.basename,loading:'lazy'}})
        else{
          row.createSpan({text:f.basename})
          row.createEl('small',{text:f.parent?.name})
          row.createEl('time',{text:new Date(f.stat.mtime).toDateString()===now.toDateString()?clock(f.stat.mtime):new Date(f.stat.mtime).toLocaleDateString('fr-FR',{day:'numeric',month:'short'})})
        }
      }
    }
    root.refresh()
  }
}
