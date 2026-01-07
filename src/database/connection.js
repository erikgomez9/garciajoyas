// Conexión a MongoDB
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

let isConnected = false;

/**
 * Conecta a MongoDB
 * Configura las variables de entorno en .env:
 * - MONGODB_URI: cadena de conexión completa
 *   Ejemplo: mongodb://localhost:27017/joyeria
 *   O: mongodb+srv://user:pass@cluster.mongodb.net/joyeria
 */
export async function getDatabaseConnection() {
    if (isConnected && mongoose.connection.readyState === 1) {
        return mongoose.connection;
    }
    
    try {
        const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/joyeria';
        
        await mongoose.connect(mongoUri, {
            // Opciones recomendadas (Mongoose 6+ las tiene por defecto)
        });
        
        isConnected = true;
        console.log('✅ Conectado a MongoDB');
        
        // Manejar eventos de conexión
        mongoose.connection.on('error', (err) => {
            console.error('❌ Error de MongoDB:', err);
            isConnected = false;
        });
        
        mongoose.connection.on('disconnected', () => {
            console.log('⚠️ Desconectado de MongoDB');
            isConnected = false;
        });
        
        return mongoose.connection;
    } catch (error) {
        console.error('❌ Error al conectar a MongoDB:', error);
        isConnected = false;
        throw error;
    }
}

/**
 * Obtiene el modelo de Producto
 * Si tu colección tiene otro nombre o estructura, ajusta esto
 */
export function getProductModel() {
    // Si ya existe el modelo, devolverlo
    if (mongoose.models.Producto) {
        return mongoose.models.Producto;
    }
    
    // Esquema adaptado a la estructura de jewelries
    const productSchema = new mongoose.Schema({
        name: String,
        individualPrice: Number,
        wholesalePrice: Number,
        category: String,
        subcategory: String,
        description: String,
        images: [String], // Array de strings (base64 o URLs)
        stock: Number,
        minStock: Number,
        material: String,
        weight: Number,
        status: String,
        featured: Boolean,
        sku: String,
        barcode: String,
        tags: [String],
        supplier: Object,
        warranty: Object,
        location: String
    }, {
        collection: 'jewelries', // Nombre de tu colección en MongoDB
        strict: false // Permite campos adicionales que no están en el esquema
    });
    
    return mongoose.model('Producto', productSchema);
}
