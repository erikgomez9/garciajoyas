// Import dependencies
require('dotenv').config();
const express = require('express');
const axios = require('axios');

// Create an Express app
const app = express();

// Middleware to parse JSON bodies
app.use(express.json());

// Configuration
const port = process.env.PORT || 3000;
const verifyToken = process.env.VERIFY_TOKEN;
const userToken = process.env.USER_TOKEN;
const phoneNumberId = process.env.PHONE_NUMBER_ID || ''; // ID del número de teléfono de WhatsApp Business
const wabaId = process.env.WABA_ID || ''; // WhatsApp Business Account ID

// Debug logs para verificar variables de entorno
console.log('🔧 Environment Variables Status:');
console.log(`  - PORT: ${port}`);
console.log(`  - VERIFY_TOKEN: ${verifyToken ? '✅ Set' : '❌ Missing'}`);
console.log(`  - USER_TOKEN: ${userToken ? '✅ Set' : '❌ Missing'}`);
console.log(`  - PHONE_NUMBER_ID: ${phoneNumberId ? '✅ Set' : '❌ Missing'}`);
console.log(`  - WABA_ID: ${wabaId ? '✅ Set' : '❌ Missing'}`);

if (!verifyToken) {
  console.warn('WARNING: VERIFY_TOKEN environment variable is not set');
}
if (!userToken) {
  console.warn('WARNING: USER_TOKEN environment variable is not set');
}

// Function to send WhatsApp message
async function sendWhatsAppMessage(to, message) {
  if (!userToken || !phoneNumberId) {
    console.error('Missing USER_TOKEN or PHONE_NUMBER_ID');
    return;
  }

  try {
    const response = await axios.post(
      `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
      {
        messaging_product: 'whatsapp',
        to: to,
        text: { body: message }
      },
      {
        headers: {
          'Authorization': `Bearer ${userToken}`,
          'Content-Type': 'application/json'
        }
      }
    );
    console.log('Message sent successfully:', response.data);
    return response.data;
  } catch (error) {
    console.error('Error sending message:', error.response?.data || error.message);
  }
}

// Route for GET requests
app.get('/', (req, res) => {
  const { 'hub.mode': mode, 'hub.challenge': challenge, 'hub.verify_token': token } = req.query;

  // Webhook verification
  if (mode === 'subscribe' && token === verifyToken) {
    console.log('WEBHOOK VERIFIED');
    res.status(200).send(challenge);
  } 
  // Normal browser visit
  else if (!mode && !challenge && !token) {
    res.status(200).send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>García Joyas - WhatsApp Bot</title>
        <style>
          body { font-family: Arial; text-align: center; padding: 50px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; }
          h1 { font-size: 3em; margin: 0; }
          p { font-size: 1.2em; }
          .status { background: rgba(255,255,255,0.2); padding: 20px; border-radius: 10px; display: inline-block; margin-top: 30px; }
        </style>
      </head>
      <body>
        <h1>💎 García Joyas</h1>
        <p>WhatsApp Bot API</p>
        <div class="status">
          <p>✅ Webhook activo y funcionando</p>
          <p>🤖 Bot de respuestas automáticas operativo</p>
        </div>
      </body>
      </html>
    `);
  }
  // Invalid webhook verification
  else {
    res.status(403).end();
  }
});

// Route for POST requests (webhook events)
app.post('/', async (req, res) => {
  const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
  console.log(`\n\nWebhook received ${timestamp}\n`);
  console.log(JSON.stringify(req.body, null, 2));

  // Process incoming WhatsApp messages
  try {
    const entry = req.body.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;
    const messages = value?.messages;

    if (messages && messages.length > 0) {
      const message = messages[0];
      const from = message.from; // Phone number of sender
      const messageBody = message.text?.body;
      const messageType = message.type;

      console.log(`\n📩 Message from ${from}: ${messageBody}`);

      // Auto-reply to text messages
      if (messageType === 'text' && messageBody) {
        const reply = `¡Hola! Gracias por contactar a García Joyas. 💎\n\nRecibimos tu mensaje: "${messageBody}"\n\n¿En qué podemos ayudarte?`;
        await sendWhatsAppMessage(from, reply);
      }
    }
  } catch (error) {
    console.error('Error processing webhook:', error);
  }

  res.status(200).end();
});

// Start the server
app.listen(port, () => {
  console.log(`\nListening on port ${port}\n`);
});