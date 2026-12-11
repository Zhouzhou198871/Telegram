"use strict";
(() => {
  const TOKEN_KEY="qingtian_shop_token", $=id=>document.getElementById(id);
  const money=v=>"¥"+Number(v||0).toFixed(2);
  const date=v=>v?new Date(Number(v)*1000).toLocaleString("zh-CN",{hour12:false}):"—";
  const MINIMUM=100;
  let method="ALIPAY",balance=0,loading=false,submitting=false;
  async function api(path,options={}){
    const response=await fetch(path,{...options,cache:"no-store",headers:{Accept:"application/json","Content-Type":"application/json",Authorization:"Bearer "+(localStorage.getItem(TOKEN_KEY)||""),...(options.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(response.status===401||["auth_required","invalid_token","token_expired","token_revoked"].includes(data.error)){
      localStorage.removeItem(TOKEN_KEY);location.replace("./auth.html");throw Error("unauthorized");
    }
    if(!response.ok||data.ok===false)throw Error(data.error||"request_failed");return data;
  }
  function msg(text,kind=""){$("message").textContent=text;$("message").className="message "+kind;}
  function updateSubmitState(){
    $("submit").disabled=loading||submitting||balance<MINIMUM;
    if(balance<MINIMUM)$("submit").title="账户余额达到 ¥100 后可申请提现";
    else $("submit").removeAttribute("title");
  }
  function methodUI(){
    const usdt=method==="USDT_TRC20";
    $("accountLabel").textContent=usdt?"USDT（TRC20）收款地址":"支付宝账号";
    $("account").placeholder=usdt?"填写以 T 开头的 TRC20 地址":"填写支付宝账号（手机号或邮箱）";
    $("nameLabel").textContent=usdt?"收款人备注（选填）":"收款人姓名";
    $("holder").placeholder=usdt?"可填写收款备注（选填）":"填写支付宝收款人姓名";
    $("holder").required=!usdt;
    $("methodHint").textContent=usdt
      ?"请确认使用 TRON（TRC20）网络，并逐位核对收款地址；网络或地址填写错误可能造成资产损失。"
      :"请确认支付宝账号与收款人姓名一致，避免转账失败。";
  }
  function renderHistory(rows){
    const body=$("history");body.replaceChildren();
    if(!rows.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=5;td.className="empty";td.textContent="暂无提现申请记录。提交申请后，可在这里查看审核进度。";tr.append(td);body.append(tr);return;}
    const labels={pending:"审核中",approved:"审核通过，待转账",rejected:"已退回，余额已返还"};
    rows.forEach(item=>{
      const tr=document.createElement("tr");
      [date(item.created_at),money(item.amount_cny),item.payment_method==="USDT_TRC20"?"USDT（TRC20）":"支付宝",labels[item.status]||"状态更新中",date(item.updated_at)].forEach(value=>{const td=document.createElement("td");td.textContent=value;tr.append(td);});
      body.append(tr);
    });
  }
  async function load(){
    if(loading)return;loading=true;updateSubmitState();
    try{
      const data=await api("/api/user/withdrawals");
      balance=Number(data.balance_cny||0);
      $("balance").textContent=money(balance);
      $("amount").value=money(balance);
      renderHistory(Array.isArray(data.withdrawals)?data.withdrawals:[]);
      if(balance<MINIMUM)msg("当前余额不足最低提现金额 ¥100，达到门槛后即可提交申请。","error");
      else if(!$("message").textContent||$("message").classList.contains("error"))msg("可申请提现金额为当前全部可用余额。");
    }catch(error){
      if(error.message==="unauthorized")return;
      $("history").replaceChildren();const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=5;td.className="empty";td.textContent="提现记录暂时无法读取，请刷新页面重试。";tr.append(td);$("history").append(tr);
      msg("账户余额或提现记录读取失败，请稍后重试。","error");
    }finally{loading=false;updateSubmitState();}
  }
  document.querySelectorAll("[data-method]").forEach(button=>button.addEventListener("click",()=>{
    const nextMethod=button.dataset.method;
    if(nextMethod!==method){$("account").value="";$("holder").value="";msg("已切换收款方式，请重新填写对应的收款信息。");}
    method=nextMethod;
    document.querySelectorAll("[data-method]").forEach(item=>item.setAttribute("aria-pressed",String(item===button)));
    methodUI();
  }));
  $("submit").addEventListener("click",async()=>{
    if(submitting||loading)return;
    if(balance<MINIMUM){msg("最低提现金额为 ¥100，账户余额达到门槛后才可以申请。","error");updateSubmitState();return;}
    const account=$("account").value.trim(),holder=$("holder").value.trim();
    if(!account){msg("请填写收款账号或地址。","error");$("account").focus();return;}
    if(method==="ALIPAY"&&!holder){msg("请填写支付宝收款人姓名。","error");$("holder").focus();return;}
    if(method==="USDT_TRC20"&&!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(account)){msg("TRC20 地址格式不正确，请核对后重新填写。","error");$("account").focus();return;}
    if(!window.confirm("确认申请提取全部可用余额 "+money(balance)+"？提交后该金额将暂时冻结，审核结果可在下方记录中查看。"))return;
    submitting=true;$("submit").textContent="正在提交申请…";updateSubmitState();
    try{
      const data=await api("/api/user/withdrawals",{method:"POST",body:JSON.stringify({payment_method:method,account,holder_name:holder})});
      const successText="提现申请已提交，申请金额："+money(data.withdrawal?.amount_cny||balance)+"。审核完成前该金额暂不可使用。";
      $("account").value="";$("holder").value="";
      await load();
      msg(successText,"success");
    }catch(error){
      const messages={
        withdrawal_pending:"已有提现申请正在审核，请勿重复提交。",
        withdrawal_minimum_not_met:"最低提现金额为 ¥100，账户余额达到门槛后才可以申请。",
        insufficient_balance:"当前可用余额已变化，请刷新后重新确认。",
        invalid_withdrawal_details:"收款信息不完整或格式不正确，请检查后重试。"
      };
      await load();
      if(error.message!=="unauthorized")msg(messages[error.message]||"提现申请提交失败，请稍后重试。","error");
    }finally{submitting=false;$("submit").textContent="提交提现申请";updateSubmitState();}
  });
  methodUI();
  if(!localStorage.getItem(TOKEN_KEY)){location.replace("./auth.html");return;}
  load();
})();
