/**
 * Script para verificar la configuración de Meta WhatsApp Cloud API
 * Ejecuta: node scripts/check_cloud_api_config.js
 */

import dotenv from 'dotenv';
import { isConfigured } from '../src/services/whatsappCloudAPI.js';

dotenv.config();

console.log('\n🔍 Verificando configuración de Meta WhatsApp Cloud API...\n');

const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN;
const API_URL = process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v18.0';

console.log('Variables de entorno encontradas:');
console.log(`  WHATSAPP_PHONE_NUMBER_ID: ${PHONE_NUMBER_ID ? '✅ Configurado (' + PHONE_NUMBER_ID + ')' : '❌ No configurado'}`);
console.log(`  WHATSAPP_ACCESS_TOKEN: ${ACCESS_TOKEN ? '✅ Configurado (' + ACCESS_TOKEN.substring(0, 20) + '...)' : '❌ No configurado'}`);
console.log(`  WHATSAPP_API_URL: ${API_URL}`);
console.log('');

if (isConfigured()) {
    console.log('✅ Meta WhatsApp Cloud API está CONFIGURADA y lista para usar');
    console.log('\n💡 El sistema usará Cloud API para enviar notificaciones a las tiendas.');
    console.log('   Si Cloud API falla, automáticamente hará fallback a WhatsApp Web.\n');
} else {
    console.log('❌ Meta WhatsApp Cloud API NO está configurada');
    console.log('\n📋 Para configurarla, agrega estas variables a tu archivo .env:\n');
    console.log('   WHATSAPP_PHONE_NUMBER_ID=tu_phone_number_id_aqui');
    console.log('   WHATSAPP_ACCESS_TOKEN=tu_access_token_aqui');
    console.log('   WHATSAPP_API_URL=https://graph.facebook.com/v18.0\n');
    console.log('📖 Guía completa: docs/META_CLOUD_API_SETUP.md\n');
    console.log('💡 Mientras tanto, el sistema usará WhatsApp Web (con activación de tiendas)\n');
}

process.exit(0);




