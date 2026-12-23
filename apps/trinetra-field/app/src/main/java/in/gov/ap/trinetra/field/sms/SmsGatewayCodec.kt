package `in`.gov.ap.trinetra.field.sms

import android.content.Context
import android.os.Build
import android.telephony.SmsManager
import `in`.gov.ap.trinetra.field.model.IncidentReport
import java.util.Locale

object SmsGatewayCodec {
  const val GATEWAY_NUMBER = "9704915150"
  const val PREFIX = "TRN1"

  fun encode(report: IncidentReport): String {
    val cleanCat = report.category.replace("|", "/").take(18)
    val cleanSev = report.severity.replace("|", "/").take(10)
    val cleanOfficer = report.officerName.replace("|", "/").take(18)
    val rawNotes = (report.title.ifBlank { "" } + " " + report.description).trim().replace("|", "/").replace("\n", " ")
    val lat = String.format(Locale.US, "%.5f", report.latitude)
    val lon = String.format(Locale.US, "%.5f", report.longitude)
    val header = "$PREFIX|${report.id}|$cleanCat|$cleanSev|$lat|$lon|$cleanOfficer|"
    val maxNotes = (158 - header.length).coerceAtLeast(12)
    return header + rawNotes.take(maxNotes)
  }

  fun decode(body: String, senderPhone: String): IncidentReport? {
    val trimmed = body.trim()
    if (!trimmed.startsWith("$PREFIX|")) return null
    val parts = trimmed.split("|", limit = 8)
    if (parts.size < 8) return null
    val lat = parts[4].toDoubleOrNull() ?: return null
    val lon = parts[5].toDoubleOrNull() ?: return null
    val id = parts[1].ifBlank { return null }
    val category = parts[2].ifBlank { "Other" }
    val severity = parts[3].ifBlank { "High" }
    val officer = parts[6].ifBlank { "SMS Officer" }
    val notes = parts[7]
    return IncidentReport(
      id = id,
      officerName = "$officer ($senderPhone)",
      title = "$category via SMS ($id)",
      category = category,
      severity = severity,
      description = notes,
      latitude = lat,
      longitude = lon,
      gpsProvider = "sms_gateway",
      photoPaths = emptyList(),
    )
  }

  fun sendSmsReport(context: Context, report: IncidentReport, targetNumber: String = GATEWAY_NUMBER): Result<String> {
    return runCatching {
      val payload = encode(report)
      val manager = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        context.getSystemService(SmsManager::class.java)
      } else {
        @Suppress("DEPRECATION")
        SmsManager.getDefault()
      } ?: error("SmsManager unavailable on this device.")
      manager.sendTextMessage(targetNumber, null, payload, null, null)
      "SMS dispatched to $targetNumber (${payload.length} chars)"
    }
  }
}
