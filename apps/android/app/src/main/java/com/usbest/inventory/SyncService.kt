package com.usbest.inventory

import android.app.Service
import android.content.Intent
import android.os.IBinder

class SyncService : Service() {

    override fun onBind(intent: Intent?): IBinder? {
        return null
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Aquí se implementará la sincronización con la nube
        return START_STICKY
    }
}
