import { Handler } from "@netlify/functions";

const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID?.trim();
const PAYPAL_CLIENT_SECRET = process.env.PAYPAL_CLIENT_SECRET?.trim();
const PAYPAL_MODE = (process.env.PAYPAL_MODE || 'sandbox').toLowerCase();
const PAYPAL_BASE_URL = PAYPAL_MODE === 'live' 
  ? "https://api-m.paypal.com" 
  : "https://api-m.sandbox.paypal.com";

async function getPayPalAccessToken() {
  if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
    throw new Error("PayPal credentials not configured");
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
    throw new Error(`PayPal Auth Failed: ${data.error_description || data.error}`);
  }
  return data.access_token;
}

export const handler: Handler = async (event) => {
  const path = event.path.replace(/\/\.netlify\/functions\/api/, '');
  const method = event.httpMethod;

  try {
    // GET /api/config/paypal
    if (path === '/config/paypal' && method === 'GET') {
      return {
        statusCode: 200,
        body: JSON.stringify({ clientId: PAYPAL_CLIENT_ID, mode: PAYPAL_MODE }),
      };
    }

    // POST /api/paypal/create-order
    if (path === '/paypal/create-order' && method === 'POST') {
      const { amount } = JSON.parse(event.body || '{}');
      const accessToken = await getPayPalAccessToken();
      const response = await fetch(`${PAYPAL_BASE_URL}/v2/checkout/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [{ amount: { currency_code: "EUR", value: amount } }],
        }),
      });
      const data = await response.json();
      return { statusCode: response.status, body: JSON.stringify(data) };
    }

    // POST /api/paypal/capture-order
    if (path === '/paypal/capture-order' && method === 'POST') {
      const { orderId } = JSON.parse(event.body || '{}');
      const accessToken = await getPayPalAccessToken();
      const response = await fetch(`${PAYPAL_BASE_URL}/v2/checkout/orders/${orderId}/capture`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      });
      const data = await response.json();
      return { statusCode: response.status, body: JSON.stringify(data) };
    }

    return { statusCode: 404, body: JSON.stringify({ error: "Not Found" }) };
  } catch (error: any) {
    console.error("API Error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: error.message }),
    };
  }
};
