
import {useState,useRef,useLayoutEffect} from 'react'
import {Upload,Image as ImageIcon} from 'lucide-react'
import {encodeLocalImage} from '../../utils/minutaInsert.mjs'
import {IDENTITY_IMAGE_LIMIT,IDENTITY_SLOTS,identityGeometry,identityVisible} from '../../utils/documentIdentity.mjs'
import {pageDimensions} from '../../utils/minutaPages.mjs'
import {DEFAULT_MARGINS} from '../../utils/minutaLayout.mjs'
const names={header:'Cabeçalho',footer:'Rodapé'}
export function IdentityPageImage({geometry,slot,index=0}){
 if(!identityVisible(geometry,index))return null
 const style={position:'absolute',left:geometry.left+'mm',width:geometry.width+'mm',height:geometry.height+'mm',[slot==='header'?'top':'bottom']:geometry.offset+'mm',display:'block',objectFit:'contain'}
 return <img className="minuta-identity-image" data-identity-slot={slot} src={geometry.src} alt={'Imagem de '+names[slot].toLowerCase()} draggable={false} style={style}/>
}
export function identityTextStyle(geometry,slot,index){
 if(!identityVisible(geometry,index))return undefined
 return {[slot==='header'?'top':'bottom']:(geometry.offset+geometry.height+1)+'mm',height:'5mm'}
}
export function DocumentIdentityControls({value={},upstream={},rules={},onChange,onBusy,disabled=false}){
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[preview,setPreview]=useState(0)
 const gate=useRef(false),alive=useRef(true),viewport=useRef(null),[scale,setScale]=useState(.32)
 const effective={...upstream,...value},margins=rules.margins?.enabled?rules.margins.value:DEFAULT_MARGINS
 const page={orientation:'portrait',paper:rules.paper?.enabled?rules.paper.value:'a4',header:'',footer:'',numbering:rules.numbering?.locked?!!rules.numbering.value:effective.numbering??(rules.numbering?.enabled?!!rules.numbering.value:false),identity:effective}
 const dim=pageDimensions(page.orientation,page.paper)
 useLayoutEffect(()=>{const el=viewport.current;if(!el)return;const resize=()=>setScale(el.clientWidth/(dim.width*96/25.4));resize();const observer=new ResizeObserver(resize);observer.observe(el);return()=>observer.disconnect()},[dim.width])
 useLayoutEffect(()=>{alive.current=true;return()=>{alive.current=false;onBusy?.(false)}},[onBusy])
 function inherit(k){const next={...value};delete next[k];onChange(next)}
 function put(k,v){onChange({...value,[k]:v})}
 async function choose(k,e){const file=e.target.files?.[0];e.target.value='';if(!file||gate.current)return;gate.current=true;onBusy?.(true);setBusy(k);setError('');try{const image=await encodeLocalImage(file,IDENTITY_IMAGE_LIMIT);if(alive.current)put(k,{...image,widthMm:160,heightMm:18,offsetMm:5,align:'center',pages:'all'})}catch(e){if(alive.current)setError(e.message||'Não foi possível preparar a imagem.')}finally{if(alive.current){setBusy('');onBusy?.(false)}gate.current=false}}
 const edit=(k,name,v)=>{const a=effective[k];if(a)put(k,{...a,[name]:v})}
 return <div className="identity-workspace"><div className="identity-controls">
 <p>Imagens privadas, incorporadas às novas minutas. Alterações não modificam documentos já salvos. O tamanho é limitado à margem disponível, preservando a proporção.</p>
 {IDENTITY_SLOTS.map(k=>{const image=effective[k],own=Object.hasOwn(value,k);return <section key={k} className="identity-slot"><div className="identity-slot-heading"><ImageIcon size={20}/><div><strong>{names[k]}</strong><small>{own?(image?'Imagem própria':'Oculto neste escopo'):image?'Herdado':'Sem imagem'}</small></div></div>
 {image&&<img className="identity-thumb" src={image.src} alt={'Prévia '+names[k].toLowerCase()}/>}
 <label className="secondary-button identity-upload"><Upload size={16}/> {busy===k?'Preparando…':image?'Substituir imagem':'Enviar imagem'}<input type="file" aria-label={'Enviar imagem de '+names[k].toLowerCase()} accept="image/png,image/jpeg,image/webp" disabled={disabled||!!busy} onChange={e=>choose(k,e)}/></label>
 <small>PNG, JPEG ou WebP até 5 MB; JPEG otimizado localmente até 110 mil caracteres codificados.</small>
 {image&&<><div className="petition-form-grid">{[['widthMm','Largura máxima (mm)',10,260],['heightMm','Altura máxima (mm)',2,42],['offsetMm','Distância da borda (mm)',2,15]].map(([key,label,min,max])=><label key={key}>{label}<input type="number" min={min} max={max} step=".5" aria-label={names[k]+' — '+label} value={image[key]} disabled={disabled||!!busy} onChange={e=>{const n=Number(e.target.value);if(n>=min&&n<=max)edit(k,key,n)}}/></label>)}
 <label>Alinhamento<select aria-label={names[k]+' — Alinhamento'} value={image.align} disabled={disabled||!!busy} onChange={e=>edit(k,'align',e.target.value)}><option value="left">Esquerda</option><option value="center">Centro</option><option value="right">Direita</option></select></label><label>Exibir<select aria-label={names[k]+' — Exibir'} value={image.pages} disabled={disabled||!!busy} onChange={e=>edit(k,'pages',e.target.value)}><option value="all">Todas as páginas</option><option value="first">Somente primeira página</option></select></label></div><small>Dimensão efetiva: {identityGeometry(k,page,margins,dim).width.toFixed(1)} × {identityGeometry(k,page,margins,dim).height.toFixed(1)} mm</small></>}
 <div className="petition-filter"><button type="button" className="secondary-button" disabled={disabled||!!busy||!image} onClick={()=>put(k,null)}>Ocultar imagem</button><button type="button" className="secondary-button" disabled={disabled||!!busy||!own} onClick={()=>inherit(k)}>Restaurar herança</button></div></section>})}
 <label>Numeração de páginas<select aria-label="Numeração da identidade" value={Object.hasOwn(value,'numbering')?String(value.numbering):'inherit'} disabled={disabled||!!busy||!!rules.numbering?.locked} onChange={e=>e.target.value==='inherit'?inherit('numbering'):put('numbering',e.target.value==='true')}><option value="inherit">Herdar</option><option value="true">Numerar</option><option value="false">Não numerar</option></select></label>
 {error&&<p role="alert">{error}</p>}
 </div><aside className="identity-preview"><strong>Prévia física</strong><div className="petition-filter"><button type="button" className="secondary-button" aria-pressed={preview===0} onClick={()=>setPreview(0)}>Primeira página</button><button type="button" className="secondary-button" aria-pressed={preview===1} onClick={()=>setPreview(1)}>Página seguinte</button></div>
 <div className="identity-preview-viewport" ref={viewport} style={{aspectRatio:dim.width+'/'+dim.height}}><div className="identity-preview-sheet" style={{width:dim.width+'mm',height:dim.height+'mm',zoom:scale}}>
 {IDENTITY_SLOTS.map(k=><IdentityPageImage key={k} geometry={identityGeometry(k,page,margins,dim)} slot={k} index={preview}/>)}
 <div className="identity-preview-body" style={{top:margins.top+'mm',left:margins.left+'mm',right:margins.right+'mm',bottom:margins.bottom+'mm'}}><b>AO JUÍZO DA VARA COMPETENTE</b><p>Processo n.º 0000000-00.2026</p><div className="identity-preview-spacer"/><p>O ente público, por sua representação judicial, vem apresentar</p><b className="identity-preview-title">CONTESTAÇÃO</b><p>Exemplo fictício de petição para conferir a identidade documental.</p></div>
 {page.numbering&&<span className="identity-preview-number" style={{right:margins.right+'mm',bottom:(identityTextStyle(identityGeometry('footer',page,margins,dim),'footer',preview)?.bottom||'2mm')}}>{preview+1} / 2</span>}
 </div></div><small>Escala reduzida; imagens e margens usam as mesmas medidas do editor.</small></aside></div>
}
