// Búsqueda en catálogo usando MongoDB
import { getDatabaseConnection, getProductModel } from '../database/connection.js';

/**
 * Obtiene el catálogo completo de una tienda
 * @param {String} storeId - ID de la tienda
 * @param {Number} limit - Límite de productos (default: 50)
 * @returns {Array} Array de productos encontrados
 */
export async function getStoreCatalog(storeId, limit = 50) {
    try {
        await getDatabaseConnection();
        const mongoose = (await import('mongoose')).default;
        const db = mongoose.connection.db;
        
        // Buscar productos de la tienda específica usando la API nativa de MongoDB
        const query = {
            store: new mongoose.Types.ObjectId(storeId),
            status: { $ne: 'inactive' }
        };
        
        console.log(`🔍 Buscando productos para tienda: ${storeId}`);
        
        // Usar la colección directamente - obtener sin ordenamiento para evitar error de memoria
        let products = await db.collection('jewelries')
            .find(query)
            .limit(limit)
            .toArray();
        
        // Ordenar en memoria (más eficiente y evita error de MongoDB)
        products.sort((a, b) => {
            const catA = (a.category || '').toLowerCase();
            const catB = (b.category || '').toLowerCase();
            if (catA !== catB) return catA.localeCompare(catB);
            const nameA = (a.name || '').toLowerCase();
            const nameB = (b.name || '').toLowerCase();
            return nameA.localeCompare(nameB);
        });
        
        console.log(`✅ Productos encontrados: ${products.length}`);
        
        // Si no hay productos, también buscar productos sin tienda asignada
        if (products.length === 0) {
            console.log(`⚠️ No hay productos asignados a esta tienda, buscando productos sin tienda...`);
            products = await db.collection('jewelries')
                .find({
                    store: null,
                    status: { $ne: 'inactive' }
                })
                .limit(limit)
                .toArray();
            
            // Ordenar en memoria
            products.sort((a, b) => {
                const catA = (a.category || '').toLowerCase();
                const catB = (b.category || '').toLowerCase();
                if (catA !== catB) return catA.localeCompare(catB);
                const nameA = (a.name || '').toLowerCase();
                const nameB = (b.name || '').toLowerCase();
                return nameA.localeCompare(nameB);
            });
            
            console.log(`✅ Productos sin tienda encontrados: ${products.length}`);
        }
        
        return products;
    } catch (error) {
        console.error('Error al obtener catálogo de tienda:', error);
        return [];
    }
}

/**
 * Busca productos en el catálogo según la intención del usuario
 * @param {Object} intent - Objeto con type, category, productName, query
 * @param {String} storeId - ID de la tienda (opcional)
 * @returns {Array} Array de productos encontrados
 */
export async function searchCatalog(intent, storeId = null) {
    try {
        await getDatabaseConnection();
        const Producto = getProductModel();
        const mongoose = (await import('mongoose')).default;
        
        // Construir query de MongoDB
        const query = {};
        
        // Filtrar por tienda si está especificada
        if (storeId) {
            query.store = new mongoose.Types.ObjectId(storeId);
        }
        
        // Mapeo de categorías en español a inglés
        const categoryMap = {
            'anillos': 'ring',
            'anillo': 'ring',
            'collares': 'necklace',
            'collar': 'necklace',
            'pulseras': 'pulseras',
            'pulsera': 'pulseras',
            'pendientes': 'earrings',
            'pendiente': 'earrings',
            'aretes': 'earrings',
            'arete': 'earrings',
            'cadenas': 'cadena',
            'cadena': 'cadena',
            'esclavas': 'esclava',
            'esclava': 'esclava',
            'pulsos': 'pulso',
            'pulso': 'pulso',
            'charms': 'charm',
            'charm': 'charm'
        };
        
        // Filtrar por categoría si se especificó
        if (intent.category) {
            const mappedCategory = categoryMap[intent.category] || intent.category;
            query.category = { $regex: mappedCategory, $options: 'i' };
        }
        
        // Buscar por nombre de producto
        if (intent.productName) {
            query.$or = [
                { name: { $regex: intent.productName, $options: 'i' } },
                { description: { $regex: intent.productName, $options: 'i' } },
                { sku: { $regex: intent.productName, $options: 'i' } }
            ];
        }
        
        // Solo productos activos
        query.status = { $ne: 'inactive' };
        
        // Ejecutar búsqueda
        let products;
        if (Object.keys(query).length === 0 || (Object.keys(query).length === 1 && query.store)) {
            // Si no hay filtros (o solo filtro de tienda), obtener productos limitados
            products = await Producto.find(query).limit(10).exec();
        } else {
            products = await Producto.find(query).exec();
        }
        
        // Convertir documentos de Mongoose a objetos planos
        return products.map(p => p.toObject());
    } catch (error) {
        console.error('Error al buscar en catálogo:', error);
        return [];
    }
}

/**
 * Obtiene un producto específico por ID
 */
export async function getProductById(id) {
    try {
        await getDatabaseConnection();
        const Producto = getProductModel();
        
        // MongoDB usa _id por defecto, pero también puede buscar por id
        const product = await Producto.findById(id).exec();
        
        return product ? product.toObject() : null;
    } catch (error) {
        console.error('Error al obtener producto:', error);
        return null;
    }
}

/**
 * Obtiene todas las categorías disponibles
 */
export async function getCategories() {
    try {
        await getDatabaseConnection();
        const Producto = getProductModel();
        
        // Usar distinct para obtener categorías únicas
        const categories = await Producto.distinct('category').exec();
        
        return categories.filter(c => c != null); // Filtrar valores nulos
    } catch (error) {
        console.error('Error al obtener categorías:', error);
        return [];
    }
}

/**
 * Búsqueda avanzada con múltiples criterios
 */
export async function advancedSearch(filters) {
    try {
        await getDatabaseConnection();
        const Producto = getProductModel();
        
        const query = {};
        
        if (filters.categoria) {
            query.category = { $regex: filters.categoria, $options: 'i' };
        }
        
        if (filters.material) {
            query.material = { $regex: filters.material, $options: 'i' };
        }
        
        if (filters.precioMin || filters.precioMax) {
            query.individualPrice = {};
            if (filters.precioMin) query.individualPrice.$gte = filters.precioMin;
            if (filters.precioMax) query.individualPrice.$lte = filters.precioMax;
        }
        
        if (filters.disponible !== undefined) {
            if (filters.disponible) {
                query.stock = { $gt: 0 };
            } else {
                query.stock = { $lte: 0 };
            }
        }
        
        if (filters.searchText) {
            query.$or = [
                { name: { $regex: filters.searchText, $options: 'i' } },
                { description: { $regex: filters.searchText, $options: 'i' } },
                { sku: { $regex: filters.searchText, $options: 'i' } }
            ];
        }
        
        // Solo productos activos
        query.status = { $ne: 'inactive' };
        
        const products = await Producto.find(query).limit(20).exec();
        
        return products.map(p => p.toObject());
    } catch (error) {
        console.error('Error en búsqueda avanzada:', error);
        return [];
    }
}

/**
 * Obtiene todas las tiendas de la base de datos
 * @returns {Array} Array de tiendas con sus datos
 */
export async function getAllStores() {
    try {
        await getDatabaseConnection();
        const mongoose = (await import('mongoose')).default;
        const db = mongoose.connection.db;
        
        console.log(`🏪 Obteniendo todas las tiendas...`);
        
        // Buscar todas las tiendas activas
        const stores = await db.collection('stores')
            .find({ status: { $ne: 'inactive' } })
            .toArray();
        
        console.log(`✅ Tiendas encontradas: ${stores.length}`);
        
        // Mapear los datos para usarlos en el chatbot
        return stores.map(store => ({
            id: store._id.toString(),
            name: store.name || `Tienda ${store._id}`,
            address: store.address || 'Dirección no disponible',
            phone: store.phone || 'Teléfono no disponible',
            emoji: '📍'
        }));
    } catch (error) {
        console.error('❌ Error al obtener tiendas:', error);
        return [];
    }
}
