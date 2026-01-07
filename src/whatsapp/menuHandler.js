// Manejo de menús interactivos
import { getAllStores, findStoreByNameOrId } from '../catalog/storeService.js';
import { getUserSession, updateUserSession, resetUserSession as resetSession } from '../session/sessionManager.js';
import { getStoreCatalog } from '../catalog/catalogService.js';
import { formatStoreCatalog } from '../catalog/catalogFormatter.js';
import { saveCurrentCatalog } from '../orders/cartHandler.js';

/**
 * Formatea el menú de tiendas para mostrar al usuario
 */
export async function formatStoreMenu() {
    const stores = await getAllStores();
    
    if (stores.length === 0) {
        return {
            text: '😔 No hay tiendas disponibles en este momento.',
            stores: []
        };
    }
    
    let text = '🏪 *Nuestras Tiendas Disponibles*\n\n';
    text += 'Selecciona una tienda para ver su catálogo:\n\n';
    
    stores.forEach((store, index) => {
        const number = index + 1;
        text += `${number}. *${store.name}*`;
        if (store.address) {
            text += `\n   📍 ${store.address}`;
        }
        if (store.phone) {
            text += `\n   📞 ${store.phone}`;
        }
        text += '\n';
    });
    
    text += '\n💡 Escribe el *número* o el *nombre* de la tienda que deseas ver.\n';
    text += 'Ejemplo: "1" o "Tienda Principal"';
    
    return {
        text,
        stores
    };
}

/**
 * Procesa la selección de tienda del usuario y muestra su catálogo
 */
export async function handleStoreSelection(userId, message) {
    const stores = await getAllStores();
    let selectedStore = null;
    
    // Intentar encontrar por número
    const number = parseInt(message.trim());
    if (!isNaN(number) && number > 0 && number <= stores.length) {
        selectedStore = stores[number - 1];
    } else {
        // Intentar encontrar por nombre
        selectedStore = await findStoreByNameOrId(message.trim());
    }
    
    if (selectedStore) {
        // Actualizar sesión
        updateUserSession(userId, {
            selectedStore: selectedStore.id,
            storeName: selectedStore.name,
            conversationState: 'browsing'
        });
        
        // Obtener catálogo de la tienda
        console.log(`🛍️ Obteniendo catálogo para tienda: ${selectedStore.name} (${selectedStore.id})`);
        const products = await getStoreCatalog(selectedStore.id, 200); // Aumentar límite
        
        console.log(`📦 Productos obtenidos: ${products.length}`);
        
        if (products.length === 0) {
            console.log(`⚠️ No se encontraron productos para la tienda ${selectedStore.name}`);
            console.log(`🔍 Intentando búsqueda alternativa...`);
            
            // Intentar búsqueda directa en MongoDB para debug
            try {
                const { getDatabaseConnection } = await import('../database/connection.js');
                const mongoose = (await import('mongoose')).default;
                await getDatabaseConnection();
                const db = mongoose.connection.db;
                
                const directSearch = await db.collection('jewelries').find({
                    store: new mongoose.Types.ObjectId(selectedStore.id),
                    status: { $ne: 'inactive' }
                }).limit(5).toArray();
                
                console.log(`🔍 Búsqueda directa encontró: ${directSearch.length} productos`);
                
                if (directSearch.length > 0) {
                    console.log(`✅ Hay productos, pero no se están retornando correctamente`);
                }
            } catch (err) {
                console.error('Error en búsqueda alternativa:', err);
            }
            
            return {
                success: true,
                store: selectedStore,
                message: `📋 *Catálogo de ${selectedStore.name}*\n\n` +
                        `😔 No se encontraron productos disponibles para esta tienda.\n\n` +
                        `💡 Intenta:\n` +
                        `• Escribir "cambiar tienda" para ver otra tienda\n` +
                        `• Buscar productos: "buscar anillos"\n` +
                        `• Ver todas las tiendas: "tiendas"\n\n` +
                        `⚠️ Si sabes que hay productos, verifica que estén asignados a esta tienda en el sistema.`,
                images: []
            };
        }
        
        // Ordenar productos igual que en el formateador (por categoría)
        const byCategory = {};
        products.forEach(product => {
            const category = product.category || 'Otros';
            if (!byCategory[category]) {
                byCategory[category] = [];
            }
            byCategory[category].push(product);
        });
        
        // Crear array ordenado (igual que en el formateador)
        const orderedProducts = [];
        for (const items of Object.values(byCategory)) {
            orderedProducts.push(...items); // Incluir todos los productos, no solo 10
        }
        
        const catalog = formatStoreCatalog(products, selectedStore.name);
        
        // Guardar catálogo ordenado en la sesión para poder hacer pedidos
        saveCurrentCatalog(userId, orderedProducts);
        
        console.log(`✅ Catálogo formateado y guardado: ${orderedProducts.length} productos`);
        
        return {
            success: true,
            store: selectedStore,
            message: catalog.text,
            images: catalog.images
        };
    }
    
    return {
        success: false,
        message: `❌ No encontré la tienda "${message}".\n\n` +
                `Por favor, escribe el *número* o el *nombre exacto* de una tienda de la lista.`
    };
}

/**
 * Verifica si el usuario necesita seleccionar una tienda
 */
export function needsStoreSelection(userId) {
    const session = getUserSession(userId);
    return !session.selectedStore;
}

/**
 * Obtiene la tienda seleccionada del usuario
 */
export function getSelectedStore(userId) {
    const session = getUserSession(userId);
    return {
        id: session.selectedStore,
        name: session.storeName
    };
}

/**
 * Resetea la selección de tienda
 */
export function resetStoreSelection(userId) {
    resetSession(userId);
    return getUserSession(userId);
}

