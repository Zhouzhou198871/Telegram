"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const token = () => localStorage.getItem("qingtian_shop_token") || "";
  const money = value => "¥" + Number(value || 0).toFixed(2);
  const date = value => new Date(Number(value) * 1000).toLocaleString("zh-CN", { hour12: false });
  const bonusFor = value => {
    const cents = Math.round(Number(value) * 100);
    return Number.isSafeInteger(cents) && cents > 0 ? Math.round(cents * 0.05) / 100 : 0;
  };
  const methodNames = { ALIPAY:"支付宝扫码", ALIPAY_WAP:"支付宝手机支付", USDT_TRC20:"USDT（TRC20）" };
  let method = "ALIPAY";
  let activeOrderId = "";
  let loading = false;
  let expiryTimer = null;

  async function api(path, options = {}) {
    const response = await fetch(path, {
      ...options, cache: "no-store",
      headers: { Accept:"application/json", "Content-Type":"application/json", Authorization:"Bearer "+token(), ...(options.headers||{}) }
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || ["auth_required","invalid_token","token_expired","token_revoked"].includes(data.error)) {
      localStorage.removeItem("qingtian_shop_token"); location.replace("./auth.html"); throw Error("auth_required");
    }
    if (!response.ok || data.ok === false) {
      const error=new Error(data.error||"request_failed");error.status=response.status;throw error;
    }
    return data;
  }

  function msg(value,kind="") { $("message").textContent=value;$("message").className="message "+kind; }
  function updateBonusPreview() {
    const amount=Number($("amount").value||0),bonus=bonusFor(amount),valid=Number.isFinite(amount)&&amount>=10;
    $("bonusPreview").textContent=valid
      ?"本次预计赠送 "+money(bonus)+"，预计到账 "+money(amount+bonus)+"（按充值金额的 5% 赠送）"
      :"最低充值 ¥10，按充值金额的 5% 赠送。例如充值 ¥10 赠 ¥0.50，充值 ¥100 赠 ¥5.00。";
  }
  function safePaymentUrl(value) {
    try { const u=new URL(String(value||""));return u.protocol==="https:"?u.href:""; } catch { return ""; }
  }
  function safeCheckoutUrl(value) {
    try {
      const u=new URL(String(value||"")),host=u.hostname;
      return u.protocol==="https:"&&(host==="pay-api.lynli.me"||host==="alipay.com"||host.endsWith(".alipay.com")||host.endsWith(".alipay.cn"))?u.href:"";
    } catch { return ""; }
  }
  function renderPendingOrder(order) {
    activeOrderId=String(order.order_id||"");
    const amount=Number(order.amount_cny||0),bonus=bonusFor(amount),isUsdt=order.payment_method==="USDT_TRC20";
    $("resultTitle").textContent=isUsdt?"USDT（TRC20）转账付款":order.payment_method==="ALIPAY_WAP"?"支付宝手机收银台":"支付宝扫码付款";
    let detail="订单号："+activeOrderId+"；充值金额："+money(amount)+"；赠送："+money(bonus)+"；预计到账："+money(amount+bonus)+"。";
    if(isUsdt) {
      if(!order.payment_amount_usdt) throw Error("qingtianpay_usdt_amount_missing");
      detail+="请通过 TRC20 网络准确转账 "+order.payment_amount_usdt+" USDT。";
    } else {
      detail+="请按下方二维码或支付宝收银台完成付款。";
    }
    if(expiryTimer)clearInterval(expiryTimer);
    const expiresAt=Number(order.payment_expires_at||0);
    const updateExpiry=()=>{
      if(!expiresAt)return;
      const remain=Math.max(0,expiresAt-Math.floor(Date.now()/1000));
      const mm=String(Math.floor(remain/60)).padStart(2,"0"),ss=String(remain%60).padStart(2,"0");
      if(remain>0) $("resultText").textContent=detail+" 支付剩余时间："+mm+":"+ss;
      else {
        $("resultText").textContent="安全提示：本充值订单已超过 120 秒有效期并作废，收款码和收银台入口已关闭。请勿继续转账；如已转账，请联系客服并提供订单号："+activeOrderId+"。";
        $("paymentQr").hidden=true;$("checkoutLink").hidden=true;
      }
    };
    updateExpiry();
    if(expiresAt>Math.floor(Date.now()/1000))expiryTimer=setInterval(updateExpiry,1000);
    const qr=$("paymentQr"),qrUrl=safePaymentUrl(order.qr_image_url);
    if(qrUrl&&new URL(qrUrl).hostname==="pay-api.lynli.me") { qr.src=qrUrl;qr.hidden=false; }
    else { qr.removeAttribute("src");qr.hidden=true; }
    const checkout=safeCheckoutUrl(order.checkout_url);
    if(checkout) { $("checkoutLink").href=checkout;$("checkoutLink").hidden=false;$("checkoutLink").textContent=isUsdt?"打开收款信息":"打开支付宝手机收银台"; }
    else $("checkoutLink").hidden=true;
    $("contact").hidden=true;
    $("result").hidden=false;
  }
  function renderFinalOrder(order) {
    if(expiryTimer){clearInterval(expiryTimer);expiryTimer=null;}
    $("resultTitle").textContent=order.status==="paid"?"支付成功，充值已入账":order.error_code==="payment_received_after_expiry"?"付款超时到账，充值未入账":order.status==="expired"?"充值订单已过期":"充值订单支付失败";
    $("resultText").textContent=order.status==="paid"
      ?"订单 "+order.order_id+" 已由晴天支付中心确认到账，本金与 5% 赠送已自动入账。"
      :order.error_code==="payment_received_after_expiry"?"订单 "+order.order_id+" 的付款到账时间超过 120 秒有效期，充值未入账。请联系客服处理退款。"
      :"订单 "+order.order_id+" 当前状态："+(order.status==="expired"?"已过期":"支付失败")+"。如需继续充值，请重新创建订单。";
    $("paymentQr").hidden=true;$("checkoutLink").hidden=true;$("contact").hidden=true;$("result").hidden=false;
  }
  async function load() {
    if(loading||document.visibilityState==="hidden") return;
    if(!token()) { location.replace("./auth.html");return; }
    loading=true;
    try {
      const account=await api("/api/user/info");
      $("balance").textContent=money(account.user?.balance_cny);
      const data=await api("/api/user/recharge-orders"),rows=data.orders||[];
      let active=activeOrderId?rows.find(item=>String(item.order_id)===activeOrderId):null;
      if(!active) active=rows.find(item=>item.status==="pending"&&item.qr_image_url||item.status==="pending"&&item.checkout_url||item.status==="pending"&&item.payment_amount_usdt);
      if(active) {
        activeOrderId=String(active.order_id);
        if(active.status==="paid"||["failed","expired","cancelled"].includes(active.status)) renderFinalOrder(active);
        else renderPendingOrder(active);
      }
      const body=$("history");body.replaceChildren();
      if(!rows.length) { body.innerHTML='<tr><td colspan="7" class="empty">暂无充值订单</td></tr>';return; }
      const statuses={paid:"已入账",cancelled:"已取消",expired:"已过期",failed:"支付失败"};
      rows.forEach(order=>{
        const amount=Number(order.amount_cny||0),bonus=bonusFor(amount);
        const values=[date(order.created_at),order.order_id,money(amount),money(bonus),money(amount+bonus),methodNames[order.payment_method]||"支付中心",order.status==="pending"?"待付款":(statuses[order.status]||order.status)];
        const tr=document.createElement("tr");
        values.forEach(value=>{const td=document.createElement("td");td.textContent=value;tr.append(td);});
        body.append(tr);
      });
    } catch(error) {
      if(["auth_required","invalid_token","token_expired","token_revoked"].includes(error.message)) { localStorage.removeItem("qingtian_shop_token");location.replace("./auth.html");return; }
      msg("账户信息或充值记录暂时无法读取，请稍后重试。","error");
    } finally { loading=false; }
  }

  document.querySelectorAll("[data-method]").forEach(button=>{
    button.addEventListener("click",()=>{
      method=button.dataset.method;
      document.querySelectorAll("[data-method]").forEach(item=>item.setAttribute("aria-pressed",String(item===button)));
    });
  });
  $("amount").addEventListener("input",updateBonusPreview);
  $("create").addEventListener("click",async()=>{
    const amount=String($("amount").value||"").trim();
    if(!/^\d{1,12}(?:\.\d{1,2})?$/.test(amount)||!Number.isFinite(Number(amount))||Number(amount)<10||!Number.isSafeInteger(Math.round(Number(amount)*100))) {
      msg("最低充值金额为 ¥10.00，请输入有效金额，最多保留两位小数。","error");return;
    }
    const button=$("create");button.disabled=true;button.textContent="正在创建订单…";
    try {
      const data=await api("/api/user/recharge-orders",{method:"POST",body:JSON.stringify({amount_cny:amount,payment_method:method})});
      if(!data.order) throw Error("payment_order_response_invalid");
      renderPendingOrder(data.order);
      msg("晴天支付中心订单已创建，请按页面信息完成付款。","success");
      await load();
    } catch(error) {
      const messages={
        invalid_amount:"充值金额无效，请检查金额。",
        amount_below_minimum:"最低充值金额为 ¥10.00。",
        payment_service_not_configured:"商城独立支付密钥尚未配置。",
        qingtianpay_payment_create_failed:"支付中心创建订单失败，请稍后重试。",
        qingtianpay_rate_unavailable:"暂时无法获取 USDT/CNY 汇率，请稍后重试。",
        qingtianpay_usdt_amount_missing:"支付中心未返回本单 USDT 精确金额，为避免转错金额，暂不显示付款指引。",
        qingtianpay_amount_out_of_range:"支付中心单笔金额范围为 ¥1–¥1000，请联系客服处理大额充值。"
      };
      msg(messages[error.message]||("创建失败："+String(error.message||"unknown_error")),"error");
    } finally { button.disabled=false;button.textContent="创建充值订单"; }
  });
  updateBonusPreview();load();setInterval(load,12000);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")load();});
})();