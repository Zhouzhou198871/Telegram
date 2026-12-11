import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const script = read("script.js");
const worker = read("worker.js");
const shopHtml = read("shop.html");
const shopCss = read("shop.css");
const apiIndex = read("api/index.js");

test("all product cards open the same independent detail subpage", () => {
  assert.match(script, /function openProductSubpage\(productId, view = "product"\)/);
  assert.match(script, /openProductSubpage\(item\.product_id\)/);
  assert.match(script, /const item = allProducts\.find\(product => String\(product\.product_id\) === productId\)/);
  assert.match(shopHtml, /id="productSubpage"/);
  assert.match(shopCss, /\.product-detail-panel\s*\{/);
  assert.match(shopCss, /\.product-detail-info\s*\{/);
});

test("legacy product popup code must not return", () => {
  assert.doesNotMatch(script, /productDetailModal/);
  assert.doesNotMatch(script, /function openProductSubpage\(item\.product_id\)/);
});

test("detail page hydrates only from the requested supplier SKU", () => {
  assert.match(script, /\/api\/product-detail\?id=/);
  assert.match(script, /String\(result\.item\.product_id \|\| ""\) !== requestedProductId/);
  assert.match(script, /const detailDescription = detail\.description_html \|\| detail\.description \|\| detail\.description_zh \|\| detail\.summary \|\| item\.description \|\| item\.description_zh \|\| item\.summary \|\| ""/);
  assert.match(script, /renderSupplierDescription\(description, detailDescription\)/);
  assert.match(script, /商品详细说明暂未提供/);
  assert.match(script, /setInfo\("商品状态"/);
  assert.doesNotMatch(script, /库存数量|setInfo\("库存数量"|product-detail-sku|商品编号/);
  assert.match(script, /setInfo\("单次购买限制"/);
});

test("supplier HTML remains sanitized before it is inserted", () => {
  assert.match(script, /const allowed = new Set\(\["H2","H3","H4","P","UL","OL","LI","STRONG","B","EM","I","BR","A","BLOCKQUOTE","CODE","PRE"\]\)/);
  assert.match(script, /href\.startsWith\("https:\/\/"\)/);
  assert.match(script, /container\.replaceChildren\(\)/);
});

test("USDT and Alipay subpages keep their own payment amount node", () => {
  assert.match(script, /let paymentAmountNode = null/);
  assert.match(script, /card\.append\(methodTitle,paymentAmountNode,note,createButton,qrPanel,status,backToDetail\)/);
  assert.doesNotMatch(script, /card\.append\(methodTitle,amount,note,backToDetail\)/);
  assert.match(script, /view\s*===\s*"alipay_wap"/);
});

test("supplier detail API uses the real upstream SKU endpoint and cache", () => {
  assert.match(worker, /https:\/\/dahaoshang\.com\/api\/sysproduct\/getproduct\?productId=/);
  assert.match(worker, /Number\(payload\?\.Code\) !== 200/);
  assert.match(worker, /payload\?\.Data/);
  assert.match(worker, /Description: String\(source\.Description \|\| ""\)/);
  assert.match(worker, /now - Number\(cachedDetail\.cached_at\) < 1800/);
  assert.match(worker, /price_cny: \(Number\(row\.price_usdt\) > 0 \? Number\(row\.price_usdt\) \* INTERNAL_CNY_PER_USDT \* RETAIL_PRICE_MULTIPLIER : Number\(row\.price_cny \|\| 0\) \* RETAIL_PRICE_MULTIPLIER\)\.toFixed\(2\)/);
});

test("SSR cache key and static shop assets stay in sync", () => {
  const version = apiIndex.match(/script\.js\?v=([^"'\s]+)/)?.[1];
  const staticVersion = shopHtml.match(/script\.js\?v=([^"'\s]+)/)?.[1];
  assert.ok(version, "SSR must inject a versioned storefront script");
  assert.match(version, /^supplier-detail-/);
  assert.equal(staticVersion, version, "SSR and static storefront must load the same script version");
  assert.ok(existsSync(new URL("../shop.html", import.meta.url)));
  assert.ok(existsSync(new URL("../shop.css", import.meta.url)));
});

test("catalog filters and pagination render in real batches and the hidden load-more button stays hidden", () => {
  assert.match(script, /const PRODUCTS_PER_BATCH = 48/);
  assert.match(script, /let visibleProductLimit = PRODUCTS_PER_BATCH/);
  assert.match(script, /visibleProductLimit=PRODUCTS_PER_BATCH;drawFilteredProducts\(\)/);
  assert.match(script, /visibleProductLimit\+=48;drawFilteredProducts\(\)/);
  assert.match(script, /renderProducts\(initialCatalog, \{ verified: true \}\)/);
  assert.match(shopHtml, /\.catalog-more-button\[hidden\]\{display:none!important\}/);
  assert.match(script, /\$\("productSearch"\)\.addEventListener\("input"/);
  assert.match(script, /\$\("categoryFilter"\)\.addEventListener\("change"/);
  assert.match(script, /\$\("sortProducts"\)\.addEventListener\("change"/);
});

test("product detail keeps the same catalog title and category as its selected card", () => {
  const start = worker.indexOf("async function productDetail(");
  const end = worker.indexOf("\nasync function ", start + 1);
  const source = worker.slice(start, end);
  assert.match(source, /name: String\(row\.name \|\| detail\?\.Name/);
  assert.match(source, /category: String\(row\.category_name \|\| detail\?\.CateName/);
});

test("authenticated password changes require a short-lived email code and revoke old sessions", () => {
  assert.match(worker, /async function sendPasswordChangeCode/);
  assert.match(worker, /password_change_codes/);
  assert.match(worker, /now\+300/);
  assert.match(worker, /attempts<=5 RETURNING user_id/);
  assert.match(worker, /token_version=COALESCE\(token_version,0\)\+1/);
  assert.match(worker, /\/api\/user\/change-password\/send-code/);
  assert.match(apiIndex, /purpose === "password_change"/);
  assert.match(read("profile.html"), /id="passwordCode"/);
  assert.match(read("profile.js"), /\/api\/user\/change-password\/send-code/);
  assert.match(read("schema.sql"), /CREATE TABLE IF NOT EXISTS password_change_limits/);
});
test("login page includes a working return-to-storefront-home link", () => {
  const auth = read("auth.html");
  assert.match(auth, /class="go-home" href="\/" aria-label="返回晴天商城首页"/);
  assert.match(auth, /\.go-home\{display:block/);
});

test("core account and order pages remain present", () => {
  for (const path of ["orders.html", "profile.html", "invite.html", "workbench.html", "recharge.html", "withdraw.html"]) {
    assert.ok(existsSync(new URL("../" + path, import.meta.url)), path + " must not be removed by a storefront-only change");
  }
});

test("Alipay callback validates ordinary decimal amounts and PEM whitespace", () => {
  assert.ok(worker.includes('.replace(/-----BEGIN [^-]+-----|-----END [^-]+-----|\\\\s/g,"");') === false);
  assert.ok(worker.includes('.replace(/-----BEGIN [^-]+-----|-----END [^-]+-----|\\s/g,"");'));
  assert.ok(worker.includes('if(!orderNo||!tradeNo||!/^\\d{1,12}\\.\\d{2}$/.test(amount))'));
});

test("product detail endpoint requires a user token and does not expose supplier IDs or stock counts", () => {
  const start = worker.indexOf("async function productDetail(");
  const end = worker.indexOf("\nasync function ", start + 1);
  const source = worker.slice(start, end);
  assert.match(source, /await verifyToken\(request, env\)/);
  assert.doesNotMatch(source, /supplier_product_id:\s*String/);
  assert.doesNotMatch(source, /stock:\s*Number/);
  assert.match(script, /headers\.set\("Authorization", "Bearer " \+ token\(\)\)/);
});

test("storefront uses a live USDT/CNY quote and snapshots the rate for balance orders", () => {
  assert.match(worker, /api\.coingecko\.com\/api\/v3\/simple\/price\?ids=tether&vs_currencies=cny/);
  assert.match(worker, /const fxPaths = new Set\(\[.*"\/api\/user\/api-keys"/);
  assert.match(worker, /ALTER TABLE web_purchases ADD COLUMN IF NOT EXISTS exchange_rate_cny/);
  assert.ok(worker.includes("exchange_rate_cny) SELECT"));
  assert.ok(worker.includes(".bind(orderId, user.id, productId, money(amount), amount, idem, now, now, INTERNAL_CNY_PER_USDT)"));
  assert.match(worker, /Number\(row\.exchange_rate_cny \|\| INTERNAL_CNY_PER_USDT\)/);
  assert.doesNotMatch(worker, /const INTERNAL_CNY_PER_USDT = 4/);
  assert.doesNotMatch(script, /Number\(user\.balance \|\| 0\) \* 4/);
});

test("supplier order claims always have a database-enforced unique order ID", () => {
  assert.match(apiIndex, /CREATE TABLE IF NOT EXISTS shop_supplier_orders/);
  assert.match(apiIndex, /CREATE UNIQUE INDEX IF NOT EXISTS shop_supplier_orders_order_id_uidx ON shop_supplier_orders\(order_id\)/);
  assert.match(apiIndex, /await ensureSupplierOrderSchema\(db\)/);
  assert.match(read("schema.sql"), /CREATE TABLE IF NOT EXISTS shop_supplier_orders/);
  assert.match(read("schema.sql"), /CREATE UNIQUE INDEX IF NOT EXISTS shop_supplier_orders_order_id_uidx/);
  assert.match(apiIndex, /ON CONFLICT\(order_id\) DO NOTHING RETURNING order_id/);
});

test("upstream retail markup is fixed at exactly 2x and cannot be configured by admins or runtime settings", () => {
  assert.match(worker, /const RETAIL_PRICE_MULTIPLIER = 2;/);
  assert.match(apiIndex, /const RETAIL_PRICE_MULTIPLIER = 2;/);
  assert.ok(worker.includes("Number(product.price_usdt) * RETAIL_PRICE_MULTIPLIER"));
  assert.ok(worker.includes("supplierCny*RETAIL_PRICE_MULTIPLIER"));
  assert.ok(apiIndex.includes("Number(row.price_cny)*RETAIL_PRICE_MULTIPLIER"));
  assert.doesNotMatch(worker + apiIndex, /RETAIL_PRICE_MULTIPLIER\\s*=\\s*(?:process\\.env|env\\.|body\\.|data\\.)/);
});

test("computed fixed retail prices remain visible even when the catalog freshness gate temporarily blocks purchasing", () => {
  assert.match(script, /const priceAvailable = Number\.isFinite\(Number\(item\.price_cny\)\) && Number\(item\.price_cny\) > 0/);
  assert.doesNotMatch(script, /价格信息待核实，暂不支持下单|价格待核验/);
  assert.match(apiIndex, /const priceStatus="";/);
  assert.match(apiIndex, /purchasable:Boolean\(row\.purchasable\)&&priceReady&&\(local\|\|fresh\)/);
});


test("public product API does not expose stock counts or catalog verification internals", () => {
  assert.match(worker, /const publicItems=items\.map\(x=>\(\{product_id:x\.product_id,name:x\.name,category:x\.category,icon:x\.icon,icon_url:x\.icon_url,is_hot:x\.is_hot,is_recommend:x\.is_recommend,price_cny:x\.price_cny,currency:"CNY",purchasable:x\.purchasable\}\)\)/);
  assert.doesNotMatch(worker.slice(worker.indexOf("const publicItems="), worker.indexOf("await recordApiUsage", worker.indexOf("const publicItems="))), /stock:|quantity:|price_verified:/);
});

test("referral reward details use the original order exchange rate and paginate eight rows", () => {
  const start = worker.indexOf("async function userReferrals(request, env)");
  const end = worker.indexOf("\nasync function products(request, env)", start);
  const source = worker.slice(start, end);
  assert.match(source, /p\.exchange_rate_cny/);
  assert.match(source, /const limit = 8/);
  assert.match(source, /friend_name:/);
  assert.match(source, /friend_id:/);
  assert.match(source, /order_amount_cny:/);
  assert.match(source, /commission_rate: "5%"/);
});


test("all six customer account pages preserve their headings, navigation, and shared layout", () => {
  const pages = [
    ["orders.html","orders","我的订单","orders.js"],
    ["profile.html","profile","账户信息","profile.js"],
    ["invite.html","invite","邀请奖励","invite.js"],
    ["workbench.html","workbench","API 开放工作台","workbench.js"],
    ["recharge.html","recharge","账户充值","recharge.js"],
    ["withdraw.html","withdraw","账户余额提现","withdraw.js"]
  ];
  const links = ["shop.html","orders.html","profile.html","invite.html","workbench.html","recharge.html","withdraw.html"];
  for (const [path,page,heading,scriptName] of pages) {
    const html=read(path);
    assert.match(html,new RegExp('data-page="' + page + '"'),path+" page identity");
    assert.ok(html.includes(heading),path+" heading");
    assert.match(html,/account-pages\.css/,path+" shared layout");
    assert.ok(html.includes(scriptName),path+" behavior script");
    for (const link of links) assert.ok(html.includes('./' + link),path+" navigation "+link);
  }
});

test("account page JavaScript entrypoints parse without syntax errors", () => {
  for (const path of ["orders.js","order-detail.js","profile.js","invite.js","workbench.js","recharge.js","withdraw.js"]) {
    assert.doesNotThrow(() => new Function(read(path)),path+" syntax");
  }
});

test("referral page shows detailed 5 percent rewards with eight rows per page", () => {
  const html=read("invite.html"),script=read("invite.js");
  assert.match(html,/好友昵称/);
  assert.match(html,/好友 ID/);
  assert.match(html,/消费金额/);
  assert.match(html,/比例/);
  assert.match(read("worker.js"),/const limit = 8/);
  assert.match(script,/api\/user\/referrals\?page=/);
});

test("withdrawal minimum and full-balance behavior match the server rule", () => {
  const html=read("withdraw.html"),script=read("withdraw.js"),source=read("worker.js");
  assert.match(html,/最低提现金额为 ¥100/);
  assert.match(script,/const MINIMUM=100/);
  assert.match(source,/Math\.ceil\(100 \/ INTERNAL_CNY_PER_USDT \* 10000\)/);
  assert.match(script,/balance<MINIMUM/);
});

test("public API workbench does not display stock or upstream verification fields", () => {
  const html=read("workbench.html"),script=read("workbench.js");
  assert.doesNotMatch(html,/price_usdt|实时库存|price_verified/);
  assert.doesNotMatch(script,/\["库存"|price_verified|available_quantity/);
  assert.match(script,/\["商品","商品编号","商城售价","购买状态"\]/);
});

test("recharge history labels estimated credit instead of implying unpaid orders were credited", () => {
  assert.match(read("recharge.html"),/预计到账/);
  assert.match(read("recharge.js"),/按充值金额的 5% 赠送/);
  assert.match(read("recharge.js"),/支付失败/);
});


test("recharge minimum is ¥10 and the 5 percent bonus is proportional on the full amount", () => {
  assert.match(worker, /cents<1000/);
  assert.match(worker, /Math\.round\(cents\*0\.05\)/);
  assert.match(read("recharge.html"), /min="10\.00"/);
  assert.match(read("recharge.html"), /充值 ¥10 赠送 ¥0\.50/);
  assert.match(read("recharge.html"), /充值 ¥100 赠送 ¥5\.00/);
  assert.match(read("recharge.js"), /Math\.round\(cents \* 0\.05\) \/ 100/);
  assert.match(read("recharge.js"), /Number\(amount\)<10/);
});

test("account pages centralize expired-session handling and keep API key feedback accessible", () => {
  const profilePage = read("profile.js");
  const workbenchPage = read("workbench.js");
  const workbenchHtml = read("workbench.html");
  assert.match(profilePage, /response\.status === 401 \|\| \["auth_required","invalid_token","token_expired","token_revoked"\]/);
  assert.match(workbenchHtml, /id="wbActionMessage"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.doesNotMatch(workbenchPage, /alert\(/);
  assert.match(workbenchPage, /actionMessage\(/);
});

test("six account pages share a compact responsive reading width and keyboard-visible focus", () => {
  const accountCss = read("account-pages.css");
  for (const page of ["orders","profile","invite","workbench","recharge","withdraw"]) {
    assert.ok(accountCss.includes('body[data-page="'+page+'"]'), page+" must remain in the shared account system");
  }
  assert.match(accountCss, /width:min\(860px,calc\(100% - 32px\)\)/);
  assert.match(accountCss, /:focus-visible/);
  assert.match(accountCss, /-webkit-overflow-scrolling:touch/);
});

test("all six account pages refresh the shared stylesheet and handle auth failures consistently", () => {
  for (const page of ["orders.html","profile.html","invite.html","workbench.html","recharge.html","withdraw.html"]) {
    const html = read(page);
    assert.match(html, /account-pages\.css\?v=account-pages-public-ready-20261211-v2/);
  }
  assert.match(read("workbench.js"), /r\.status===401\|\|/);
  assert.match(read("recharge.js"), /response\.status === 401/);
  assert.match(read("recharge.js"), /document\.visibilityState==="hidden"/);
  assert.match(read("recharge.js"), /待付款/);
});

test("profile recharge history distinguishes Alipay payment from USDT verification", () => {
  const profile = read("profile.js");
  assert.match(profile, /order\.payment_method==="ALIPAY"\?"待付款":"待付款 \/ 待核验"/);
  assert.match(profile, /failed:"支付失败"/);
  assert.ok(profile.includes('?"USDT（TRC20）":"支付宝"'));
});

test("withdrawal form resets recipient details when payment method changes", () => {
  const withdrawal = read("withdraw.js");
  assert.ok(withdrawal.includes('$("holder").placeholder=usdt?"可填写收款备注（选填）":"填写支付宝收款人姓名"'));
  assert.match(withdrawal, /if\(nextMethod!==method\)\{\$\("account"\)\.value="";\$\("holder"\)\.value="";/);
});


test("login and registration verification inputs strip non-digits and avoid inert remember-password controls", () => {
  const login = read("login.js");
  const register = read("script.js");
  const auth = read("auth.html");
  assert.ok(login.includes(String.raw`replace(/\D/g`), "login code input must strip non-digits");
  assert.ok(register.includes(String.raw`replace(/\D/g`), "registration code input must strip non-digits");
  assert.ok(!login.includes(String.raw`replace(/\\D/g`), "login must not use a literal-backslash regex");
  assert.ok(!register.includes(String.raw`replace(/\\D/g`), "registration must not use a literal-backslash regex");
  assert.doesNotMatch(auth, /id="rememberMe"/, "do not show a remember-password control that has no implementation");
  assert.match(auth, /login\.js\?v=login-code-sanitizer-20261211-v1/);
});


test("storefront payments use the dedicated Qingtian API for Alipay QR/WAP and USDT with signed callbacks", () => {
  const paymentWorker=read("worker.js"), recharge=read("recharge.js"), rechargeHtml=read("recharge.html");
  assert.match(paymentWorker,/payment_method:method/);
  assert.match(paymentWorker,/paymentMethod==="USDT_TRC20"\?"usdt"/);
  assert.match(paymentWorker,/qingtianPayWebhook/);
  assert.match(paymentWorker,/crypto\.subtle\.verify\("HMAC"/);
  assert.match(paymentWorker,/payment_amount_usdt/);
  assert.doesNotMatch(paymentWorker,/payment_method:"alipay_jsapi"/);
  assert.match(script,/ALIPAY_WAP/);
  assert.match(script,/pollProductPaymentOrder/);
  assert.match(recharge,/qingtianpay_usdt_amount_missing/);
  assert.match(rechargeHtml,/data-method="ALIPAY_WAP"/);
  assert.match(rechargeHtml,/data-method="USDT_TRC20"/);
});


test("paid third-party product orders redirect to a dedicated order detail with timestamps, amount and credentials", () => {
  const paymentWorker=read("worker.js"), storefront=read("script.js"), detail=read("order-detail.js");
  assert.match(paymentWorker,/product_name:String\(productInfo\?\.name/);
  assert.match(paymentWorker,/created_at:Number\(order\.created_at/);
  assert.match(paymentWorker,/paid_at:order\.paid_at\?Number\(order\.paid_at\)/);
  assert.match(storefront,/window\.location\.assign\("\.\/order-detail\.html\?payment_order="/);
  assert.match(detail,/q\.get\("payment_order"\)/);
  assert.match(detail,/付款时间/);
  assert.match(detail,/交付内容/);
  assert.match(detail,/复制卡密/);
  assert.match(detail,/api\/user\/product-payments\//);
});


test("third-party product payment amount exactly matches the displayed retail CNY formula", () => {
  const source=read("worker.js");
  const start=source.indexOf("async function products(request, env)");
  const end=source.indexOf("\nasync function ",start+20);
  const catalog=source.slice(start,end);
  const payStart=source.indexOf("async function userProductPayments(request, env");
  const payEnd=source.indexOf("\nasync function ",payStart+20);
  const payment=source.slice(payStart,payEnd);
  assert.match(catalog,/Number\(row\.price_usdt\) \* INTERNAL_CNY_PER_USDT \* RETAIL_PRICE_MULTIPLIER/);
  assert.match(payment,/Number\(product\.price_usdt\)\*INTERNAL_CNY_PER_USDT\*RETAIL_PRICE_MULTIPLIER/);
  assert.match(source,/"\/api\/user\/product-payments"/);
  assert.match(payment,/const amountCny=retailCny\.toFixed\(2\)/);
});


test("storefront payment orders expire after 120 seconds across the provider and both payment UIs", () => {
  const paymentWorker=read("worker.js"), paymentPage=read("script.js"), recharge=read("recharge.js");
  assert.match(paymentWorker,/expires_in_seconds:120/);
  assert.match(paymentWorker,/requestStartedAt\+120/);
  assert.match(paymentWorker,/payment_received_after_expiry/);
  assert.match(paymentWorker,/deadline<=Math\.floor\(Date\.now\(\)\/1000\)/);
  assert.match(paymentWorker,/recharge\.payment_expires_at/);
  assert.match(paymentWorker,/UPDATE recharge_orders SET status='expired',error_code='payment_received_after_expiry',paid_at/);
  assert.match(paymentWorker,/payment_expires_at INTEGER/);
  assert.match(paymentWorker,/payment_expires_at:Number\(order\.payment_expires_at\|\|0\)/);
  assert.match(paymentPage,/支付剩余时间/);
  assert.match(paymentPage,/支付已超时，订单已作废/);
  assert.match(paymentPage,/超时订单自动作废/);
  assert.match(recharge,/支付剩余时间/);
  assert.match(recharge,/本充值订单已超过 120 秒有效期并作废/);
  assert.match(recharge,/请勿继续转账/);
  assert.match(paymentPage,/paymentInfoNodes\.forEach/);
  assert.match(paymentPage,/securityNotice\.textContent=/);
  assert.match(read("order-detail.js"),/payment_received_after_expiry/);
});


test("third-party payment creation is protected by a per-user idempotency key", () => {
  assert.ok(worker.includes("ALTER TABLE product_payment_orders ADD COLUMN IF NOT EXISTS idempotency_key TEXT"));
  assert.ok(worker.includes("idx_product_payment_user_idempotency"));
  assert.ok(worker.includes("ON CONFLICT(user_id,idempotency_key) DO NOTHING RETURNING order_id"));
  assert.ok(script.includes('headers:{"Idempotency-Key":paymentIdempotencyKey}'));
});

test("Alipay product callbacks enforce payment method, amount and the 120-second deadline", () => {
  const start=worker.indexOf("async function alipayNotify(");
  const source=worker.slice(start);
  assert.ok(source.includes('["ALIPAY","ALIPAY_WAP"]'));
  assert.ok(source.includes("alipayPaidAtUnix(p.gmt_payment||p.notify_time,now)"));
  assert.ok(source.includes("payment_received_after_expiry"));
  assert.ok(source.includes('Number(productOrder.amount_cny).toFixed(2)!==amount'));
});

test("my orders combines balance purchases and third-party product payment orders", () => {
  assert.ok(worker.includes("FROM web_purchases WHERE user_id=?)+(SELECT COUNT(*) FROM product_payment_orders WHERE user_id=?)"));
  assert.ok(worker.includes("UNION ALL SELECT p.order_id,p.product_id,CAST(p.amount_cny AS REAL)"));
  assert.ok(read("orders.js").includes('o.payment_method==="账户余额"?'));
  assert.ok(read("orders.js").includes('o.payment_method||"账户余额"'));
});

test("SSR product prices use the same live USDT/CNY conversion as checkout", () => {
  const source=read("api/index.js");
  assert.ok(source.includes("https://pay-api.lynli.me/api/v1/rate"));
  assert.ok(source.includes("Number(row.price_usdt)*cnyPerUsdt*RETAIL_PRICE_MULTIPLIER"));
  assert.ok(source.includes("purchasable:Boolean(row.purchasable)&&priceReady"));
});


test("idempotency keys cannot be reused for a different product or payment method", () => {
  assert.ok(worker.includes('error:"idempotency_key_reused"'));
});

test("order detail continues polling while a payment order is being created", () => {
  assert.match(read("order-detail.js"), /\["creating","pending","paid","pending_delivery","processing"\]/);
});

test("balance-purchase pending states are not mislabeled as unpaid third-party orders", () => {
  assert.ok(read("orders.js").includes('toLowerCase()==="pending"&&method==="账户余额"?"处理中"'));
});


test("modified storefront and order scripts receive new cache-busting versions", () => {
  assert.ok(read("shop.html").includes("script.js?v=supplier-detail-qingtianpay-20261211-v22"));
  assert.ok(read("api/index.js").includes("script.js?v=supplier-detail-qingtianpay-20261211-v22"));
  assert.ok(read("orders.html").includes("orders.js?v=orders-public-ready-20261211-v3"));
  assert.ok(read("order-detail.html").includes("order-detail.js?v=payment-order-detail-20261211-v3"));
});


test("expired and failed-delivery orders receive warning styling", () => {
  assert.ok(read("orders.js").includes('expired:"status-failed",delivery_failed:"status-failed"'));
});


test("supplier fulfillment atomically claims an order before calling the supplier, preventing concurrent duplicate purchases", () => {
  const api=read("api/index.js");
  const start=api.indexOf('if (path === "/api/internal/buy" && method === "POST")');
  const end=api.indexOf("\n  if (buyStatusMatch && method === \"GET\")",start);
  const source=api.slice(start,end);
  assert.match(source,/INSERT INTO shop_supplier_orders\(order_id,user_id,status,created_at,updated_at\)[^"]*ON CONFLICT\(order_id\) DO NOTHING RETURNING order_id/);
  assert.match(source,/if \(!claimed\.length\) \{/);
  assert.doesNotMatch(source,/INSERT INTO shop_supplier_orders\(order_id,user_id,status,created_at,updated_at\)VALUES\(\$1,\$2,'processing',\$3,\$3\)"/);
  assert.ok(source.indexOf("if (!claimed.length)") < source.indexOf('fetch("http://167.253.96.220:8001/api/buy"'));
});


test("Alipay callback payment timestamps are interpreted in GMT+8, independent of the server timezone", () => {
  const match=worker.match(/function alipayPaidAtUnix\(value,fallback\) \{[\s\S]*?\n\}/);
  assert.ok(match,"Alipay-specific timestamp parser must exist");
  const parse=new Function(match[0]+"; return alipayPaidAtUnix;")();
  const actual=parse("2026-12-11 14:00:00",0);
  const expected=Math.floor(Date.parse("2026-12-11T14:00:00+08:00")/1000);
  assert.equal(actual,expected);
  const callback=worker.slice(worker.indexOf("async function alipayNotify("),worker.indexOf("async function reconcileQingtianPayRecharge("));
  assert.ok(callback.includes("alipayPaidAtUnix(p.gmt_payment||p.notify_time,now)"));
});


test("authentication endpoints have server-side rate limits and atomic one-time verification", () => {
  assert.match(worker, /auth_rate_limits/);
  assert.match(worker, /send-ip:/);
  assert.match(worker, /send-email:/);
  assert.match(worker, /login-ip:/);
  assert.match(worker, /login-email:/);
  assert.match(worker, /code_attempts<5 RETURNING code_attempts/);
  assert.match(worker, /UPDATE password_resets SET attempts=attempts\+1 WHERE email=\? AND expires_at>=\? AND attempts<5 RETURNING/);
  assert.match(worker, /UPDATE password_change_codes SET attempts=attempts\+1 WHERE user_id=\? AND expires_at>=\? AND attempts<5 RETURNING/);
  assert.match(worker, /constantTimeStringEqual\(sig,p\[2\]\)/);
});

test("legacy authentication uses PBKDF2, throttles attempts, and migrates old hashes on login", () => {
  const api = read("api/index.js");
  assert.match(api, /pbkdf2Sync/);
  assert.match(api, /consumeLegacyAuthLimit/);
  assert.match(api, /passwordCheck\.needsUpgrade/);
  assert.match(api, /bodySize > 5 \* 1024 \* 1024/);
});

test("Vercel sends baseline browser security headers", () => {
  const config = JSON.parse(read("vercel.json"));
  const headers = config.headers?.flatMap(item => item.headers || []) || [];
  const values = Object.fromEntries(headers.map(item => [item.key, item.value]));
  assert.equal(values["X-Content-Type-Options"], "nosniff");
  assert.equal(values["X-Frame-Options"], "DENY");
  assert.equal(values["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.match(values["Strict-Transport-Security"] || "", /max-age=31536000/);
});


test("legacy SHA-256 password hashes are upgraded and auth fails closed without required secrets", () => {
  assert.ok(worker.includes('if(legacyOk||/^[a-f0-9]{64}$/i.test(user.password_hash||"")||'));
  assert.match(worker, /if\(!env\.JWT_SECRET\)return reply\(request,env,\{ok:false,error:"auth_not_configured"\},503\)/);
  assert.match(worker, /if\(!env\.CODE_PEPPER\)return reply\(request,env,\{ok:false,error:"auth_not_configured"\},503\)/);
  assert.match(worker, /const ip=requestClientIp\(request\),ipHash=/);
});

test("Alipay recharge callbacks enforce the 120-second deadline before crediting balance", () => {
  const source=read("worker.js");
  const callback=source.slice(source.indexOf("async function alipayNotify("),source.indexOf("async function reconcileQingtianPayRecharge("));
  assert.match(callback,/created_at\|\|0\)\+120/);
  assert.match(callback,/payment_received_after_expiry/);
  assert.match(callback,/created_at\+120>=\?/);
  assert.match(callback,/!p\.gmt_payment/);
  const jsapi=read("payment-worker.js");
  assert.match(jsapi,/expires=Number\(rows\[0\]\.created_at\)\+120/);
  assert.match(jsapi,/timeout_express:"2m"/);
  assert.match(jsapi,/r\.created_at/);
  assert.match(jsapi,/created_at\+120>\=\$1/);
  assert.match(jsapi,/!p\.gmt_payment/);
});

test("Alipay timely payments survive a local expiry-sweep race without accepting late funds", () => {
  const worker=read("worker.js");
  const callback=worker.slice(worker.indexOf("async function alipayNotify("),worker.indexOf("async function reconcileQingtianPayRecharge("));
  assert.match(callback,/created_at\|\|0\)\+120/);
  assert.match(callback,/payment_received_after_expiry/);
  assert.match(callback,/created_at\+120>=\?/);
  assert.match(callback,/status IN \('pending','expired'\)/);
  assert.match(callback,/error_code==="payment_order_expired"/);
  assert.match(callback,/!p\.gmt_payment/);
  const jsapi=read("payment-worker.js");
  assert.match(jsapi,/expires=Number\(rows\[0\]\.created_at\)\+120/);
  assert.match(jsapi,/timeout_express:"2m"/);
  assert.match(jsapi,/r\.created_at/);
  assert.match(jsapi,/created_at\+120>\=\$1/);
  assert.match(jsapi,/status IN \('pending','expired'\)/);
  assert.match(jsapi,/error_code==="payment_order_expired"/);
  assert.match(jsapi,/!p\.gmt_payment/);
});

test("manual admin recharge confirmation cannot bypass the 120-second order deadline", () => {
  const source=read("worker.js");
  const start=source.indexOf("async function confirmRecharge(");
  const end=source.indexOf("const ADMIN_ROOT_EMAIL",start);
  const confirm=source.slice(start,end);
  assert.match(confirm,/created_at\+120>=\?/);
  assert.match(confirm,/constantTimeStringEqual\(request\.headers\.get\("X-Admin-Key"\)/);
});

test("verified provider callbacks recover timely product payments after expiry sweeps", () => {
  const source=read("worker.js");
  const alipay=source.slice(source.indexOf("async function alipayNotify("),source.indexOf("async function reconcileQingtianPayRecharge("));
  assert.match(alipay,/productOrder\.error_code!=="payment_order_expired"/);
  assert.match(alipay,/status IN \('pending','expired'\)/);
  assert.match(alipay,/COALESCE\(payment_expires_at,created_at\+120\)>=\?/);
  const webhook=source.slice(source.indexOf("async function qingtianPayWebhook("),source.indexOf("async function confirmRecharge("));
  assert.match(webhook,/recharge\.error_code==="payment_order_expired"/);
  assert.match(webhook,/product\.error_code!=="payment_order_expired"/);
  assert.match(webhook,/COALESCE\(payment_expires_at,created_at\+120\)>=\?/);
});

test("privileged admin credit and recharge endpoints compare secrets safely", () => {
  const source=read("worker.js");
  const credit=source.slice(source.indexOf("async function adminCredit("),source.indexOf("export default"));
  assert.match(credit,/constantTimeStringEqual\(request\.headers\.get\("X-Admin-Key"\)/);
  const confirm=source.slice(source.indexOf("async function confirmRecharge("),source.indexOf("const ADMIN_ROOT_EMAIL"));
  assert.match(confirm,/constantTimeStringEqual\(request\.headers\.get\("X-Admin-Key"\)/);
});
