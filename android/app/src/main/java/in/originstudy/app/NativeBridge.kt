package `in`.originstudy.app

import android.Manifest
import android.content.*
import android.content.pm.LabeledIntent
import android.os.*
import android.speech.*
import android.speech.tts.TextToSpeech
import android.webkit.JavascriptInterface
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.util.Locale

class NativeBridge(private val activity: MainActivity) : Transport(activity) {
    private var recognizer: SpeechRecognizer? = null
    private var generation = 0
    private val reminders = ScheduleStore(activity)
    @Volatile private var ready = false
    private val speaker = TextToSpeech(activity) { status -> ready = status == TextToSpeech.SUCCESS }

    @JavascriptInterface fun speak(text: String, tag: String): Boolean {
        val locale = Locale.forLanguageTag(tag)
        if (!ready || speaker.isLanguageAvailable(locale) < 0 || speaker.setLanguage(locale) < 0) return false
        val size = TextToSpeech.getMaxSpeechInputLength()
        return text.chunked(size).withIndex().all { (n, part) ->
            speaker.speak(part, if (n == 0) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD,
                null, "lesson-$n") == TextToSpeech.SUCCESS
        }
    }

    @JavascriptInterface fun stopSpeaking() { speaker.stop() }

    private fun speech(kind: String, text: String = "") {
        activity.event("speech",JSONObject().put("kind",kind).put("text",text))
    }
    @JavascriptInterface fun startListening(lang: String) = activity.runOnUiThread {
        val turn = ++generation
        recognizer?.destroy()
        recognizer = null
        speaker.stop()
        if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
            activity.message("No speech recognition service is available. Type your answer instead.")
            speech("end")
            return@runOnUiThread
        }
        activity.ask(Manifest.permission.RECORD_AUDIO,
            "Use your microphone to transcribe an answer. Your Android speech service may process audio online.") { ok ->
            if (generation != turn) return@ask
            if (!ok) { speech("end"); return@ask }
            try {
                val current = SpeechRecognizer.createSpeechRecognizer(activity)
                recognizer = current
                current.setRecognitionListener(object: RecognitionListener {
                    fun send(b: Bundle?, kind: String) {
                        if (generation != turn) return
                        val answer = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                        if (!answer.isNullOrBlank()) speech(kind,answer)
                    }
                    override fun onPartialResults(b: Bundle?) = send(b, "partial")
                    override fun onResults(b: Bundle?) {
                        if (generation == turn) { send(b,"final"); speech("end") }
                    }
                    override fun onError(error: Int) {
                        if (generation == turn) {
                            speech("end")
                            activity.message("No speech result. Try again or type your answer.")
                        }
                    }
                    override fun onReadyForSpeech(params: Bundle?) {}
                    override fun onBeginningOfSpeech() {}
                    override fun onEndOfSpeech() {}
                    override fun onRmsChanged(rms: Float) {}
                    override fun onBufferReceived(buffer: ByteArray?) {}
                    override fun onEvent(event: Int, params: Bundle?) {}
                })
                current.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,true)
                })
            } catch (_: Exception) { speech("end"); activity.message("Speech unavailable. Type your answer.") }
        }
    }
    @JavascriptInterface fun stopListening() = activity.runOnUiThread {
        if (recognizer == null) { generation++; speech("end") } else recognizer?.stopListening()
    }
    @JavascriptInterface fun cancelListening() = activity.runOnUiThread {
        generation++
        recognizer?.cancel()
    }

    @JavascriptInterface fun remindersEnabled(id: String) = reminders.enabled(id) && reminders.allowed()
    @JavascriptInterface fun schedule(id: String, json: String, enable: Boolean) = activity.runOnUiThread {
        fun finish(ok: Boolean) {
            val success = ok && runCatching {
                reminders.replace(id, if (enable) json else null)
            }.isSuccess
            activity.event("reminders", JSONObject().put("id",id).put("on",success && enable).put("ok",success))
        }
        if (!enable) finish(true)
        else if (Build.VERSION.SDK_INT >= 33) activity.ask(Manifest.permission.POST_NOTIFICATIONS,
            "Get reminders for your exams, teaching tasks and interviews, even with OriginStudy closed.") {
                finish(it && reminders.allowed())
            }
        else finish(reminders.allowed())
    }

    @JavascriptInterface fun printPage() = activity.runOnUiThread {
        try { activity.printPage() } catch (_: Exception) { activity.message("Printing is unavailable on this device.") }
    }

    @JavascriptInterface fun shareCalendar(content: String) = activity.runOnUiThread {
        try {
            val f = File.createTempFile("OriginStudy-", ".ics", File(activity.cacheDir,"exports").apply { mkdirs() })
            f.writeText(content)
            val uri = FileProvider.getUriForFile(activity, activity.packageName+".files",f)
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "text/calendar"
                putExtra(Intent.EXTRA_STREAM,uri)
                clipData = ClipData.newUri(activity.contentResolver,"Study planner",uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val view = Intent(Intent.ACTION_VIEW).setDataAndType(uri,"text/calendar")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            val chooser = Intent.createChooser(send,"Share planner")
            if (view.resolveActivity(activity.packageManager) != null) {
                chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS,
                    arrayOf(LabeledIntent(view,activity.packageName,"Add to calendar",R.drawable.icon)))
            }
            activity.startActivity(chooser)
        } catch (_: Exception) { activity.message("No calendar or sharing app is available.") }
    }

    fun shutdown() {
        generation++
        recognizer?.destroy()
        speaker.shutdown()
    }
}
