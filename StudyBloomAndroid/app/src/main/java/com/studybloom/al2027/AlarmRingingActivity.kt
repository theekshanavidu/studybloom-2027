package com.studybloom.al2027

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

class AlarmRingingActivity : AppCompatActivity() {
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var clockText: TextView
    private lateinit var dateText: TextView

    private val ticker = object : Runnable {
        override fun run() {
            updateClock()
            handler.postDelayed(this, 1000L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
            val kg = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
            kg.requestDismissKeyguard(this, null)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(R.layout.activity_alarm_ringing)

        val title = intent.getStringExtra(AlarmScheduler.EXTRA_TITLE) ?: "⏰ නැගිටින්න!"
        val body = intent.getStringExtra(AlarmScheduler.EXTRA_BODY) ?: "අද දවස Fresh පිට පටන් ගමු!"
        val profileName = intent.getStringExtra(AlarmScheduler.EXTRA_PROFILE_NAME) ?: "StudyBloom"

        clockText = findViewById(R.id.alarmClockTime)
        dateText = findViewById(R.id.alarmDateText)
        findViewById<TextView>(R.id.alarmProfilePill).text = "StudyBloom · $profileName"
        findViewById<TextView>(R.id.alarmTitleText).text = title
        findViewById<TextView>(R.id.alarmBodyText).text = body

        findViewById<Button>(R.id.btnDismissAlarm).setOnClickListener {
            sendBroadcast(Intent(this, ScheduleAlarmReceiver::class.java).apply {
                action = ScheduleAlarmReceiver.ACTION_DISMISS_ALARM
            })
            startActivity(Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(MainActivity.EXTRA_TARGET_ROUTE, "week")
            })
            finish()
        }

        findViewById<Button>(R.id.btnSnoozeAlarm).setOnClickListener {
            sendBroadcast(Intent(this, ScheduleAlarmReceiver::class.java).apply {
                action = ScheduleAlarmReceiver.ACTION_SNOOZE_ALARM
                putExtra(AlarmScheduler.EXTRA_TITLE, title)
                putExtra(AlarmScheduler.EXTRA_BODY, body)
                putExtra(AlarmScheduler.EXTRA_PROFILE_NAME, profileName)
            })
            finish()
        }

        updateClock()
        handler.post(ticker)
    }

    private fun updateClock() {
        val now = ZonedDateTime.now(ScheduleEngine.COLOMBO)
        clockText.text = now.format(DateTimeFormatter.ofPattern("HH:mm"))
        val dayIdx = now.dayOfWeek.value - 1
        val monthSi = ScheduleEngine.MONTHS_SI[now.monthValue - 1]
        val daySi = ScheduleEngine.DAYS_SI[dayIdx]
        dateText.text = "🇱🇰 ${now.year} $monthSi ${now.dayOfMonth} · $daySi"
    }

    override fun onDestroy() {
        handler.removeCallbacks(ticker)
        super.onDestroy()
    }
}
