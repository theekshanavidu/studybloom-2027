package com.studybloom.al2027

import android.webkit.JavascriptInterface
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class WebAppBridge(
    private val activity: MainActivity,
    private val prefs: SchedulePreferences
) {
    private val httpExecutor = Executors.newCachedThreadPool()

    @JavascriptInterface
    fun syncSchedule(payloadJson: String) {
        try {
            val obj = JSONObject(payloadJson)
            val profile = obj.optString("profile", prefs.activeProfile)
                .takeIf { it == "theekshana" || it == "ashinsha" } ?: prefs.activeProfile
            prefs.savePayload(profile, payloadJson)
            AlarmScheduler.rescheduleAll(activity.applicationContext)
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun syncFirestoreDb(profile: String, profileName: String, dbJson: String) {
        try {
            val cleanProfile = profile.takeIf { it == "theekshana" || it == "ashinsha" } ?: prefs.activeProfile
            prefs.saveFirestoreDb(cleanProfile, dbJson)
            AlarmScheduler.rescheduleAll(activity.applicationContext)
            FirestoreSyncManager.schedulePeriodicBackgroundSync(activity.applicationContext)
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun forceFirebaseAlarmSync() {
        FirestoreSyncManager.syncNowAsync(activity.applicationContext, forceReschedule = true) {
            activity.runOnUiThread { activity.notifyWebStatusChanged() }
        }
    }

    @JavascriptInterface
    fun postJsonAsync(reqId: String, urlStr: String, headersJson: String, bodyJson: String) {
        httpExecutor.execute {
            try {
                val url = URL(urlStr)
                val host = (url.host ?: "").lowercase()
                val allowed = url.protocol.equals("https", ignoreCase = true) && (
                    host == "generativelanguage.googleapis.com" ||
                        host.endsWith("-aiplatform.googleapis.com") ||
                        host.endsWith(".hf.space")
                    )
                if (!allowed) {
                    activity.deliverHttpResult(reqId, 403, """{"error":{"message":"Blocked host"}}""")
                    return@execute
                }
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = 15_000
                    readTimeout = 55_000
                    setRequestProperty("Content-Type", "application/json")
                }
                try {
                    val hdrs = JSONObject(headersJson.ifBlank { "{}" })
                    val keys = hdrs.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        conn.setRequestProperty(k, hdrs.optString(k, ""))
                    }
                } catch (_: Exception) {
                }
                conn.outputStream.use { it.write(bodyJson.toByteArray(Charsets.UTF_8)) }
                val code = conn.responseCode
                val body = (if (code in 200..299) conn.inputStream else conn.errorStream)
                    ?.bufferedReader(Charsets.UTF_8)
                    ?.use { it.readText() }
                    ?: ""
                conn.disconnect()
                activity.deliverHttpResult(reqId, code, body)
            } catch (e: Exception) {
                val msg = JSONObject.quote(e.message ?: "Network error")
                activity.deliverHttpResult(reqId, 0, """{"error":{"message":$msg}}""")
            }
        }
    }

    @JavascriptInterface
    fun getLastProfile(): String = prefs.activeProfile

    @JavascriptInterface
    fun getAlarmStatusJson(): String = AlarmScheduler.buildStatusJson(activity.applicationContext)

    @JavascriptInterface
    fun setCategoryEnabled(category: String, enabled: Boolean) {
        if (category in NotificationChannels.ALL_CATEGORIES) {
            prefs.setCategoryEnabled(category, enabled)
            AlarmScheduler.rescheduleAll(activity.applicationContext)
        }
    }

    @JavascriptInterface
    fun triggerTestAlarm(delaySeconds: Int) {
        val clamped = delaySeconds.coerceIn(3, 60)
        val profileName = if (prefs.activeProfile == "ashinsha") "Ashinsha" else "Theekshana"
        AlarmScheduler.scheduleOneShotAlarm(
            activity.applicationContext,
            AlarmScheduler.TEST_ALARM_REQ_CODE,
            clamped,
            "⏰ Test Auto Alarm ($profileName)",
            "StudyBloom v${BuildConfig.VERSION_NAME} Auto Alarm හරියටම වැඩ කරනවා! 'නැගිට්ටා' ඔබලා නවත්තන්න.",
            profileName
        )
    }

    @JavascriptInterface
    fun triggerTestNotification() {
        val state = ScheduleState.fromPreferences(prefs)
        val nextWake = ScheduleEngine.buildUpcomingEvents(state).firstOrNull { it.isAlarm }
        val wakeTxt = nextWake?.let { "${it.dayLabel} ${it.timeLabel}" } ?: "05:30 AM"
        ScheduleAlarmReceiver.postSimpleNotification(
            activity.applicationContext,
            990_050,
            NotificationChannels.CAT_DEPARTURE,
            "🔔 StudyBloom Notifications සක්‍රියයි!",
            "Profile: ${state.profileName} · ඊළඟ Auto Alarm: $wakeTxt · හැම පාඩම් වාරයක්, Gym & නින්ද alert එකක්ම auto එනවා!",
            "week"
        )
    }

    @JavascriptInterface
    fun requestNotificationPermission() {
        activity.runOnUiThread { activity.requestNotifPermissionFromUi() }
    }

    @JavascriptInterface
    fun requestExactAlarmPermission() {
        activity.runOnUiThread { activity.requestExactAlarmPermissionFromUi() }
    }

    @JavascriptInterface
    fun requestBatteryUnrestricted() {
        activity.runOnUiThread { activity.requestBatteryOptimizationFromUi() }
    }

    @JavascriptInterface
    fun setDarkMode(dark: Boolean) {
        prefs.darkMode = dark
        activity.runOnUiThread { activity.applySystemBars(dark) }
    }

    @JavascriptInterface
    fun exportBackup(fileName: String, jsonContent: String) {
        activity.runOnUiThread { activity.startBackupSave(fileName, jsonContent) }
    }

    @JavascriptInterface
    fun printPage() {
        activity.runOnUiThread { activity.printWebView() }
    }
}
