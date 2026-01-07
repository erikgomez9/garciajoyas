// Sistema de logging estructurado
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOG_DIR = path.join(__dirname, '../../logs');
const LOG_LEVELS = {
    ERROR: 0,
    WARN: 1,
    INFO: 2,
    DEBUG: 3
};

// Crear directorio de logs si no existe
if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
}

/**
 * Obtiene el nombre del archivo de log del día
 */
function getLogFileName() {
    const today = new Date().toISOString().split('T')[0];
    return path.join(LOG_DIR, `chatbot-${today}.log`);
}

/**
 * Formatea el mensaje de log
 */
function formatLogMessage(level, message, data = null) {
    const timestamp = new Date().toISOString();
    const levelStr = level.toUpperCase().padEnd(5);
    let logMessage = `[${timestamp}] ${levelStr} - ${message}`;
    
    if (data) {
        logMessage += ` | Data: ${JSON.stringify(data)}`;
    }
    
    return logMessage;
}

/**
 * Escribe en el archivo de log
 */
function writeToFile(message) {
    try {
        const logFile = getLogFileName();
        fs.appendFileSync(logFile, message + '\n', 'utf8');
    } catch (error) {
        console.error('Error escribiendo en log:', error);
    }
}

/**
 * Logger principal
 */
class Logger {
    constructor() {
        this.level = process.env.LOG_LEVEL || 'INFO';
        this.levelNum = LOG_LEVELS[this.level] ?? LOG_LEVELS.INFO;
    }
    
    log(level, message, data = null) {
        const levelNum = LOG_LEVELS[level] ?? LOG_LEVELS.INFO;
        
        if (levelNum <= this.levelNum) {
            const logMessage = formatLogMessage(level, message, data);
            
            // Escribir en consola con colores
            const colors = {
                ERROR: '\x1b[31m', // Rojo
                WARN: '\x1b[33m',  // Amarillo
                INFO: '\x1b[36m',  // Cyan
                DEBUG: '\x1b[90m'  // Gris
            };
            const reset = '\x1b[0m';
            
            console.log(`${colors[level] || ''}${logMessage}${reset}`);
            
            // Escribir en archivo
            writeToFile(logMessage);
        }
    }
    
    error(message, data = null) {
        this.log('ERROR', message, data);
    }
    
    warn(message, data = null) {
        this.log('WARN', message, data);
    }
    
    info(message, data = null) {
        this.log('INFO', message, data);
    }
    
    debug(message, data = null) {
        this.log('DEBUG', message, data);
    }
}

export const logger = new Logger();
















