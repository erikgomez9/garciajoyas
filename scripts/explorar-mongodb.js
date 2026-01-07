// Script para explorar tu MongoDB y ver la estructura
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

async function explorarMongoDB() {
    try {
        const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/joyeria';
        
        console.log('🔍 Conectando a MongoDB...');
        console.log('URI:', mongoUri.replace(/\/\/.*@/, '//***:***@')); // Ocultar credenciales
        
        await mongoose.connect(mongoUri);
        console.log('✅ Conectado!\n');
        
        // Obtener todas las colecciones
        const db = mongoose.connection.db;
        const collections = await db.listCollections().toArray();
        
        console.log('📚 Colecciones encontradas:');
        collections.forEach((col, index) => {
            console.log(`  ${index + 1}. ${col.name}`);
        });
        
        if (collections.length === 0) {
            console.log('  ⚠️ No se encontraron colecciones');
            await mongoose.disconnect();
            return;
        }
        
        // Explorar la primera colección (o la que tenga más documentos)
        let maxDocs = 0;
        let collectionToExplore = null;
        
        for (const col of collections) {
            const count = await db.collection(col.name).countDocuments();
            if (count > maxDocs) {
                maxDocs = count;
                collectionToExplore = col.name;
            }
        }
        
        console.log(`\n🔎 Explorando colección: "${collectionToExplore}" (${maxDocs} documentos)`);
        
        // Obtener un documento de ejemplo
        const sampleDoc = await db.collection(collectionToExplore).findOne();
        
        if (sampleDoc) {
            console.log('\n📄 Ejemplo de documento:');
            console.log(JSON.stringify(sampleDoc, null, 2));
            
            console.log('\n📋 Campos encontrados:');
            Object.keys(sampleDoc).forEach(key => {
                const value = sampleDoc[key];
                const type = Array.isArray(value) ? 'Array' : typeof value;
                console.log(`  • ${key}: ${type}${value !== null ? ` (${JSON.stringify(value).substring(0, 50)}...)` : ''}`);
            });
            
            // Contar documentos por categoría si existe
            if (sampleDoc.categoria || sampleDoc.category) {
                const categoriaField = sampleDoc.categoria ? 'categoria' : 'category';
                const categorias = await db.collection(collectionToExplore).distinct(categoriaField);
                console.log(`\n📂 Categorías encontradas (${categorias.length}):`);
                categorias.slice(0, 10).forEach(cat => console.log(`  • ${cat}`));
                if (categorias.length > 10) {
                    console.log(`  ... y ${categorias.length - 10} más`);
                }
            }
        } else {
            console.log('⚠️ La colección está vacía');
        }
        
        await mongoose.disconnect();
        console.log('\n✅ Exploración completada');
        
    } catch (error) {
        console.error('❌ Error:', error.message);
        if (error.message.includes('authentication')) {
            console.log('\n💡 Verifica tus credenciales en el archivo .env');
        } else if (error.message.includes('ECONNREFUSED')) {
            console.log('\n💡 Verifica que MongoDB esté corriendo');
        }
        process.exit(1);
    }
}

explorarMongoDB();





















