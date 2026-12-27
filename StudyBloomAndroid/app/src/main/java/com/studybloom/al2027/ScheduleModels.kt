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
    val customAlarms: List<CustomAlarm> = emptyList()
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

                // Apply week swaps (swap0..swap30)
                val weeksList = MutableList(31) { idx ->
                    val mapped = extra.optString("swap$idx", idx.toString()).toIntOrNull()
                        ?.takeIf { it in 0..30 } ?: idx
                    DEFAULT_WEEKS[mapped]
                }

                // Parse day overrides (day_ovr_YYYY-MM-DD) and custom alarms (calarm_*)
                val overrides = mutableMapOf<String, DayOverride>()
                val alarms = mutableListOf<CustomAlarm>()
                val keys = extra.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val v = extra.optString(k, "")
                    if (k.startsWith("day_ovr_") && v.startsWith("{")) {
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
                    customAlarms = alarms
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
            WeekPlan("W1", "Reset + Diagnostic Paper I Part A + වර්ගජ revision", "Diagnostic Paper II Part A", "Diagnostic MCQ 25 + මිනුම් practicals", "Diagnostic MCQ 25 + පරමාණුක ව්‍යුහය", "Phase 0 – Reset & Diagnostic"),
            WeekPlan("W2", "වර්ගජ ශ්‍රිත හා සමීකරණ", "Vectors", "මිනුම් + ඒකක/මාන + මිනුම් උපකරණ (quick win)", "පරමාණුක ව්‍යුහය + ආවර්තිතා ගුණ", ""),
            WeekPlan("W3", "බහුපද + ශ්‍රිත, අසමානතා, ලඝුගණක", "චලිතය – සරල රේඛීය, v-t ප්‍රස්තාර", "යාන්ත්‍ර I: චලිතය, නිව්ටන් නියම", "බන්ධන හා අණුක හැඩ (VSEPR, අන්තර් අණුක බල)", ""),
            WeekPlan("W4", "ත්‍රිකෝණමිතිය I (සර්වසාම්‍ය, සමීකරණ)", "සාපේක්ෂ ප්‍රවේගය + ප්‍රක්ෂිප්ත", "යාන්ත්‍ර II: කාර්යය, ශක්තිය, ජවය, ගම්‍යතාව", "ගණනය I: මවුල, අනුභූතික සූත්‍ර, සාන්ද්‍රණ (calc drill පටන් ගන්න)", ""),
            WeekPlan("W5", "ත්‍රිකෝණමිතිය II (ප්‍රතිලෝම, sine/cosine) + සීමාව", "නිව්ටන් නියම (කප්පි, wedges)", "යාන්ත්‍ර III: වෘත්ත, භ්‍රමණ, ගුරුත්වාකර්ෂණය", "ගණනය II: අනුමාපන (අම්ල-භෂ්ම, back, KMnO₄, I₂/S₂O₃²⁻)", ""),
            WeekPlan("W6", "අවකලනය I", "කාර්යය, ශක්තිය, ජවය", "යාන්ත්‍ර IV: සමතුලිතතාව, තරල, Bernoulli", "වායු අවස්ථාව (වායු නියම, ගණන්)", "📝 Paper Classes පටන් ගන්නා සතිය!"),
            WeekPlan("W7", "අවකලනය II (යෙදීම්, වක්‍ර ඇඳීම)", "ආවේගය හා ගම්‍යතාව, ගැටුම්", "දෝලන හා තරංග I: SHM, තරංග මූලික", "ශක්ති විද්‍යාව I: එන්තැල්පි, හෙස් නියමය, ශක්ති චක්‍ර", ""),
            WeekPlan("W8", "අනුකලනය I (සම්මත අනුකල, ආදේශය)", "වෘත්ත චලිතය", "තරංග II: ශබ්දය, ස්ථාවර තරංග, Doppler, තත්/නල", "ශක්ති විද්‍යාව II: Born-Haber, දැලිස් ශක්තිය, ΔS, ΔG", ""),
            WeekPlan("W9", "අනුකලනය II (කොටස් වශයෙන්, භින්න භාග)", "සරල අනුවර්තීය චලිතය", "තරංග III: ආලෝකය – වර්තනය, කාච, ප්‍රකාශ උපකරණ", "s-ගොනුව + p-ගොනුව I", ""),
            WeekPlan("W10", "අනුකලනය III (නියත අනුකල, වර්ගඵලය)", "ස්ථිතිය I: බල, සම්ප්‍රයුක්තය, සමතුලිතතාව", "තාපය I: උෂ්ණත්වමිතිය, ප්‍රසාරණය, කැලරිමිතිය", "p-ගොනුව II + d-ගොනුව + අයන හඳුනාගැනීමේ පරීක්ෂා", ""),
            WeekPlan("W11", "සරල රේඛා", "ස්ථිතිය II: ඝර්ෂණය, දෘඪ වස්තු", "තාපය II: වායු නියම, චාලක වාදය, ආර්ද්‍රතාව, තාප සංක්‍රමණය", "කාබනික I: මූලික, සමාවයවිකතාව, හයිඩ්‍රොකාබන, හේලෝ", ""),
            WeekPlan("W12", "වෘත්ත", "ස්ථිතිය III: සන්ධි කළ දඬු, රාමු + ස්කන්ධ කේන්ද්‍රය", "පදාර්ථයේ යාන්ත්‍රික ගුණ: ප්‍රත්‍යාස්ථතාව, පෘෂ්ඨික ආතතිය, දුස්ස්‍රාවිතාව", "කාබනික II: ඔක්සිජන්/නයිට්‍රජන් සංයෝග + Reaction Map", ""),
            WeekPlan("W13", "✅ CHECKPOINT: ගෙදරදී Maths Paper I", "✅ CHECKPOINT: ගෙදරදී Maths Paper II", "✅ Paper class paper + පහුගිය 4 සාමාන්‍යය", "✅ Paper class paper + පහුගිය 4 සාමාන්‍යය", "W13 Checkpoint: Maths I+II ගෙදරදී ලියන්න. පස්සට ගිය topics ඉවර කරන්න."),
            WeekPlan("W14", "සංකීර්ණ සංඛ්‍යා I (වීජීය, Argand සටහන)", "සම්භාවිතාව I", "ස්ථිති විද්‍යුත් I: කූලෝම් නියමය, ක්ෂේත්‍රය, විභවය", "ප්‍රතික්‍රියා ශීඝ්‍රතාව (rate laws, ගණන්)", ""),
            WeekPlan("W15", "සංකීර්ණ සංඛ්‍යා II (මාපාංකය-විස්තාරය, De Moivre, පථ)", "සම්භාවිතාව II", "ස්ථිති විද්‍යුත් II: ධාරිත්‍රක, Gauss", "සමතුලිතතාව I: Kc, Kp, Le Chatelier", ""),
            WeekPlan("W16", "🎉 අවුරුදු සතිය (දවස් 2ක් නිවාඩු) → වර්ගජ/බහුපද/අවකලනය Part B", "Vectors + SHM Part B revision", "යාන්ත්‍ර + තරංග MCQ revision", "Calc drill + titration revision", "🎉 සිංහල හා දෙමළ අලුත් අවුරුදු සතිය – සැහැල්ලු buffer සතිය!"),
            WeekPlan("W17", "සංකරණ හා සංයෝජන", "සංඛ්‍යානය I (මධ්‍යන්‍යය, මධ්‍යස්ථය, මාතය)", "ධාරා විද්‍යුතය (Ohm, Kirchhoff, විභවමානය, Wheatstone)", "සමතුලිතතාව II: අම්ල-භෂ්ම, pH, ස්වාරක්ෂක, Ksp", ""),
            WeekPlan("W18", "ද්විපද ප්‍රමේයය + ගණිත අභ්‍යුහනය", "සංඛ්‍යානය II (විචලතාව, සම්මත අපගමනය, කාණ්ඩගත දත්ත)", "චුම්බක I: චුම්බක ක්ෂේත්‍රය, සන්නායක මත බලය", "සමතුලිතතාව III: කලා සමතුලිතතාව", ""),
            WeekPlan("W19", "ශ්‍රේණි I (Σr, Σr², Σr³, අන්තර ක්‍රමය)", "ස්ථිතිය Part B past ප්‍රශ්න mix", "චුම්බක II: විද්‍යුත් චුම්බක ප්‍රේරණය, AC", "විද්‍යුත් රසායනය (කෝෂ, විද්‍යුත් විච්ඡේදනය – ගණන්)", ""),
            WeekPlan("W20", "ශ්‍රේණි II (අභිසාරීතාව) + න්‍යාස", "ගතිකය Part B past ප්‍රශ්න mix", "Electronics I: අර්ධ සන්නායක, diode, transistor", "කාර්මික රසායනය + පරිසරය", ""),
            WeekPlan("W21", "අමාරු Part B mix (අනුකලනය, සංකීර්ණ, P&C, ශ්‍රේණි)", "සම්භාවිතාව + සංඛ්‍යානය Part B", "Electronics II: op-amp, logic gates + පදාර්ථය හා විකිරණ", "කාබනික පරිවර්තන + අකාබනික රචනා ලිවීම intensive", ""),
            WeekPlan("W22", "✅ CHECKPOINT: ගෙදරදී Maths Paper I", "✅ CHECKPOINT: ගෙදරදී Maths Paper II", "✅ Paper class paper + Syllabus 100%!", "✅ Paper class paper + Syllabus 100%!", "W22 Checkpoint: Syllabus එක 100% cover වෙලා තියෙන්න ඕනේ!"),
            WeekPlan("W23", "Part A sets + class නොලියන කොටස (Pure)", "Class නොලියන කොටස (Applied) + error repair", "Paper class + අමතර MCQ Paper I (2h)", "Paper class + අමතර MCQ Paper I (2h)", "Phase 3: Full Past Papers + Marking (1/6)"),
            WeekPlan("W24", "Part A sets + class නොලියන කොටස (Pure)", "Class නොලියන කොටස (Applied) + error repair", "Paper class + අමතර MCQ Paper I (2h)", "Paper class + අමතර MCQ Paper I (2h)", "Phase 3: Full Past Papers + Marking (2/6)"),
            WeekPlan("W25", "Part A sets + class නොලියන කොටස (Pure)", "Class නොලියන කොටස (Applied) + error repair", "Paper class + අමතර MCQ Paper I (2h)", "Paper class + අමතර MCQ Paper I (2h)", "Phase 3: Full Past Papers + Marking (3/6)"),
            WeekPlan("W26", "Part A sets + class නොලියන කොටස (Pure)", "Class නොලියන කොටස (Applied) + error repair", "Paper class + අමතර MCQ Paper I (2h)", "Paper class + අමතර MCQ Paper I (2h)", "Phase 3: Full Past Papers + Marking (4/6)"),
            WeekPlan("W27", "Part A sets + class නොලියන කොටස (Pure)", "Class නොලියන කොටස (Applied) + error repair", "Paper class + අමතර MCQ Paper I (2h)", "Paper class + අමතර MCQ Paper I (2h)", "Phase 3: Full Past Papers + Marking (5/6)"),
            WeekPlan("W28", "Part A sets + class නොලියන කොටස (Pure)", "Class නොලියන කොටස (Applied) + error repair", "Paper class + අමතර MCQ Paper I (2h)", "Paper class + අමතර MCQ Paper I (2h)", "Phase 3: Full Past Papers + Marking (6/6)"),
            WeekPlan("W29", "Final Mock: අලුත්ම Maths Paper I (8:30 AM)", "Final Mock: අලුත්ම Maths Paper II (8:30 AM)", "Final Mock: අලුත්ම Physics I & II", "Final Mock: අලුත්ම Chemistry I & II", "Final Mocks – ඇත්ත exam වෙලාවටම (8:30 AM)"),
            WeekPlan("W30", "දිනපතා Part A ප්‍රශ්න 10 (පැය 1) + formula පොත", "Short notes + error log 2 වතාවක්", "දිනපතා MCQ 20 + short notes", "දිනපතා MCQ 20 + reaction map + අකාබනික facts", "අලුත් දේ නෑ! Error log 2 වතාවක් කියවන්න"),
            WeekPlan("W31", "සැහැල්ලු revision + formula recap", "සැහැල්ලු revision", "සැහැල්ලු revision + Exam Kit සූදානම්", "සැහැල්ලු revision + නිල කාලසටහනට ගලපන්න", "🎯 ඉලක්ක සතිය! පැය 6ක නින්ද ස්ථිරව.")
        )
    }
}
