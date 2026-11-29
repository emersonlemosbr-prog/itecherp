import React, { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Save, RotateCcw, Store, Printer, SlidersHorizontal, Calculator, Users as UsersIcon, AlertTriangle, ShieldCheck } from 'lucide-react'
import api from '../api/client'
import { useSettings } from '../context/SettingsContext'
import { useAuth } from '../context/AuthContext'
import Users from './Users'
import DangerZone from '../components/DangerZone/DangerZone'
import AccountSecurityTab from '../components/Settings/AccountSecurityTab'
import ModalFrame from '../components/UI/ModalFrame'
const baseTabs = [['store','Dados da Loja',Store],['documents','Documentos e Impressão',Printer],['system','Sistema e Preferências',SlidersHorizontal],['finance','Financeiro e Precificação',Calculator],['users','Usuários e Acessos',UsersIcon],['account','Minha conta',ShieldCheck]]
const groups = {
 store: [ ['Identidade da Empresa', [['name','Nome da empresa'],['trade_name','Nome fantasia'],['legal_name','Razão social'],['cnpj','CNPJ'],['state_registration','Inscrição Estadual'],['municipal_registration','Inscrição Municipal']]], ['Contato', [['email','E-mail principal','email'],['financial_email','E-mail financeiro','email'],['phone','Telefone principal'],['secondary_phone','Telefone secundário'],['whatsapp','WhatsApp']]], ['Endereço da Loja', [['zip','CEP'],['street','Rua / Avenida'],['number','Número'],['complement','Complemento'],['district','Bairro'],['city','Cidade'],['state','Estado']]], ['Redes Sociais', [['instagram','Instagram'],['facebook','Facebook'],['tiktok','TikTok'],['youtube','YouTube'],['website','Site'],['whatsapp_link','Link do WhatsApp']]] ],
 documents: [['Cabeçalho dos Documentos', [['name','Nome da loja'],['logo','Logotipo da loja'],['cnpj','CNPJ'],['address','Endereço completo'],['phone','Telefone'],['whatsapp','WhatsApp'],['email','E-mail'],['website','Site']]], ['Ordem de Serviço', [['terms','Termos da Ordem de Serviço','textarea'],['warranty_terms','Termos de garantia','textarea'],['warranty_days','Prazo de garantia padrão (dias)','number'],['pickup_terms','Texto sobre retirada do aparelho','textarea'],['storage_terms','Texto sobre taxa de armazenamento','textarea'],['disposal_terms','Texto sobre descarte após determinado período','textarea']]], ['Preferências de Impressão', [['paper','Papel',[['A4','A4'],['thermal','Térmico']]],['customer_signature','Mostrar assinatura do cliente'],['staff_signature','Mostrar assinatura do atendente'],['date','Mostrar data'],['time','Mostrar horário'],['payment','Mostrar forma de pagamento'],['notes','Mostrar observações'],['order_number','Mostrar número da OS'],['footer','Mostrar rodapé personalizado'],['footer_text','Texto do rodapé','textarea']]]],
 system: [['Sistema e Preferências', [['theme','Tema',[['dark','Escuro'],['light','Claro'],['system','Seguir sistema operacional']]],['color','Cor principal do sistema','color'],['home','Página inicial após login',[['/','Dashboard'],['/ordens','Ordens de Serviço'],['/clientes','Clientes'],['/estoque','Estoque'],['/anotacoes','Bloco de Notas']]],['page_size','Registros por página','number'],['notifications','Mostrar notificações'],['sounds','Sons de notificações'],['confirm_delete','Confirmação antes de excluir registros'],['edit_order_number','Abrir OS para edição ao clicar no número'],['dashboard_refresh','Atualização automática da Dashboard'],['financial_refresh','Atualização automática do Histórico Financeiro']]]],
 finance: [['Fórmula padrão de precificação de peças e frontais', [['margin','Margem de Lucro Padrão sobre Peças (%)','number'],['risk','Taxa de Risco / Garantia Técnica (%)','number'],['labor','Mão de Obra Padrão em Frontal (R$)','number'],['supplies_frame','Custo Insumos / Cola com Aro (R$)','number'],['supplies_glue','Custo Insumos / Cola sem Aro / Colagem (R$)','number'],['protector','Película 3D inclusa como cortesia (R$)','number']]]]
}
export default function Settings() {
 const { isAdmin, isSuspended } = useAuth()
 const context = useSettings()
 const [searchParams, setSearchParams] = useSearchParams()
 const initialTab = searchParams.get('tab')
 const tabs = [
   ...baseTabs,
   ...(isAdmin ? [['danger', 'Zona de Perigo', AlertTriangle]] : [])
 ]
 const [draft,setDraft] = useState(() => structuredClone(context.settings))
 const [seq,setSeq] = useState({...context.sequences})
 const [version,setVersion] = useState(context.version)
 const [tab,setTab] = useState(() => (initialTab && (baseTabs.some(([k]) => k === initialTab) || (initialTab === 'danger' && isAdmin)) ? initialTab : 'store'))

 useEffect(() => {
   const currentQueryTab = searchParams.get('tab')
   if (currentQueryTab && (baseTabs.some(([k]) => k === currentQueryTab) || (currentQueryTab === 'danger' && isAdmin))) {
     setTab(currentQueryTab)
   }
 }, [searchParams, isAdmin])
 const [busy,setBusy] = useState(false)
 const [notice,setNotice] = useState('')
 const [backup,setBackup] = useState(null)
 const logoInput = useRef(null)
 const printLogoInput = useRef(null)
 const tablist = useRef(null)
 const dirty = JSON.stringify(draft)!==JSON.stringify(context.settings) || JSON.stringify(seq)!==JSON.stringify(context.sequences)
 useEffect(() => { const warn=e=>{if(dirty){e.preventDefault(); e.returnValue=''}}; window.addEventListener('beforeunload',warn); return ()=>window.removeEventListener('beforeunload',warn) },[dirty])
 useEffect(() => { tablist.current?.querySelector(`[data-tab="${tab}"]`)?.scrollIntoView({behavior:'smooth',block:'nearest',inline:'center'}) },[tab])
 const change = (section,key,value) => setDraft(d=>({...d,[section]:{...d[section],[key]:value}}))
 async function save(e) { e.preventDefault(); if (isSuspended) { setNotice('Esta funcionalidade está temporariamente indisponível porque a assinatura da sua loja está suspensa.'); return; } setBusy(true); setNotice(''); try { const {data}=await api.put('/settings',{settings:draft,sequences:seq,version}); context.setData({...context,...data}); setVersion(data.version); setDraft(structuredClone(data.settings)); setSeq(data.sequences); setNotice('Alterações salvas com sucesso.') } catch(e){setNotice(e.response?.data?.error || 'Não foi possível salvar.')} finally{setBusy(false)} }
 async function reset(ratesOnly=false) { if (isSuspended) { setNotice('Esta funcionalidade está temporariamente indisponível porque a assinatura da sua loja está suspensa.'); return; } if(!window.confirm(ratesOnly?'Restaurar taxas padrão PagBank? Aplique com Salvar Alterações.':'Restaurar todas as configurações padrão? Os usuários e a numeração serão preservados. Aplique com Salvar Alterações.')) return; try{const {data}=await api.get('/settings/defaults'); if(ratesOnly)change('finance','rates',data.finance.rates);else setDraft(data);setNotice('Padrões carregados. Clique em Salvar Alterações para aplicar.')}catch{setNotice('Não foi possível carregar os padrões.')} }
 function uploadLogo(e) { const file=e.target.files?.[0]; if(!file)return; if(!['image/png','image/jpeg','image/webp','image/svg+xml'].includes(file.type)||file.size>2000000){setNotice('Envie PNG, JPG, JPEG, WEBP ou SVG de até 2 MB.');return} const reader=new FileReader();reader.onload=()=>change('store','logo',reader.result);reader.readAsDataURL(file);e.target.value='' }
 function uploadPrintLogo(e) { const file=e.target.files?.[0]; if(!file)return; if(!['image/png','image/jpeg','image/webp','image/svg+xml'].includes(file.type)||file.size>2000000){setNotice('Envie PNG, JPG, JPEG, WEBP ou SVG de até 2 MB.');return} const reader=new FileReader();reader.onload=()=>change('store','print_logo',reader.result);reader.readAsDataURL(file);e.target.value='' }
 function field(section,[key,label,type]) {
   const rawValue = draft[section][key];
   const id = `setting-${section}-${key}`;
   const isHeaderCheckbox = section === 'documents' && ['name','logo','cnpj','address','phone','whatsapp','email','website'].includes(key);
   if (typeof rawValue === 'boolean' || isHeaderCheckbox) {
     const checked = typeof rawValue === 'boolean' ? rawValue : Boolean(rawValue);
     return (
       <label key={key} htmlFor={id} className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-white/10 p-3 text-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
         <span className="font-medium text-slate-800 dark:text-zinc-200">{label}</span>
         <input id={id} type="checkbox" className="h-4 w-4 shrink-0 accent-[var(--brand-primary)] rounded cursor-pointer" checked={checked} onChange={e=>change(section,key,e.target.checked)}/>
       </label>
     );
   }
   return <div key={key} className={type==='textarea'?'sm:col-span-2 min-w-0':'min-w-0'}><label className="label" htmlFor={id}>{label}</label>{Array.isArray(type)?<select id={id} className="input" value={rawValue} onChange={e=>change(section,key,e.target.value)}>{type.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>:type==='textarea'?<textarea id={id} rows={3} className="input resize-y" value={rawValue} onChange={e=>change(section,key,e.target.value)}/>:<input id={id} className="input" type={type||'text'} min={key==='page_size'?5:0} max={key==='page_size'?200:undefined} step={type==='number'?(key==='page_size'||key==='warranty_days'?1:'0.01'):undefined} required={key==='name'} value={rawValue} onChange={e=>change(section,key,type==='number'?Number(e.target.value):e.target.value)}/>}</div>
 }
 return <div className="space-y-5 min-w-0"><form onSubmit={save} className="space-y-5">
 <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4"><div><h2 className="font-display text-2xl font-bold">Configurações do Sistema</h2><p className="text-sm text-slate-500 dark:text-zinc-400 mt-2 max-w-3xl">Personalize os dados da loja, documentos, preferências do sistema, regras financeiras, precificação e acessos dos usuários.</p></div>{tab!=='users'&&tab!=='danger'&&tab!=='account'&&<div className="flex flex-wrap gap-2 shrink-0"><button type="button" disabled={busy||isSuspended} title={isSuspended?'Esta funcionalidade está temporariamente indisponível porque a assinatura da sua loja está suspensa.':''} className="btn-secondary" onClick={()=>reset()}><RotateCcw size={16}/>Restaurar Padrões</button><button className="btn-primary" disabled={busy||isSuspended} title={isSuspended?'Esta funcionalidade está temporariamente indisponível porque a assinatura da sua loja está suspensa.':''}><Save size={16}/>{busy?'Salvando...':'Salvar Alterações'}</button></div>}</div>
 {notice&&<p role="status" className="card p-3 text-sm">{notice}</p>}
 <div ref={tablist} role="tablist" aria-label="Configurações" className="flex max-w-full touch-pan-x snap-x snap-mandatory overflow-x-auto scroll-smooth overscroll-x-contain border-b border-slate-200 dark:border-white/10 gap-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{tabs.map(([key,label,Icon])=><button data-tab={key} type="button" role="tab" aria-selected={tab===key} aria-controls={`panel-${key}`} id={`tab-${key}`} key={key} onClick={()=>setTab(key)} className={`flex shrink-0 snap-start items-center gap-2 whitespace-nowrap px-4 py-4 text-xs font-semibold uppercase border-b-2 ${tab===key?(key==='danger'?'border-rose-500 text-rose-500':'border-[var(--brand-primary)] text-[var(--brand-primary)]'):'border-transparent text-slate-500 dark:text-zinc-400'}`}><Icon size={16}/>{label}</button>)}</div>
 {tab!=='users'&&tab!=='danger'&&tab!=='account'&&<div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="space-y-5">
 {tab==='store'&&<section className="card p-5 space-y-6">
  {/* Logo do Sistema */}
  <div className="flex flex-wrap items-center gap-5">
    <div className="h-24 w-32 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-center overflow-hidden bg-slate-50 dark:bg-black/20">
      {draft.store.logo ? <img src={draft.store.logo} alt="Logo do sistema atual" className="max-h-full max-w-full object-contain" /> : <Store size={32} className="text-slate-400" />}
    </div>
    <div className="space-y-2 flex-1 min-w-[240px]">
      <div>
        <p className="font-semibold text-slate-900 dark:text-white">Logo do sistema</p>
        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Utilizada na interface do ERP, menu lateral, cabeçalho, login e demais elementos visuais do sistema.</p>
        <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5">PNG, JPG, JPEG, WEBP ou SVG · Até 2 MB</p>
      </div>
      <div className="flex gap-2 flex-wrap">
        <button type="button" className="btn-secondary text-xs" onClick={()=>logoInput.current.click()}>Alterar Logo</button>
        <button type="button" className="btn-ghost text-xs" onClick={()=>change('store','logo','')}>Remover logo</button>
      </div>
      <input ref={logoInput} hidden type="file" accept=".png,.jpg,.jpeg,.webp,.svg" onChange={uploadLogo}/>
    </div>
  </div>

  <hr className="border-slate-200 dark:border-white/10" />

  {/* Logo para Impressões */}
  <div className="flex flex-wrap items-center gap-5">
    <div className="h-24 w-32 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-center overflow-hidden bg-slate-50 dark:bg-black/20">
      {draft.store.print_logo ? (
        <img src={draft.store.print_logo} alt="Logo de impressão atual" className="max-h-full max-w-full object-contain" />
      ) : draft.store.logo ? (
        <div className="relative h-full w-full flex items-center justify-center">
          <img src={draft.store.logo} alt="Logo do sistema (alternativa)" className="max-h-full max-w-full object-contain opacity-50" />
          <span className="absolute bottom-1 bg-black/60 text-white text-[9px] px-1.5 py-0.5 rounded">Usando alternativa</span>
        </div>
      ) : (
        <Printer size={32} className="text-slate-400" />
      )}
    </div>
    <div className="space-y-2 flex-1 min-w-[240px]">
      <div>
        <p className="font-semibold text-slate-900 dark:text-white">Logo para impressões</p>
        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Utilizada nos documentos impressos da loja, como Ordens de Serviço, recibos, comprovantes, relatórios e documentos financeiros.</p>
        <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5">PNG, JPG, JPEG, WEBP ou SVG · Até 2 MB</p>
      </div>
      <div className="flex gap-2 flex-wrap">
        <button type="button" className="btn-secondary text-xs" onClick={()=>printLogoInput.current.click()}>Alterar Logo</button>
        <button type="button" className="btn-ghost text-xs" onClick={()=>change('store','print_logo','')}>Remover logo</button>
      </div>
      <input ref={printLogoInput} hidden type="file" accept=".png,.jpg,.jpeg,.webp,.svg" onChange={uploadPrintLogo}/>
    </div>
  </div>
</section>}
 {tab==='finance'&&<section className="card p-5 space-y-4"><h3 className="font-semibold uppercase text-sm">Taxas da Calculadora PagBank por Parcela</h3><p className="text-sm text-slate-400">Taxas percentuais descontadas pela adquirente PagBank para cada número de parcelas no crédito.</p><div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">{draft.finance.rates.map((rate,i)=><label key={i} className="min-w-0"><span className="label">{i+1}x (%)</span><input type="number" min="0" max="99.99" step="0.01" className="input" value={rate} onChange={e=>change('finance','rates',draft.finance.rates.map((r,n)=>n===i?Number(e.target.value):r))}/></label>)}</div><button type="button" className="btn-secondary" onClick={()=>reset(true)}><RotateCcw size={15}/>Restaurar taxas padrão PagBank</button></section>}
 {(groups[tab]||[]).map(([title,fields])=><section key={title} className="card p-5 sm:p-6 space-y-5"><h3 className="text-sm uppercase font-semibold tracking-wide">{title}</h3><div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">{fields.map(f=>field(tab,f))}</div></section>)}
 {tab==='finance'&&<section className="card p-5 space-y-4"><h3 className="text-sm uppercase font-semibold">Meios de Pagamento Aceitos</h3><div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{Object.entries({pix:'PIX',cash:'Dinheiro',credit_card:'Cartão de Crédito',debit_card:'Cartão de Débito',credit_account:'Fiado / A Prazo'}).map(([key,label])=><label key={key} className="flex items-center gap-3 text-sm"><input type="checkbox" checked={draft.finance.payments[key]} onChange={e=>change('finance','payments',{...draft.finance.payments,[key]:e.target.checked})}/>{label}</label>)}</div><p className="text-xs text-slate-400">Preço sugerido: custo × (1 + margem) × (1 + risco) + mão de obra + insumos + película.</p></section>}
 {tab==='system'&&<><section className="card p-5 space-y-4"><h3 className="font-semibold text-sm uppercase">Numeração</h3><p className="text-xs text-slate-400">Somente números superiores aos já utilizados ou reservados são aceitos.</p><div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{[['order','Próximo número da Ordem de Serviço'],['sale','Próximo número da Venda'],['report','Próximo número do relatório']].map(([key,label])=><label key={key}><span className="label">{label}</span><input type="number" min={context.sequences[key]} step="1" className="input" value={seq[key]} onChange={e=>setSeq(v=>({...v,[key]:Number(e.target.value)}))}/></label>)}</div></section><section className="card p-5 space-y-4"><h3 className="font-semibold text-sm uppercase">Backup</h3><p className="text-sm text-slate-400">Último backup: {context.last_backup?new Date(context.last_backup+'Z').toLocaleString('pt-BR'):'Nenhum backup registrado'}</p><p className="text-xs text-slate-400">Cópia criptografada do banco completo. Fotos armazenadas em arquivos ou na nuvem devem ser preservadas separadamente.</p><div className="flex gap-2 flex-wrap"><button type="button" disabled={isSuspended} title={isSuspended?'Esta funcionalidade está temporariamente indisponível porque a assinatura da sua loja está suspensa.':''} className="btn-primary" onClick={()=>{if(isSuspended){alert('Esta funcionalidade está temporariamente indisponível porque a assinatura da sua loja está suspensa.');return}setBackup('create')}}>Gerar Backup Agora</button><button type="button" disabled={isSuspended} title={isSuspended?'Esta funcionalidade está temporariamente indisponível porque a assinatura da sua loja está suspensa.':''} className="btn-secondary" onClick={()=>{if(isSuspended){alert('Esta funcionalidade está temporariamente indisponível porque a assinatura da sua loja está suspensa.');return}setBackup('restore')}}>Restaurar Backup</button></div></section></>}
 </div>}
 </form>{tab==='users'&&<div role="tabpanel" id="panel-users" aria-labelledby="tab-users"><Users embedded/></div>}{tab==='account'&&<div role="tabpanel" id="panel-account" aria-labelledby="tab-account"><AccountSecurityTab/></div>}{tab==='danger'&&isAdmin&&<div role="tabpanel" id="panel-danger" aria-labelledby="tab-danger"><DangerZone onBackup={()=>setBackup('create')}/></div>}{backup&&<BackupModal mode={backup} onClose={()=>setBackup(null)} onDone={()=>context.reload()}/>}</div>
}
function BackupModal({mode,onClose,onDone}) {
 const [password,setPassword]=useState(''),[admin,setAdmin]=useState(''),[confirmation,setConfirmation]=useState(''),[file,setFile]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function submit(e){e.preventDefault();setBusy(true);setError('');try{if(mode==='create'){const {data}=await api.post('/backups',{password},{responseType:'blob'});const url=URL.createObjectURL(data);const a=document.createElement('a');a.href=url;a.download=`itech-backup-${Date.now()}.itechbackup`;a.click();URL.revokeObjectURL(url);await onDone();onClose()}else{const form=new FormData();form.append('file',file);form.append('password',password);form.append('admin_password',admin);form.append('confirmation',confirmation);await api.post('/backups/restore',form);localStorage.removeItem('itech_token');localStorage.removeItem('itech_user');window.location.href='/login'}}catch(e){setError(e.response?.data?.error||'Não foi possível concluir. Verifique o arquivo e as senhas.')}finally{setBusy(false)}}
 return <ModalFrame busy={busy} className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}><form className="modal-panel p-6 space-y-4" onClick={e=>e.stopPropagation()} onSubmit={submit}><h3 className="text-lg font-bold">{mode==='create'?'Gerar Backup':'Restaurar Backup'}</h3><p className="text-sm text-slate-400">{mode==='create'?'Guarde esta senha: ela será necessária para restaurar o arquivo.':'Esta ação substitui os dados atuais pelos dados do backup e encerra todas as sessões. Uma cópia de segurança anterior será preservada no servidor.'}</p>{error&&<p role="alert" className="text-rose-500">{error}</p>}<label className="block"><span className="label">Senha do backup</span><input type="password" minLength={8} required className="input" value={password} onChange={e=>setPassword(e.target.value)}/></label>{mode==='restore'&&<><input type="file" accept=".itechbackup" required className="input" onChange={e=>setFile(e.target.files[0])}/><label className="block"><span className="label">Senha atual do administrador</span><input type="password" required className="input" value={admin} onChange={e=>setAdmin(e.target.value)}/></label><label className="block"><span className="label">Digite RESTAURAR</span><input required pattern="RESTAURAR" className="input" value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label></>}<div className="flex justify-end gap-2"><button type="button" className="btn-secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={busy}>{busy?'Processando...':'Confirmar'}</button></div></form></ModalFrame>
}
