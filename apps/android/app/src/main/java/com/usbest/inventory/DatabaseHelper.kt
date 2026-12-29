package com.usbest.inventory

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

class DatabaseHelper(context: Context) : SQLiteOpenHelper(context, "ubw_inventory.db", null, 1) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE IF NOT EXISTS products (
                id TEXT PRIMARY KEY,
                spu_code TEXT NOT NULL,
                name TEXT NOT NULL,
                category TEXT,
                sku TEXT,
                image_url TEXT,
                description TEXT,
                cost_price REAL DEFAULT 0,
                sale_price REAL NOT NULL,
                stock INTEGER DEFAULT 0,
                min_stock INTEGER DEFAULT 0,
                is_active INTEGER DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)

        db.execSQL("""
            CREATE TABLE IF NOT EXISTS sales (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                total_amount REAL NOT NULL,
                currency TEXT DEFAULT 'USD',
                payment_method TEXT,
                payment_reference TEXT,
                customer_name TEXT,
                customer_phone TEXT,
                status TEXT DEFAULT 'completed',
                created_at TEXT NOT NULL,
                synced_at TEXT,
                device_id TEXT
            )
        """)

        db.execSQL("""
            CREATE TABLE IF NOT EXISTS sale_items (
                id TEXT PRIMARY KEY,
                sale_id TEXT NOT NULL,
                product_id TEXT,
                variant_id TEXT,
                product_name_snapshot TEXT NOT NULL,
                price_snapshot REAL NOT NULL,
                quantity INTEGER NOT NULL,
                subtotal REAL NOT NULL
            )
        """)

        db.execSQL("""
            CREATE TABLE IF NOT EXISTS stock_movements (
                id TEXT PRIMARY KEY,
                product_id TEXT NOT NULL,
                variant_id TEXT,
                movement_type TEXT NOT NULL,
                quantity_change INTEGER NOT NULL,
                reason TEXT,
                user_id TEXT,
                created_at TEXT NOT NULL,
                synced_at TEXT
            )
        """)

        db.execSQL("""
            CREATE TABLE IF NOT EXISTS sync_queue (
                id TEXT PRIMARY KEY,
                entity_type TEXT NOT NULL,
                entity_id TEXT NOT NULL,
                action TEXT NOT NULL,
                payload TEXT NOT NULL,
                created_at TEXT NOT NULL,
                attempts INTEGER DEFAULT 0,
                last_error TEXT
            )
        """)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Migraciones futuras aquí
    }
}
