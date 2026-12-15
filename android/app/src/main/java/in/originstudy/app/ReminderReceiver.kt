package `in`.originstudy.app

import android.annotation.SuppressLint
import android.app.*
import android.content.*
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import org.json.JSONObject

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val store = ScheduleStore(context)
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) store.restore()
        else intent.data?.lastPathSegment?.let { store.fire(it) }
    }
}

// Only the next wakeup is armed, even for a full term of exams.
class ScheduleStore(private val context: Context) {
    private val prefs = context.getSharedPreferences("reminders", Context.MODE_PRIVATE)
    private val alarms = context.getSystemService(AlarmManager::class.java)
    private val channel = "planner"
    private val manager = context.getSystemService(NotificationManager::class.java)
    private val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    private fun alarm(key: String) = PendingIntent.getBroadcast(context, 0,
        Intent(context, ReminderReceiver::class.java).setData(Uri.Builder().scheme("study").authority("alarm")
            .appendPath(key).build()), flags)

    fun enabled(key: String) = prefs.contains(key)
    fun allowed(): Boolean = NotificationManagerCompat.from(context).areNotificationsEnabled() &&
        manager.getNotificationChannel(channel)?.importance != NotificationManager.IMPORTANCE_NONE

    fun replace(key: String, events: String?) {
        alarms.cancel(alarm(key))
        if (events == null) {
            prefs.edit().remove(key).apply()
            return
        }
        val rows = JSONArray(events)
        val now = System.currentTimeMillis()
        val queue = mutableListOf<JSONObject>()
        for (i in 0 until rows.length()) {
            val item = rows.getJSONObject(i)
            val start = item.getLong("start")
            val name = item.getString("title").take(130)
            for ((offset, label) in listOf(86400000L to "Tomorrow", 3600000L to "In one hour", 0L to "Scheduled now")) {
                if (start - offset > now) queue.add(JSONObject().put("at",start-offset).put("title",name).put("label",label))
            }
        }
        arm(key, queue.sortedBy { it.getLong("at") })
    }

    private fun arm(key: String, items: List<JSONObject>) {
        prefs.edit().putString(key, JSONArray(items).toString()).apply()
        val next = items.firstOrNull() ?: return
        alarms.setWindow(AlarmManager.RTC_WAKEUP, next.getLong("at"), 600000L, alarm(key))
    }

    fun restore() { prefs.all.keys.forEach { fire(it) } }

    @SuppressLint("MissingPermission")
    fun fire(key: String) {
        val queue = JSONArray(prefs.getString(key,null) ?: return)
        val now = System.currentTimeMillis()
        val upcoming = mutableListOf<JSONObject>()
        manager.createNotificationChannel(NotificationChannel(channel,"Study reminders",NotificationManager.IMPORTANCE_DEFAULT))
        for (i in 0 until queue.length()) {
            val item = queue.getJSONObject(i)
            val at = item.getLong("at")
            if (at > now) upcoming.add(item)
            else if (allowed() && now-at < 3600000L) {
                val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java)
                    .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP), flags)
                val notification = NotificationCompat.Builder(context,channel)
                    .setSmallIcon(R.drawable.reminder).setColor(0xff6244e7.toInt())
                    .setContentTitle(item.getString("title")).setContentText(item.getString("label"))
                    .setContentIntent(open).setAutoCancel(true).setWhen(at)
                    .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).build()
                try { manager.notify((key+item.toString()).hashCode(),notification) } catch (_: SecurityException) {}
            }
        }
        arm(key, upcoming)
    }
}
