const {Plugin, PluginSettingTab, Setting, setIcon, getAllTags, Notice} = require('obsidian')

function button(parent,label,icon,fn,cls=''){
  const b=parent.createEl('button',{cls,attr:{'aria-label':label}})
  if(icon)setIcon(b.createSpan('lq-icon'),icon)
  b.onclick=fn
  return b
}
module.exports=class Liquid extends Plugin{
  async onload(){
    this.cfg={clarity:50,dockIcon:true,home:'Home.md',folders:[],bases:[],...await this.loadData()}
    if(process.platform==='darwin'){
      if(this.cfg.reapply===undefined&&process.argv.includes('--liquid-obsidian')){
        this.cfg.reapply=true
        await this.saveData(this.cfg)
      }
      try{this.followDock()}catch(error){console.warn('Liquid Obsidian Dock',error)}
      this.addCommand({id:'enable-glass',name:'Activer la transparence',callback:()=>this.packageAction('enable')})
      this.addCommand({id:'restore',name:'Restaurer Obsidian',callback:()=>this.packageAction('restore')})
      this.register(()=>{clearTimeout(this.debounce);this.watcher?.close()})
    }
    this.colors()
    this.registerEvent(this.app.workspace.on('window-open',(_,win)=>this.colors(win)))
    this.register(()=>this.colors(null))
    this.folded=new WeakMap()
    for(const name of ['file-open','layout-change'])this.registerEvent(this.app.workspace.on(name,()=>this.fold()))
    this.app.workspace.onLayoutReady(()=>this.fold())
    this.revision=0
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
        new Setting(el).setName('Couleurs')
          .setDesc('Ayu Light en mode clair, Dark 2026 de VS Code en mode sombre.')
          .addToggle(t=>t.setValue(document.body.hasClass('liq-colors')).onChange(value=>{
            plugin.cfg.palette=value
            plugin.colors()
            plugin.saveData(plugin.cfg)
          }))
        new Setting(el).setName('Mentions liées repliées')
          .setDesc('Referme le panneau sous la note à chaque ouverture. Un clic le rouvre.')
          .addToggle(t=>t.setValue(plugin.cfg.fold!==false).onChange(value=>{
            plugin.cfg.fold=value
            plugin.saveData(plugin.cfg)
          }))
        if(process.platform==='darwin'){
          new Setting(el).setName('Icône du Dock')
            .setDesc('Adapte le cristal au mode clair ou sombre de macOS tant qu’Obsidian est ouvert.')
            .addToggle(t=>t.setValue(plugin.cfg.dockIcon).onChange(async value=>{
              plugin.cfg.dockIcon=value
              plugin.updateDock?.()
              await plugin.saveData(plugin.cfg)
            }))
          new Setting(el).setName('Réappliquer après les mises à jour')
            .setDesc('Prépare le verre dans le paquet local compatible et conserve une sauvegarde par version.')
            .addToggle(t=>t.setValue(!!plugin.cfg.reapply).onChange(async value=>{
              plugin.cfg.reapply=value
              await plugin.saveData(plugin.cfg)
              plugin.watchUpdates()
            }))
        }
        for(const [key,label] of [['name','Prénom'],['home','Note d’accueil (.md)'],['folders','Dossiers des sujets, séparés par |']]){
          new Setting(el).setName(label).addText(t=>t.setValue(key==='folders'?plugin.cfg.folders.join('|'):plugin.cfg[key]||'')
            .onChange(value=>{
              plugin.cfg[key]=key==='folders'?value.split('|').map(x=>x.trim()).filter(Boolean):value.trim()
              plugin.saveData(plugin.cfg)
              plugin.revision++; plugin.sync()
            }))
        }
      }
    }(this.app,this))
    let hour=new Date().getHours()
    this.registerInterval(window.setInterval(()=>{
      const now=new Date().getHours()
      if(hour!==now){hour=now;this.revision++;this.sync()}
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
    const indexChanged=()=>{this.revision++; update()}
    for(const event of ['rename','create','delete','modify'])this.registerEvent(v.on(event,indexChanged))
    this.registerEvent(m.on('resolved',indexChanged))
    this.registerEvent(w.on('window-open',(_,win)=>this.glass(win)))
    this.registerEvent(w.on('window-close',(_,win)=>this.windows.delete(win)))
    w.onLayoutReady(()=>{this.glass(window);this.sync();this.watchUpdates()})
  }
  // Electron owns the Dock image for the lifetime of the running app.
  followDock(){
    const {app,nativeTheme}=window.electron.remote
    const {nativeImage}=window.electron
    const dock=app?.dock
    if(!dock||!nativeTheme||!nativeImage)return
    const path=require('path')
    const dir=path.join(this.app.vault.adapter.getBasePath(),this.manifest.dir)
    const images=new Map()
    let original,shown
    const restore=()=>{
      if(!shown)return
      dock.setIcon(original||nativeImage.createEmpty())
      shown=null
      original=null
    }
    const update=()=>{
      try{
        if(!this.cfg.dockIcon)return restore()
        const mode=nativeTheme.shouldUseDarkColors?'dark':'light'
        if(shown===mode)return
        if(!images.has(mode)){
          const image=nativeImage.createFromPath(path.join(dir,'dock-'+mode+'.png'))
          if(image.isEmpty())throw new Error('Missing dock-'+mode+'.png')
          images.set(mode,image)
        }
        if(!shown)original=dock.getIcon?.()
        dock.setIcon(images.get(mode))
        shown=mode
      }catch(error){
        console.warn('Liquid Obsidian Dock',error)
      }
    }
    this.updateDock=update
    nativeTheme.on('updated',update)
    this.register(()=>{
      nativeTheme.off('updated',update)
      restore()
    })
    update()
  }
  // Only watch Obsidian's local package directory while the plugin is active.
  watchUpdates(){
    this.watcher?.close()
    clearTimeout(this.debounce)
    if(process.platform!=='darwin'||!this.cfg.reapply)return
    const dir=window.electron.remote.app.getPath('userData')
    try{
      this.watcher=require('fs').watch(dir,{persistent:false},(_,name)=>{
        if(name&&/^obsidian-\d+\.\d+\.\d+\.asar$/.test(name)){
          clearTimeout(this.debounce)
          this.debounce=setTimeout(()=>this.checkUpdate(),650)
        }
      })
      this.watcher.on('error',()=>this.watcher?.close())
    }catch(error){console.warn('Liquid Obsidian',error)}
    this.checkUpdate()
  }
  checkUpdate(){
    if(!this.cfg.reapply||this.busy)return
    this.packageAction('enable',true)
  }
  async packageAction(action,automatic=false){
    if(this.busy||process.platform!=='darwin')return
    this.busy=true
    try{
      const path=require('path')
      const vault=this.app.vault.adapter.getBasePath()
      const script=path.join(vault,this.manifest.dir,'glass.py')
      const output=await new Promise((resolve,reject)=>{
        require('child_process').execFile('/usr/bin/python3',['-I',script,action,vault],
          {timeout:30000},(error,out,err)=>error?reject(new Error(err.trim()||error.message)):resolve(out.trim()))
      })
      if(!automatic){
        this.cfg.reapply=action==='enable'
        await this.saveData(this.cfg)
        this.watchUpdates()
      }
      if(!automatic||output.endsWith(' enabled')){
        const msg=action==='restore'?'Paquet restauré.':'Transparence préparée.'
        new Notice(msg+' Relance Obsidian quand tu veux pour appliquer le changement.',9000)
      }
    }catch(error){
      console.warn('Liquid Obsidian',error)
      new Notice('Liquid Obsidian · '+error.message.slice(-200),12000)
    }finally{this.busy=false}
  }
  // On by default, unless a community theme already brings its own colours.
  colors(win){
    const on=win!==null&&(this.cfg.palette??!this.app.vault.getConfig('cssTheme')), docs=new Set([document])
    if(win)docs.add(win.document)
    this.app.workspace.iterateAllLeaves(leaf=>docs.add(leaf.view.containerEl.ownerDocument))
    for(const doc of docs)doc.body.toggleClass('liq-colors',on)
  }
  // Obsidian has no default for this panel. Once per note opened, then the reader decides.
  fold(){
    this.app.workspace.iterateAllLeaves(({view})=>{
      const panel=view.backlinks, path=view.file?.path
      if(!path||!panel?.setBacklinkCollapsed||this.folded.get(panel)===path)return
      this.folded.set(panel,path)
      if(this.cfg.fold!==false)panel.setBacklinkCollapsed(true)
    })
  }
  tint(win){
    win.document.body.style.setProperty('--clarity',this.cfg.clarity/100)
  }
  glass(win){
    if(this.windows.has(win)||process.platform!=='darwin')return
    // Opaque Chromium windows retain stale pixels when made translucent after creation.
    if(win!==window||!process.argv.includes('--liquid-obsidian'))return
    const body=win.document.body, bw=win.electronWindow||win.electron.remote.getCurrentWindow()
    this.tint(win)
    const original=bw.getBackgroundColor(), media=win.matchMedia('(prefers-reduced-transparency: reduce)')
    let last
    const paint=()=>{
      const mode=media.matches?null:body.hasClass('theme-dark')?'menu':'hud'
      if(mode===last)return
      last=mode
      bw.setBackgroundColor(mode?'#00000000':body.hasClass('theme-dark')?'#191a1b':'#fafafa')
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
      bw.setBackgroundColor(body.hasClass('is-translucent')?'#00000000':original)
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
    const root=el.querySelector(':scope > .lq')
    root?.dispose?.()
    root?.remove()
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
    const header=page.createDiv('lq-header')
    const name=header.createDiv()
    const date=name.createDiv('lq-date')
    const title=name.createDiv('lq-title')
    const tools=header.createDiv('lq-tools')
    button(tools,'Recherche rapide','search',()=>this.app.commands.executeCommandById('switcher:open'))
    button(tools,'Afficher la note originale','panels-top-left',()=>{this.raw.add(el);this.sync()})
    button(tools,'Nouvelle note','plus',()=>this.app.commands.executeCommandById('file-explorer:new-file'),'lq-new').createSpan({text:'Nouvelle note'})
    const search=page.createDiv('lq-search')
    setIcon(search.createSpan('lq-icon'),'network')
    const input=search.createEl('input',{attr:{type:'text',placeholder:'Rechercher un concept, une note ou un tag…','aria-label':'Rechercher par concept',spellcheck:'false'}})
    const clear=button(search,'Effacer la recherche','x',()=>{input.value='';filter();input.focus()})
    const region=page.createDiv('lq-topics')
    const heading=region.createDiv('lq-head')
    heading.createSpan({text:'Sujets actuels'})
    const counter=heading.createEl('small')
    const prev=button(heading,'Page précédente','chevron-left',()=>turn(-1))
    const next=button(heading,'Page suivante','chevron-right',()=>turn(1))
    const base=(parent,i)=>{
      const f=c.bases[i]&&v.getFileByPath(c.bases[i])
      if(f)button(parent,'Ouvrir la Base','arrow-up-right',e=>open(f,e))
    }
    base(heading,0)
    const rail=region.createDiv('lq-rail')
    const lower=page.createDiv('lq-lower')
    const section=lower.createDiv('lq-library')
    const treeHeader=section.createDiv('lq-head')
    const treeTitle=treeHeader.createSpan({text:'Par concept'})
    const count=treeHeader.createEl('small')
    const tree=section.createDiv('lq-tree')
    const activity=lower.createDiv('lq-activity')
    const tabs=activity.createDiv('lq-head')
    const label=tabs.createSpan()
    const group=tabs.createDiv('lq-picker')
    const more=tabs.createDiv()
    const grid=activity.createDiv('lq-grid')
    const labels=['Épinglées','Aujourd’hui','Récentes','Images']
    const buttons=labels.map((t,i)=>button(group,t,['pin','calendar-days','history','images'][i],()=>{index=i;showNotes()}))
    const fold=t=>t.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    const display=t=>t===t.toUpperCase()&&t.length>8?t[0]+t.slice(1).toLowerCase():t
    const recent=(a,b)=>b.stat.mtime-a.stat.mtime
    let index=0,size=4,revision=-1,allTopics=false,subjects=[],files=[],notes=[],branches=[],now
    const expanded=new Set()
    // Leave wheel events to Chromium. Its compositor handles trackpad momentum.
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)')
    let lastCards='', frame=0, step=0
    function position(){
      frame=0
      if(!rail.clientWidth||!rail.firstElementChild){
        prev.disabled=next.disabled=true
        counter.setText('0 / 0')
        return
      }
      const end=rail.scrollWidth-rail.clientWidth
      const x=Math.max(0,Math.min(end,rail.scrollLeft))
      const pages=Math.ceil(subjects.length/size)
      const page=end-x<1?pages:Math.min(pages,1+Math.floor((x+step*.5)/(step*size)))
      const text=page+' / '+pages
      if(counter.textContent!==text)counter.setText(text)
      prev.disabled=x<1
      next.disabled=end-x<1
    }
    function measure(){
      if(!rail.clientWidth)return
      const style=getComputedStyle(rail)
      size=Number(style.getPropertyValue('--cols'))||1
      step=(rail.clientWidth+parseFloat(style.columnGap))/size
      position()
    }
    function turn(dir){
      const x=rail.scrollLeft
      const pageWidth=size*step
      if(!pageWidth)return
      const target=dir>0?(Math.floor((x+1)/pageWidth)+1)*pageWidth:
        Math.floor((x-1)/pageWidth)*pageWidth
      rail.scrollTo({left:Math.max(0,target),behavior:motion.matches?'instant':'smooth'})
    }
    rail.addEventListener('scroll',()=>{
      if(!frame)frame=requestAnimationFrame(position)
    },{passive:true})
    function showPage(){
      const covers=subjects.map(f=>m.getFileCache(f)?.frontmatter?.cover)
      const signature=JSON.stringify(subjects.map((f,i)=>[f.path,covers[i]]))
      if(lastCards===signature)return
      lastCards=signature
      const x=rail.scrollLeft
      rail.empty()
      for(const [i,f] of subjects.entries()){
        const card=button(rail,f.basename,null,e=>open(f,e),'lq-card')
        const cover=covers[i]
        const src=typeof cover==='string'&&cover&&m.getFirstLinkpathDest(cover.replace(/^!?\[\[|\]\]$/g,'').split('|')[0],f.path)
        const art=card.createDiv('lq-art')
        if(src&&/^(png|jpe?g|webp|avif)$/i.test(src.extension)){
          art.createEl('img',{attr:{src:v.getResourcePath(src),alt:'',decoding:'async',loading:i<8?'eager':'lazy',draggable:'false'}})
        }else{
          art.style.setProperty('--h',[180,28,149,225,320,49][i%6])
          art.createSpan({text:f.basename.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()})
        }
        card.createSpan({text:display(f.basename),cls:'lq-caption'})
      }
      rail.scrollLeft=x
      measure()
    }
    const observer=new ResizeObserver(measure)
    observer.observe(rail)
    const today=f=>new Date(f.stat.mtime).toDateString()===now.toDateString()
    function showNotes(){
      more.empty()
      if(index!==2)base(more,[1,3,0,2][index])
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)))
      label.setText(labels[index])
      grid.empty()
      grid.toggleClass('lq-photos',index===3)
      const rows=index===0?notes.filter(n=>n.tags.includes('#pin')).map(n=>n.file).sort((a,b)=>b.stat.ctime-a.stat.ctime)
        :index===1?files.filter(today)
        :index===2?files.slice(0,24):v.getFiles().filter(f=>/^(png|jpe?g)$/i.test(f.extension)).sort(recent).slice(0,15)
      if(!rows.length)grid.createDiv({cls:'lq-empty',text:index===0?'Ajoute #pin à une note pour la retrouver ici.':'Rien pour le moment.'})
      for(const f of rows){
        const card=button(grid,f.path,null,e=>open(f,e),'lq-note')
        if(index===3){
          card.createEl('img',{attr:{src:v.getResourcePath(f),alt:f.basename,loading:'lazy'}})
          continue
        }
        const meta=card.createDiv('lq-meta')
        setIcon(meta.createSpan('lq-icon'),index===0?'pin':'file-text')
        meta.createSpan({text:f.parent?.name})
        const time=new Date(f.stat.mtime)
        meta.createEl('time',{text:today(f)?time.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}):time.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})})
        card.createSpan({text:display(f.basename),cls:'lq-note-title'})
      }
    }
    // Map each link to its enclosing Markdown section using Obsidian's cached offsets.
    function branch(f,lookup){
      const cache=m.getFileCache(f)||{}
      const headings=cache.headings||[],stack=[],groups=new Map()
      let cursor=0
      for(const link of cache.links||[]){
        while(cursor<headings.length&&headings[cursor].position.start.offset<link.position.start.offset){
          const h=headings[cursor++]
          while(stack.length&&stack.at(-1).level>=h.level)stack.pop()
          stack.push(h)
        }
        const dest=m.getFirstLinkpathDest(link.link.split('#')[0],f.path)
        if(!dest||dest===f||!lookup.has(dest.path))continue
        const path=stack.map(h=>h.heading).join(' › ')||'Liens directs'
        if(!groups.has(path))groups.set(path,new Set())
        groups.get(path).add(lookup.get(dest.path))
      }
      return {file:f,groups:[...groups].map(([title,set])=>({title,items:[...set]}))}
    }
    function highlight(parent,title){
      const span=parent.createSpan()
      const words=fold(input.value.trim()).split(/\s+/).filter(Boolean)
      if(!words.length)return span.setText(title)
      const text=fold(title)
      let pos=0
      while(pos<text.length){
        const hits=words.map(word=>({i:text.indexOf(word,pos),word})).filter(x=>x.i!==-1).sort((a,b)=>a.i-b.i)
        if(!hits.length)break
        const {i,word}=hits[0]
        span.append(title.slice(pos,i))
        span.createEl('mark',{text:title.slice(i,i+word.length)})
        pos=i+word.length
      }
      span.append(title.slice(pos))
    }
    function leaf(parent,n){
      const b=button(parent,n.file.path,'file-text',e=>open(n.file,e),'lq-leaf')
      highlight(b,display(n.file.basename))
    }
    function node(parent,text,key,total,auto,render,file){
      const box=parent.createDiv('lq-node')
      const row=box.createDiv('lq-row')
      const toggle=button(row,text,'chevron-right',()=>set(!children),'lq-toggle')
      highlight(toggle,text)
      toggle.createEl('small',{text:String(total)})
      if(file)button(row,'Ouvrir '+text,'arrow-up-right',e=>open(file,e))
      let children
      function set(on){
        toggle.setAttribute('aria-expanded',String(on))
        if(on){
          if(!input.value.trim())expanded.add(key)
          children=box.createDiv('lq-children')
          render(children)
        }else{
          if(!input.value.trim())expanded.delete(key)
          children?.remove();children=null
        }
      }
      if(auto||(!input.value.trim()&&expanded.has(key)))set(true)
      else toggle.setAttribute('aria-expanded','false')
    }
    function filter(){
      const q=fold(input.value.trim()),words=q.split(/\s+/)
      const matches=t=>words.every(word=>t.includes(word))
      clear.hidden=!q
      region.hidden=!!q
      tree.empty()
      treeTitle.setText(q?'Résultats':'Par concept')
      const hits=q?notes.filter(n=>matches(n.text)).sort((a,b)=>Number(b.name.includes(q))-Number(a.name.includes(q))):[]
      const found=new Set(hits)
      let visible=0,available=0
      for(const {file,groups} of branches){
        if(!q){
          if(!groups.length)continue
          available++
          if(!allTopics&&visible>=6)continue
        }
        const title=fold(file.basename)
        const filtered=q?groups.map(g=>{
          const prefix=title+' '+fold(g.title)+' '
          return {title:g.title,items:g.items.filter(n=>matches(prefix+n.text))}
        }).filter(g=>g.items.length):groups
        if(!filtered.length)continue
        const total=new Set(filtered.flatMap(g=>g.items))
        total.forEach(n=>found.add(n))
        const auto=!!q&&visible<3
        node(tree,display(file.basename),file.path,total.size,auto,box=>{
          filtered.forEach((g,i)=>node(box,g.title,file.path+'#'+g.title,g.items.length,auto&&i<2&&g.items.length<24,wrap=>{
            g.items.forEach(n=>leaf(wrap,n))
          }))
        },file)
        visible++
      }
      if(q){
        count.setText(found.size+' note'+(found.size===1?'':'s'))
        if(hits.length){
          const first=tree.createDiv()
          if(hits.length<=4||!visible)tree.prepend(first)
          node(first,'Dans le coffre','matches',hits.length,true,box=>{
            let limit=0
            function append(){
              hits.slice(limit,limit+12).forEach(n=>leaf(box,n))
              limit+=12
              if(limit<hits.length)button(box,'Voir plus','plus',e=>{e.currentTarget.remove();append()}).createSpan({text:'Voir plus'})
            }
            append()
          })
        }
        if(!found.size)tree.createDiv({cls:'lq-empty',text:'Aucune note trouvée. Essaie un autre terme.'})
      }else{
        count.setText(available+' sujets')
        if(available>6){
          const caption=allTopics?'Réduire':'Voir les '+available+' sujets'
          button(tree,caption,allTopics?'chevron-up':'chevron-down',()=>{
            allTopics=!allTopics
            filter()
            if(!allTopics)treeHeader.scrollIntoView({block:'nearest'})
          },'lq-more').createSpan({text:caption})
        }
        if(!visible)tree.createDiv({cls:'lq-empty',text:'Recherche une note par titre, rubrique, alias ou tag.'})
      }
    }
    let timer
    input.oninput=()=>{clearTimeout(timer);timer=setTimeout(filter,90)}
    input.onkeydown=e=>{
      if(e.key==='Escape'){clear.click();e.stopPropagation()}
      if(e.key==='Enter'||e.key==='ArrowDown'){
        e.preventDefault();clearTimeout(timer);filter()
        const first=tree.querySelector('.lq-leaf')||tree.querySelector('.lq-toggle')
        if(e.key==='Enter')first?.click()
        else first?.focus()
      }
    }
    root.dispose=()=>{observer.disconnect();cancelAnimationFrame(frame);clearTimeout(timer)}
    root.refresh=()=>{
      if(revision===this.revision)return
      now=new Date()
      const h=now.getHours()
      date.setText(now.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}))
      title.setText((h<5||h>=18?'Bonsoir':'Bonjour')+(c.name?', '+c.name:'')+'.')
      files=v.getMarkdownFiles().filter(f=>f.path!==c.home).sort(recent)
      notes=files.map(file=>{
        const cache=m.getFileCache(file)||{},tags=getAllTags(cache)||[]
        const name=fold(file.basename)
        return {file,tags,name,text:fold([name,cache.frontmatter?.aliases,cache.frontmatter?.alias,...tags,...(cache.headings||[]).map(h=>h.heading)].join(' '))}
      })
      const lookup=new Map(notes.map(n=>[n.file.path,n]))
      subjects=files.filter(f=>c.folders.some(p=>f.path.startsWith(p+'/')))
      if(!subjects.length)subjects=files.slice(0,8)
      // Sibling topic folders share a library. Include older maps in concept search.
      const prefix=(c.folders[0]||'').split('/')
      while(prefix.length&&!c.folders.every(path=>path===prefix.join('/')||path.startsWith(prefix.join('/')+'/')))prefix.pop()
      const library=prefix.length?files.filter(f=>f.path.startsWith(prefix.join('/')+'/')&&!subjects.includes(f)):[]
      branches=[...subjects,...library].map(f=>branch(f,lookup))
      showPage();filter();showNotes()
      revision=this.revision
    }
    root.refresh()
  }
}
