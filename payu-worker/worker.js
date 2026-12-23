// Cloudflare Worker: ExoticTerras private payment-link page. The Worker serves the page itself,
// so nothing about it goes on the public website.
// Add these in Cloudflare as SECRETS (never write them in this file):
//   ADMIN_PASSWORD (16+ characters), PAYU_CLIENT_ID, PAYU_CLIENT_SECRET, PAYU_MERCHANT_ID
// Variable PAYU_ENV = "live" for real money; anything else uses PayU's test system.

const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Payment link</title>
<style>body{font:16px system-ui;max-width:460px;margin:24px auto;padding:0 16px}label{display:block;margin:12px 0 0;font-weight:600}
input,textarea,button{font:inherit;width:100%;box-sizing:border-box;padding:10px;margin-top:4px}button{margin-top:16px;font-weight:700}
#msg{white-space:pre-wrap;word-break:break-all}</style>
<h1>Create payment link</h1>
<form id="f">
<label>Password<input id="password" type="password" autocomplete="current-password" required></label>
<label>Paste one WhatsApp order<textarea id="order" rows="6"></textarea></label>
<label>Order number<input id="orderNo" required></label>
<label>Customer name<input id="name" required></label>
<label>Customer phone (10 digits)<input id="phone" inputmode="numeric" required></label>
<label>Amount to collect (₹)<input id="amount" inputmode="numeric" required></label>
<button id="go">Create link</button>
</form>
<p id="msg" role="status"></p>
<button id="copy" hidden>Copy link</button><button id="send" hidden>Open WhatsApp to send</button>
<script>
const $=id=>document.getElementById(id);let link="",done={};
$("order").addEventListener("input",()=>{
  const t=$("order").value,get=r=>(t.match(r)||[])[1]||"";
  const many=(t.match(/Order no:/g)||[]).length>1;
  $("orderNo").value=many?"":get(/Order no:\\s*(ET-\\d{6}-[A-Z0-9]{4})/);
  $("name").value=many?"":get(/Name:\\s*(.+)/).trim();
  $("phone").value=many?"":get(/Phone:\\s*(\\d{10})/);
  $("amount").value=many?"":get(/Total to pay:\\s*₹\\s*([\\d,]+)/).replace(/,/g,"");
  $("msg").textContent=many?"That is more than one order. Paste one at a time.":"";
  $("copy").hidden=$("send").hidden=true;
});
$("f").addEventListener("submit",async e=>{
  e.preventDefault();$("go").disabled=true;$("msg").textContent="Creating…";$("copy").hidden=$("send").hidden=true;
  const body={};for(const k of ["password","orderNo","name","phone","amount"])body[k]=$(k).value.trim();
  try{
    const res=await fetch("/link",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    let r;try{r=await res.json()}catch{throw new Error("The page's server failed (HTTP "+res.status+"). Reload and try again.")}
    if(!r.link)throw new Error(r.error);
    link=r.link;done=body;$("msg").textContent="₹"+body.amount+" link for "+body.orderNo+":\\n"+link;$("copy").hidden=$("send").hidden=false;
  }catch(err){$("msg").textContent=err.message||"Something went wrong."}
  $("go").disabled=false;
});
$("copy").onclick=()=>navigator.clipboard.writeText(link).then(()=>$("copy").textContent="Copied");
$("send").onclick=()=>open("https://wa.me/91"+done.phone+"?text="+encodeURIComponent("Thanks for your order "+done.orderNo+". Total to pay: ₹"+done.amount+". Pay here: "+link+" We'll ship once the payment shows on our side."));
</script></html>`;

const enc = s => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
async function samePassword(a, b) {
  const [x, y] = (await Promise.all([enc(a), enc(b)])).map(h => new Uint8Array(h));
  return x.reduce((diff, v, i) => diff | (v ^ y[i]), 0) === 0;
}

// PayU can answer with a web page (e.g. a block or outage page); say which step did, and what it said
async function readJson(res, step) {
  const text = await res.text();
  try { return JSON.parse(text); } catch {
    const words = text.replace(/<(style|script)[\s\S]*?<\/\1>|<[^>]*>/gi, " ").replace(/\s+/g, " ").trim().slice(0, 200);
    throw new Error(`PayU ${step} step: HTTP ${res.status}, not data. It said: ${words || "(nothing)"}`);
  }
}

async function createLink(env, { orderNo, name, phone, amount }) {
  const live = env.PAYU_ENV === "live";
  const tokenRes = await fetch(`https://${live ? "accounts" : "uat-accounts"}.payu.in/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({ client_id: env.PAYU_CLIENT_ID, client_secret: env.PAYU_CLIENT_SECRET,
      grant_type: "client_credentials", scope: "create_payment_links" })
  });
  const signIn = await readJson(tokenRes, "sign-in");
  const token = signIn.access_token;
  if (!token) throw new Error(`PayU sign-in failed (${live ? "live" : "test"} mode): ${signIn.error_description || signIn.error || tokenRes.status}`);
  // expires in 48 hours; PayU wants IST as "YYYY-MM-DD HH:mm:ss"
  const expiry = new Date(Date.now() + (48 + 5.5) * 3600e3).toISOString().slice(0, 19).replace("T", " ");
  const res = await fetch(`https://${live ? "oneapi" : "uatoneapi"}.payu.in/payment-links`, {
    method: "POST",
    headers: { "User-Agent": "paylink/1.0", Accept: "application/json", Authorization: `Bearer ${token}`, merchantId: env.PAYU_MERCHANT_ID, "Content-Type": "application/json" },
    body: JSON.stringify({
      source: "API",
      invoiceNumber: (orderNo.replace(/-/g, "") + Date.now().toString(36)).slice(0, 25), // must be unique
      description: `ExoticTerras order ${orderNo}`,
      subAmount: amount, expiryDate: expiry, maxPaymentsAllowed: 1, isPartialPaymentAllowed: false,
      customer: { name, phone }
    })
  });
  const out = await readJson(res, "create-link"); // PayU answers HTTP 200 even on errors, so check status
  if (out.status !== 0 || !out.result?.paymentLink) throw new Error("PayU: " + (out.message || "could not create the link."));
  return out.result.paymentLink;
}

export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url);
    if (request.method === "GET" && pathname === "/")
      return new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY" } });
    if (request.method !== "POST" || pathname !== "/link" || request.headers.get("Origin") !== origin)
      return Response.json({ error: "Not allowed." }, { status: 403 });
    try {
      const b = await request.json();
      if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 16) throw new Error("Set an ADMIN_PASSWORD of 16+ characters in Cloudflare.");
      if (!(await samePassword(String(b.password || ""), env.ADMIN_PASSWORD))) {
        await new Promise(r => setTimeout(r, 1500)); // slows password guessing
        return Response.json({ error: "Wrong password." }, { status: 401 });
      }
      const order = { orderNo: String(b.orderNo || ""), name: String(b.name || "").trim().slice(0, 60), phone: String(b.phone || ""), amount: Number(b.amount) };
      if (!/^ET-\d{6}-[A-Z0-9]{4}$/.test(order.orderNo)) throw new Error("Order number should look like ET-261223-AB12.");
      if (order.name.length < 2 || !/^[6-9]\d{9}$/.test(order.phone)) throw new Error("Check the name and 10-digit phone number.");
      if (!Number.isInteger(order.amount) || order.amount < 1 || order.amount > 100000) throw new Error("Amount must be whole rupees, up to 1,00,000.");
      return Response.json({ link: await createLink(env, order) });
    } catch (e) {
      return Response.json({ error: e.message }, { status: 400 });
    }
  }
};
