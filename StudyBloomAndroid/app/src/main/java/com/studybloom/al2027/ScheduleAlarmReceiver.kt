package com.studybloom.al2027

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

class ScheduleAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        NotificationChannels.ensureAll(context)
        when (intent.action) {
            ACTION_FIRESTORE_SYNC -> {
                FirestoreSyncManager.syncNowAsync(context)
                FirestoreSyncManager.schedulePeriodicBackgroundSync(context)
            }
            ACTION_DISMISS_ALARM -> {
                context.stopService(Intent(context, AlarmRingService::class.java))
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                nm.cancel(AlarmRingService.ALARM_NOTIF_ID)
            }
            ACTION_SNOOZE_ALARM -> {
                val title = intent.getStringExtra(AlarmScheduler.EXTRA_TITLE) ?: "⏰ StudyBloom Wake-Up Alarm"
                val body = intent.getStringExtra(AlarmScheduler.EXTRA_BODY) ?: "නැගිටලා දවස පටන් ගමු!"
                val profileName = intent.getStringExtra(AlarmScheduler.EXTRA_PROFILE_NAME) ?: "StudyBloom"
                context.stopService(Intent(context, AlarmRingService::class.java))
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                nm.cancel(AlarmRingService.ALARM_NOTIF_ID)
                AlarmScheduler.scheduleOneShotAlarm(
                    context,
                    AlarmScheduler.SNOOZE_REQ_CODE,
                    5 * 60,
                    title,
                    body,
                    profileName
                )
                postSimpleNotification(
                    context,
                    990_100,
                    NotificationChannels.CAT_WAKEUP,
                    "💤 විනාඩි 5කින් Snooze",
                    "තව විනාඩි 5කින් නැවත Auto Alarm එක වදිනවා ($profileName).",
                    "week"
                )
            }
            ACTION_TRIGGER_EVENT -> {
                val isAlarm = intent.getBooleanExtra(AlarmScheduler.EXTRA_IS_ALARM, false)
                val category = intent.getStringExtra(AlarmScheduler.EXTRA_CATEGORY) ?: NotificationChannels.CAT_BLOCKS
                val title = intent.getStringExtra(AlarmScheduler.EXTRA_TITLE) ?: "StudyBloom A/L 2027"
                val body = intent.getStringExtra(AlarmScheduler.EXTRA_BODY) ?: "ඔයාගේ කාලසටහන බලන්න."
                val navTarget = intent.getStringExtra(AlarmScheduler.EXTRA_NAV_TARGET) ?: "week"
                val profileName = intent.getStringExtra(AlarmScheduler.EXTRA_PROFILE_NAME) ?: "StudyBloom"
                val reqCode = intent.getIntExtra(AlarmScheduler.EXTRA_REQ_CODE, (System.currentTimeMillis() % 100000).toInt())

                // Keep rolling 72-hour alarm window up-to-date
                if (reqCode != AlarmScheduler.TEST_ALARM_REQ_CODE && reqCode != AlarmScheduler.SNOOZE_REQ_CODE) {
                    AlarmScheduler.rescheduleAll(context)
                }

                if (isAlarm) {
                    val svc = Intent(context, AlarmRingService::class.java).apply {
                        putExtra(AlarmScheduler.EXTRA_TITLE, title)
                        putExtra(AlarmScheduler.EXTRA_BODY, body)
                        putExtra(AlarmScheduler.EXTRA_PROFILE_NAME, profileName)
                    }
                    ContextCompat.startForegroundService(context, svc)
                } else {
                    postSimpleNotification(context, reqCode, category, title, body, navTarget)
                }
            }
        }
    }

    companion object {
        const val ACTION_TRIGGER_EVENT = "com.studybloom.al2027.ACTION_TRIGGER_EVENT"
        const val ACTION_DISMISS_ALARM = "com.studybloom.al2027.ACTION_DISMISS_ALARM"
        const val ACTION_SNOOZE_ALARM = "com.studybloom.al2027.ACTION_SNOOZE_ALARM"
        const val ACTION_FIRESTORE_SYNC = "com.studybloom.al2027.ACTION_FIRESTORE_SYNC"

        fun postSimpleNotification(
            context: Context,
            notifId: Int,
            category: String,
            title: String,
            body: String,
            navTarget: String
        ) {
            NotificationChannels.ensureAll(context)
            val openAppIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(MainActivity.EXTRA_TARGET_ROUTE, navTarget)
            }
            val openPi = PendingIntent.getActivity(
                context,
                notifId + 10_000,
                openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val timerIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(MainActivity.EXTRA_TARGET_ROUTE, "timer")
            }
            val timerPi = PendingIntent.getActivity(
                context,
                notifId + 20_000,
                timerIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val channelId = NotificationChannels.channelForCategory(category)
            val priority = if (category == NotificationChannels.CAT_BREAKS_HABITS) {
                NotificationCompat.PRIORITY_DEFAULT
            } else {
                NotificationCompat.PRIORITY_HIGH
            }

            val notif = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_stat_bloom)
                .setColor(0xFF7852E4.toInt())
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(priority)
                .setAutoCancel(true)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(openPi)
                .addAction(0, "📖 App එකට", openPi)
                .apply {
                    if (category == NotificationChannels.CAT_BLOCKS) {
                        addAction(0, "⏱️ Timer", timerPi)
                    }
                }
                .build()

            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            try {
                nm.notify(notifId, notif)
            } catch (_: SecurityException) {
            }
        }
    }
}
