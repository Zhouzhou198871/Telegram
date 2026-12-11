"use strict";
(() => {
 const TOKEN_KEY="qingtian_shop_token", $=id=>document.getElementById(id);
 const money=v=>"¥"+Number(v||0).toFixed(2);
 const date=v=>v?new Date(Number(v)*1000).toLocaleString("zh-CN",{hour12:false}):"—";
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 let loading=false,creating=false,eligible=false;
 async function api(path,options={}){
  const r=await fetch(path,{...options,cache:"no-store",headers:{Accept:"application/json",Authorization:"Bearer "+(localStorage.getItem(TOKEN_KEY)||""),...(options.headers||{})}});
  const d=await r.json().catch(()=>({}));
  if(r.status===401&&["invalid_token","token_expired","token_revoked","auth_required"].includes(d.error)){localStorage.removeItem(TOKEN_KEY);location.replace("./auth.html");throw Error("unauthorized");}
  if(!r.ok||d.ok===false)throw Error(d.message||d.error||"request_failed");return d;
 }
 function table(headers,rows,empty){
  if(!rows.length)return '<div class="wb-empty">'+esc(empty)+'</div>';
  return '<table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join("")+'</tr>').join("")+'</tbody></table>';
 }
 function showBox(id,text,kind=""){const box=$(id);box.className=kind?"wb-status "+kind:"wb-empty";box.textContent=text;}
 function actionMessage(text,kind=""){const box=$("wbActionMessage");box.textContent=text||"";box.className="wb-status"+(kind?" "+kind:"");box.hidden=!text;}
 async function load(){
  if(loading)return;loading=true;eligible=false;$("wbRefresh").disabled=true;$("wbCreateKey").disabled=true;
  const [info,keys,usage,billing]=await Promise.allSettled([api("/api/user/info"),api("/api/user/api-keys"),api("/api/user/api-usage"),api("/api/user/api-billing")]);
  if(info.status==="fulfilled"){
   const user=info.value.user||{};$("wbBalance").textContent=money(user.balance_cny);
  }else{$("wbBalance").textContent="暂不可用";}
  if(keys.status==="fulfilled"){
   eligible=Boolean(keys.value.eligible);$("wbEligibility").textContent=eligible?"已达标":"未达标";
   $("wbEligibilityNote").className="wb-status "+(eligible?"good":"warn");
   $("wbEligibilityNote").textContent=eligible?"当前余额满足 API 服务要求（¥500）。":"当前可用余额未达到 ¥500，API 密钥及调用暂不可用。";
   $("wbCreateKey").disabled=!eligible||creating;
   renderKeys(keys.value.keys||[]);
  }else{
   $("wbEligibility").textContent="暂不可用";showBox("wbEligibilityNote","API 资格暂时无法读取，请稍后刷新。","warn");
   $("wbCreateKey").disabled=true;showBox("wbKeys","API 密钥列表暂时无法读取，请稍后刷新。");
  }
  if(usage.status==="fulfilled"){
   const logs=usage.value.logs||[];$("wbCallCount").textContent=String(logs.length);
   $("wbUsage").innerHTML=table(["时间","接口","方法","HTTP 状态"],logs.map(x=>[esc(date(x.created_at)),esc(x.endpoint),esc(x.method),esc(x.status_code)]),"暂无 API 调用记录。");
  }else{$("wbCallCount").textContent="—";showBox("wbUsage","调用记录暂时无法读取，请稍后刷新。");}
  if(billing.status==="fulfilled"){
   const entries=billing.value.entries||[];
   $("wbBilling").innerHTML=table(["时间","订单号","商品编号","类型","金额","余额"],entries.map(x=>[esc(date(x.created_at)),esc(x.order_id),esc(x.product_id),x.action==="refund"?"退款":"扣费",(x.action==="refund"?"+":"−")+money(x.amount_cny),money(x.balance_after_cny)]),"暂无 API 扣费或退款记录。");
  }else showBox("wbBilling","资金明细暂时无法读取，请稍后刷新。");
  loading=false;$("wbRefresh").disabled=false;
 }
 function renderKeys(keys){
  const root=$("wbKeys");root.replaceChildren();
  if(!keys.length){const p=document.createElement("div");p.className="wb-empty";p.textContent="尚未创建 API 密钥。创建后完整密钥只显示一次。";root.append(p);return;}
  keys.forEach(k=>{
   const el=document.createElement("div");el.className="wb-key";
   const info=document.createElement("div"),strong=document.createElement("strong"),small=document.createElement("small"),btn=document.createElement("button");
   strong.textContent=(k.key_prefix||"qt_live_")+"••••••";small.textContent=(k.label||"API Key")+" · "+(k.revoked?"已撤销":"有效")+" · 创建于 "+date(k.created_at)+(k.last_used_at?" · 最近调用 "+date(k.last_used_at):" · 尚未调用");
   info.append(strong,small);btn.className="wb-btn danger";btn.textContent=k.revoked?"已撤销":"撤销密钥";btn.disabled=!!k.revoked;
   btn.addEventListener("click",async()=>{if(!confirm("确定撤销此 API 密钥？撤销后将立即失效，且无法恢复。"))return;btn.disabled=true;actionMessage("正在撤销密钥…");try{await api("/api/user/api-keys/"+encodeURIComponent(k.id),{method:"DELETE"});actionMessage("API 密钥已撤销，该密钥立即失效。","good");await load();}catch(e){btn.disabled=false;actionMessage(e.message==="unauthorized"?"登录状态已失效，正在返回登录页。":"撤销失败，请稍后重试。","warn");}});
   el.append(info,btn);root.append(el);
  });
 }
 async function createKey(){
  if(creating)return;const label=$("wbKeyLabel").value.trim()||"默认 API 密钥";
  if(label.length>40){actionMessage("密钥名称最多 40 个字符，请缩短后重试。","warn");return;}
  actionMessage("正在创建 API 密钥…");
  creating=true;$("wbCreateKey").disabled=true;$("wbCreateKey").textContent="正在创建…";
  try{
   const d=await api("/api/user/api-keys",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({label})});
   $("wbNewKey").hidden=false;$("wbNewKeyValue").value=d.key.key;$("wbKeyLabel").value="";
   $("wbNewKey").scrollIntoView({behavior:"smooth",block:"center"});actionMessage("密钥创建成功。完整密钥仅显示一次，请立即复制并妥善保存。","good");await load();
  }catch(e){actionMessage(e.message==="api_balance_requirement"?"账户可用余额不足 ¥500，暂不能创建 API 密钥。":e.message==="api_key_limit"?"最多同时保留 5 个有效密钥，请先撤销不再使用的密钥。":e.message==="unauthorized"?"登录状态已失效，正在返回登录页。":"创建失败，请稍后重试。","warn");}
  finally{creating=false;$("wbCreateKey").textContent="创建 API 密钥";$("wbCreateKey").disabled=!eligible;}
 }
 async function copyNewKey(){
  const value=$("wbNewKeyValue").value;if(!value)return;
  try{await navigator.clipboard.writeText(value);$("wbCopyNewKey").textContent="已复制";}
  catch{$("wbNewKeyValue").focus();$("wbNewKeyValue").select();const ok=document.execCommand("copy");$("wbCopyNewKey").textContent=ok?"已复制":"请手动复制";}
  setTimeout(()=>$("wbCopyNewKey").textContent="复制密钥",1800);
 }
 async function testProducts(){
  const key=$("wbTestKey").value.trim(),box=$("wbProducts"),button=$("wbTestProducts");
  if(!key){box.textContent="请先输入 API Key。";return;}
  button.disabled=true;button.textContent="查询中…";box.textContent="正在读取商品目录…";
  try{
   const r=await fetch("/api/v1/products",{headers:{Authorization:"Bearer "+key},cache:"no-store"}),d=await r.json().catch(()=>({}));
   if(!r.ok||d.ok===false)throw Error(d.message||d.error||"商品查询失败");
   const items=d.items||[];
   box.innerHTML=table(["商品","商品编号","商城售价","购买状态"],items.slice(0,50).map(x=>[
    '<span style="display:inline-flex;align-items:center;gap:7px">'+(x.icon_url?'<img src="'+esc(x.icon_url)+'" alt="" width="24" height="24" style="object-fit:contain">':"")+'<span>'+esc(x.name)+'</span></span>',
    esc(x.product_id),money(x.price_cny),x.purchasable?"可购买":"暂不可下单"
   ]),"当前没有可展示的商品。");
  }catch(e){box.textContent=e.message==="api_key_required"||e.message==="invalid_api_key"?"API Key 无效，请检查密钥后重试。":e.message==="api_balance_requirement"?"账户余额未达到 ¥500，API 调用暂不可用。":"商品目录暂时无法读取，请稍后重试。";}
  finally{button.disabled=false;button.textContent="查询商品";}
 }
 $("wbCreateKey").addEventListener("click",createKey);
 $("wbCopyNewKey").addEventListener("click",copyNewKey);
 $("wbTestProducts").addEventListener("click",testProducts);
 $("wbRefresh").addEventListener("click",load);
 if(!localStorage.getItem(TOKEN_KEY)){location.replace("./auth.html");return;}
 load();
})();
