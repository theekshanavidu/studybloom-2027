package com.studybloom.al2027

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build

object NotificationChannels {
    const val CH_WAKEUP = "studybloom_wakeup_alarm"
    const val CH_DEPARTURE = "studybloom_departure_gym"
    const val CH_BLOCKS = "studybloom_study_blocks"
    const val CH_BREAKS_HABITS = "studybloom_breaks_habits"
    const val CH_BEDTIME = "studybloom_sleep_bedtime"

    const val CAT_WAKEUP = "wakeup"
    const val CAT_DEPARTURE = "departure"
    const val CAT_BLOCKS = "blocks"
    const val CAT_BREAKS_HABITS = "breaks_habits"
    const val CAT_BEDTIME = "bedtime"

    val ALL_CATEGORIES = listOf(CAT_WAKEUP, CAT_DEPARTURE, CAT_BLOCKS, CAT_BREAKS_HABITS, CAT_BEDTIME)

    fun channelForCategory(category: String): String = when (category) {
        CAT_WAKEUP -> CH_WAKEUP
        CAT_DEPARTURE -> CH_DEPARTURE
        CAT_BLOCKS -> CH_BLOCKS
        CAT_BREAKS_HABITS -> CH_BREAKS_HABITS
        CAT_BEDTIME -> CH_BEDTIME
        else -> CH_BLOCKS
    }

    fun ensureAll(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

        val alarmAttrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        val notifUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val notifAttrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        val wakeup = NotificationChannel(
            CH_WAKEUP,
            "⏰ Wake-Up Auto Alarms",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "උදේ නැගිටින සද්දෙට වදින Full-Screen Auto Alarms"
            setSound(alarmUri, alarmAttrs)
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 700, 300, 700, 300, 900)
            enableLights(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setBypassDnd(true)
        }

        val departure = NotificationChannel(
            CH_DEPARTURE,
            "🏋️ Gym & Class Departure Alerts",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "උදේ 6:00 Gym සහ පන්ති පිටත්වීමට විනාඩි 10කට කලින් Alerts"
            setSound(notifUri, notifAttrs)
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 350, 200, 350)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }

        val blocks = NotificationChannel(
            CH_BLOCKS,
            "📚 Study Block Notifications",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "උදේ / දවල් / රෑ හැම පාඩම් වාරයකම ආරම්භක Alerts"
            setSound(notifUri, notifAttrs)
            enableVibration(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }

        val breaks = NotificationChannel(
            CH_BREAKS_HABITS,
            "☕ Breaks, Habits & Revision Check-in",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "කෑම/විවේක, රෑ පුරුදු 4, 1-3-7-21 Revision, වැරදි පොත සහ ඉරිදා Review"
            setSound(notifUri, notifAttrs)
            enableVibration(true)
        }

        val bedtime = NotificationChannel(
            CH_BEDTIME,
            "🌙 Bedtime (6h Sleep) & Tomorrow Alarm",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "රෑ නිදාගන්න වෙලාව සහ හෙට උදේ Auto Alarm මතක් කිරීම්"
            setSound(notifUri, notifAttrs)
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 300, 150, 300)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }

        nm.createNotificationChannels(listOf(wakeup, departure, blocks, breaks, bedtime))
    }
}
