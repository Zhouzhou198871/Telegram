"use strict";
(() => {
  const TOKEN_KEY = "qingtian_shop_token";
  const $ = id => document.getElementById(id);
  const money = value => "¥" + Number(value || 0).toFixed(2);
  const date = value => value ? new Date(Number(value) * 1000).toLocaleString("zh-CN", {hour12:false}) : "—";
  const state = {page:1,totalPages:1,loading:false};
  async function api(path) {
    const response = await fetch(path, {cache:"no-store",headers:{Accept:"application/json",Authorization:"Bearer "+(localStorage.getItem(TOKEN_KEY)||"")}});
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || ["auth_required","invalid_token","token_expired","token_revoked"].includes(data.error)) {
      localStorage.removeItem(TOKEN_KEY); location.replace("./auth.html"); throw new Error("unauthorized");
    }
    if (!response.ok || data.ok === false) throw new Error(data.error || "request_failed");
    return data;
  }
  function cell(row,value) { const td=document.createElement("td"); td.textContent=String(value ?? "—"); row.append(td); return td; }
  function renderPagination() {
    const root=$("invitePagination"); root.replaceChildren();
    if (state.totalPages<=1) return;
    const add=(label,page,disabled=false,active=false)=>{
      const button=document.createElement("button"); button.type="button"; button.textContent=label;
      button.disabled=disabled; if(active)button.setAttribute("aria-current","page");
      button.addEventListener("click",()=>{if(!state.loading&&page!==state.page){state.page=page;loadRewards();}});
      root.append(button);
    };
    add("上一页",Math.max(1,state.page-1),state.page===1);
    let pages=[];
    if(state.totalPages<=7){for(let i=1;i<=state.totalPages;i++)pages.push(i);}
    else if(state.page<=4)pages=[1,2,3,4,5,"…",state.totalPages];
    else if(state.page>=state.totalPages-3)pages=[1,"…",state.totalPages-4,state.totalPages-3,state.totalPages-2,state.totalPages-1,state.totalPages];
    else pages=[1,"…",state.page-1,state.page,state.page+1,"…",state.totalPages];
    for(const page of pages){if(page==="…"){const span=document.createElement("span");span.textContent="…";root.append(span);}else add(String(page),page,false,page===state.page);}
    add("下一页",Math.min(state.totalPages,state.page+1),state.page===state.totalPages);
  }
  function renderRows(rows) {
    const body=$("rewardList"); body.replaceChildren();
    if(!rows.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=8;td.className="invite-empty";td.textContent=state.page===1?"好友完成订单交付后，奖励明细会显示在这里。":"当前页暂无记录。";tr.append(td);body.append(tr);return;}
    rows.forEach(item=>{
      const tr=document.createElement("tr");
      cell(tr,date(item.created_at));
      cell(tr,item.friend_name||"好友");
      cell(tr,item.friend_id||"—");
      cell(tr,item.product_name||"商品订单");
      cell(tr,item.order_id||"—");
      cell(tr,item.order_amount_cny?money(item.order_amount_cny):"—");
      cell(tr,item.commission_rate||"5%");
      const reward=cell(tr,"+"+money(item.amount_cny)); reward.title="已结算邀请奖励";
      body.append(tr);
    });
  }
  async function loadRewards() {
    if(state.loading)return; state.loading=true;
    const body=$("rewardList"); body.replaceChildren();
    const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=8;td.className="invite-empty";td.textContent="正在读取奖励明细…";tr.append(td);body.append(tr);
    $("refreshInvite").disabled=true;
    try{
      const data=await api("/api/user/referrals?page="+state.page);
      $("inviteLink").value=data.referral_url||"";
      $("invitedCount").textContent=String(data.invited_count||0);
      $("totalReward").textContent=money(data.reward_cny);
      state.totalPages=Math.max(1,Number(data.total_pages||1));
      if(state.page>state.totalPages){state.page=state.totalPages;state.loading=false;return loadRewards();}
      renderRows(Array.isArray(data.rewards)?data.rewards:[]);
      renderPagination();
      $("inviteMessage").textContent="";
    }catch(error){
      if(error.message==="unauthorized")return;
      body.replaceChildren();const row=document.createElement("tr"),empty=document.createElement("td");empty.colSpan=8;empty.className="invite-empty";empty.textContent="奖励记录暂时无法读取，请点击“刷新记录”重试。";row.append(empty);body.append(row);
      $("inviteMessage").textContent="数据读取失败，请稍后重试。";
    }finally{state.loading=false;$("refreshInvite").disabled=false;}
  }
  async function copyInvite(){
    const value=$("inviteLink").value;
    if(!value){$("inviteMessage").textContent="邀请链接尚未加载，请稍后重试。";return;}
    try{await navigator.clipboard.writeText(value);$("inviteMessage").textContent="邀请链接已复制，可以分享给好友。";}
    catch{const input=$("inviteLink");input.focus();input.select();const copied=document.execCommand("copy");$("inviteMessage").textContent=copied?"邀请链接已复制，可以分享给好友。":"复制失败，请长按链接手动复制。";}
  }
  async function init(){
    if(!localStorage.getItem(TOKEN_KEY)){location.replace("./auth.html");return;}
    $("copyInvite").addEventListener("click",copyInvite);
    $("refreshInvite").addEventListener("click",()=>loadRewards());
    await loadRewards();
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
