// Script para verificar la estructura de productos y tiendas en MongoDB
import { getDatabaseConnection } from '../src/database/connection.js';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

async function verificarProductos() {
    try {
        console.log('🔍 Conectando a MongoDB...\n');
        await getDatabaseConnection();
        const db = mongoose.connection.db;

        // 1. Verificar tiendas
        console.log('═══════════════════════════════════════════════════════');
        console.log('🏪 TIENDAS EN LA BASE DE DATOS');
        console.log('═══════════════════════════════════════════════════════\n');
        
        const stores = await db.collection('stores').find({}).toArray();
        console.log(`Total de tiendas: ${stores.length}\n`);
        
        stores.forEach((store, index) => {
            console.log(`${index + 1}. ID: ${store._id}`);
            console.log(`   Nombre: ${store.name || 'Sin nombre'}`);
            console.log(`   Dirección: ${store.address || 'Sin dirección'}`);
            console.log(`   Teléfono: ${store.phone || 'Sin teléfono'}`);
            console.log(`   Estado: ${store.status || 'Sin estado'}`);
            console.log('');
        });

        // 2. Verificar productos
        console.log('═══════════════════════════════════════════════════════');
        console.log('💎 PRODUCTOS EN LA BASE DE DATOS');
        console.log('═══════════════════════════════════════════════════════\n');
        
        const totalProducts = await db.collection('jewelries').countDocuments({});
        console.log(`Total de productos: ${totalProducts}\n`);

        // Verificar estructura de algunos productos
        const sampleProducts = await db.collection('jewelries').find({}).limit(5).toArray();
        
        if (sampleProducts.length > 0) {
            console.log('📋 Estructura de un producto de ejemplo:\n');
            console.log(JSON.stringify(sampleProducts[0], null, 2));
            console.log('\n');
        }

        // 3. Verificar cómo están relacionados los productos con las tiendas
        console.log('═══════════════════════════════════════════════════════');
        console.log('🔗 RELACIÓN PRODUCTOS - TIENDAS');
        console.log('═══════════════════════════════════════════════════════\n');

        for (const store of stores) {
            const storeId = store._id;
            const storeIdString = storeId.toString();
            
            // Buscar con ObjectId
            const productsWithObjectId = await db.collection('jewelries').countDocuments({
                store: storeId
            });
            
            // Buscar con string
            const productsWithString = await db.collection('jewelries').countDocuments({
                store: storeIdString
            });
            
            // Buscar productos sin tienda
            const productsWithoutStore = await db.collection('jewelries').countDocuments({
                $or: [
                    { store: null },
                    { store: { $exists: false } }
                ]
            });
            
            console.log(`Tienda: ${store.name} (ID: ${storeIdString})`);
            console.log(`  - Productos con store como ObjectId: ${productsWithObjectId}`);
            console.log(`  - Productos con store como String: ${productsWithString}`);
            console.log('');
        }
        
        // Buscar productos sin tienda
        const productsWithoutStore = await db.collection('jewelries').countDocuments({
            $or: [
                { store: null },
                { store: { $exists: false } }
            ]
        });
        
        console.log(`Productos sin tienda asignada: ${productsWithoutStore}\n`);

        // 4. Verificar tipos de datos del campo store
        console.log('═══════════════════════════════════════════════════════');
        console.log('📊 TIPOS DE DATOS DEL CAMPO "store"');
        console.log('═══════════════════════════════════════════════════════\n');
        
        const productsWithStore = await db.collection('jewelries').find({
            store: { $exists: true, $ne: null }
        }).limit(10).toArray();
        
        const storeTypes = new Set();
        productsWithStore.forEach(product => {
            if (product.store) {
                const type = product.store.constructor.name;
                storeTypes.add(type);
                console.log(`Producto: ${product.name || 'Sin nombre'}`);
                console.log(`  Campo store: ${JSON.stringify(product.store)}`);
                console.log(`  Tipo: ${type}`);
                console.log('');
            }
        });
        
        console.log(`Tipos encontrados en campo 'store': ${Array.from(storeTypes).join(', ')}\n`);

        // 5. Verificar estados de productos
        console.log('═══════════════════════════════════════════════════════');
        console.log('📊 ESTADOS DE PRODUCTOS');
        console.log('═══════════════════════════════════════════════════════\n');
        
        const statusCounts = await db.collection('jewelries').aggregate([
            {
                $group: {
                    _id: '$status',
                    count: { $sum: 1 }
                }
            }
        ]).toArray();
        
        statusCounts.forEach(stat => {
            console.log(`Estado "${stat._id || 'sin estado'}": ${stat.count} productos`);
        });
        
        console.log('\n✅ Verificación completada\n');
        
        process.exit(0);
    } catch (error) {
        console.error('❌ Error:', error);
        process.exit(1);
    }
}

verificarProductos();













