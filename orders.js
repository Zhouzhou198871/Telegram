"use strict";
(() => {
  const TOKEN_KEY="qingtian_shop_token", $=id=>document.getElementById(id);
  const state={rows:[],page:1,pageSize:20,total:0,loading:false};
  const labels={creating:"创建中",pending:"待付款",paid:"已付款",pending_delivery:"采购中",processing:"采购中",reserved:"已受理",delivered:"已交付",refunded:"已退款",failed:"处理失败",expired:"已过期",delivery_failed:"交付待处理"};
  const money=v=>"¥"+Number(v||0).toFixed(2);
  const date=v=>v?new Date(Number(v)*1000).toLocaleString("zh-CN",{hour12:false}):"—";
  function node(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text);return el;}
  async function api(path){
    const r=await fetch(path,{cache:"no-store",headers:{Accept:"application/json",Authorization:"Bearer "+(localStorage.getItem(TOKEN_KEY)||"")}});
    const d=await r.json().catch(()=>({}));
    if(r.status===401||["auth_required","invalid_token","token_expired","token_revoked"].includes(d.error)){localStorage.removeItem(TOKEN_KEY);location.replace("./auth.html");throw Error("unauthorized");}
    if(!r.ok||d.ok===false)throw Error(d.error||"request_failed");return d;
  }
  const status=(v,method)=>String(v||"").toLowerCase()==="pending"&&method==="账户余额"?"处理中":(labels[String(v||"").toLowerCase()]||"状态更新中");
  const statusClass=v=>({delivered:"status-completed",refunded:"status-refunded",failed:"status-failed",expired:"status-failed",delivery_failed:"status-failed"})[String(v||"").toLowerCase()]||"status-pending";
  function render(){
    const root=$("ordersList");root.replaceChildren();$("ordersCount").textContent=String(state.total);
    if(!state.rows.length){root.append(node("div","orders-state","目前还没有订单。选购商品并成功提交后，订单记录会显示在这里。"));$("ordersPagination").replaceChildren();return;}
    state.rows.forEach(o=>{
      const href=o.payment_method==="账户余额"?"./order-detail.html?trade_no="+encodeURIComponent(o.order_id||""):"./order-detail.html?payment_order="+encodeURIComponent(o.order_id||"");
      const card=node("article","order-card"),head=node("div","order-card-head"),title=node("a","order-product-title",o.product_name||"数字商品");
      title.href=href;head.append(title,node("span","order-status "+statusClass(o.status),status(o.status,o.payment_method)));
      const created=node("div","order-created","下单时间："+date(o.created_at)),body=node("div","order-card-body"),fields=node("div","order-fields");
      [["订单编号",o.order_id||"—"],["订单状态",status(o.status,o.payment_method)],["支付方式",o.payment_method||"账户余额"],["更新时间",date(o.updated_at)]].forEach(([k,v])=>{const row=node("div","order-field");row.append(node("span","order-field-label",k+"："),node("strong","order-field-value",v));fields.append(row);});
      const right=node("div","order-card-right");right.append(node("span","order-amount-label","实付金额"),node("strong","order-amount",money(o.amount_cny)));
      const btn=node("a","order-view-button","查看订单详情");btn.href=href;right.append(btn);body.append(fields,right);card.append(head,created,body);root.append(card);
    });
    renderPagination();
  }
  function renderPagination(){
    const root=$("ordersPagination");root.replaceChildren();const pages=Math.max(1,Math.ceil(state.total/state.pageSize));if(pages<=1)return;
    const add=(label,page,disabled=false,active=false)=>{const b=node("button","page-button"+(active?" active":""),label);b.type="button";b.disabled=disabled;if(active)b.setAttribute("aria-current","page");b.addEventListener("click",()=>{if(!state.loading&&page!==state.page){state.page=page;load();}});root.append(b);};
    root.append(node("span","page-total","共 "+state.total+" 笔"));add("上一页",Math.max(1,state.page-1),state.page===1);
    let nums=[];if(pages<=7){for(let i=1;i<=pages;i++)nums.push(i);}else if(state.page<=4)nums=[1,2,3,4,5,"…",pages];else if(state.page>=pages-3)nums=[1,"…",pages-4,pages-3,pages-2,pages-1,pages];else nums=[1,"…",state.page-1,state.page,state.page+1,"…",pages];
    nums.forEach(n=>{if(n==="…")root.append(node("span","page-ellipsis","…"));else add(String(n),n,false,n===state.page);});add("下一页",Math.min(pages,state.page+1),state.page===pages);
  }
  async function load(){
    if(state.loading)return;state.loading=true;$("refreshOrders").disabled=true;$("ordersList").replaceChildren(node("div","orders-state","正在加载订单记录…"));
    try{const d=await api("/api/user/orders?page="+state.page+"&limit="+state.pageSize);state.rows=Array.isArray(d.orders)?d.orders:[];state.total=Number(d.total??d.count??state.rows.length);render();}
    catch(e){if(e.message==="unauthorized")return;const panel=node("div","orders-state","订单记录暂时无法读取，请检查网络后重试。");const retry=node("button","orders-refresh-button","重新加载");retry.type="button";retry.addEventListener("click",load);panel.append(retry);$("ordersList").replaceChildren(panel);$("ordersPagination").replaceChildren();}
    finally{state.loading=false;$("refreshOrders").disabled=false;}
  }
  $("refreshOrders").addEventListener("click",load);
  if(!localStorage.getItem(TOKEN_KEY)){location.replace("./auth.html");return;}load();
})();
