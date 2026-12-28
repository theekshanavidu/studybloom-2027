package com.studybloom.al2027

import org.json.JSONArray
import org.json.JSONObject

data class SleepConfig(
    val classWake: String = "05:30",
    val normalWake: String = "06:00",
    val prepMins: Int = 15,
    val sleepHours: Double = 6.0
)

data class GymConfig(
    val enabled: Boolean = true,
    val days: Set<Int> = setOf(0, 2, 5),
    val start: String = "06:00",
    val duration: Int = 180
)

data class DaySchedule(
    val type: String,
    val earlyClass: Boolean,
    val label: String
)

data class WeekPlan(
    val id: String,
    val mp: String,
    val ma: String,
    val p: String,
    val c: String,
    val sp: String = ""
)

data class StudyCounts(
    val dueReviews: Int = 0,
    val openErrors: Int = 0,
    val habitsDone: Int = 0,
    val minutesDone: Int = 0,
    val openRecsThisWeek: Int = 0,
    val daysLeft: Int = 0
)

data class ScheduledEvent(
    val id: String,
    val requestCode: Int,
    val triggerMillis: Long,
    val dayLabel: String,
    val timeLabel: String,
    val category: String,
    val title: String,
    val body: String,
    val isAlarm: Boolean,
    val navTarget: String,
    val profileName: String
)

data class OverrideTask(
    val period: String,
    val start: String,
    val end: String,
    val task: String,
    val kind: String
)

data class DayOverride(
    val date: String,
    val wake: String = "",
    val bed: String = "",
    val gymOff: Boolean = false,
    val gymOn: Boolean = false,
    val gymStart: String = "",
    val gymDuration: Int = 0,
    val dayType: String = "",
    val reason: String = "",
    val replaceBlocks: Boolean = false,
    val extraTasks: List<OverrideTask> = emptyList()
)

data class CustomAlarm(
    val id: String,
    val date: String,
    val time: String,
    val title: String,
    val body: String,
    val isAlarm: Boolean,
    val repeat: String,
    val enabled: Boolean
)

data class TemplateBlock(
    val id: String,
    val period: String,
    val start: String,
    val end: String,
    val task: String,
    val kind: String
)

data class ScheduleState(
    val profile: String,
    val profileName: String,
    val sleepCfg: SleepConfig,
    val gymCfg: GymConfig,
    val weekSched: Map<Int, DaySchedule>,
    val rampStage: Int,
    val weeks: List<WeekPlan>,
    val counts: StudyCounts,
    val dayOverrides: Map<String, DayOverride> = emptyMap(),
    val customAlarms: List<CustomAlarm> = emptyList(),
    val dayTemplates: Map<String, List<TemplateBlock>> = emptyMap(),
    val examDate: String = "2027-08-01",
    val startDate: String = "2026-12-28"
) {
    companion object {
        fun defaultFor(profile: String): ScheduleState {
            val isAshinsha = profile == "ashinsha"
            return ScheduleState(
                profile = if (isAshinsha) "ashinsha" else "theekshana",
                profileName = if (isAshinsha) "Ashinsha" else "Theekshana",
                sleepCfg = SleepConfig(),
                gymCfg = GymConfig(
                    enabled = true,
                    days = setOf(0, 2, 5),
                    start = "06:00",
                    duration = if (isAshinsha) 150 else 180
                ),
                weekSched = defaultWeekSchedule(),
                rampStage = 1,
                weeks = DEFAULT_WEEKS,
                counts = StudyCounts()
            )
        }

        fun fromPreferences(prefs: SchedulePreferences): ScheduleState {
            val profile = prefs.activeProfile
            val fsRaw = prefs.getFirestoreDb(profile)
            if (!fsRaw.isNullOrBlank()) {
                return fromFirestoreDb(profile, fsRaw)
            }
            val base = defaultFor(profile)
            val raw = prefs.getPayload(profile) ?: return base
            return try {
                val obj = JSONObject(raw)
                val sObj = obj.optJSONObject("sleepCfg")
                val sleep = if (sObj != null) {
                    SleepConfig(
                        classWake = validTime(sObj.optString("classWake"), base.sleepCfg.classWake),
                        normalWake = validTime(sObj.optString("normalWake"), base.sleepCfg.normalWake),
                        prepMins = sObj.optInt("prepMins", base.sleepCfg.prepMins).coerceIn(5, 60),
                        sleepHours = sObj.optDouble("sleepHours", base.sleepCfg.sleepHours).coerceIn(4.0, 10.0)
                    )
                } else base.sleepCfg

                val gObj = obj.optJSONObject("gymCfg")
                val gym = if (gObj != null) {
                    val dArr = gObj.optJSONArray("days")
                    val daysSet = mutableSetOf<Int>()
                    if (dArr != null) {
                        for (i in 0 until dArr.length()) {
                            val v = dArr.optInt(i, -1)
                            if (v in 0..6) daysSet.add(v)
                        }
                    } else {
                        daysSet.addAll(base.gymCfg.days)
                    }
                    GymConfig(
                        enabled = gObj.optBoolean("enabled", base.gymCfg.enabled),
                        days = daysSet,
                        start = validTime(gObj.optString("start"), base.gymCfg.start),
                        duration = gObj.optInt("duration", base.gymCfg.duration).coerceIn(30, 240)
                    )
                } else base.gymCfg

                val wObj = obj.optJSONObject("weekSched")
                val schedMap = defaultWeekSchedule().toMutableMap()
                if (wObj != null) {
                    for (i in 0..6) {
                        val d = wObj.optJSONObject(i.toString()) ?: continue
                        val def = schedMap[i]!!
                        val t = d.optString("type", def.type).takeIf { it in VALID_TYPES } ?: def.type
                        schedMap[i] = DaySchedule(
                            type = t,
                            earlyClass = d.optBoolean("earlyClass", def.earlyClass),
                            label = d.optString("label", def.label)
                        )
                    }
                }

                val weeksArr = obj.optJSONArray("weeks")
                val weeksList = if (weeksArr != null && weeksArr.length() == 31) {
                    parseWeeks(weeksArr)
                } else DEFAULT_WEEKS

                val cObj = obj.optJSONObject("counts")
                val counts = if (cObj != null) {
                    StudyCounts(
                        dueReviews = cObj.optInt("dueReviews", 0),
                        openErrors = cObj.optInt("openErrors", 0),
                        habitsDone = cObj.optInt("habitsDone", 0),
                        minutesDone = cObj.optInt("minutesDone", 0),
                        openRecsThisWeek = cObj.optInt("openRecsThisWeek", 0),
                        daysLeft = cObj.optInt("daysLeft", 0)
                    )
                } else StudyCounts()

                ScheduleState(
                    profile = base.profile,
                    profileName = obj.optString("profileName", base.profileName),
                    sleepCfg = sleep,
                    gymCfg = gym,
                    weekSched = schedMap,
                    rampStage = obj.optInt("rampStage", 1).coerceIn(1, 3),
                    weeks = weeksList,
                    counts = counts
                )
            } catch (_: Exception) {
                base
            }
        }

        fun fromFirestoreDb(profile: String, rawDbJson: String): ScheduleState {
            val base = defaultFor(profile)
            return try {
                val root = JSONObject(rawDbJson)
                val extra = root.optJSONObject("extra") ?: JSONObject()

                val sObj = extra.optString("sleep_cfg_v3", "").takeIf { it.startsWith("{") }?.let { JSONObject(it) }
                val sleep = if (sObj != null) {
                    SleepConfig(
                        classWake = validTime(sObj.optString("classWake"), base.sleepCfg.classWake),
                        normalWake = validTime(sObj.optString("normalWake"), base.sleepCfg.normalWake),
                        prepMins = sObj.optInt("prepMins", base.sleepCfg.prepMins).coerceIn(5, 60),
                        sleepHours = sObj.optDouble("sleepHours", base.sleepCfg.sleepHours).coerceIn(4.0, 10.0)
                    )
                } else base.sleepCfg

                val gObj = extra.optString("gym_cfg_v2", "").takeIf { it.startsWith("{") }?.let { JSONObject(it) }
                val gym = if (gObj != null) {
                    val dArr = gObj.optJSONArray("days")
                    val daysSet = mutableSetOf<Int>()
                    if (dArr != null) {
                        for (i in 0 until dArr.length()) {
                            val v = dArr.optInt(i, -1)
                            if (v in 0..6) daysSet.add(v)
                        }
                    } else daysSet.addAll(base.gymCfg.days)
                    GymConfig(
                        enabled = gObj.optBoolean("enabled", base.gymCfg.enabled),
                        days = daysSet,
                        start = validTime(gObj.optString("start"), base.gymCfg.start),
                        duration = gObj.optInt("duration", base.gymCfg.duration).coerceIn(30, 240)
                    )
                } else base.gymCfg

                val schedMap = defaultWeekSchedule().toMutableMap()
                val wObj = extra.optString("week_sched", "").takeIf { it.startsWith("{") }?.let { JSONObject(it) }
                if (wObj != null) {
                    for (i in 0..6) {
                        val d = wObj.optJSONObject(i.toString()) ?: continue
                        val def = schedMap[i]!!
                        val t = d.optString("type", def.type).takeIf { it in VALID_TYPES } ?: def.type
                        schedMap[i] = DaySchedule(
                            type = t,
                            earlyClass = d.optBoolean("earlyClass", def.earlyClass),
                            label = d.optString("label", def.label)
                        )
                    }
                }

                // Apply week swaps (swap0..swap30) and per-week syllabus overrides (week_ovr_0..30)
                val weeksList = MutableList(31) { idx ->
                    val mapped = extra.optString("swap$idx", idx.toString()).toIntOrNull()
                        ?.takeIf { it in 0..30 } ?: idx
                    val baseWeek = DEFAULT_WEEKS[mapped]
                    val ovrRaw = extra.optString("week_ovr_$idx", "")
                    if (ovrRaw.startsWith("{")) {
                        try {
                            val ov = JSONObject(ovrRaw)
                            baseWeek.copy(
                                mp = if (ov.has("mp") && ov.optString("mp").isNotBlank()) ov.optString("mp") else baseWeek.mp,
                                ma = if (ov.has("ma") && ov.optString("ma").isNotBlank()) ov.optString("ma") else baseWeek.ma,
                                p = if (ov.has("p") && ov.optString("p").isNotBlank()) ov.optString("p") else baseWeek.p,
                                c = if (ov.has("c") && ov.optString("c").isNotBlank()) ov.optString("c") else baseWeek.c,
                                sp = if (ov.has("sp")) ov.optString("sp") else baseWeek.sp
                            )
                        } catch (_: Exception) {
                            baseWeek
                        }
                    } else baseWeek
                }

                // Parse plan_cfg (startDate, examDate)
                val planCfgObj = extra.optString("plan_cfg", "").takeIf { it.startsWith("{") }?.let {
                    try { JSONObject(it) } catch (_: Exception) { null }
                }
                val isoRegex = Regex("^\\d{4}-\\d{2}-\\d{2}$")
                val cfgExamDate = planCfgObj?.optString("examDate", "")?.takeIf { isoRegex.matches(it) } ?: "2027-08-01"
                val cfgStartDate = planCfgObj?.optString("startDate", "")?.takeIf { isoRegex.matches(it) } ?: "2026-12-28"

                // Parse day overrides (day_ovr_YYYY-MM-DD), custom alarms (calarm_*), and base day templates (tpl_ovr_*)
                val validTplKeys = setOf("A", "A_GYM", "B_EARLY", "B_AM", "B_PM", "C", "D", "SUN")
                val dayTemplates = mutableMapOf<String, List<TemplateBlock>>()
                val overrides = mutableMapOf<String, DayOverride>()
                val alarms = mutableListOf<CustomAlarm>()
                val keys = extra.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val v = extra.optString(k, "")
                    if (k.startsWith("tpl_ovr_") && v.startsWith("[")) {
                        val tplKey = k.removePrefix("tpl_ovr_")
                        if (tplKey in validTplKeys) {
                            try {
                                val arr = JSONArray(v)
                                val parsed = mutableListOf<TemplateBlock>()
                                for (i in 0 until arr.length()) {
                                    val o = arr.optJSONObject(i) ?: continue
                                    val st = o.optString("start", "")
                                    if (!Regex("^\\d{2}:\\d{2}$").matches(st)) continue
                                    parsed.add(
                                        TemplateBlock(
                                            id = o.optString("id", "t${i + 1}").ifBlank { "t${i + 1}" },
                                            period = o.optString("period", ""),
                                            start = st,
                                            end = o.optString("end", ""),
                                            task = o.optString("task", "Study block"),
                                            kind = o.optString("kind", "review").ifBlank { "review" }
                                        )
                                    )
                                }
                                if (parsed.isNotEmpty()) dayTemplates[tplKey] = parsed
                            } catch (_: Exception) {
                            }
                        }
                    } else if (k.startsWith("day_ovr_") && v.startsWith("{")) {
                        try {
                            val o = JSONObject(v)
                            val dateIso = k.removePrefix("day_ovr_")
                            val tArr = o.optJSONArray("extraTasks")
                            val tasks = mutableListOf<OverrideTask>()
                            if (tArr != null) {
                                for (i in 0 until tArr.length()) {
                                    val t = tArr.optJSONObject(i) ?: continue
                                    val st = t.optString("start", "")
                                    if (!Regex("^\\d{2}:\\d{2}$").matches(st)) continue
                                    tasks.add(
                                        OverrideTask(
                                            period = t.optString("period", "afternoon"),
                                            start = st,
                                            end = t.optString("end", ""),
                                            task = t.optString("task", "Catch-up"),
                                            kind = t.optString("kind", "review")
                                        )
                                    )
                                }
                            }
                            overrides[dateIso] = DayOverride(
                                date = dateIso,
                                wake = o.optString("wake", ""),
                                bed = o.optString("bed", ""),
                                gymOff = o.optBoolean("gymOff", false),
                                gymOn = o.optBoolean("gymOn", false),
                                gymStart = o.optString("gymStart", ""),
                                gymDuration = o.optInt("gymDuration", 0),
                                dayType = o.optString("dayType", ""),
                                reason = o.optString("reason", ""),
                                replaceBlocks = o.optBoolean("replaceBlocks", false),
                                extraTasks = tasks
                            )
                        } catch (_: Exception) {
                        }
                    } else if (k.startsWith("calarm_") && v.startsWith("{")) {
                        try {
                            val o = JSONObject(v)
                            val tm = o.optString("time", "")
                            if (Regex("^\\d{2}:\\d{2}$").matches(tm)) {
                                alarms.add(
                                    CustomAlarm(
                                        id = k,
                                        date = o.optString("date", ""),
                                        time = tm,
                                        title = o.optString("title", "StudyBloom Reminder"),
                                        body = o.optString("body", "කාලසටහන බලන්න!"),
                                        isAlarm = o.optBoolean("isAlarm", false),
                                        repeat = o.optString("repeat", "once"),
                                        enabled = o.optBoolean("enabled", true)
                                    )
                                )
                            }
                        } catch (_: Exception) {
                        }
                    }
                }

                // Compute live ticks counts (habits / errors / reviews)
                val ticksObj = root.optJSONObject("ticks") ?: JSONObject()
                var openErrors = 0
                var dueReviews = 0
                val eKeys = extra.keys()
                while (eKeys.hasNext()) {
                    val ek = eKeys.next()
                    if (ek.startsWith("error_") && !ticksObj.optBoolean(ek, false)) openErrors++
                    if (ek.startsWith("repeat_")) dueReviews++ // approximate open revision cards
                }

                val ramp = extra.optString("ramp_stage", "1").toIntOrNull()?.coerceIn(1, 3) ?: 1
                ScheduleState(
                    profile = base.profile,
                    profileName = base.profileName,
                    sleepCfg = sleep,
                    gymCfg = gym,
                    weekSched = schedMap,
                    rampStage = ramp,
                    weeks = weeksList,
                    counts = StudyCounts(dueReviews = dueReviews, openErrors = openErrors),
                    dayOverrides = overrides,
                    customAlarms = alarms,
                    dayTemplates = dayTemplates,
                    examDate = cfgExamDate,
                    startDate = cfgStartDate
                )
            } catch (_: Exception) {
                base
            }
        }

        private fun validTime(value: String?, fallback: String): String {
            return if (value != null && Regex("^\\d{2}:\\d{2}$").matches(value)) value else fallback
        }

        private fun parseWeeks(arr: JSONArray): List<WeekPlan> {
            val out = ArrayList<WeekPlan>(31)
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: JSONObject()
                out.add(
                    WeekPlan(
                        id = o.optString("id", "W${i + 1}"),
                        mp = o.optString("mp", ""),
                        ma = o.optString("ma", ""),
                        p = o.optString("p", ""),
                        c = o.optString("c", ""),
                        sp = o.optString("sp", "")
                    )
                )
            }
            return out
        }

        private val VALID_TYPES = setOf("A", "B_EARLY", "B_AM", "B_PM", "C", "D", "SUN")

        fun defaultWeekSchedule(): Map<Int, DaySchedule> = mapOf(
            0 to DaySchedule("A", false, "Pure අලුත් පාඩම + Phy + Chem"),
            1 to DaySchedule("C", true, "Chemistry + Combined Maths (6AM – 8PM)"),
            2 to DaySchedule("A", false, "ඊයේ class notes review + Applied + Chem + Phy"),
            3 to DaySchedule("A", false, "Pure past papers + Phy + Chem"),
            4 to DaySchedule("D", true, "Physics Class (6AM – 2PM, ගෙදර ~5)"),
            5 to DaySchedule("A", false, "සිකුරාදා Combined Recording + Chem + Phy"),
            6 to DaySchedule("SUN", false, "Weekly Test / Paper + ඉරිදා Review + නිදහස් හවස")
        )

        val DEFAULT_WEEKS: List<WeekPlan> = listOf(
            WeekPlan("W1", "🎯 Diagnostic Part A + 🔁 Catch-up M01: මාපාංක ශ්‍රිත හා අසමානතා (සැප් · ලකුණු 25 – Part A Q2)", "🎯 Diagnostic Part A + 🔁 Catch-up M02: චලිත ප්‍රස්තාර v-t (සැප් · ලකුණු 60 – Part B Q11a)", "Diagnostic MCQ 25 + මිනුම් practicals", "Diagnostic MCQ 25 + පරමාණුක ව්‍යුහය", "🚀 Phase 0 Reset + විකුම් සර්ගේ ලකුණු 1000 Catch-up ආරම්භය (+85 ලකුණු)"),
            WeekPlan("W2", "🟢 LIVE (ජන): ත්‍රිකෝණමිතිය I (සර්වසාම්‍ය, ඒකක වෘත්තය – Q10/Q17) + 🔁 M03: වර්ගජ සමීකරණ (ඔක් · ලකුණු 90 – Q11a)", "🔁 Catch-up M04: දෛශික – Vectors (නොවැ · ලකුණු 85 – Part A Q6 [25] + Part B Q14a [60])", "මිනුම් + ඒකක/මාන + මිනුම් උපකරණ (quick win)", "පරමාණුක ව්‍යුහය + ආවර්තිතා ගුණ", "📐 ජනවාරි Live: ත්‍රිකෝණමිතිය (175) | 🔁 Catch-up: වර්ගජ (90) + දෛශික (85)"),
            WeekPlan("W3", "🟢 LIVE (ජන): ත්‍රිකෝණමිතිය II (සංයුක්ත/ගුණාකාර කෝණ, සමීකරණ) + 🔁 M05: බහුපද ශ්‍රිත (ඔක් · ලකුණු 60 – Q11b)", "🔁 Catch-up M06: සාපේක්ෂ ප්‍රවේගය (ඔක් · ලකුණු 90 – Part B Q11b → Applied Q11 ලකුණු 150ම සම්පූර්ණයි!)", "යාන්ත්‍ර I: චලිතය, නිව්ටන් නියම", "බන්ධන හා අණුක හැඩ (VSEPR, අන්තර් අණුක බල)", "🎯 Pure Q11 (150) + Applied Q11 (150) Banker ප්‍රශ්න 2ක් සම්පූර්ණයි!"),
            WeekPlan("W4", "🟢 LIVE (ජන): ත්‍රිකෝණමිතිය III (සාධක සූත්‍ර, Sine/Cosine නියම) + 🔁 M07: ද්විපද ප්‍රසාරණය (සැප් · ලකුණු 25 – Q4)", "🔁 Catch-up M08: ප්‍රක්ෂිප්ත (සැප් · ලකුණු 25 – Q2) + ගෝල ගැටුම් (සැප් · ලකුණු 25 – Q1)", "යාන්ත්‍ර II: කාර්යය, ශක්තිය, ජවය, ගම්‍යතාව", "ගණනය I: මවුල, අනුභූතික සූත්‍ර, සාන්ද්‍රණ (calc drill පටන් ගන්න)", "📐 Live ත්‍රිකෝණමිතිය + Part A Quick Wins ලකුණු 75ක්!"),
            WeekPlan("W5", "🟢 LIVE (ජන): ත්‍රිකෝණමිතිය IV (ප්‍රතිලෝම ශ්‍රිත + Q10 [25] & Q17 [150] Past Papers) + 🔁 M09: ගණිත අභ්‍යුහනය (සැප් · 25 – Q1)", "🔁 Catch-up M10: කාර්යය, ශක්තිය සහ ජවය (ඔක් · ලකුණු 25 – Part A Q4)", "යාන්ත්‍ර III: වෘත්ත, භ්‍රමණ, ගුරුත්වාකර්ෂණය", "ගණනය II: අනුමාපන (අම්ල-භෂ්ම, back, KMnO₄, I₂/S₂O₃²⁻)", "✅ ජනවාරි Live (175) ඉවරයි + Catch-up ලකුණු 510/1000 කවර්!"),
            WeekPlan("W6", "🟢 LIVE (පෙබ): සීමාව (ලකුණු 25 – Part A Q5: සාධක, පරිමේයකරණය, sin x/x)", "🔁 Catch-up M11: බල සමතුලිතතාවය (නොවැ · 25 – Q7) + M12: ඝර්ෂණය (නොවැ · 25 – Q8)", "යාන්ත්‍ර IV: සමතුලිතතාව, තරල, Bernoulli", "වායු අවස්ථාව (වායු නියම, ගණන්)", "📝 Paper Classes ආරම්භය! පෙබරවාරි Live: සීමාව + අවකලනය (200)"),
            WeekPlan("W7", "🟢 LIVE (පෙබ): අවකලනය මූලික නීති (ලකුණු 25 – Part A Q7: ගුණිත, ලබ්ධි, දාම, ප්‍රචල)", "🔁 Catch-up M13: ඒකතල බල පද්ධති I (නොවැ · ලකුණු 90 – Part B Q14b මූලික + ඝූර්ණ)", "දෝලන හා තරංග I: SHM, තරංග මූලික", "ශක්ති විද්‍යාව I: එන්තැල්පි, හෙස් නියමය, ශක්ති චක්‍ර", "📐 අවකලනය Part A (25) + Applied Q14b ස්ථිතිය ගොඩනැගීම"),
            WeekPlan("W8", "🟢 LIVE (පෙබ): අවකලනයේ භාවිත I (Part B Q14 – ලකුණු 150: ස්පර්ශක, අභිලම්බ, සීඝ්‍රතා)", "🔁 Catch-up M13 ඉවර කිරීම: ඒකතල බල පද්ධති II (Applied Q14 – දෛශික + බල පද්ධති ලකුණු 150ම සම්පූර්ණයි!)", "තරංග II: ශබ්දය, ස්ථාවර තරංග, Doppler, තත්/නල", "ශක්ති විද්‍යාව II: Born-Haber, දැලිස් ශක්තිය, ΔS, ΔG", "🎯 Applied Sep–Nov Catch-up 450/450ම 1 වන වටය සම්පූර්ණයි!"),
            WeekPlan("W9", "🟢 LIVE (පෙබ): අවකලනයේ භාවිත II (උපරිම/අවම, වක්‍ර ඇඳීම – Q14 [150] Past Papers)", "🔁 Applied Catch-up Past Papers: Q11 (v-t + සාපේක්ෂ ප්‍රවේගය) & Q14 (දෛශික + බල පද්ධති)", "තරංග III: ආලෝකය – වර්තනය, කාච, ප්‍රකාශ උපකරණ", "s-ගොනුව + p-ගොනුව I", "✅ පෙබරවාරි Live (200) ඉවරයි! මාර්තු Applied Live පන්තියට සූදානම්."),
            WeekPlan("W10", "🔁 Catch-up M14: න්‍යාස – Matrices (දෙසැ · ලකුණු 60 – Part B Q13a: ගුණිතය, ප්‍රතිලෝමය, සමීකරණ)", "🟢 LIVE (මාර්තු): ස්කන්ධ කේන්ද්‍රය (ලකුණු 150 – Part B Q16: සංයුක්ත තල ආකෘති, අනුකලනයෙන් C.O.M.)", "තාපය I: උෂ්ණත්වමිතිය, ප්‍රසාරණය, කැලරිමිතිය", "p-ගොනුව II + d-ගොනුව + අයන හඳුනාගැනීමේ පරීක්ෂා", "📐 මාර්තු Live: Applied ලකුණු 350! | 🔁 Pure Catch-up: න්‍යාස (60)"),
            WeekPlan("W11", "🔁 Catch-up M15: සංකීර්ණ සංඛ්‍යා I (දෙසැ · ලකුණු 25 – Part A Q3: i බල, සංයුග්මය, Argand තලය)", "🟢 LIVE (මාර්තු): තිරස් වෘත්ත චලිතය (Part A Q5 [25]) + සිරස් වෘත්ත චලිතය (Part B Q12b [60])", "තාපය II: වායු නියම, චාලක වාදය, ආර්ද්‍රතාව, තාප සංක්‍රමණය", "කාබනික I: මූලික, සමාවයවිකතාව, හයිඩ්‍රොකාබන, හේලෝ", "📐 වෘත්ත චලිතය ලකුණු 85 + සංකීර්ණ සංඛ්‍යා Part A (25)"),
            WeekPlan("W12", "🔁 Catch-up M16: සංකීර්ණ සංඛ්‍යා II (දෙසැ · ලකුණු 90 – Part B Q13b: පථ, De Moivre → Q13 150ම සම්පූර්ණයි!)", "🟢 LIVE (මාර්තු): සාපේක්ෂ ත්වරණය / කප්පි හා ආනත තල (Part A Q3 [25] + Part B Q12a [90] = ලකුණු 115)", "පදාර්ථයේ යාන්ත්‍රික ගුණ: ප්‍රත්‍යාස්ථතාව, පෘෂ්ඨික ආතතිය, දුස්ස්‍රාවිතාව", "කාබනික II: ඔක්සිජන්/නයිට්‍රජන් සංයෝග + Reaction Map", "🎯 Pure Q13 (150) + Applied Q12 (150) Banker ප්‍රශ්න 2ම සම්පූර්ණයි!"),
            WeekPlan("W13", "✅ CHECKPOINT Paper I + 🔁 Catch-up M17: සංකරණ සහ සංයෝජන (නොවැ · ලකුණු 60 – Part B Q12a)", "✅ CHECKPOINT Paper II + මාර්තු Live (ස්කන්ධ කේන්ද්‍රය, වෘත්ත චලිතය, සාපේක්ෂ ත්වරණය – 350) සමාලෝචනය", "✅ Paper class paper + පහුගිය 4 සාමාන්‍යය", "✅ Paper class paper + පහුගිය 4 සාමාන්‍යය", "✅ W13 Checkpoint: මාර්තු Live (350) ඉවරයි + Catch-up 910/1000 කවර්!"),
            WeekPlan("W14", "🟢 LIVE (අප්‍රේල්): අනුකලනය I (සම්මත අනුකල, ආදේශය, ත්‍රිකෝණමිතික අනුකල – Part B Q15)", "🔁 Catch-up M18 (අවසාන පරණ පාඩම!): ශ්‍රේණි – Series Σr, අන්තර ක්‍රමය (නොවැ · ලකුණු 90 – Pure Q12b)", "ස්ථිති විද්‍යුත් I: කූලෝම් නියමය, ක්ෂේත්‍රය, විභවය", "ප්‍රතික්‍රියා ශීඝ්‍රතාව (rate laws, ගණන්)", "🏆 විකුම් සර්ගේ Sep–Dec පරණ ලකුණු 1000/1000ම 100% කවර් කර අවසන්!"),
            WeekPlan("W15", "🟢 LIVE (අප්‍රේල්): අනුකලනය II (භින්න භාග, කොටස් වශයෙන් LIATE – Part B Q15 [150])", "Applied Banker Past Papers: Q11 (150) + Q12 (150) Timed ගණන් (විනාඩි 30 බැගින්)", "ස්ථිති විද්‍යුත් II: ධාරිත්‍රක, Gauss", "සමතුලිතතාව I: Kc, Kp, Le Chatelier", "📐 අනුකලනය Part B (150) + Applied ගතිකය Past Papers"),
            WeekPlan("W16", "🎉 අවුරුදු සැහැල්ලු Revision: Sep–Dec Pure 🔴 පාඩම් (Q12 P&C/ශ්‍රේණි + Q13 න්‍යාස/සංකීර්ණ) නැවත තහවුරු කිරීම", "🎉 Applied Part A Q1–Q8 (ලකුණු 200) Speed Drill – විනාඩි 45න් හදන්න පුහුණුව", "යාන්ත්‍ර + තරංග MCQ revision", "Calc drill + titration revision", "🎉 සිංහල හා දෙමළ අලුත් අවුරුදු සතිය – පරණ ලකුණු 1000 තහවුරු කිරීම!"),
            WeekPlan("W17", "🟢 LIVE (අප්‍රේල්): නිශ්චිත අනුකලනය + අනුකලනයේ භාවිත (වර්ගඵල/පරිමා – Part A Q6 [25] + Q15 [150] ඉවර කිරීම)", "Applied Banker Past Papers: Q14 (දෛශික + බල පද්ධති [150]) + Q16 (ස්කන්ධ කේන්ද්‍රය [150])", "ධාරා විද්‍යුතය (Ohm, Kirchhoff, විභවමානය, Wheatstone)", "සමතුලිතතාව II: අම්ල-භෂ්ම, pH, ස්වාරක්ෂක, Ksp", "✅ අප්‍රේල් Live (අනුකලනය 175) සම්පූර්ණයි!"),
            WeekPlan("W18", "🟢 LIVE (මැයි): සරල රේඛාව I (Part A Q8 [25] + බෑවුම, ලම්බ දුර, රේඛා පවුල් – Q16a)", "🟢 LIVE (මැයි): සම්භාවිතාවය (Part A Q9 [25] + Part B Q17a [60] = ලකුණු 85 – ගස් සටහන්, Bayes)", "චුම්බක I: චුම්බක ක්ෂේත්‍රය, සන්නායක මත බලය", "සමතුලිතතාව III: කලා සමතුලිතතාව", "📐 මැයි Live ආරම්භය (ලකුණු 400 මාසය!): සරල රේඛාව + සම්භාවිතාවය"),
            WeekPlan("W19", "🟢 LIVE (මැයි): සරල රේඛාව II (කෝණ සමච්ඡේදක, පථ – ලකුණු 100 සම්පූර්ණයි)", "🟢 LIVE (මැයි): සංඛ්‍යානය I (Part A Q10 [25] – මධ්‍යන්‍යය, මධ්‍යස්ථය, මාතය, කේතනය)", "චුම්බක II: විද්‍යුත් චුම්බක ප්‍රේරණය, AC", "විද්‍යුත් රසායනය (කෝෂ, විද්‍යුත් විච්ඡේදනය – ගණන්)", "📐 සරල රේඛාව (100) + සංඛ්‍යානය Part A (25)"),
            WeekPlan("W20", "🟢 LIVE (මැයි): වෘත්තය I (Part A Q9 [25] + ස්පර්ශක, ජ්‍යා, ලම්බක වෘත්ත – Q16b)", "🟢 LIVE (මැයි): සංඛ්‍යානය II (Part B Q17b [90] – විචලතාව, සම්මත අපගමනය → Applied Q17 150ම සම්පූර්ණයි!)", "Electronics I: අර්ධ සන්නායක, diode, transistor", "කාර්මික රසායනය + පරිසරය", "🎯 Applied Q17 (150) + Applied Part A ප්‍රශ්න 10ම සම්පූර්ණයි!"),
            WeekPlan("W21", "🟢 LIVE (මැයි): වෘත්තය II (වෘත්ත පද්ධති – Pure Q16 [150] සහ Pure Part A Q1–Q10 [250] 100% සම්පූර්ණයි!)", "Applied Full Part A (250) + Part B Banker 5ක් (Q11, Q12, Q14, Q16, Q17 = 750) Timed Practice", "Electronics II: op-amp, logic gates + පදාර්ථය හා විකිරණ", "කාබනික පරිවර්තන + අකාබනික රචනා ලිවීම intensive", "🏆 Pure Maths Syllabus 100%ම සම්පූර්ණයි!"),
            WeekPlan("W22", "✅ CHECKPOINT: සම්පූර්ණ Pure Maths Paper I (පැය 3 – Part A 10 + Part B හොඳම 5 තෝරා ලිවීම)", "✅ CHECKPOINT: Applied Maths Paper II Mock (මැයි දක්වා කළ ලකුණු 1000න් ඉහළම ලකුණු ගැනීම)", "✅ Paper class paper + Syllabus 100%!", "✅ Paper class paper + Syllabus 100%!", "✅ W22 Checkpoint: මැයි Live (400) ඉවරයි! Pure 100% අවසන්."),
            WeekPlan("W23", "📄 Pure Full Past Paper + Part A Q1–Q10 (250) විනාඩි 55න් ලිවීමේ Drill + Q11/Q17", "🟢 LIVE (ජූනි): සන්ධි කළ දඬු (ලකුණු 80 – Part B Q15a: බල හා ප්‍රතික්‍රියා)", "Paper class + අමතර MCQ Paper I (2h)", "Paper class + අමතර MCQ Paper I (2h)", "📐 ජූනි Live: සන්ධි කළ දඬු (80) + Phase 3 Full Past Papers (1/6)"),
            WeekPlan("W24", "📄 Pure Full Past Paper + Q14 (අවකලනය 150) & Q15 (අනුකලනය 150) කලනය Banker Drill", "🟢 LIVE (ජූනි): රාමු සැකිලි – Bow's Notation (ලකුණු 70 – Part B Q15b → Q15 150ම සම්පූර්ණයි!)", "Paper class + අමතර MCQ Paper I (2h)", "Paper class + අමතර MCQ Paper I (2h)", "🎯 Applied Q15 (150) සම්පූර්ණයි + Phase 3 Full Past Papers (2/6)"),
            WeekPlan("W25", "📄 Pure Full Past Paper + Q12 (P&C + ශ්‍රේණි 150) & Q13 (න්‍යාස + සංකීර්ණ 150) Repair", "🟢 LIVE (ජූනි): සරල අනුවර්තීය චලිතය – SHM I (Part B Q13 – ලකුණු 150: a = −ω²x, කේන්ද්‍රය, කාලය)", "Paper class + අමතර MCQ Paper I (2h)", "Paper class + අමතර MCQ Paper I (2h)", "📐 SHM I (Physics SHM එක්කම!) + Phase 3 Full Past Papers (3/6)"),
            WeekPlan("W26", "📄 Pure Full Past Paper + Q16 (සරල රේඛාව + වෘත්තය 150) & Error Log Repair", "🟢 LIVE (ජූනි): සරල අනුවර්තීය චලිතය – SHM II (දුනු/තන්තු ගැටලු – Q13 [150] ඉවරයි → Combined 100%ම අවසන්!)", "Paper class + අමතර MCQ Paper I (2h)", "Paper class + අමතර MCQ Paper I (2h)", "🏆 ජූනි අග: විකුම් සර්ගේ Blueprint එකේ පාඩම් 100%ම අවසන්! (4/6)"),
            WeekPlan("W27", "🔥 ONE LAST TIME (ජූලි): Pure Part A Q1–Q10 (250) + Banker Q11, Q14, Q17 වේග පුහුණුව", "🔥 ONE LAST TIME (ජූලි): Applied Part A Q1–Q10 (250) + Banker Q11, Q14, Q16 වේග පුහුණුව", "Paper class + අමතර MCQ Paper I (2h)", "Paper class + අමතර MCQ Paper I (2h)", "🔥 ජූලි 'One Last Time' ආරම්භය + Full Past Papers (5/6)"),
            WeekPlan("W28", "🔥 ONE LAST TIME: Pure Q12, Q13, Q15, Q16 + තමන්ගේ හොඳම Part B ප්‍රශ්න 5 + Backup 1 ස්ථිර කිරීම", "🔥 ONE LAST TIME: Applied Q12, Q13 (SHM), Q15, Q17 + තමන්ගේ හොඳම Part B ප්‍රශ්න 5 + Backup 1 ස්ථිර කිරීම", "Paper class + අමතර MCQ Paper I (2h)", "Paper class + අමතර MCQ Paper I (2h)", "🎯 ලකුණු 2000න් තමන් ලියන Banker ප්‍රශ්න 5+5 lock කරගැනීම! (6/6)"),
            WeekPlan("W29", "🎯 Final Mock: අලුත්ම Combined Maths Paper I (උදේ 8:30 – 11:40 ඇත්ත විභාග වෙලාවටම)", "🎯 Final Mock: අලුත්ම Combined Maths Paper II (උදේ 8:30 – 11:40 ඇත්ත විභාග වෙලාවටම)", "Final Mock: අලුත්ම Physics I & II", "Final Mock: අලුත්ම Chemistry I & II", "⏱️ Final Mocks – ඇත්ත exam වෙලාවටම (8:30 AM) ලකුණු 2000 පරීක්ෂාව"),
            WeekPlan("W30", "🔥 One Last Time Recap: දිනපතා Pure Part A 10 (පැය 1) + සූත්‍ර පොත + Error Log 2 වතාවක්", "🔥 One Last Time Recap: දිනපතා Applied Part A 10 (පැය 1) + බල/ප්‍රවේග රූප + Error Log", "දිනපතා MCQ 20 + short notes", "දිනපතා MCQ 20 + reaction map + අකාබනික facts", "🧠 අලුත් දේ නෑ! Part A ලකුණු 500ම sure කරගෙන Error Log බලන්න"),
            WeekPlan("W31", "✨ සැහැල්ලු Formula & Banker පියවර Recap (ත්‍රිකෝණමිතිය, කලනය, වර්ගජ, සංකීර්ණ)", "✨ සැහැල්ලු Applied සූත්‍ර & රූප සටහන් Recap (දෛශික, ස්ථිතිය, C.O.M., ප්‍රවේග, සංඛ්‍යානය)", "සැහැල්ලු revision + Exam Kit සූදානම්", "සැහැල්ලු revision + නිල කාලසටහනට ගලපන්න", "🎯 අගෝස්තු 1 විභාග සතිය! පැය 6ක නින්ද ස්ථිරව – ජයම වේවා!")
        )
    }
}
