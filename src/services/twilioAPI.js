/**
 * Servicio para enviar mensajes de WhatsApp usando Twilio API
 * 
 * Requiere:
 * - Cuenta de Twilio
 * - Account SID
 * - Auth Token
 * - Número de WhatsApp de Twilio (formato: whatsapp:+14155238886)
 */

import twilio from 'twilio';
import dotenv from 'dotenv';

dotenv.config();

const ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
const AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const TWILIO_WHATSAPP_NUMBER = process.env.TWILIO_WHATSAPP_NUMBER; // Formato: whatsapp:+14155238886

let twilioClient = null;

/**
 * Inicializa el cliente de Twilio
 * @returns {twilio.Twilio|null}
 */
function getTwilioClient() {
    if (!ACCOUNT_SID || !AUTH_TOKEN) {
        return null;
    }
    
    if (!twilioClient) {
        twilioClient = twilio(ACCOUNT_SID, AUTH_TOKEN);
    }
    
    return twilioClient;
}

/**
 * Normaliza un número de teléfono al formato de Twilio (whatsapp:+521234567890)
 * @param {string} phone - Número de teléfono
 * @returns {string} - Número normalizado en formato Twilio
 */
function normalizePhoneNumber(phone) {
    // Remover caracteres no numéricos
    let normalized = String(phone).replace(/\D/g, '');
    
    // Si tiene 10 dígitos, asumir México (52)
    if (normalized.length === 10) {
        normalized = '52' + normalized;
    } else if (normalized.length === 11 && normalized.startsWith('1')) {
        // Si tiene 11 y empieza con 1, convertir a México
        normalized = '52' + normalized.substring(1);
    } else if (normalized.length === 13 && normalized.startsWith('521')) {
        // Ya tiene formato correcto pero con 1 extra
        normalized = '52' + normalized.substring(2);
    } else if (normalized.length === 12 && normalized.startsWith('52')) {
        // Ya tiene formato correcto
        normalized = normalized;
    }
    
    // Asegurar que el formato final sea correcto
    if (normalized.length >= 12) {
        return `whatsapp:+${normalized}`;
    }
    
    // Si no se pudo normalizar, intentar con el formato original
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length >= 10) {
        return `whatsapp:+${cleaned}`;
    }
    
    throw new Error(`Número de teléfono inválido: ${phone}`);
}

/**
 * Verifica si Twilio está configurado correctamente
 * @returns {boolean}
 */
export function isConfigured() {
    // Permitir deshabilitar Twilio temporalmente usando variable de entorno
    if (process.env.DISABLE_TWILIO === 'true' || process.env.DISABLE_TWILIO === '1') {
        return false;
    }
    return !!(ACCOUNT_SID && AUTH_TOKEN && TWILIO_WHATSAPP_NUMBER);
}

/**
 * Envía un mensaje de texto usando Twilio WhatsApp API
 * @param {string} to - Número de teléfono destino (con código de país, sin + ni @c.us)
 * @param {string} message - Mensaje a enviar
 * @returns {Promise<Object>} - Respuesta de la API
 */
export async function sendTextMessage(to, message) {
    if (!isConfigured()) {
        throw new Error('Twilio no está configurado. Verifica las variables de entorno: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN y TWILIO_WHATSAPP_NUMBER');
    }
    
    const client = getTwilioClient();
    if (!client) {
        throw new Error('No se pudo inicializar el cliente de Twilio');
    }
    
    try {
        const normalizedTo = normalizePhoneNumber(to);
        const fromNumber = TWILIO_WHATSAPP_NUMBER.startsWith('whatsapp:') 
            ? TWILIO_WHATSAPP_NUMBER 
            : `whatsapp:${TWILIO_WHATSAPP_NUMBER}`;
        
        const result = await client.messages.create({
            from: fromNumber,
            to: normalizedTo,
            body: message
        });
        
        return {
            success: true,
            messageId: result.sid,
            to: normalizedTo,
            status: result.status,
            response: result
        };
    } catch (error) {
        const errorMessage = error.message || 'Error desconocido';
        const errorCode = error.code;
        
        throw new Error(`Error enviando mensaje vía Twilio: ${errorMessage} (Código: ${errorCode})`);
    }
}

/**
 * Envía un mensaje con imagen usando Twilio WhatsApp API
 * @param {string} to - Número de teléfono destino
 * @param {string} imageUrl - URL de la imagen (debe ser accesible públicamente)
 * @param {string} caption - Texto descriptivo de la imagen
 * @returns {Promise<Object>} - Respuesta de la API
 */
export async function sendImageMessage(to, imageUrl, caption = '') {
    if (!isConfigured()) {
        throw new Error('Twilio no está configurado');
    }
    
    const client = getTwilioClient();
    if (!client) {
        throw new Error('No se pudo inicializar el cliente de Twilio');
    }
    
    try {
        const normalizedTo = normalizePhoneNumber(to);
        const fromNumber = TWILIO_WHATSAPP_NUMBER.startsWith('whatsapp:') 
            ? TWILIO_WHATSAPP_NUMBER 
            : `whatsapp:${TWILIO_WHATSAPP_NUMBER}`;
        
        const result = await client.messages.create({
            from: fromNumber,
            to: normalizedTo,
            mediaUrl: [imageUrl],
            body: caption || ''
        });
        
        return {
            success: true,
            messageId: result.sid,
            to: normalizedTo,
            status: result.status,
            response: result
        };
    } catch (error) {
        const errorMessage = error.message || 'Error desconocido';
        const errorCode = error.code;
        
        throw new Error(`Error enviando imagen vía Twilio: ${errorMessage} (Código: ${errorCode})`);
    }
}

/**
 * Verifica el estado de la configuración
 * @returns {Object} - Estado de la configuración
 */
export function getConfigurationStatus() {
    return {
        configured: isConfigured(),
        hasAccountSid: !!ACCOUNT_SID,
        hasAuthToken: !!AUTH_TOKEN,
        hasWhatsAppNumber: !!TWILIO_WHATSAPP_NUMBER,
        whatsAppNumber: TWILIO_WHATSAPP_NUMBER || 'No configurado'
    };
}

/**
 * Alias para compatibilidad con el código existente
 */
export const sendWhatsAppCloudMessage = sendTextMessage;




