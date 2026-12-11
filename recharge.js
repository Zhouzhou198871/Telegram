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
  let method = "ALIPAY";
  let activeOrderId = "";
  let loading = false;

  async function api(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: "Bearer " + token(),
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || ["auth_required", "invalid_token", "token_expired", "token_revoked"].includes(data.error)) {
      localStorage.removeItem("qingtian_shop_token");
      location.replace("./auth.html");
      throw Error("auth_required");
    }
    if (!response.ok || data.ok === false) throw Error(data.error || "request_failed");
    return data;
  }

  function msg(value, kind = "") {
    $("message").textContent = value;
    $("message").className = "message " + kind;
  }

  function updateBonusPreview() {
    const amount = Number($("amount").value || 0);
    const bonus = bonusFor(amount);
    const valid = Number.isFinite(amount) && amount >= 10;
    $("bonusPreview").textContent = valid
      ? "本次预计赠送 " + money(bonus) + "，预计到账 " + money(amount + bonus) + "（按充值金额的 5% 赠送）"
      : "最低充值 ¥10，按充值金额的 5% 赠送。例如充值 ¥10 赠 ¥0.50，充值 ¥100 赠 ¥5.00。";
  }

  async function load() {
    if (loading || document.visibilityState === "hidden") return;
    if (!token()) {
      location.replace("./auth.html");
      return;
    }
    loading = true;
    try {
      const account = await api("/api/user/info");
      $("balance").textContent = money(account.user?.balance_cny);
      const data = await api("/api/user/recharge-orders");
      const rows = data.orders || [];
      if (activeOrderId) {
        const active = rows.find(item => String(item.order_id) === activeOrderId);
        if (active && active.status === "paid") {
          $("resultTitle").textContent = "支付成功，充值已入账";
          $("resultText").textContent = "订单 " + activeOrderId + " 已确认付款，余额已自动更新。";
          $("paymentQr").hidden = true;
          $("checkoutLink").hidden = true;
          $("contact").hidden = true;
        } else if (active && ["failed", "expired", "cancelled"].includes(active.status)) {
          const statusText = { failed: "支付失败", expired: "已过期", cancelled: "已取消" }[active.status];
          $("resultTitle").textContent = statusText;
          $("resultText").textContent = "该订单当前状态为“" + statusText + "”。如需继续充值，请重新创建订单。";
          $("paymentQr").hidden = true;
          $("checkoutLink").hidden = true;
          $("contact").hidden = true;
        }
      }
      const body = $("history");
      body.replaceChildren();
      if (!rows.length) {
        body.innerHTML = '<tr><td colspan="7" class="empty">暂无充值订单</td></tr>';
        return;
      }
      const statuses = { paid: "已入账", cancelled: "已取消", expired: "已过期", failed: "支付失败" };
      rows.forEach(order => {
        const amount = Number(order.amount_cny || 0);
        const bonus = bonusFor(amount);
        const values = [
          date(order.created_at),
          order.order_id,
          money(amount),
          money(bonus),
          money(amount + bonus),
          order.payment_method === "USDT_TRC20" ? "USDT（TRC20）" : "支付宝",
          order.status === "pending"
            ? (order.payment_method === "ALIPAY" ? "待付款" : "待付款 / 待核验")
            : (statuses[order.status] || order.status)
        ];
        const tr = document.createElement("tr");
        values.forEach(value => {
          const td = document.createElement("td");
          td.textContent = value;
          tr.append(td);
        });
        body.append(tr);
      });
    } catch (error) {
      if (["auth_required", "invalid_token", "token_expired", "token_revoked"].includes(error.message)) {
        localStorage.removeItem("qingtian_shop_token");
        location.replace("./auth.html");
        return;
      }
      msg("账户信息或充值记录暂时无法读取，请稍后重试。", "error");
    } finally {
      loading = false;
    }
  }

  document.querySelectorAll("[data-method]").forEach(button => {
    button.addEventListener("click", () => {
      method = button.dataset.method;
      document.querySelectorAll("[data-method]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    });
  });

  $("amount").addEventListener("input", updateBonusPreview);

  $("create").addEventListener("click", async () => {
    const amount = String($("amount").value || "").trim();
    if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(amount) || !Number.isFinite(Number(amount)) || Number(amount) < 10 || !Number.isSafeInteger(Math.round(Number(amount) * 100))) {
      msg("最低充值金额为 ¥10.00，请输入有效金额，最多保留两位小数。", "error");
      return;
    }
    const button = $("create");
    button.disabled = true;
    button.textContent = "正在创建订单…";
    try {
      const data = await api("/api/user/recharge-orders", {
        method: "POST",
        body: JSON.stringify({ amount_cny: amount, payment_method: method })
      });
      const order = data.order;
      if (method === "ALIPAY") {
        if (!order?.checkout_url) throw Error("alipay_checkout_missing");
        activeOrderId = String(order.order_id || "");
        $("resultTitle").textContent = "支付宝扫码付款";
        $("resultText").textContent = "订单号：" + activeOrderId + "；付款金额：" + money(order.amount_cny) + "。请使用支付宝扫描下方二维码，在支付宝页面确认付款。付款后本页会自动核对并更新余额。";
        const qr = $("paymentQr");
        const qrUrl = String(order.qr_image_url || "").trim();
        const safeQr = qrUrl.startsWith("https://") || qrUrl.startsWith("data:image/png;base64,") || qrUrl.startsWith("data:image/jpeg;base64,") || qrUrl.startsWith("data:image/webp;base64,");
        if (safeQr) {
          qr.src = qrUrl;
          qr.hidden = false;
        } else {
          qr.removeAttribute("src");
          qr.hidden = true;
        }
        $("checkoutLink").href = order.checkout_url;
        $("checkoutLink").hidden = false;
        $("contact").hidden = true;
        $("result").hidden = false;
        msg("支付宝订单已创建，二维码已显示在本页。", "success");
        await load();
        return;
      }
      const bonus = bonusFor(order.amount_cny);
      activeOrderId = "";
      $("paymentQr").hidden = true;
      $("checkoutLink").hidden = true;
      $("contact").hidden = false;
      $("resultTitle").textContent = "充值订单已创建 · 待付款";
      $("resultText").textContent = "订单号：" + order.order_id + "；充值金额：" + money(order.amount_cny) + "；赠送：" + money(bonus) + "；预计到账：" + money(Number(order.amount_cny) + bonus) + "；方式：USDT（TRC20）。请联系官方客服获取当前收款信息，付款后提交订单号与凭证，核验通过后余额入账。";
      $("contact").href = "https://t.me/qingtian_Boss?text=" + encodeURIComponent("你好，我已创建充值订单：" + order.order_id + "，金额：" + money(order.amount_cny) + "，预计赠送：" + money(bonus) + "，付款方式：USDT（TRC20），请提供当前收款指引。");
      $("result").hidden = false;
      msg("充值订单已创建并写入账户记录。", "success");
      await load();
    } catch (error) {
      const messages = {
        invalid_amount: "充值金额无效，请检查金额。",\n        amount_below_minimum: "最低充值金额为 ¥10.00。",
        alipay_not_configured: "支付宝接口密钥未加载，请检查生产环境配置。",
        qingtianpay_api_key_rejected: "支付中心拒绝了商城 API Key，当前密钥未通过鉴权。",
        qingtianpay_request_invalid: "支付中心拒绝了订单参数，请检查接口字段。",
        qingtianpay_unavailable: "支付中心暂时不可用（上游 HTTP " + (error.upstream_status || "未知") + "）。",
        qingtianpay_timeout: "连接支付中心超时，请稍后重试。",
        qingtianpay_network_error: "连接支付中心失败，请检查支付中心网络。",
        alipay_order_response_invalid: "支付中心已响应，但返回的订单号或支付链接格式不正确。",
        alipay_checkout_missing: "订单返回成功，但缺少支付宝收银台链接。"
      };
      msg(messages[error.message] || ("创建失败：" + String(error.message || "unknown_error")), "error");
    } finally {
      button.disabled = false;
      button.textContent = "创建充值订单";
    }
  });

  updateBonusPreview();
  load();
  setInterval(load, 12000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") load(); });
})();