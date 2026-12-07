// Cloudflare Worker: keeps your Gemini key secret and checks your password.
// Secrets (Settings > Variables and Secrets): GEMINI_API_KEY, APP_PASSWORD
// Variables: ALLOWED_ORIGIN (e.g. https://ht9bh.github.io), MODEL (optional)

const SYSTEM_PROMPT = "You are a helpful personal assistant. Reply in the same language the user writes in. Be clear and concise.";

export default {
  async fetch(request, env) {
    const allowed = env.ALLOWED_ORIGIN || "*";
    const cors = {
      "Access-Control-Allow-Origin": allowed,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };
    const json = (obj, status = 200) =>
      new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return json({ error: "Use POST" }, 405);

    const origin = request.headers.get("Origin") || "";
    if (env.ALLOWED_ORIGIN && origin !== env.ALLOWED_ORIGIN) return json({ error: "Origin not allowed" }, 403);

    let body;
    try { body = await request.json(); } catch (e) { return json({ error: "Bad request" }, 400); }

    if (!env.APP_PASSWORD || body.password !== env.APP_PASSWORD) {
      await new Promise(r => setTimeout(r, 800));
      return json({ error: "Wrong password" }, 401);
    }

    const msgs = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
    if (!msgs.length) return json({ error: "No messages" }, 400);

    const contents = msgs.map(m => ({
      role: m.role === "model" ? "model" : "user",
      parts: [{ text: String(m.text || "").slice(0, 4000) }]
    }));

    const model = env.MODEL || "gemini-3.6-flash";
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents
        })
      });
      const data = await res.json();
      if (!res.ok) {
        const m = (data && data.error && data.error.message) || "Gemini error";
        return json({ error: "Gemini " + res.status + ": " + m }, 502);
      }
      const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
      const reply = parts.map(p => p.text || "").join("").trim();
      return json({ reply: reply || "(empty reply)" });
    } catch (e) {
      return json({ error: "Could not reach Gemini" }, 502);
    }
  }
};
