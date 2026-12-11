"use strict";
const TOKEN_KEY="qingtian_shop_token";
const $=id=>document.getElementById(id);
const q=new URLSearchParams(location.search),paymentOrderId=q.get("payment_order")||"",orderId=paymentOrderId||q.get("trade_no")||"";
const money=v=>"¥"+Number(v||0).toFixed(2);
const date=v=>v?new Date(Number(v)*1000).toLocaleString("zh-CN",{hour12:false}):"—";
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n;}
async function api(path){
 const r=await fetch(path,{headers:{Accept:"application/json",Authorization:"Bearer "+(localStorage.getItem(TOKEN_KEY)||"")},cache:"no-store"});
 const d=await r.json().catch(()=>({}));
 if(r.status===401||["auth_required","invalid_token","token_expired","token_revoked"].includes(d.error)){localStorage.removeItem(TOKEN_KEY);location.replace("./auth.html");throw Error("unauthorized");}
 if(!r.ok||d.ok===false)throw Error(d.error||"request_failed");
 return d;
}
function row(parent,label,value){const r=el("div","detail-row");r.append(el("span","detail-label",label),el("strong","detail-value",value||"—"));parent.append(r);}
function copyButton(text,label="复制卡密"){const b=el("button","blue-button",label);b.type="button";b.onclick=async()=>{try{await navigator.clipboard.writeText(text);b.textContent="已复制"}catch{b.textContent="复制失败"}};return b;}
function section(title,icon){const s=el("section","detail-section");s.append(el("h2","detail-section-head",icon+" "+title));return s;}
function render(order,delivery,isPaymentOrder=false){
 $("detailLoading")?.remove();$("detailContent").replaceChildren();
 const basic=section("基本信息","ⓘ"),b=el("div","detail-section-body");
 row(b,"商品名称",order.product_name||"数字商品");
 const no=el("div","detail-row");no.append(el("span","detail-label","订单号"));no.append(el("code","detail-number",order.order_id||orderId),copyButton(order.order_id||orderId,"复制"));b.append(no);
 row(b,"创建时间",date(order.created_at));row(b,"付款时间",date(order.paid_at));row(b,"更新时间",date(order.updated_at));basic.append(b);$("detailContent").append(basic);
 const stat=section("订单状态","◷"),sb=el("div","detail-section-body");
 const status=String(delivery.status||order.status||"pending");
 const statusLabels={pending:"待付款",paid:"已付款",pending_delivery:"采购中",processing:"采购中",delivered:"已交付",delivery_failed:"已付款，交付待处理",failed:"支付失败",expired:"已过期",late_paid:"超时到账待处理",reserved:"已受理",refunded:"已退款"};
 const latePaid=order.error_code==="payment_received_after_expiry"||status==="late_paid";
 const statusLabel=statusLabels[status]||"状态同步中";
 row(sb,"支付状态",isPaymentOrder?(["paid","pending_delivery","processing","delivered","delivery_failed"].includes(status)?"已付款":status==="pending"?"待付款":statusLabel):(status==="refunded"?"已退款":"账户余额扣款"));
 row(sb,"发货状态",statusLabel);
 row(sb,"支付方式",isPaymentOrder?({ALIPAY:"支付宝扫码",ALIPAY_WAP:"支付宝手机支付",USDT_TRC20:"USDT（TRC20）"}[order.payment_method]||order.payment_method||"支付中心"):"账户余额");
 row(sb,"付款金额",money(order.amount_cny));
 if(order.payment_method==="USDT_TRC20"&&order.payment_amount_usdt)row(sb,"USDT实付要求",String(order.payment_amount_usdt)+" USDT（TRC20）");
 if(latePaid)row(sb,"到账提示","付款超过 120 秒有效期，订单已作废且未触发上游采购");
 if(order.trade_no)row(sb,"支付流水号",order.trade_no);
 stat.append(sb);$("detailContent").append(stat);
 const creds=section("交付内容","♙"),cb=el("div","detail-section-body");
 const content=String(delivery.content||"").trim();
 if(content){const wrap=el("div","credential-card");wrap.append(el("strong","credential-title","订单交付信息"),el("pre","credential-content",content),copyButton(content));cb.append(wrap);}
 else cb.append(el("p","detail-muted",latePaid?"付款在 120 秒有效期后到账，订单已作废且未发货。请联系客服处理退款，并提供订单号。":status==="delivery_failed"?"支付已确认，卡密正在核查，请联系客服并提供订单号。":status==="failed"||status==="expired"?"订单未支付成功，没有交付卡密。":status==="delivered"?"订单已完成交付，交付内容正在同步，请稍后刷新。":"订单正在处理中，卡密将在上游确认交付后显示。"));
 creds.append(cb);$("detailContent").append(creds);
 $("downloadOrder").onclick=()=>{const lines=["订单号："+orderId,"商品："+(order.product_name||"数字商品"),"金额："+money(order.amount_cny),"支付时间："+date(order.paid_at),"状态："+statusLabel];if(content)lines.push("\n交付内容\n"+content);const blob=new Blob([lines.join("\n")],{type:"text/plain;charset=utf-8"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="订单-"+orderId+".txt";a.click();URL.revokeObjectURL(a.href);};
}
async function loadPaymentOrder(){
 try{
  const data=await api("/api/user/product-payments/"+encodeURIComponent(paymentOrderId)),order=data.order;
  if(!order||String(order.order_id)!==paymentOrderId)throw Error("order_not_found");
  render(order,order,true);
  if(["creating","pending","paid","pending_delivery","processing"].includes(String(order.status)))setTimeout(loadPaymentOrder,5000);
 }catch(e){$("detailLoading").textContent=e.message==="unauthorized"?"登录已失效，请重新登录":e.message==="order_not_found"?"订单不存在或不属于当前账户":"订单详情读取失败，请刷新重试";}
}
(async()=>{
 if(!localStorage.getItem(TOKEN_KEY)){location.replace("./auth.html");return;}
 if(!orderId){$("detailLoading").textContent="缺少订单号";return;}
 if(paymentOrderId){await loadPaymentOrder();return;}
 try{
  const delivery=await api("/api/buy/"+encodeURIComponent(orderId));
  if(String(delivery.order_id||"")!==orderId)throw Error("order_not_found");
  render(delivery,delivery,false);
 }catch(e){$("detailLoading").textContent=e.message==="unauthorized"?"登录已失效，请重新登录":e.message==="order_not_found"?"订单不存在或不属于当前账户":"订单详情读取失败，请刷新重试";}
})();