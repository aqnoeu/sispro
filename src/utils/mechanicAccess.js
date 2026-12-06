export function accessLevel(user,mechanic) {
  if(!user)return 0
  if(!user.isCloud||user.profileMode==='ceo')return 3
  // Legacy pgm session key identifies the isolated test workspace, not an administrative role.
  if(user.profileMode==='pgm')return ['processos','prazos','agenda','jurisprudencia','autos'].includes(mechanic)?3:0
  const n=user.levels?.[mechanic]
  return Number.isInteger(n)&&n>=0&&n<=3?n:0
}
export function canAccess(user,mechanic,required=1){return accessLevel(user,mechanic)>=required}
export function routeMechanic(path){
  if(/^\/processos\/[^/]+\/autos(?:\/|$)/.test(path))return 'autos'
  const root=path.split('/')[1]
  return ['processos','prazos','agenda','jurisprudencia','usuarios','setores','gabinetes'].includes(root)?root:null
}
export function canOpenRoute(user,path){
 if(path==='/produtividade')return user?.isCloud===true&&user.profileMode==='standard'&&(user.productivityFixture===true||user.productivity?.available===true)&&canAccess(user,'processos')&&canAccess(user,'prazos')
 if(path==='/minutas/lote')return user?.profileMode!=='ceo'&&canAccess(user,'processos',2)&&canAccess(user,'prazos',2)
 if(path==='/minutas'||path.startsWith('/minutas/'))return user?.profileMode!=='ceo'&&canAccess(user,'processos')&&canAccess(user,'prazos')
 const m=routeMechanic(path)
 if(!m)return true
 const needed=path==='/jurisprudencia/cadastro'||path==='/prazos/lote'?2:1
 if(path==='/prazos/lote'&&!canAccess(user,'processos',2))return false
 if(m==='autos'&&!canAccess(user,'processos',1))return false
 return canAccess(user,m,needed)&&(!['usuarios','setores','gabinetes'].includes(m)||user.profileMode==='ceo'||!user.isCloud )
}
