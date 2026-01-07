import { getConfigurationStatus } from '../src/services/twilioAPI.js';
import dotenv from 'dotenv';

dotenv.config();

console.log('\n🔍 Verificando configuración de Twilio WhatsApp API...\n');

const status = getConfigurationStatus();

console.log('Variables de entorno encontradas:');
console.log(`  TWILIO_ACCOUNT_SID: ${status.hasAccountSid ? '✅ Configurado (' + process.env.TWILIO_ACCOUNT_SID.substring(0, 10) + '...)' : '❌ No configurado'}`);
console.log(`  TWILIO_AUTH_TOKEN: ${status.hasAuthToken ? '✅ Configurado (' + process.env.TWILIO_AUTH_TOKEN.substring(0, 10) + '...)' : '❌ No configurado'}`);
console.log(`  TWILIO_WHATSAPP_NUMBER: ${status.hasWhatsAppNumber ? '✅ Configurado (' + status.whatsAppNumber + ')' : '❌ No configurado'}`);

if (status.configured) {
    console.log('\n✅ Twilio está CONFIGURADA y lista para usar\n');
    console.log('💡 El sistema usará Twilio para enviar notificaciones.');
    console.log('   Si Twilio falla, automáticamente hará fallback a Meta Cloud API o WhatsApp Web.\n');
} else {
    console.log('\n❌ Twilio NO está configurada\n');
    console.log('📋 Para configurarla, agrega estas variables a tu archivo .env:\n');
    console.log('   TWILIO_ACCOUNT_SID=tu_account_sid_aqui');
    console.log('   TWILIO_AUTH_TOKEN=tu_auth_token_aqui');
    console.log('   TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886\n');
    console.log('📖 Guía completa: docs/TWILIO_SETUP.md\n');
    console.log('💡 Mientras tanto, el sistema usará Meta Cloud API o WhatsApp Web\n');
}




