package `in`.gov.ap.trinetra.field.data

import android.content.Context
import android.net.Uri
import `in`.gov.ap.trinetra.field.model.IncidentReport
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.util.UUID

class IncidentStore(private val context: Context) {
  private val json = Json {
    prettyPrint = true
    ignoreUnknownKeys = true
  }

  private val storeFile = File(context.filesDir, "incidents.json")
  private val photosDir = File(context.filesDir, "incident_photos").apply { mkdirs() }
  val meshMediaDir = File(context.filesDir, "mesh_media").apply { mkdirs() }

  fun loadIncidents(): List<IncidentReport> {
    if (!storeFile.exists()) return emptyList()
    return runCatching {
      json.decodeFromString<List<IncidentReport>>(storeFile.readText())
        .sortedByDescending { it.createdAtEpochMs }
    }.getOrDefault(emptyList())
  }

  fun saveIncident(report: IncidentReport): List<IncidentReport> {
    val current = loadIncidents().filterNot { it.id == report.id }.toMutableList()
    current.add(0, report)
    storeFile.writeText(json.encodeToString(current))
    return current
  }

  fun markAllExported(ids: Set<String>): List<IncidentReport> {
    val updated = loadIncidents().map {
      if (it.id in ids) it.copy(exportedToUsb = true) else it
    }
    storeFile.writeText(json.encodeToString(updated))
    return updated
  }

  fun createTempPhotoFile(): File {
    return File(photosDir, "IMG_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(6)}.jpg")
  }

  fun copyUriToPhotoFile(uri: Uri): File? {
    return runCatching {
      val dest = createTempPhotoFile()
      context.contentResolver.openInputStream(uri)?.use { input ->
        dest.outputStream().use { output -> input.copyTo(output) }
      }
      if (dest.exists() && dest.length() > 0L) dest else null
    }.getOrNull()
  }
}
