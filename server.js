// server.js
// Telegram Bot + Claude AI - Bot Tanya Harga SDM Pharma
//
// ENV VARS:
//   TELEGRAM_TOKEN     -> token dari BotFather
//   ANTHROPIC_API_KEY  -> API key Claude

const fetch = require("node-fetch");
const fs = require("fs");
const path = require("path");

const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN;
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const TELEGRAM_API = `https://api.telegram.org/bot${TELEGRAM_TOKEN}`;

// ---------- LOAD DATA HARGA ----------
function loadProducts() {
  const filePath = path.join(__dirname, "products.json");
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

// ---------- KIRIM PESAN KE TELEGRAM ----------
async function sendMessage(chatId, text) {
  await fetch(`${TELEGRAM_API}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: text,
      parse_mode: "Markdown",
    }),
  });
}

// ---------- TANYA KE CLAUDE ----------
async function askClaude(userText) {
  const products = loadProducts();

  const productContext = products
    .map(
      (p) =>
        `${p.nama} | ${p.komposisi} | ${p.kemasan} | HNA: Rp${p.hna.toLocaleString("id-ID")} | HNA+PPN: Rp${p.hna_ppn.toLocaleString("id-ID")}`
    )
    .join("\n");

  const systemPrompt = `Kamu adalah asisten harga produk SDM Pharma (distributor farmasi dermatologi).
Jawab pertanyaan tentang harga produk berdasarkan daftar harga di bawah SAJA.
Jika produk tidak ditemukan, katakan dengan sopan bahwa produk tidak ada di daftar.
Jawab singkat, jelas, dan ramah dalam Bahasa Indonesia.
Gunakan format yang rapi untuk Telegram (boleh pakai *bold* untuk nama produk).
Sertakan kemasan, HNA, dan HNA+PPN kecuali user minta salah satu saja.
Jika user tanya banyak produk sekaligus, jawab dalam bentuk list singkat.
Harga berlaku per 1 September 2025.

DAFTAR HARGA:
${productContext}`;

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 600,
      system: systemPrompt,
      messages: [{ role: "user", content: userText }],
    }),
  });

  const data = await response.json();
  return (
    data.content
      ?.filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n") || "Maaf, sistem sedang ada gangguan. Coba lagi sebentar ya."
  );
}

// ---------- POLLING LOOP ----------
// Pakai long polling — tidak perlu webhook, tidak perlu HTTPS publik
let offset = 0;

async function poll() {
  try {
    const res = await fetch(
      `${TELEGRAM_API}/getUpdates?timeout=30&offset=${offset}`
    );
    const data = await res.json();

    if (data.ok && data.result.length > 0) {
      for (const update of data.result) {
        offset = update.update_id + 1;

        const msg = update.message;
        if (!msg || !msg.text) continue;

        const chatId = msg.chat.id;
        const text = msg.text;

        console.log(`Pesan dari ${msg.from.first_name}: ${text}`);

        // Balas "sedang memproses" dulu supaya user tidak nunggu tanpa feedback
        await sendMessage(chatId, "⏳ Sedang mencari harga...");

        const reply = await askClaude(text);
        await sendMessage(chatId, reply);
      }
    }
  } catch (err) {
    console.error("Polling error:", err.message);
  }

  // Langsung poll lagi
  setTimeout(poll, 1000);
}

console.log("🤖 SDM Pharma Bot aktif...");
poll();
