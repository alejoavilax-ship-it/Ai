import express from "express";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();
const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.json({ limit: "15mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/enhance", async (req, res) => {
  try {
    const token = process.env.REPLICATE_API_TOKEN;
    if (!token) return res.status(503).json({ error: "Falta configurar REPLICATE_API_TOKEN en el archivo .env del servidor." });

    const { image, scale = 4, face_enhance = true } = req.body || {};
    if (typeof image !== "string" || !image.startsWith("data:image/")) {
      return res.status(400).json({ error: "La imagen enviada no es válida." });
    }
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(image)) {
      return res.status(400).json({ error: "Formato no compatible. Usa JPG, PNG o WEBP." });
    }
    const upscale = Number(scale);
    if (![2, 4].includes(upscale)) return res.status(400).json({ error: "Escala no válida." });

    const response = await fetch("https://api.replicate.com/v1/models/nightmareai/real-esrgan/predictions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
        "Prefer": "wait=60"
      },
      body: JSON.stringify({
        input: { image, scale: upscale, face_enhance: Boolean(face_enhance) }
      })
    });

    let prediction = await response.json();
    if (!response.ok) {
      const message = prediction?.detail || prediction?.error || "El servicio de IA rechazó la solicitud.";
      return res.status(response.status).json({ error: String(message) });
    }

    // Si el modelo tarda más de 60 segundos, consultar el estado hasta que termine.
    for (let attempt = 0; attempt < 20 && ["starting", "processing"].includes(prediction.status); attempt++) {
      await new Promise(resolve => setTimeout(resolve, 3000));
      const pollUrl = prediction.urls?.get;
      if (!pollUrl) break;
      const poll = await fetch(pollUrl, { headers: { "Authorization": `Bearer ${token}` } });
      prediction = await poll.json();
      if (!poll.ok) break;
    }

    if (prediction.status !== "succeeded") {
      const message = prediction.error || `El procesamiento terminó con estado: ${prediction.status || "desconocido"}.`;
      return res.status(502).json({ error: String(message) });
    }
    let output = prediction.output;
    if (Array.isArray(output)) output = output[0];
    if (output && typeof output === "object" && typeof output.url === "function") output = output.url();
    if (typeof output !== "string") return res.status(502).json({ error: "La IA no devolvió una dirección de imagen válida." });
    res.json({ output });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error interno al procesar la fotografía. Inténtalo de nuevo." });
  }
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`ALEJO AI PHOTO disponible en http://localhost:${port}`));
