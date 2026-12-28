package com.studybloom.al2027

import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.temporal.ChronoUnit
import kotlin.math.abs
import kotlin.math.roundToInt

object ScheduleEngine {
    val COLOMBO: ZoneId = ZoneId.of("Asia/Colombo")
    val PLAN_START: LocalDate = LocalDate.of(2026, 12, 28)
    val EXAM_DATE: LocalDate = LocalDate.of(2027, 8, 1)

    val DAYS_SI = arrayOf("සඳුදා", "අඟහරුවාදා", "බදාදා", "බ්‍රහස්පතින්දා", "සිකුරාදා", "සෙනසුරාදා", "ඉරිදා")
    val DAYS_SHORT_SI = arrayOf("සඳු", "අඟ", "බදා", "බ්‍රහස්", "සිකු", "සෙන", "ඉරි")
    val MONTHS_SI = arrayOf(
        "ජනවාරි", "පෙබරවාරි", "මාර්තු", "අප්‍රේල්", "මැයි", "ජූනි",
        "ජූලි", "අගෝස්තු", "සැප්තැම්බර්", "ඔක්තෝබර්", "නොවැම්බර්", "දෙසැම්බර්"
    )

    private data class Block(
        val id: String,
        val startM: Int,
        val endM: Int?,
        val task: String,
        val kind: String,
        val ramp: Set<Int>? = null
    )

    private data class WakeFlags(val earlyClass: Boolean, val earlyGym: Boolean) {
        val early: Boolean get() = earlyClass || earlyGym
    }

    private data class WakeBed(
        val todayFlags: WakeFlags,
        val tomorrowFlags: WakeFlags,
        val todayWakeMins: Int,
        val tomorrowWakeMins: Int,
        val tonightBedRel: Int,
        val tonightBedSI: String,
        val todayWakeSI: String,
        val tomorrowWakeSI: String
    )

    private fun parseDateOr(iso: String, fallback: LocalDate): LocalDate {
        return try {
            if (Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(iso)) LocalDate.parse(iso) else fallback
        } catch (_: Exception) {
            fallback
        }
    }

    fun parseMins(hhmm: String): Int {
        val parts = hhmm.split(":")
        if (parts.size != 2) return 360
        val h = parts[0].toIntOrNull() ?: return 360
        val m = parts[1].toIntOrNull() ?: return 0
        return (h % 24) * 60 + (m % 60)
    }

    fun fmtSI(mins: Int): String {
        val m = ((mins % 1440) + 1440) % 1440
        val h = m / 60
        val mm = m % 60
        val h12 = if (h % 12 == 0) 12 else h % 12
        val mmStr = mm.toString().padStart(2, '0')
        return when {
            h == 0 -> "රෑ 12:$mmStr"
            h < 4 -> "පාන්දර $h:$mmStr"
            h < 12 -> "උදේ $h:$mmStr"
            h < 16 -> "දවල් $h12:$mmStr"
            h < 19 -> "හවස $h12:$mmStr"
            else -> "රෑ $h12:$mmStr"
        }
    }

    private fun fmtHrs(mins: Int): String {
        val h = mins / 60
        val m = mins % 60
        return if (m == 0) "${h}h" else "${h}h ${m}m"
    }

    private fun isGymDay(state: ScheduleState, dIdx: Int, ovr: DayOverride? = null): Boolean {
        if (ovr?.gymOff == true) return false
        if (ovr?.gymOn == true) return true
        return state.gymCfg.enabled && state.gymCfg.days.contains(dIdx)
    }

    private fun effectiveGym(state: ScheduleState, ovr: DayOverride? = null): GymConfig {
        if (ovr == null) return state.gymCfg
        val st = ovr.gymStart.takeIf { Regex("^\\d{2}:\\d{2}$").matches(it) } ?: state.gymCfg.start
        val dur = if (ovr.gymDuration in 30..240) ovr.gymDuration else state.gymCfg.duration
        return state.gymCfg.copy(start = st, duration = dur)
    }

    private fun isEarlyClassDay(state: ScheduleState, dIdx: Int, ovr: DayOverride? = null): Boolean {
        if (ovr != null && ovr.dayType.isNotEmpty()) {
            return ovr.dayType == "C" || ovr.dayType == "D" || ovr.dayType == "B_EARLY"
        }
        val s = state.weekSched[dIdx] ?: return false
        return s.earlyClass || s.type == "C" || s.type == "D" || s.type == "B_EARLY"
    }

    private fun wakeFlags(state: ScheduleState, dIdx: Int, ovr: DayOverride? = null): WakeFlags {
        val ec = isEarlyClassDay(state, dIdx, ovr)
        val g = effectiveGym(state, ovr)
        val eg = isGymDay(state, dIdx, ovr) && parseMins(g.start) <= 390
        return WakeFlags(ec, eg)
    }

    private fun calcWakeBed(
        state: ScheduleState,
        dIdx: Int,
        ovrToday: DayOverride? = null,
        ovrTomorrow: DayOverride? = null
    ): WakeBed {
        val nextIdx = (dIdx + 1) % 7
        val tf = wakeFlags(state, dIdx, ovrToday)
        val nf = wakeFlags(state, nextIdx, ovrTomorrow)
        val gToday = effectiveGym(state, ovrToday)
        val gNext = effectiveGym(state, ovrTomorrow)
        val cWake = parseMins(state.sleepCfg.classWake)
        val nWake = parseMins(state.sleepCfg.normalWake)

        fun calcWake(f: WakeFlags, g: GymConfig, ovr: DayOverride?): Int = when {
            ovr != null && Regex("^\\d{2}:\\d{2}$").matches(ovr.wake) -> parseMins(ovr.wake)
            f.earlyGym -> minOf(cWake, parseMins(g.start) - state.sleepCfg.prepMins)
            f.earlyClass -> cWake
            else -> nWake
        }

        val todayWake = calcWake(tf, gToday, ovrToday)
        val tomorrowWake = calcWake(nf, gNext, ovrTomorrow)
        val sleepMins = (state.sleepCfg.sleepHours * 60).roundToInt()
        val tonightBedMod = if (ovrToday != null && Regex("^\\d{2}:\\d{2}$").matches(ovrToday.bed)) {
            parseMins(ovrToday.bed)
        } else {
            ((tomorrowWake - sleepMins) % 1440 + 1440) % 1440
        }
        val tonightBedRel = if (tonightBedMod < 360) tonightBedMod + 1440 else tonightBedMod
        return WakeBed(
            todayFlags = tf,
            tomorrowFlags = nf,
            todayWakeMins = todayWake,
            tomorrowWakeMins = tomorrowWake,
            tonightBedRel = tonightBedRel,
            tonightBedSI = fmtSI(tonightBedMod),
            todayWakeSI = fmtSI(todayWake),
            tomorrowWakeSI = fmtSI(tomorrowWake)
        )
    }

    private fun buildDayBlocks(state: ScheduleState, dIdx: Int, wb: WakeBed, ovr: DayOverride? = null): List<Block> {
        val tType = ovr?.dayType?.takeIf { it.isNotEmpty() } ?: (state.weekSched[dIdx]?.type ?: "A")
        val gymOn = isGymDay(state, dIdx, ovr)
        val g = effectiveGym(state, ovr)
        val gStart = parseMins(g.start)
        val gEnd = gStart + g.duration
        val studyStart = wb.todayWakeMins + state.sleepCfg.prepMins
        val bedRel = wb.tonightBedRel
        val nightEnd = maxOf(1320, bedRel - 15)
        val r123 = setOf(1, 2, 3)
        val r23 = setOf(2, 3)
        val r3 = setOf(3)
        val isTheek = state.profile == "theekshana"
        val gymDesc = if (isTheek) {
            "🏋️ Gym (Ashinsha එක්කන් යාම + Workout + ගිහින් දැමීම – ${fmtHrs(g.duration)})"
        } else {
            "🏋️ Gym (ගමන + Workout – ${fmtHrs(g.duration)})"
        }

        val tplKey = if (tType == "A" && gymOn) "A_GYM" else tType
        val customTpl = state.dayTemplates[tplKey]
        if (!customTpl.isNullOrEmpty()) {
            val mapped = customTpl.mapIndexed { idx, tb ->
                val sM = parseMins(tb.start)
                val eRaw = if (Regex("^\\d{2}:\\d{2}$").matches(tb.end)) parseMins(tb.end) else null
                val eM = if (eRaw != null) (if (eRaw <= sM) eRaw + 1440 else eRaw) else null
                Block(
                    id = tb.id.ifBlank { "tpl_${idx + 1}" },
                    startM = sM,
                    endM = eM,
                    task = tb.task,
                    kind = tb.kind.ifBlank { "review" }
                )
            }.toMutableList()
            if (mapped.none { it.kind == "sleep" }) {
                mapped.add(Block("tpl_sleep", bedRel, null, "🌙 නිදාගන්න! (${wb.tonightBedSI})", "sleep"))
            }
            return mapped.sortedBy { it.startM }
        }

        return when (tType) {
            "C" -> listOf(
                Block("c1", wb.todayWakeMins, 360, "නැගිටීම, මුහුණ සෝදා ඇඳගැනීම (වි. ${state.sleepCfg.prepMins})", "routine"),
                Block("c2", 360, 720, "🧪 Chemistry Class (උදේ වාරය)", "class"),
                Block("c3", 720, 1200, "📐 Combined Maths Class (හවස/රෑ වාරය – 8:00 PM දක්වා)", "class"),
                Block("c4", 1200, 1260, "ගෙදර ඇවිත් නාන්න + රෑ කෑම + විවේකය", "break"),
                Block("c5", 1260, 1335, "🧪 Chemistry අද class notes review + වැදගත් කරුණු", "chemistry"),
                Block("c6", 1340, nightEnd, "📐 Combined Maths අද class ගණන් 2–3ක් තනියම නැවත හදන්න", "maths"),
                Block("c7", bedRel, null, "🌙 නිදාගන්න! (${wb.tonightBedSI})", "sleep")
            )
            "D" -> listOf(
                Block("d1", wb.todayWakeMins, 360, "නැගිටීම, ලෑස්ති වීම (වි. ${state.sleepCfg.prepMins})", "routine"),
                Block("d2", 360, 720, "⚛️ Physics Class (උදේ වාරය)", "class"),
                Block("d3", 720, 840, "⚛️ Physics Class (2:00 PM දක්වා)", "class"),
                Block("d4", 840, 1020, "ගෙදර යාම (~5:00 PM) + නාන්න + විවේකය", "break"),
                Block("d5", 1020, 1065, "කෑම / තේ + විවේකය", "break"),
                Block("d6", 1065, 1155, "⚛️ Physics class review + homework", "physics"),
                Block("d7", 1155, 1200, "රෑ කෑම + පවුලේ අය එක්ක", "break"),
                Block("d8", 1200, 1320, "🎥 සිකුරාදා Combined Maths Recording – කොටස 1", "maths"),
                Block("d9", 1330, nightEnd, "📐 Maths Part A + 🧪 Chem calc drill 3 + Error log", "review"),
                Block("d10", bedRel, null, "🌙 නිදාගන්න! (${wb.tonightBedSI})", "sleep")
            )
            "B_EARLY", "B_AM" -> listOf(
                Block("ba1", wb.todayWakeMins, studyStart, "නැගිටීම, මුහුණ සෝදා ඇඳගැනීම", "routine"),
                Block("ba2", studyStart, 720, "🏫 Class / Paper Class (උදේ වාරය)", "class"),
                Block("ba3", 720, 810, "කෑම + විවේකය", "break"),
                Block("ba4", 810, 960, "📐 Combined Maths (එදා Maths class නම් → Physics / Chem)", "maths"),
                Block("ba5", 975, 1080, "📝 Class review / paper marking (පැය 24–48 නීතිය)", "review"),
                Block("ba6", 1080, 1140, "රෑ කෑම + විවේකය", "break"),
                Block("ba7", 1140, 1260, "🧪 Chemistry / Physics (අද අඩු වුණු විෂය)", "chemistry"),
                Block("ba8", 1275, nightEnd, "🌙 Night Deep Focus: Maths Part A + MCQ + Error log", "maths"),
                Block("ba9", bedRel, null, "🌙 නිදාගන්න! (${wb.tonightBedSI})", "sleep")
            )
            "B_PM" -> buildList {
                add(Block("bp1", wb.todayWakeMins, studyStart, "නැගිටීම, ලෑස්ති වීම", "routine"))
                add(Block("bp2", studyStart, if (gymOn) gStart else 540, "📐 Combined Maths (උදේ පාඩම)", "maths"))
                if (gymOn) add(Block("gym", gStart, gEnd, gymDesc, "gym"))
                add(Block("bp3", if (gymOn) gEnd + 15 else 555, 720, "⚛️ Physics හෝ 🧪 Chemistry", "physics"))
                add(Block("bp4", 720, 810, "දවල් කෑම + විවේකය", "break"))
                add(Block("bp5", 840, 1140, "🏫 Class / Paper Class (හවස)", "class"))
                add(Block("bp6", 1140, 1200, "රෑ කෑම + නාන්න", "break"))
                add(Block("bp7", 1200, 1290, "📝 අද class note review + MCQ 15", "review"))
                add(Block("bp8", 1300, nightEnd, "🌙 Night Revision: Maths / Error log / Flashcards", "maths"))
                add(Block("bp9", bedRel, null, "🌙 නිදාගන්න! (${wb.tonightBedSI})", "sleep"))
            }
            "SUN" -> listOf(
                Block("s1", wb.todayWakeMins, studyStart, "නැගිටීම, ලෑස්ති වීම + උදේ කෑම", "routine"),
                Block("s2", studyStart, 510, "📐 සැහැල්ලු Warm-up: Formula පොත + Error log", "review"),
                Block("s3", 510, 690, "📝 Weekly Test (Pure / Applied)", "maths"),
                Block("s4", 690, 780, "දවල් කෑම + විවේකය", "break"),
                Block("s5", 780, 900, "📋 සතියේ Weekly Review & Paper ලකුණු", "review"),
                Block("s6", 900, 1140, "🌿 නිදහස් හවස – විවේකය / Treat!", "break"),
                Block("s7", 1140, 1275, "📐 සතියේ දුර්වල topic එකෙන් past paper ප්‍රශ්න 3–4ක්", "maths"),
                Block("s8", 1285, nightEnd, "🌙 Spaced Repetition (1-3-7-21) + හෙට පොත් ලෑස්ති", "review"),
                Block("s9", bedRel, null, "🌙 නිදාගන්න! (${wb.tonightBedSI})", "sleep")
            )
            else -> if (gymOn && gStart <= 420) {
                val afterGym = gEnd + 30
                val b1End = maxOf(afterGym + 120, 705)
                val b2Start = b1End + 10
                val b2End = b2Start + 110
                listOf(
                    Block("ga0", wb.todayWakeMins, gStart, "නැගිටීම, Gym ඇඳගැනීම", "routine", r123),
                    Block("gym", gStart, gEnd, gymDesc, "gym", r123),
                    Block("ga2", gEnd, afterGym, "නාන්න + Post-workout / උදේ කෑම", "break", r123),
                    Block("ga1", afterGym, b1End, "📐 Block 1: Combined Maths (Fresh පිට අමාරු පාඩම!)", "maths", r123),
                    Block("ga3", b2Start, b2End, "⚛️ Block 2: Physics (theory + ගණන්)", "physics", r123),
                    Block("ga4", b2End, b2End + 45, "දවල් කෑම + විවේකය", "break", r123),
                    Block("ga5", b2End + 45, b2End + 150, "📐 Block 3: Combined Maths (past paper ප්‍රශ්න)", "maths", r23),
                    Block("ga6", b2End + 160, b2End + 280, "🧪 Block 4: Chemistry", "chemistry", r123),
                    Block("ga7", b2End + 290, 1175, "📝 Block 5: Class homework / tutes / recording", "review", r3),
                    Block("ga8", 1175, 1215, "රෑ කෑම + විවේකය", "break", r123),
                    Block("ga9", 1215, 1300, "🧪 Block 6: MCQ (Phy 15 + Chem 15) + Chem calc drill 3", "chemistry", r23),
                    Block("ga10", 1310, nightEnd, "🌙 Night Deep Focus: Combined Maths Part A + Error log", "maths", r23),
                    Block("ga11", bedRel, null, "🌙 නිදාගන්න! (${wb.tonightBedSI})", "sleep", r123)
                )
            } else if (gymOn) {
                val afterGym = gEnd + 20
                listOf(
                    Block("ga0", wb.todayWakeMins, studyStart, "නැගිටීම, ලෑස්ති වීම", "routine", r123),
                    Block("ga1", studyStart, gStart, "📐 Block 1: Combined Maths (Gym යන්න කලින්!)", "maths", r123),
                    Block("gym", gStart, gEnd, gymDesc, "gym", r123),
                    Block("ga2", gEnd, afterGym, "නාන්න + Post-workout / උදේ කෑම", "break", r123),
                    Block("ga3", afterGym, afterGym + 120, "⚛️ Block 2: Physics (theory + ගණන්)", "physics", r123),
                    Block("ga4", 740, 795, "දවල් කෑම + විවේකය", "break", r123),
                    Block("ga5", 795, 900, "📐 Block 3: Combined Maths (past paper ප්‍රශ්න)", "maths", r23),
                    Block("ga6", 915, 1035, "🧪 Block 4: Chemistry", "chemistry", r123),
                    Block("ga7", 1050, 1140, "📝 Block 5: Class homework / tutes / recording", "review", r3),
                    Block("ga8", 1140, 1185, "රෑ කෑම + විවේකය", "break", r123),
                    Block("ga9", 1185, 1275, "🧪 Block 6: MCQ (Phy 15 + Chem 15) + Chem calc drill 3", "chemistry", r23),
                    Block("ga10", 1285, nightEnd, "🌙 Night Deep Focus: Combined Maths Part A + Error log", "maths", r23),
                    Block("ga11", bedRel, null, "🌙 නිදාගන්න! (${wb.tonightBedSI})", "sleep", r123)
                )
            } else {
                val wedNote = if (dIdx == 2) " (බදාදා: ඊයේ notes review)" else ""
                listOf(
                    Block("a0", wb.todayWakeMins, studyStart, "නැගිටීම, මුහුණ සෝදා වතුර වීදුරුවක්", "routine", r123),
                    Block("a1", studyStart, 510, "📐 Block 1: Combined Maths$wedNote", "maths", r123),
                    Block("a2", 510, 545, "උදේ කෑම + විවේකය", "break", r123),
                    Block("a3", 545, 675, "⚛️ Block 2: Physics (theory + ගණන්)", "physics", r123),
                    Block("a4", 690, 795, "📐 Block 3: Combined Maths (past paper ප්‍රශ්න)", "maths", r23),
                    Block("a5", 795, 855, "දවල් කෑම + විවේකය", "break", r123),
                    Block("a6", 855, 990, "🧪 Block 4: Chemistry", "chemistry", r123),
                    Block("a7", 990, 1035, "ව්‍යායාම / ඇවිදීම / විවේකය", "break", r123),
                    Block("a8", 1035, 1140, "📝 Block 5: Class homework / tutes / recording", "review", r3),
                    Block("a9", 1140, 1185, "රෑ කෑම + විවේකය", "break", r123),
                    Block("a10", 1185, 1275, "🧪 Block 6: MCQ (Phy 15 + Chem 15) + Chem calc drill 3", "chemistry", r23),
                    Block("a11", 1285, nightEnd, "🌙 Night Deep Focus: Combined Maths Part A + Error log", "maths", r23),
                    Block("a12", bedRel, null, "🌙 නිදාගන්න! (${wb.tonightBedSI})", "sleep", r123)
                )
            }
        }
    }

    fun buildUpcomingEvents(
        state: ScheduleState,
        nowZdt: ZonedDateTime = ZonedDateTime.now(COLOMBO)
    ): List<ScheduledEvent> {
        val nowMs = nowZdt.toInstant().toEpochMilli()
        val todayDate = nowZdt.toLocalDate()
        val planStart = parseDateOr(state.startDate, PLAN_START)
        val examDate = parseDateOr(state.examDate, EXAM_DATE)
        val out = mutableListOf<ScheduledEvent>()

        for (dayOffset in 0..3) {
            val date = todayDate.plusDays(dayOffset.toLong())
            val dateIso = date.toString()
            val tomorrowIso = date.plusDays(1).toString()
            val ovrToday = state.dayOverrides[dateIso]
            val ovrTomorrow = state.dayOverrides[tomorrowIso]
            val dIdx = date.dayOfWeek.value - 1 // 0=Mon..6=Sun
            val rawDays = ChronoUnit.DAYS.between(planStart, date)
            val isPreStartDay = rawDays < 0
            val weekIdx = if (isPreStartDay) 0 else (rawDays / 7).toInt().coerceIn(0, 30)
            val wp = state.weeks.getOrElse(weekIdx) { ScheduleState.DEFAULT_WEEKS[0] }
            val wb = calcWakeBed(state, dIdx, ovrToday, ovrTomorrow)
            val dayLabel = when (dayOffset) {
                0 -> "අද"
                1 -> "හෙට"
                else -> DAYS_SHORT_SI[dIdx]
            }
            val sleepHrsTxt = if (state.sleepCfg.sleepHours % 1.0 == 0.0) {
                state.sleepCfg.sleepHours.toInt().toString()
            } else state.sleepCfg.sleepHours.toString()

            fun addEv(
                suffix: String,
                offsetMins: Int,
                category: String,
                title: String,
                body: String,
                isAlarm: Boolean = false,
                navTarget: String = "week"
            ) {
                val triggerZdt = date.atStartOfDay(COLOMBO).plusMinutes(offsetMins.toLong())
                val triggerMs = triggerZdt.toInstant().toEpochMilli()
                if (triggerMs <= nowMs + 2000L) return
                val evId = "${date}_${suffix}"
                val reqCode = 10_000 + (abs(evId.hashCode()) % 800_000)
                val evDayLabel = if (offsetMins >= 1440) {
                    val nextDate = date.plusDays(1)
                    if (nextDate == todayDate) "අද"
                    else if (nextDate == todayDate.plusDays(1)) "හෙට"
                    else DAYS_SHORT_SI[nextDate.dayOfWeek.value - 1]
                } else dayLabel
                out.add(
                    ScheduledEvent(
                        id = evId,
                        requestCode = reqCode,
                        triggerMillis = triggerMs,
                        dayLabel = evDayLabel,
                        timeLabel = fmtSI(offsetMins),
                        category = category,
                        title = title,
                        body = body,
                        isAlarm = isAlarm,
                        navTarget = navTarget,
                        profileName = state.profileName
                    )
                )
            }

            // Custom Firebase AI Alarms & Notifications for this date
            state.customAlarms.filter { it.enabled && (it.repeat == "daily" || it.date == dateIso) }.forEach { ca ->
                val mins = parseMins(ca.time)
                addEv(
                    "custom_${ca.id}",
                    mins,
                    if (ca.isAlarm) NotificationChannels.CAT_WAKEUP else NotificationChannels.CAT_BLOCKS,
                    (if (ca.isAlarm) "⏰ " else "🔔 ") + ca.title,
                    ca.body,
                    isAlarm = ca.isAlarm,
                    navTarget = "week"
                )
            }

            // Pre-start Sunday (2026-12-27): only schedule tonight's bedtime & wind-down so W1 starts Mon 2026-12-28 5:30 AM!
            if (isPreStartDay) {
                addEv(
                    "winddown",
                    wb.tonightBedRel - 15,
                    NotificationChannels.CAT_BEDTIME,
                    "🌙 හෙට W1 පටන් ගන්නවා! පොත් ලෑස්ති කරන්න",
                    "තව විනාඩි 15කින් (${wb.tonightBedSI}) නිදාගන්න වෙලාව! වැරදි පොත, Formula පොත, Gym ඇඳුම් ලෑස්ති කරන්න. ⏰ හෙට ${wb.tomorrowWakeSI} Auto Alarm එක සකස් කර ඇත."
                )
                addEv(
                    "bedtime",
                    wb.tonightBedRel,
                    NotificationChannels.CAT_BEDTIME,
                    "😴 දැන් නිදාගන්න! (පැය ${sleepHrsTxt}ක නින්ද)",
                    "⏰ හෙට උදේ ${wb.tomorrowWakeSI}ට Auto Alarm එක ඉබේම වදිනවා! සුභ රාත්‍රියක් ${state.profileName}."
                )
                continue
            }

            // 1. Auto Ringing Wake-Up Alarm
            val gEff = effectiveGym(state, ovrToday)
            val gStart = parseMins(gEff.start)
            val wakeTitle = when {
                wb.todayFlags.earlyGym -> "⏰ නැගිටින්න! අද උදේ ${fmtSI(gStart)} Gym දවසක් 💪"
                wb.todayFlags.earlyClass -> "⏰ නැගිටින්න! අද උදේ 6:00 පන්ති දවසක් 🏫"
                else -> "⏰ සුභ උදෑසනක් ${state.profileName}! නැගිටින්න ☀️"
            }
            val wakeBody = when {
                ovrToday != null && ovrToday.reason.isNotEmpty() -> "🤖 AI සැලැස්ම: ${ovrToday.reason} · ${fmtSI(wb.todayWakeMins)} Alarm"
                wb.todayFlags.earlyGym -> "මූණ හෝදලා Gym ඇඳගන්න (වි. ${state.sleepCfg.prepMins}). ${fmtSI(gStart)}ට Gym පිටත්වීම — දවසම Fresh!"
                wb.todayFlags.earlyClass -> "මූණ හෝදලා ඇඳගන්න (වි. ${state.sleepCfg.prepMins}). උදේ 6:00ට පන්ති පිටත්වීම — tutes & වතුර බෝතලේ ගන්න."
                else -> "වතුර වීදුරුවක් බීලා වි. ${state.sleepCfg.prepMins}න් ලෑස්ති වෙලා ${wp.id} පාඩම පටන් ගමු!"
            }
            addEv("wakeup", wb.todayWakeMins, NotificationChannels.CAT_WAKEUP, wakeTitle, wakeBody, isAlarm = true)

            // 2. Pre-Gym & Pre-Class Departure Reminders (10 mins before)
            if (wb.todayFlags.earlyGym && gStart >= 20) {
                val gymTip = if (state.profile == "theekshana") {
                    "වතුර බෝතලේ ගන්න. Ashinsha එක්කන් යන්නත් එක්ක (${fmtHrs(gEff.duration)}) Fresh Gym වාරය!"
                } else {
                    "වතුර බෝතලේ ගත්තද? (${fmtHrs(gEff.duration)}) Fresh Gym වාරයට සූදානම් වෙන්න!"
                }
                addEv(
                    "pre_gym",
                    gStart - 10,
                    NotificationChannels.CAT_DEPARTURE,
                    "🏋️ තව විනාඩි 10කින් (${fmtSI(gStart)}) Gym පිටත්වීම!",
                    gymTip
                )
            }
            if (isEarlyClassDay(state, dIdx, ovrToday)) {
                addEv(
                    "pre_class",
                    350,
                    NotificationChannels.CAT_DEPARTURE,
                    "🏫 තව විනාඩි 10කින් (උදේ 6:00) පන්ති පිටත්වීම!",
                    "Tutes, පෑන්, past paper පොත්, වතුර බෝතලේ ගත්තද? අද ${state.weekSched[dIdx]?.label ?: "Class"}."
                )
            }

            // 3. Every Study Block, Class & Break Notification (+ AI Date Override extraTasks)
            val baseBlocks = buildDayBlocks(state, dIdx, wb, ovrToday).filter {
                it.ramp == null || state.rampStage in it.ramp
            }
            val aiBlocks = ovrToday?.extraTasks?.mapIndexed { i, t ->
                val sM = parseMins(t.start)
                val eM = if (Regex("^\\d{2}:\\d{2}$").matches(t.end)) parseMins(t.end) else sM + 60
                Block("ai_${i + 1}", sM, eM, "🤖 ${t.task}", t.kind.ifEmpty { "review" })
            } ?: emptyList()
            val blocks = if (ovrToday?.replaceBlocks == true && aiBlocks.isNotEmpty()) {
                (baseBlocks.filter { it.kind == "routine" || it.kind == "sleep" || it.kind == "gym" } + aiBlocks).sortedBy { it.startM }
            } else {
                (baseBlocks + aiBlocks).sortedBy { it.startM }
            }
            blocks.forEachIndexed { idx, blk ->
                if (blk.kind == "routine" || blk.kind == "sleep") return@forEachIndexed
                if (blk.kind == "gym") {
                    addEv(
                        "blk_${blk.id}",
                        blk.startM,
                        NotificationChannels.CAT_DEPARTURE,
                        "🏋️ Gym වෙලාව! (${fmtSI(blk.startM)})",
                        blk.task
                    )
                    return@forEachIndexed
                }
                if (blk.kind == "break") {
                    val nextBlk = blocks.getOrNull(idx + 1)
                    val backTxt = nextBlk?.let { " ඊළඟ වැඩේ: ${fmtSI(it.startM)} (${it.task.take(36)})." } ?: ""
                    addEv(
                        "blk_${blk.id}",
                        blk.startM,
                        NotificationChannels.CAT_BREAKS_HABITS,
                        "☕ විවේකය / කෑම වෙලාව (${fmtSI(blk.startM)})",
                        blk.task + backTxt
                    )
                    return@forEachIndexed
                }

                // Study / Class / Review block enriched with this week's syllabus topic
                val topicSuffix = when (blk.kind) {
                    "maths" -> "\n${wp.id}: Pure: ${wp.mp} | Applied: ${wp.ma}"
                    "physics" -> "\n${wp.id} Physics: ${wp.p}"
                    "chemistry" -> "\n${wp.id} Chemistry: ${wp.c}"
                    else -> if (wp.sp.isNotEmpty()) "\n${wp.id}: ${wp.sp}" else ""
                }
                val title = when (blk.kind) {
                    "class" -> "🏫 පන්තිය පටන් ගන්න වෙලාව!"
                    "maths" -> "📐 Combined Maths වාරය!"
                    "physics" -> "⚛️ Physics වාරය!"
                    "chemistry" -> "🧪 Chemistry වාරය!"
                    else -> "📝 පුනරීක්ෂණ / Homework වාරය!"
                }
                val navTarget = if (blk.id == "s5") "sunday" else "week"
                addEv(
                    "blk_${blk.id}",
                    blk.startM,
                    NotificationChannels.CAT_BLOCKS,
                    title,
                    blk.task + topicSuffix,
                    navTarget = navTarget
                )
            }

            // 4. Evening Daily Habits, Spaced Repetition & Error Log Check-in
            val checkInMin = if (state.weekSched[dIdx]?.type == "C") 1250 else 1230 // 8:50 PM Tue, 8:30 PM others
            val daysLeft = maxOf(0, ChronoUnit.DAYS.between(date, examDate).toInt())
            addEv(
                "evening_checkin",
                checkInMin,
                NotificationChannels.CAT_BREAKS_HABITS,
                "📋 දවසේ පුරුදු & Revision Check-in",
                "අද පුරුදු: ${state.counts.habitsDone}/4 · 1-3-7-21 Revision: ${state.counts.dueReviews} · වැරදි පොත: ${state.counts.openErrors}. විභාගයට දින ${daysLeft}යි!",
                navTarget = if (state.counts.dueReviews > 0) "revision" else "week"
            )

            // 5. Sunday Weekly Review Reminder
            if (dIdx == 6) {
                addEv(
                    "sunday_review",
                    780, // 1:00 PM
                    NotificationChannels.CAT_BREAKS_HABITS,
                    "📋 ඉරිදා Weekly Review & Paper ලකුණු!",
                    "සතියේ පැය, checklist සහ paper ලකුණු update කරලා ඊළඟ සතිය සැලසුම් කරන්න. විභාගයට තව දින ${daysLeft}යි!",
                    navTarget = "sunday"
                )
            }

            // 6. 15-min Pre-Bedtime Wind-Down + Exact 6h-Sleep Bedtime & Tomorrow Alarm Notice
            addEv(
                "winddown",
                wb.tonightBedRel - 15,
                NotificationChannels.CAT_BEDTIME,
                "🌙 තව විනාඩි 15කින් නිදාගන්න වෙලාව!",
                "පොත් අකුලලා හෙට උදේට ඕන දේවල් ලෑස්ති කරන්න. ⏰ හෙට (${DAYS_SHORT_SI[(dIdx + 1) % 7]}) උදේ ${wb.tomorrowWakeSI} Auto Alarm එක සකස් කර ඇත."
            )
            addEv(
                "bedtime",
                wb.tonightBedRel,
                NotificationChannels.CAT_BEDTIME,
                "😴 දැන් නිදාගන්න! (${wb.tonightBedSI} · ${sleepHrsTxt}h Sleep)",
                "⏰ හෙට උදේ ${wb.tomorrowWakeSI}ට Auto Alarm එක ඉබේම වදිනවා! හොඳ නින්දක් ${state.profileName}."
            )
        }

        return out.sortedBy { it.triggerMillis }.take(60)
    }
}
