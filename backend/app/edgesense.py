"""EdgeSense twin: the hardware-aware router, driven by a simulated phone state.

On the real phone the state comes from Android APIs (BatteryManager, PowerManager,
ActivityManager, ConnectivityManager) and the backend actually runs the model.
Here the state is set from the Device screen and every decision is logged with
simulated = True, so no number in the twin pretends to be a hardware measurement.
"""

RULE_TASKS = {"origin_trace", "mastery", "rubric_scoring", "agent_rules", "validator", "scheduler", "snap_check"}
ALWAYS_LOCAL = {"retrieval", "tts"}                        # small models, always on the phone
SHORT_TASKS = {"tutor_reply", "explain_grading", "speech_to_text", "snap_learn"}
LONG_TASKS = {"lesson", "question_bank", "teach_it"}
CLOUD_ONLY = {"answer_sheet_grading", "lecture_notes", "course_search", "skill_extraction", "whatsapp", "class_sync"}

# Output caps in tokens. EdgeSense shortens generation when the phone is hot (HackTracker measures heat).
BASE_CAP = {"tutor_reply": 256, "explain_grading": 256, "snap_learn": 320, "lesson": 600, "question_bank": 900,
            "teach_it": 800, "answer_sheet_grading": 500, "lecture_notes": 700, "skill_extraction": 300}

TASK_LABELS = {
    "origin_trace": "Origin Trace", "mastery": "Mastery engine", "rubric_scoring": "Rubric scoring",
    "agent_rules": "Agent rules", "validator": "AI Output Validator",
    "speech_to_text": "Speech to text", "explain_grading": "Explain-back grading", "tutor_reply": "Tutor reply",
    "snap_learn": "Snap & Learn", "lesson": "Micro-lesson", "question_bank": "Question bank",
    "teach_it": "Teach It card", "answer_sheet_grading": "Answer-sheet grading",
    "lecture_notes": "Lecture notes", "course_search": "Course search", "scheduler": "Study scheduler",
    "snap_check": "Snap & Learn step check", "retrieval": "Pack retrieval (embeddings)", "tts": "Text to speech",
    "skill_extraction": "Interview skill extraction", "whatsapp": "WhatsApp reminder", "class_sync": "Classroom sync",
}


def route(task: str, s) -> tuple[str, str]:
    local = "npu" if s.npu_verified else "gpu"
    local_why = "NPU verified on this chip" if s.npu_verified else "NPU not verified, GPU fallback"
    if s.free_mem_mb < 1500:
        local, local_why = "cpu", "low memory: smaller model on CPU"
    warm = s.thermal in ("moderate", "severe")
    low_battery = s.battery < 30 and not s.charging

    if task in RULE_TASKS:
        return "cpu", "Deterministic rules, no AI needed"
    if task in ALWAYS_LOCAL:
        return local, f"Small on-device model ({local_why})"
    if task in CLOUD_ONLY:
        return ("cloud", "Heavy task, cloud API") if s.online else ("queued", "Offline: queued until online")
    if task in LONG_TASKS:
        if s.online:
            return "cloud", "Long generation goes to the cloud and is saved on the phone"
        if s.thermal == "severe":
            return "cached", "Offline and phone very hot: saved pack content only"
        return local, f"Offline: local model ({local_why})"
    # short, interactive tasks
    if s.online and (s.thermal == "severe" or low_battery):
        why = "phone very hot" if s.thermal == "severe" else "battery below 30% and not charging"
        return "cloud", f"Moved to the cloud: {why}"
    if warm and not s.online:
        return local, f"Local with shorter output: phone warm and offline ({local_why})"
    return local, f"Interactive task stays on the phone ({local_why})"


def routing_table(s) -> list[dict]:
    return [{"task": t, "label": TASK_LABELS[t], "backend": route(t, s)[0], "reason": route(t, s)[1]}
            for t in TASK_LABELS]


def output_cap(task: str, s) -> int | None:
    """Maximum output tokens for a generation task under the current phone state (None = no generation)."""
    cap = BASE_CAP.get(task)
    if cap is None:
        return None
    if s.thermal == "severe":
        return max(96, cap // 2)
    if s.thermal == "moderate" and not s.online:
        return int(cap * 0.75)
    return cap


def npu_status(s) -> dict:
    """Simulated NPU verification result, shown on the hardware dashboard with its reason."""
    if s.npu_verified:
        return {"verified": True, "reason": "Chip on the runtime's NPU list, model loaded and test prompt passed (simulated)"}
    return {"verified": False,
            "reason": "SM8975 not yet confirmed on the LiteRT-LM NPU list: using GPU, then CPU (simulated; check on day 1)"}
