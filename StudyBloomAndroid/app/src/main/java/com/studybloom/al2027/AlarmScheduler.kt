package com.studybloom.al2027

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

object AlarmScheduler {
    const val EXTRA_EVENT_ID = "event_id"
    const val EXTRA_CATEGORY = "category"
    const val EXTRA_TITLE = "title"
    const val EXTRA_BODY = "body"
    const val EXTRA_IS_ALARM = "is_alarm"
    const val EXTRA_NAV_TARGET = "nav_target"
    const val EXTRA_PROFILE_NAME = "profile_name"
    const val EXTRA_TRIGGER_MS = "trigger_ms"
    const val EXTRA_REQ_CODE = "req_code"

    const val SNOOZE_REQ_CODE = 990_005
    const val TEST_ALARM_REQ_CODE = 990_006

    fun canScheduleExact(context: Context): Boolean {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) am.canScheduleExactAlarms() else true
    }

    fun rescheduleAll(context: Context): List<ScheduledEvent> {
        NotificationChannels.ensureAll(context)
        val prefs = SchedulePreferences(context)
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

        // Cancel previous schedule alarms
        val oldCodes = prefs.getScheduledRequestCodes()
        oldCodes.forEach { code ->
            val intent = Intent(context, ScheduleAlarmReceiver::class.java).apply {
                action = ScheduleAlarmReceiver.ACTION_TRIGGER_EVENT
            }
            val pi = PendingIntent.getBroadcast(
                context,
                code,
                intent,
                PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
            )
            if (pi != null) {
                am.cancel(pi)
                pi.cancel()
            }
        }

        val state = ScheduleState.fromPreferences(prefs)
        val allEvents = ScheduleEngine.buildUpcomingEvents(state)
        val enabledEvents = allEvents.filter { prefs.isCategoryEnabled(it.category) }
        val exactAllowed = canScheduleExact(context)
        val newCodes = mutableListOf<Int>()

        enabledEvents.forEach { ev ->
            val pi = buildTriggerPendingIntent(context, ev)
            scheduleEvent(context, am, ev, pi, exactAllowed)
            newCodes.add(ev.requestCode)
        }

        prefs.setScheduledRequestCodes(newCodes)
        return enabledEvents
    }

    fun scheduleOneShotAlarm(
        context: Context,
        requestCode: Int,
        delaySeconds: Int,
        title: String,
        body: String,
        profileName: String
    ) {
        NotificationChannels.ensureAll(context)
        val triggerMs = System.currentTimeMillis() + delaySeconds * 1000L
        val ev = ScheduledEvent(
            id = "oneshot_$requestCode",
            requestCode = requestCode,
            triggerMillis = triggerMs,
            dayLabel = "දැන්",
            timeLabel = "+${delaySeconds}s",
            category = NotificationChannels.CAT_WAKEUP,
            title = title,
            body = body,
            isAlarm = true,
            navTarget = "week",
            profileName = profileName
        )
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        scheduleEvent(context, am, ev, buildTriggerPendingIntent(context, ev), canScheduleExact(context))
    }

    private fun buildTriggerPendingIntent(context: Context, ev: ScheduledEvent): PendingIntent {
        val intent = Intent(context, ScheduleAlarmReceiver::class.java).apply {
            action = ScheduleAlarmReceiver.ACTION_TRIGGER_EVENT
            putExtra(EXTRA_EVENT_ID, ev.id)
            putExtra(EXTRA_CATEGORY, ev.category)
            putExtra(EXTRA_TITLE, ev.title)
            putExtra(EXTRA_BODY, ev.body)
            putExtra(EXTRA_IS_ALARM, ev.isAlarm)
            putExtra(EXTRA_NAV_TARGET, ev.navTarget)
            putExtra(EXTRA_PROFILE_NAME, ev.profileName)
            putExtra(EXTRA_TRIGGER_MS, ev.triggerMillis)
            putExtra(EXTRA_REQ_CODE, ev.requestCode)
        }
        return PendingIntent.getBroadcast(
            context,
            ev.requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun scheduleEvent(
        context: Context,
        am: AlarmManager,
        ev: ScheduledEvent,
        pi: PendingIntent,
        exactAllowed: Boolean
    ) {
        try {
            if (ev.isAlarm) {
                val showIntent = PendingIntent.getActivity(
                    context,
                    ev.requestCode + 1,
                    Intent(context, MainActivity::class.java).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                        putExtra(MainActivity.EXTRA_TARGET_ROUTE, ev.navTarget)
                    },
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                val info = AlarmManager.AlarmClockInfo(ev.triggerMillis, showIntent)
                am.setAlarmClock(info, pi)
            } else if (exactAllowed) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, ev.triggerMillis, pi)
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, ev.triggerMillis, pi)
            }
        } catch (_: SecurityException) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, ev.triggerMillis, pi)
        }
    }

    fun buildStatusJson(context: Context): String {
        val prefs = SchedulePreferences(context)
        val state = ScheduleState.fromPreferences(prefs)
        val allEvents = ScheduleEngine.buildUpcomingEvents(state)
        val enabledEvents = allEvents.filter { prefs.isCategoryEnabled(it.category) }
        val nextWake = enabledEvents.firstOrNull { it.isAlarm }
        val pm = context.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
        val notifManager = androidx.core.app.NotificationManagerCompat.from(context)
        val notifGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            androidx.core.content.ContextCompat.checkSelfPermission(
                context,
                android.Manifest.permission.POST_NOTIFICATIONS
            ) == android.content.pm.PackageManager.PERMISSION_GRANTED && notifManager.areNotificationsEnabled()
        } else {
            notifManager.areNotificationsEnabled()
        }

        val upcomingArr = JSONArray()
        enabledEvents.take(18).forEach { ev ->
            upcomingArr.put(
                JSONObject().apply {
                    put("id", ev.id)
                    put("dayLabel", ev.dayLabel)
                    put("timeLabel", ev.timeLabel)
                    put("category", ev.category)
                    put("title", ev.title)
                    put("body", ev.body)
                    put("isAlarm", ev.isAlarm)
                }
            )
        }

        return JSONObject().apply {
            put("versionName", BuildConfig.VERSION_NAME)
            put("versionCode", BuildConfig.VERSION_CODE)
            put("profile", state.profile)
            put("profileName", state.profileName)
            put("notifGranted", notifGranted)
            put("exactAlarmGranted", canScheduleExact(context))
            put("batteryUnrestricted", pm.isIgnoringBatteryOptimizations(context.packageName))
            put("scheduledCount", enabledEvents.size)
            put("nextWakeLabel", nextWake?.let { "${it.dayLabel} · ${it.timeLabel}" } ?: "—")
            put("categories", prefs.getCategoryMap())
            put("upcoming", upcomingArr)
        }.toString()
    }
}
