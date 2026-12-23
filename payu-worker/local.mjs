// Runs the payment-link page on this computer only, because PayU's firewall blocks Cloudflare.
// Keys are read from exoticterras-paylink.env in your user folder (outside OneDrive and the website).
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { exec } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import worker from "./worker.js";

const KEYS = join(homedir(), "exoticterras-paylink.env");
const NAMES = ["PAYU_CLIENT_ID", "PAYU_CLIENT_SECRET", "PAYU_MERCHANT_ID"];
const HOST = "127.0.0.1:" + (process.env.PORT || 8799);

if (!existsSync(KEYS)) writeFileSync(KEYS, NAMES.map(n => n + "=\n").join("") + "PAYU_ENV=live\n");
process.loadEnvFile(KEYS);
if (NAMES.some(n => !process.env[n])) {
  console.log("Type your three PayU values after the = signs, save the file, then start this again:\n" + KEYS);
  if (process.platform === "win32") exec(`notepad "${KEYS}"`);
} else {
  // Only this computer can reach the page, so it needs no typed password.
  const env = { ...process.env, ADMIN_PASSWORD: randomUUID() };
  createServer(async (req, res) => {
    try {
      if (req.headers.host !== HOST) return res.writeHead(403).end(); // stops other websites reaching it by another name
      let body = "";
      for await (const chunk of req) if ((body += chunk).length > 10000) return res.writeHead(413).end();
      const out = await worker.fetch(new Request(`http://${HOST}${req.url}`,
        { method: req.method, headers: req.headers, body: req.method === "POST" ? body : undefined }), env);
      let text = await out.text();
      if (req.method === "GET") text = text.replace(/<label>Password.*?<\/label>/, `<input id="password" type="hidden" value="${env.ADMIN_PASSWORD}">`);
      res.writeHead(out.status, Object.fromEntries(out.headers)).end(text);
    } catch {
      res.writeHead(500).end();
    }
  }).listen(Number(HOST.split(":")[1]), "127.0.0.1", () => {
    console.log(`Payment page: http://${HOST}\nKeep this window open. Close it to stop.`);
    if (process.platform === "win32" && !process.env.NO_OPEN) exec(`start "" http://${HOST}`);
  }).on("error", e => console.log(e.code === "EADDRINUSE" ? "The payment page is already running: http://" + HOST : e.message));
}
