import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.use(express.json());

  // API Routes (Health check)
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", environment: process.env.NODE_ENV || 'development' });
  });

  // PayPal API Integration
  const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID?.trim();
  const PAYPAL_CLIENT_SECRET = process.env.PAYPAL_CLIENT_SECRET?.trim();
  const PAYPAL_MODE = (process.env.PAYPAL_MODE || 'sandbox').toLowerCase();
  const PAYPAL_BASE_URL = PAYPAL_MODE === 'live' 
    ? "https://api-m.paypal.com" 
    : "https://api-m.sandbox.paypal.com";

  console.log(`PayPal Integration: Mode=${PAYPAL_MODE}, URL=${PAYPAL_BASE_URL}`);

  async function getPayPalAccessToken() {
    if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
      throw new Error("PayPal credentials not configured in environment variables (PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET)");
    }
    const auth = Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`).toString("base64");
    const response = await fetch(`${PAYPAL_BASE_URL}/v1/oauth2/token`, {
      method: "POST",
      body: "grant_type=client_credentials",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
    });
    
    const data = await response.json() as any;
    if (!response.ok) {
      console.error("PayPal Auth Error:", data);
      throw new Error(`PayPal Auth Failed: ${data.error_description || data.error || response.statusText}`);
    }
    
    if (!data.access_token) {
      throw new Error("PayPal Auth succeeded but no access_token was returned");
    }
    
    return data.access_token;
  }

  app.get("/api/config/paypal", (req, res) => {
    res.json({ 
      clientId: PAYPAL_CLIENT_ID,
      mode: PAYPAL_MODE 
    });
  });

  app.post("/api/paypal/create-order", async (req, res) => {
    try {
      const { amount } = req.body;
      const accessToken = await getPayPalAccessToken();
      const response = await fetch(`${PAYPAL_BASE_URL}/v2/checkout/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [
            {
              amount: {
                currency_code: "EUR",
                value: amount,
              },
            },
          ],
        }),
      });
      
      const data = await response.json() as any;
      if (!response.ok) {
        console.error("PayPal API Error (Create Order):", data);
        return res.status(response.status).json(data);
      }
      res.json(data);
    } catch (error: any) {
      console.error("PayPal Create Order Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/paypal/capture-order", async (req, res) => {
    try {
      const { orderId } = req.body;
      const accessToken = await getPayPalAccessToken();
      const response = await fetch(`${PAYPAL_BASE_URL}/v2/checkout/orders/${orderId}/capture`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      });
      
      const data = await response.json() as any;
      if (!response.ok) {
        console.error("PayPal API Error (Capture Order):", data);
        return res.status(response.status).json(data);
      }
      res.json(data);
    } catch (error: any) {
      console.error("PayPal Capture Order Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    
    app.get("*", async (req, res, next) => {
      if (req.originalUrl.startsWith('/api')) return next();
      try {
        const template = fs.readFileSync(path.resolve(__dirname, "index.html"), "utf-8");
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ "Content-Type": "text/html" }).end(html);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distPath = path.join(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const PORT = 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
  });
}

startServer().catch(err => {
  console.error("Failed to start server:", err);
});
