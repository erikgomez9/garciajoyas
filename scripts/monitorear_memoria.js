#!/usr/bin/env node
/**
 * Script para monitorear el uso de memoria del bot
 */
import { getDatabaseConnection } from '../src/database/connection.js';
import mongoose from 'mongoose';

async function monitorearMemoria() {
    const usage = process.memoryUsage();
    const mb = (bytes) => Math.round(bytes / 1024 / 1024 * 100) / 100;
    
    console.log('\n═══════════════════════════════════════════════════════');
    console.log('📊 MONITOREO DE MEMORIA');
    console.log('═══════════════════════════════════════════════════════\n');
    
    console.log('💾 Uso de memoria del proceso:');
    console.log(`   RSS (Resident Set Size): ${mb(usage.rss)} MB`);
    console.log(`   Heap Used: ${mb(usage.heapUsed)} MB`);
    console.log(`   Heap Total: ${mb(usage.heapTotal)} MB`);
    console.log(`   External: ${mb(usage.external)} MB\n`);
    
    // Estadísticas de MongoDB
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        const stats = await db.stats();
        console.log('🗄️  Estadísticas de MongoDB:');
        console.log(`   Colecciones: ${stats.collections}`);
        console.log(`   Datos: ${mb(stats.dataSize)} MB`);
        console.log(`   Índices: ${mb(stats.indexSize)} MB`);
        console.log(`   Almacenamiento: ${mb(stats.storageSize)} MB\n`);
        
        // Contar sesiones
        const sessionCount = await db.collection('user_sessions').countDocuments();
        console.log(`📝 Sesiones activas en BD: ${sessionCount}`);
        
        // Contar productos
        const productCount = await db.collection('jewelries').countDocuments();
        console.log(`💎 Productos en BD: ${productCount}\n`);
        
    } catch (error) {
        console.error('❌ Error obteniendo estadísticas:', error.message);
    }
    
    console.log('═══════════════════════════════════════════════════════\n');
    
    process.exit(0);
}

monitorearMemoria().catch(err => {
    console.error('Error:', err);
    process.exit(1);
});










