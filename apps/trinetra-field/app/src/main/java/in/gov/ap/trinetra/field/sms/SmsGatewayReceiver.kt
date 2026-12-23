package `in`.gov.ap.trinetra.field.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import `in`.gov.ap.trinetra.field.cloud.SupabaseUploader
import `in`.gov.ap.trinetra.field.data.IncidentStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Mode 2 SMS Scraper / Gateway Receiver:
 * Runs on the designated gateway phone (9704915150) when SMS Gateway Mode is enabled.
 * Captures incoming TRN1|... SMS reports, stores them locally, and forwards them
 * over the internet to Supabase so they appear in Web Command Centre -> Evidence Inspection.
 */
class SmsGatewayReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    val uploader = SupabaseUploader(context.applicationContext)
    if (!uploader.smsGatewayEnabled) return

    val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
    val store = IncidentStore(context.applicationContext)
    val pending = goAsync()

    CoroutineScope(Dispatchers.IO).launch {
      try {
        for (sms in messages) {
          val body = sms.messageBody ?: continue
          val sender = sms.originatingAddress ?: "unknown"
          val parsed = SmsGatewayCodec.decode(body, sender) ?: continue
          store.saveIncident(parsed)
          if (uploader.isSignedIn()) {
            uploader.uploadIncidentReport(parsed, sourceLabel = "sms_gateway_9704915150")
          }
        }
      } finally {
        pending.finish()
      }
    }
  }
}
