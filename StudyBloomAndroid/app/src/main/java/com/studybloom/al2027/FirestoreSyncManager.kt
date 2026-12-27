package com.studybloom.al2027

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

object FirestoreSyncManager {
    private const val PROJECT_ID = "theekshana-7286"
    private const val FIREBASE_WEB_KEY = "AIzaSyDCpGLiRoEGGxCi7e4o-8y9E1BrRwYk_y4"
    const val SYNC_ALARM_REQ_CODE = 990_300
    private const val SYNC_INTERVAL_MS = 20L * 60L * 1000L // Every 20 minutes

    private val executor = Executors.newSingleThreadExecutor()

    fun schedulePeriodicBackgroundSync(context: Context) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, ScheduleAlarmReceiver::class.java).apply {
            action = ScheduleAlarmReceiver.ACTION_FIRESTORE_SYNC
        }
        val pi = PendingIntent.getBroadcast(
            context,
            SYNC_ALARM_REQ_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val triggerMs = System.currentTimeMillis() + SYNC_INTERVAL_MS
        try {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMs, pi)
        } catch (_: Exception) {
        }
    }

    fun syncNowAsync(
        context: Context,
        forceReschedule: Boolean = false,
        onComplete: ((Boolean) -> Unit)? = null
    ) {
        val appCtx = context.applicationContext
        executor.execute {
            var updated = false
            try {
                val prefs = SchedulePreferences(appCtx)
                val profile = prefs.activeProfile
                val endpoint =
                    "https://firestore.googleapis.com/v1/projects/$PROJECT_ID/databases/(default)/documents/studyBloom2027/$profile?key=$FIREBASE_WEB_KEY"
                val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 10_000
                    readTimeout = 10_000
                    setRequestProperty("Accept", "application/json")
                }
                val code = conn.responseCode
                val body = (if (code in 200..299) conn.inputStream else conn.errorStream)
                    ?.bufferedReader(Charsets.UTF_8)
                    ?.use { it.readText() }
                    ?: ""
                conn.disconnect()

                if (code in 200..299 && body.isNotBlank()) {
                    val doc = JSONObject(body)
                    val updateTime = doc.optString("updateTime", "")
                    val fields = doc.optJSONObject("fields")
                    val payloadStr = fields?.optJSONObject("payload")?.optString("stringValue", "") ?: ""
                    if (payloadStr.startsWith("{")) {
                        val changed = updateTime != prefs.getFirestoreUpdateTime(profile) ||
                            payloadStr != prefs.getFirestoreDb(profile)
                        if (changed || forceReschedule) {
                            prefs.saveFirestoreDb(profile, payloadStr, updateTime)
                            AlarmScheduler.rescheduleAll(appCtx)
                            updated = true
                        }
                    }
                }
            } catch (_: Exception) {
            } finally {
                onComplete?.invoke(updated)
            }
        }
    }
}
