// Pass a GLTFLoader result with its own geometry per independently posed actor.
export function drawRanges(gltf){
 let mesh
 gltf.scene.traverse(o=>{if(o.isSkinnedMesh)mesh=o})
 const ranges=gltf.parser.json.extras.drawRanges
 const geo=mesh.geometry=mesh.geometry.clone(),all=geo.index,cache=new Map()
 return function use(key){
  if(ranges.length===2){
   geo.setDrawRange(0,key==='chargeUpPunch'?all.count:ranges[0][1])
   return
  }
  const spin=/^switch([1-4])to([1-4])$/.exec(key)
  if(spin){
   const ids=[+spin[1]-1,+spin[2]-1].sort(),pair=ids.join()
   if(!cache.has(pair)){
    const buf=new all.array.constructor(ranges[ids[0]][1]+ranges[ids[1]][1])
    let offset=0
    for(const i of ids){const [s,n]=ranges[i];buf.set(all.array.subarray(s,s+n),offset);offset+=n}
    cache.set(pair,new all.constructor(buf,1))
   }
   geo.setIndex(cache.get(pair));geo.setDrawRange(0,geo.index.count)
  }else{
   geo.setIndex(all)
   geo.setDrawRange(...ranges[key.startsWith('pulse_')?1:key.startsWith('ball_')?2:key.startsWith('tempest_')?3:0])
  }
 }
}
