import pkg from 'whatsapp-web.js';
const { Client, LocalAuth } = pkg;
import qrcode from 'qrcode-terminal';
import dotenv from 'dotenv';
import { handleMessage } from './whatsapp/messageHandler.js';
import { logger } from './utils/logger.js';
import { startCatalogServer } from './web/catalogServer.js';
import { requestStoreActivation } from './utils/storeActivation.js';

dotenv.config();

// Iniciar servidor de catálogos web
startCatalogServer();

const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const client = new Client({
    authStrategy: new LocalAuth({
        dataPath: '.wwebjs_auth',
        clientId: 'whatsapp-joyeria-bot' // ID fijo para mantener la misma sesión
    }),
    // Configuración para mantener sesión persistente
    restartOnAuthFail: false, // No reiniciar si falla la autenticación
    takeoverOnConflict: false, // No tomar control si hay otra sesión
    takeoverTimeoutMs: 0, // Sin timeout para tomar control
    puppeteer: {
        headless: true,
        executablePath: chromePath,
        args: [
            // Argumentos básicos de seguridad
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--no-first-run',
            '--disable-extensions',
            // Optimizaciones de memoria (sin duplicados)
            '--disable-background-networking',
            '--disable-background-timer-throttling',
            '--disable-backgrounding-occluded-windows',
            '--disable-breakpad',
            '--disable-client-side-phishing-detection',
            '--disable-component-update',
            '--disable-default-apps',
            '--disable-domain-reliability',
            '--disable-features=TranslateUI',
            '--disable-hang-monitor',
            '--disable-ipc-flooding-protection',
            '--disable-notifications',
            '--disable-offer-store-unmasked-wallet-cards',
            '--disable-popup-blocking',
            '--disable-print-preview',
            '--disable-prompt-on-repost',
            '--disable-renderer-backgrounding',
            '--disable-speech-api',
            '--disable-sync',
            '--disable-tab-for-desktop-share',
            '--disable-translate',
            '--disable-wake-on-wifi',
            '--hide-scrollbars',
            '--ignore-gpu-blacklist',
            '--metrics-recording-only',
            '--mute-audio',
            '--no-default-browser-check',
            '--no-pings',
            '--no-zygote',
            '--disable-software-rasterizer',
            '--disable-web-security',
            '--disable-features=VizDisplayCompositor',
            '--memory-pressure-off',
            // IMPORTANTE: --single-process puede causar problemas, comentado por ahora
            // '--single-process', // Descomentar solo si no hay problemas de estabilidad
            // Límites de memoria (solo para V8, Node usa --max-old-space-size en el comando)
            '--js-flags=--max-old-space-size=512'
        ]
    },
    // Configuración adicional para reducir memoria
    webVersionCache: {
        type: 'remote',
        remotePath: 'https://raw.githubusercontent.com/wppconnect-team/wa-version/main/html/2.2413.51-beta.html'
    }
});

// Exponer cliente globalmente para que otros módulos (como el catálogo web)
// puedan enviar notificaciones de pedidos a las tiendas por WhatsApp
// (se usa con seguridad verificando que exista antes de enviar).
global.whatsappClient = client;
globalThis.whatsappClient = client;

// Generar QR para escanear
let qrGenerated = false;
let qrShown = false; // solo para logs, ya no bloquea la impresión de nuevos QR

client.on('qr', (qr) => {
    try {
        clearTimeout(initTimeout);
        qrGenerated = true;
        qrShown = true;
        
        // Mostrar el QR de forma más visible (sin limpiar pantalla para que sea visible)
        console.log('\n\n\n');
        console.log('═══════════════════════════════════════════════════════');
        console.log('📱          ESCANEA ESTE CÓDIGO QR CON WHATSAPP        ');
        console.log('═══════════════════════════════════════════════════════');
        console.log('\n');
        console.log('💡 IMPORTANTE: Escanea este QR UNA SOLA VEZ');
        console.log('💡 La sesión se guardará y NO necesitarás escanear de nuevo');
        console.log('\n');
        console.log('═══════════════════════════════════════════════════════');
        console.log('                    CÓDIGO QR                          ');
        console.log('═══════════════════════════════════════════════════════');
        console.log('\n');
        if (qrGenerated) {
            console.log('🔄 Se ha generado / actualizado el código QR. Si el anterior falló, intenta con este nuevo.\n');
        }
        
        // Generar QR en tamaño pequeño con manejo de errores
        try {
            qrcode.generate(qr, { small: true });
        } catch (qrError) {
            console.error('❌ Error al generar QR:', qrError.message);
            console.log('\n📱 Código QR (texto):');
            console.log(qr);
            console.log('\n💡 Copia este código y úsalo en WhatsApp Web');
        }
        
        console.log('\n');
        console.log('═══════════════════════════════════════════════════════');
        console.log('💡 INSTRUCCIONES:');
        console.log('   1. Abre WhatsApp en tu teléfono');
        console.log('   2. Ve a Configuración → Dispositivos vinculados');
        console.log('   3. Toca "Vincular un dispositivo"');
        console.log('   4. Escanea el código QR de arriba');
        console.log('   5. ✅ Después de esto, NO necesitarás escanear de nuevo');
        console.log('═══════════════════════════════════════════════════════');
        console.log('\n');
    } catch (error) {
        console.error('❌ Error en evento QR:', error);
        console.log('💡 El QR se regenerará automáticamente...');
    }
});

// Evento cuando está autenticando
client.on('authenticated', () => {
    console.log('✅ Autenticación exitosa');
});

// Evento cuando falla la autenticación
client.on('auth_failure', (msg) => {
    clearTimeout(initTimeout);
    console.error('❌ Error de autenticación:', msg);
    console.log('💡 Intenta eliminar la carpeta .wwebjs_auth y reiniciar');
    process.exit(1);
});

// Cliente listo
client.on('ready', async () => {
    console.log('\n');
    console.log('═══════════════════════════════════════════════════════');
    console.log('✅ Cliente de WhatsApp conectado y listo!');
    console.log('🤖 Chatbot de joyería activo');
    console.log('💾 Sesión guardada - NO necesitarás escanear QR de nuevo');
    console.log('═══════════════════════════════════════════════════════');
    console.log('\n');
    qrShown = false; // Reset para futuras reconexiones
    
    // Solicitar activación de tiendas SOLO si Cloud API está configurado
    // Si Cloud API no está configurado, las notificaciones funcionarán automáticamente
    // si las tiendas ya tienen conversaciones previas con el bot
    try {
        const { isConfigured: isCloudAPIConfigured } = await import('./services/whatsappCloudAPI.js');
        if (isCloudAPIConfigured()) {
            console.log('📤 Intentando activar tiendas vía Cloud API...');
            await requestStoreActivation(client);
        } else {
            console.log('ℹ️  Cloud API no configurado. Omitiendo activación automática.');
            console.log('💡 Si las tiendas ya tienen conversaciones, las notificaciones funcionarán automáticamente.');
        }
    } catch (error) {
        console.error('⚠️ Error al solicitar activación de tiendas:', error.message);
        // No es crítico, continuar normalmente
    }
});

// Manejar mensajes entrantes
client.on('message', async (message) => {
    // Ignorar mensajes propios
    if (message.fromMe) return;
    
    // Ignorar grupos (opcional, puedes cambiar esto)
    const chat = await message.getChat();
    if (chat.isGroup) return;
    
    try {
        await handleMessage(message, client);
    } catch (error) {
        logger.error('Error al procesar mensaje', { error: error.message, stack: error.stack, userId: message.from });
        console.error('Error al procesar mensaje:', error);
        await message.reply('❌ Lo siento, ocurrió un error al procesar tu mensaje. Por favor intenta de nuevo.');
    }
});

// Manejar errores
client.on('auth_failure', (msg) => {
    console.error('❌ Error de autenticación:', msg);
    process.exit(1);
});

client.on('disconnected', (reason) => {
    logger.warn('Cliente desconectado', { reason });
    console.log('⚠️ Cliente desconectado:', reason);
    
    // Si la razón es "NAVIGATION" o "CONFLICT", no reconectar automáticamente
    // para evitar regenerar QR innecesariamente
    if (reason === 'NAVIGATION' || reason === 'CONFLICT') {
        console.log('⚠️ Desconexión por navegación o conflicto. Verifica tu conexión.');
        console.log('💡 La sesión está guardada, reinicia el bot cuando sea necesario.');
        return;
    }
    
    console.log('🔄 Intentando reconectar automáticamente...');
    console.log('💡 La sesión está guardada, NO necesitarás escanear QR de nuevo');
    
    // Intentar reconectar después de 5 segundos
    setTimeout(async () => {
        try {
            logger.info('Intentando reconectar...');
            await client.initialize();
        } catch (error) {
            logger.error('Error al reconectar', { error: error.message });
            console.log('❌ Error al reconectar. Reinicia manualmente el chatbot.');
            console.log('💡 NO elimines .wwebjs_auth - tu sesión está guardada ahí');
        }
    }, 5000);
});

client.on('loading_screen', (percent, message) => {
    console.log(`⏳ Cargando: ${percent}% - ${message}`);
});

// Manejar errores no capturados
process.on('unhandledRejection', (error) => {
    console.error('❌ Error no manejado:', error);
});

// Monitoreo de memoria cada 5 minutos con límites más estrictos
setInterval(() => {
    const usage = process.memoryUsage();
    const mb = (bytes) => Math.round(bytes / 1024 / 1024 * 100) / 100;
    
    console.log('\n📊 Uso de memoria:');
    console.log(`   RSS: ${mb(usage.rss)} MB`);
    console.log(`   Heap Used: ${mb(usage.heapUsed)} MB`);
    console.log(`   Heap Total: ${mb(usage.heapTotal)} MB`);
    console.log(`   External: ${mb(usage.external)} MB\n`);
    
    // Límites más estrictos para Mac
    if (usage.heapUsed > 300 * 1024 * 1024) { // > 300 MB (reducido de 500)
        console.warn('⚠️  Uso de memoria alto. Forzando garbage collection...');
        if (global.gc) {
            global.gc();
            console.log('✅ Garbage collection ejecutado');
        } else {
            console.warn('⚠️  Garbage collection no disponible. Ejecuta con: node --expose-gc src/index.js');
        }
    }
    
    if (usage.rss > 800 * 1024 * 1024) { // > 800 MB RSS
        console.error('❌ Uso de memoria RSS muy alto. Considera reiniciar el bot.');
    }
}, 5 * 60 * 1000); // Cada 5 minutos

// Forzar garbage collection periódicamente (cada 10 minutos)
setInterval(() => {
    if (global.gc) {
        global.gc();
        console.log('🧹 Garbage collection automático ejecutado');
    }
}, 10 * 60 * 1000);

// Inicializar cliente
console.log('\n🚀 Iniciando chatbot de WhatsApp...\n');
console.log('⏳ Inicializando WhatsApp Web...\n');
console.log('💡 Esto puede tardar 30-60 segundos la primera vez (descarga Chromium)\n');

// Agregar mensajes de progreso
let progressInterval = setInterval(() => {
    process.stdout.write('.');
}, 2000);

// Agregar timeout para detectar si se queda colgado
const initTimeout = setTimeout(() => {
    clearInterval(progressInterval);
    console.log('\n\n⚠️ La inicialización está tardando más de lo esperado...');
    console.log('💡 Esto es normal la primera vez (descarga Chromium)');
    console.log('💡 Espera hasta 60 segundos más...\n');
}, 15000);

const longTimeout = setTimeout(() => {
    clearInterval(progressInterval);
    console.log('\n\n❌ La inicialización está tardando demasiado.');
    console.log('💡 Intenta:');
    console.log('   1. Detener el proceso (Ctrl+C)');
    console.log('   2. Eliminar: rm -rf .wwebjs_auth');
    console.log('   3. Reiniciar: npm start\n');
}, 90000);

client.on('qr', () => {
    clearInterval(progressInterval);
    clearTimeout(initTimeout);
    clearTimeout(longTimeout);
    process.stdout.write('\n');
});

client.on('ready', async () => {
    clearInterval(progressInterval);
    clearTimeout(initTimeout);
    clearTimeout(longTimeout);
});

client.initialize().catch((error) => {
    clearInterval(progressInterval);
    clearTimeout(initTimeout);
    clearTimeout(longTimeout);
    console.error('\n❌ Error al inicializar WhatsApp:', error);
    console.log('\n💡 Soluciones:');
    console.log('   1. Verifica tu conexión a internet');
    console.log('   2. Elimina: rm -rf .wwebjs_auth');
    console.log('   3. Reinicia: npm start\n');
    process.exit(1);
});

