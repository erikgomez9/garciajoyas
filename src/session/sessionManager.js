// Gestor de sesiones para rastrear el estado de cada usuario
// Ahora con persistencia en MongoDB
import { getDatabaseConnection } from '../database/connection.js';
import mongoose from 'mongoose';

// Cache en memoria para acceso rápido
const userSessions = new Map();
const MAX_SESSIONS = 1000; // Límite máximo de sesiones en memoria
const MAX_SEARCH_HISTORY = 10; // Límite de búsquedas guardadas

/**
 * Obtiene o crea una sesión para un usuario (con persistencia en MongoDB)
 */
export async function getUserSession(userId) {
    // Primero verificar cache
    if (userSessions.has(userId)) {
    const session = userSessions.get(userId);
    session.lastInteraction = Date.now();
    return session;
}
    
    // Si no está en cache, intentar cargar de MongoDB
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        const sessionDoc = await db.collection('user_sessions').findOne({ userId });
        
        if (sessionDoc) {
            // Convertir _id a string y restaurar sesión (optimizado: no guardar catálogos completos)
            const session = {
                userId: sessionDoc.userId,
                selectedStore: sessionDoc.selectedStore,
                storeName: sessionDoc.storeName,
                lastInteraction: sessionDoc.lastInteraction || Date.now(),
                conversationState: sessionDoc.conversationState || 'idle',
                searchHistory: (sessionDoc.searchHistory || []).slice(0, MAX_SEARCH_HISTORY), // Limitar historial
                cart: sessionDoc.cart || [],
                // NO cargar currentCatalog completo - solo se carga bajo demanda
                currentCatalog: [],
                currentProductsMap: null, // No guardar en memoria
                currentCategory: sessionDoc.currentCategory || null,
                currentProduct: sessionDoc.currentProduct || null,
                categoryMap: null // No guardar en memoria
            };
            
            // Limitar tamaño del cache
            if (userSessions.size >= MAX_SESSIONS) {
                // Eliminar la sesión más antigua
                let oldestUserId = null;
                let oldestTime = Date.now();
                for (const [uid, sess] of userSessions.entries()) {
                    if (sess.lastInteraction < oldestTime) {
                        oldestTime = sess.lastInteraction;
                        oldestUserId = uid;
                    }
                }
                if (oldestUserId) {
                    userSessions.delete(oldestUserId);
                }
            }
            
            userSessions.set(userId, session);
            return session;
        }
    } catch (error) {
        console.error('Error cargando sesión de MongoDB:', error);
    }
    
    // Si no existe, crear nueva sesión
    const newSession = {
        userId,
        selectedStore: null,
        storeName: null,
        lastInteraction: Date.now(),
        conversationState: 'idle',
        searchHistory: [],
        cart: [],
        currentCatalog: [],
        currentProductsMap: null,
        currentCategory: null,
        currentProduct: null,
        categoryMap: null
    };
    
    userSessions.set(userId, newSession);
    
    // Guardar en MongoDB en segundo plano
    saveSessionToDB(userId, newSession).catch(err => 
        console.error('Error guardando sesión inicial:', err)
    );
    
    return newSession;
}

/**
 * Guarda la sesión en MongoDB
 */
async function saveSessionToDB(userId, session) {
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        await db.collection('user_sessions').updateOne(
            { userId },
            {
                $set: {
                    ...session,
                    updatedAt: new Date()
                }
            },
            { upsert: true }
        );
    } catch (error) {
        console.error('Error guardando sesión en MongoDB:', error);
    }
}

/**
 * Actualiza la sesión del usuario (con persistencia)
 */
export async function updateUserSession(userId, updates) {
    const session = await getUserSession(userId);
    
    // Limitar searchHistory si se actualiza
    if (updates.searchHistory && Array.isArray(updates.searchHistory)) {
        updates.searchHistory = updates.searchHistory.slice(0, MAX_SEARCH_HISTORY);
    }
    
    // No guardar catálogos completos en memoria - solo IDs si es necesario
    if (updates.currentCatalog && Array.isArray(updates.currentCatalog)) {
        // Solo guardar IDs, no objetos completos
        updates.currentCatalog = updates.currentCatalog.map(p => 
            typeof p === 'object' && p._id ? p._id.toString() : p
        ).slice(0, 100); // Máximo 100 IDs
    }
    
    // No guardar maps grandes en memoria
    if (updates.currentProductsMap) {
        updates.currentProductsMap = null; // No guardar en memoria
    }
    if (updates.categoryMap) {
        updates.categoryMap = null; // No guardar en memoria
    }
    
    Object.assign(session, updates);
    session.lastInteraction = Date.now();
    
    // Guardar en MongoDB en segundo plano (sin datos grandes)
    const sessionToSave = {
        ...session,
        currentCatalog: [], // No guardar catálogo completo en BD
        currentProductsMap: null,
        categoryMap: null
    };
    saveSessionToDB(userId, sessionToSave).catch(err => 
        console.error('Error actualizando sesión:', err)
    );
    
    return session;
}

/**
 * Limpia sesiones antiguas (más de 30 minutos sin actividad)
 */
export async function cleanOldSessions() {
    const now = Date.now();
    const thirtyMinutes = 30 * 60 * 1000; // Reducido a 30 minutos
    
    let cleaned = 0;
    
    // Limpiar cache en memoria
    for (const [userId, session] of userSessions.entries()) {
        if (now - session.lastInteraction > thirtyMinutes) {
            userSessions.delete(userId);
            cleaned++;
        }
    }
    
    // Si el cache sigue siendo muy grande, limpiar las más antiguas
    if (userSessions.size > MAX_SESSIONS) {
        const sessionsArray = Array.from(userSessions.entries())
            .sort((a, b) => a[1].lastInteraction - b[1].lastInteraction);
        
        const toRemove = userSessions.size - MAX_SESSIONS;
        for (let i = 0; i < toRemove; i++) {
            userSessions.delete(sessionsArray[i][0]);
            cleaned++;
        }
    }
    
    if (cleaned > 0) {
        console.log(`🧹 Limpiadas ${cleaned} sesiones antiguas del cache`);
    }
    
    // Limpiar en MongoDB
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        const cutoffTime = new Date(now - thirtyMinutes);
        const result = await db.collection('user_sessions').deleteMany({
            lastInteraction: { $lt: cutoffTime }
        });
        if (result.deletedCount > 0) {
            console.log(`🧹 Limpiadas ${result.deletedCount} sesiones antiguas de MongoDB`);
        }
    } catch (error) {
        console.error('Error limpiando sesiones antiguas:', error);
    }
}

/**
 * Resetea la sesión del usuario
 */
export async function resetUserSession(userId) {
    userSessions.delete(userId);
    
    // Eliminar de MongoDB
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        await db.collection('user_sessions').deleteOne({ userId });
    } catch (error) {
        console.error('Error reseteando sesión:', error);
    }
    
    return getUserSession(userId);
}

// Limpiar sesiones antiguas cada 15 minutos (más frecuente)
setInterval(() => {
    cleanOldSessions().catch(err => console.error('Error en limpieza automática:', err));
}, 15 * 60 * 1000); // Cada 15 minutos

// Limpieza inicial después de 1 minuto
setTimeout(() => {
    cleanOldSessions().catch(err => console.error('Error en limpieza inicial:', err));
}, 60 * 1000);

