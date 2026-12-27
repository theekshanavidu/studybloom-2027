package com.studybloom.al2027

import android.content.Context
import org.json.JSONObject

class SchedulePreferences(context: Context) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    var activeProfile: String
        get() = prefs.getString(KEY_ACTIVE_PROFILE, "theekshana")
            ?.takeIf { it == "theekshana" || it == "ashinsha" } ?: "theekshana"
        set(value) {
            if (value == "theekshana" || value == "ashinsha") {
                prefs.edit().putString(KEY_ACTIVE_PROFILE, value).apply()
            }
        }

    var darkMode: Boolean
        get() = prefs.getBoolean(KEY_DARK_MODE, false)
        set(value) = prefs.edit().putBoolean(KEY_DARK_MODE, value).apply()

    fun savePayload(profile: String, json: String) {
        activeProfile = profile
        prefs.edit()
            .putString(KEY_PAYLOAD_PREFIX + profile, json)
            .putLong(KEY_LAST_SYNC, System.currentTimeMillis())
            .apply()
    }

    fun getPayload(profile: String = activeProfile): String? =
        prefs.getString(KEY_PAYLOAD_PREFIX + profile, null)

    fun saveFirestoreDb(profile: String, rawDbJson: String, updateTime: String = "") {
        activeProfile = profile
        val editor = prefs.edit()
            .putString(KEY_FS_DB_PREFIX + profile, rawDbJson)
            .putLong(KEY_LAST_SYNC, System.currentTimeMillis())
        if (updateTime.isNotEmpty()) {
            editor.putString(KEY_FS_UT_PREFIX + profile, updateTime)
        }
        editor.apply()
    }

    fun getFirestoreDb(profile: String = activeProfile): String? =
        prefs.getString(KEY_FS_DB_PREFIX + profile, null)

    fun getFirestoreUpdateTime(profile: String = activeProfile): String =
        prefs.getString(KEY_FS_UT_PREFIX + profile, "") ?: ""

    fun isCategoryEnabled(category: String): Boolean =
        prefs.getBoolean(KEY_CAT_PREFIX + category, true)

    fun setCategoryEnabled(category: String, enabled: Boolean) {
        prefs.edit().putBoolean(KEY_CAT_PREFIX + category, enabled).apply()
    }

    fun getCategoryMap(): JSONObject = JSONObject().apply {
        NotificationChannels.ALL_CATEGORIES.forEach { put(it, isCategoryEnabled(it)) }
    }

    fun getScheduledRequestCodes(): Set<Int> {
        val raw = prefs.getStringSet(KEY_REQ_CODES, emptySet()) ?: emptySet()
        return raw.mapNotNull { it.toIntOrNull() }.toSet()
    }

    fun setScheduledRequestCodes(codes: Collection<Int>) {
        prefs.edit()
            .putStringSet(KEY_REQ_CODES, codes.map { it.toString() }.toSet())
            .apply()
    }

    companion object {
        private const val PREFS_NAME = "studybloom_alarm_prefs"
        private const val KEY_ACTIVE_PROFILE = "active_profile"
        private const val KEY_DARK_MODE = "dark_mode"
        private const val KEY_PAYLOAD_PREFIX = "payload_"
        private const val KEY_FS_DB_PREFIX = "firestore_db_"
        private const val KEY_FS_UT_PREFIX = "firestore_ut_"
        private const val KEY_CAT_PREFIX = "cat_"
        private const val KEY_REQ_CODES = "scheduled_req_codes"
        private const val KEY_LAST_SYNC = "last_sync_ms"
    }
}
