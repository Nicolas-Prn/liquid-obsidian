const {test}=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')

test('Dock follows macOS, resets on opt-out and detaches on unload',()=>{
  const nativeTheme=Object.assign(new EventEmitter(),{shouldUseDarkColors:false})
  const sent=[]
  const dock={setIcon:image=>sent.push(image.file)}
  const nativeImage={
    createEmpty:()=>({file:'reset'}),
    createFromPath:file=>{
      const bytes=fs.readFileSync(file)
      assert.equal(bytes.toString('ascii',1,4),'PNG')
      assert.equal(bytes.readUInt32BE(16),1024)
      assert.equal(bytes.readUInt32BE(20),1024)
      return {file:path.basename(file),isEmpty:()=>false}
    }
  }
  const context={
    module:{},
    window:{electron:{remote:{app:{dock},nativeTheme},nativeImage}},
    require:name=>name==='obsidian'?{Plugin:class{}}:require(name)
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'main.js'),'utf8'),context)
  const plugin=new context.module.exports()
  plugin.app={vault:{adapter:{getBasePath:()=>__dirname}}}
  plugin.manifest={dir:'.'}
  plugin.cfg={dockIcon:true}
  let unload
  plugin.register=cleanup=>{unload=cleanup}
  plugin.followDock()
  nativeTheme.emit('updated')
  nativeTheme.shouldUseDarkColors=true
  nativeTheme.emit('updated')
  plugin.cfg.dockIcon=false
  plugin.updateDock()
  nativeTheme.shouldUseDarkColors=false
  nativeTheme.emit('updated')
  plugin.cfg.dockIcon=true
  plugin.updateDock()
  unload()
  assert.equal(nativeTheme.listenerCount('updated'),0)
  assert.deepEqual(sent,['dock-light.png','dock-dark.png','reset','dock-light.png','reset'])
})
