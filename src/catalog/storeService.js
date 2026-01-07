// Servicio para gestionar tiendas
import { getDatabaseConnection } from '../database/connection.js';
import mongoose from 'mongoose';

/**
 * Obtiene todas las tiendas activas
 */
export async function getAllStores() {
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        const stores = await db.collection('stores')
            .find({ isActive: true })
            .sort({ name: 1 })
            .toArray();
        
        return stores.map(store => ({
            id: store._id.toString(),
            name: store.name,
            address: store.address || '',
            phone: store.phone || '',
            identifier: store.identifier || null
        }));
    } catch (error) {
        console.error('Error al obtener tiendas:', error);
        return [];
    }
}

/**
 * Obtiene una tienda por ID
 */
export async function getStoreById(storeId) {
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        const store = await db.collection('stores').findOne({ 
            _id: new mongoose.Types.ObjectId(storeId),
            isActive: true 
        });
        
        if (!store) return null;
        
        return {
            id: store._id.toString(),
            name: store.name,
            address: store.address || '',
            phone: store.phone || '',
            identifier: store.identifier || null
        };
    } catch (error) {
        console.error('Error al obtener tienda:', error);
        return null;
    }
}

/**
 * Busca una tienda por nombre o identificador
 */
export async function findStoreByNameOrId(searchTerm) {
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        // Intentar buscar por identificador numérico
        if (!isNaN(searchTerm)) {
            const store = await db.collection('stores').findOne({
                identifier: parseInt(searchTerm),
                isActive: true
            });
            if (store) {
                return {
                    id: store._id.toString(),
                    name: store.name,
                    address: store.address || '',
                    phone: store.phone || '',
                    identifier: store.identifier || null
                };
            }
        }
        
        // Buscar por nombre (case-insensitive)
        const store = await db.collection('stores').findOne({
            name: { $regex: searchTerm, $options: 'i' },
            isActive: true
        });
        
        if (store) {
            return {
                id: store._id.toString(),
                name: store.name,
                address: store.address || '',
                phone: store.phone || '',
                identifier: store.identifier || null
            };
        }
        
        return null;
    } catch (error) {
        console.error('Error al buscar tienda:', error);
        return null;
    }
}





















