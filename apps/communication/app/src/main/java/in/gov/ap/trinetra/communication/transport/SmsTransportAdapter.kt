package `in`.gov.ap.trinetra.communication.transport

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Telephony
import android.telephony.SmsManager
import androidx.core.content.ContextCompat
import `in`.gov.ap.trinetra.communication.model.MessageEnvelope

data class SmsSubmissionResult(
  val submittedToTelephony: Boolean,
  val partsCount: Int,
  val statusNote: String,
)

/**
 * Android SMS transport adapter.
 * Explicitly distinguishes SMS submission to Android SmsManager from recipient delivery.
 */
class SmsTransportAdapter(private val context: Context) {
  fun hasSmsPermissions(): Boolean {
    val sendOk = ContextCompat.checkSelfPermission(context, Manifest.permission.SEND_SMS) ==
      PackageManager.PERMISSION_GRANTED
    val recvOk = ContextCompat.checkSelfPermission(context, Manifest.permission.RECEIVE_SMS) ==
      PackageManager.PERMISSION_GRANTED
    return sendOk && recvOk
  }

  fun sendCompactEnvelope(destinationPhone: String, envelope: MessageEnvelope): SmsSubmissionResult {
    if (!hasSmsPermissions()) {
      return SmsSubmissionResult(false, 0, "SEND_SMS / RECEIVE_SMS permission not granted.")
    }
    val parts = SmsCodec.encodeParts(envelope)
    return try {
      val smsManager = context.getSystemService(SmsManager::class.java)
      for (part in parts) {
        smsManager.sendTextMessage(destinationPhone, null, part, null, null)
      }
      SmsSubmissionResult(
        submittedToTelephony = true,
        partsCount = parts.size,
        statusNote = "Submitted ${parts.size} TRN1 SMS part(s) to Android telephony. Delivery unknown until ACK.",
      )
    } catch (ex: Exception) {
      SmsSubmissionResult(false, parts.size, "SMS submission failed: ${ex.message}")
    }
  }
}

class SmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
    for (sms in messages) {
      val body = sms.messageBody ?: continue
      if (body.startsWith("TRN1|")) {
        SmsCodec.decodePart(body)
      }
    }
  }
}
