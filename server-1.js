// server.js
// Telegram Bot + Google Gemini AI - Bot Tanya Harga SDM Pharma
//
// ENV VARS:
//   TELEGRAM_TOKEN  -> token dari BotFather
//   GEMINI_API_KEY  -> API key dari Google AI Studio

const fetch = require("node-fetch");
const fs = require("fs");
const path = require("path");

const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const TELEGRAM_API = `https://api.telegram.org/bot${TELEGRAM_TOKEN}`;
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`;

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
    }),
  });
}

// ---------- TANYA KE GEMINI ----------
async function askGemini(userText) {
  const products = loadProducts();

  const productContext = products
    .map(
      (p) =>
        `${p.nama} | ${p.komposisi} | ${p.kemasan} | HNA: Rp${p.hna.toLocaleString("id-ID")} | HNA+PPN: Rp${p.hna_ppn.toLocaleString("id-ID")}`
    )
    .join("\n");

  const prompt = `Kamu adalah asisten harga produk SDM Pharma (distributor farmasi dermatologi).
Jawab pertanyaan tentang harga produk berdasarkan daftar harga di bawah SAJA.
Jika produk tidak ditemukan, katakan dengan sopan bahwa produk tidak ada di daftar.
Jawab singkat, jelas, dan ramah dalam Bahasa Indonesia.
Sertakan kemasan, HNA, dan HNA+PPN kecuali user minta salah satu saja.
Jika user tanya banyak produk sekaligus, jawab dalam bentuk list singkat.
Harga berlaku per 1 September 2025.

DAFTAR HARGA:
${productContext}

Pertanyaan user: ${userText}`;

  const response = await fetch(GEMINI_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 600, temperature: 0.3 },
    }),
  });

  const data = await response.json();
  return (
    data.candidates?.[0]?.content?.parts?.[0]?.text ||
    "Maaf, sistem sedang ada gangguan. Coba lagi sebentar ya."
  );
}

// ---------- POLLING LOOP ----------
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

        await sendMessage(chatId, "⏳ Sedang mencari harga...");
        const reply = await askGemini(text);
        await sendMessage(chatId, reply);
      }
    }
  } catch (err) {
    console.error("Polling error:", err.message);
  }

  setTimeout(poll, 1000);
}

console.log("🤖 SDM Pharma Bot aktif...");
poll();
