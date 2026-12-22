package `in`.gov.ap.trinetra.field.data

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import `in`.gov.ap.trinetra.field.model.IncidentReport
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

data class UsbExportResult(
  val bundleName: String,
  val displayPath: String,
  val incidentCount: Int,
  val photoCount: Int,
)

object UsbExporter {
  private val json = Json { prettyPrint = true }

  fun exportBundle(context: Context, incidents: List<IncidentReport>): Result<UsbExportResult> {
    return runCatching {
      require(incidents.isNotEmpty()) { "No saved incidents to export." }
      val stamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
      val zipFileName = "trinetra_usb_bundle_$stamp.zip"

      // Also build CSV summary for immediate spreadsheet viewing on laptop
      val csvHeader = "id,officer_name,title,category,severity,latitude,longitude,accuracy_m,gps_provider,photo_count,created_at,description"
      val csvRows = incidents.map { inc ->
        val safeTitle = inc.title.replace("\"", "\"\"")
        val safeDesc = inc.description.replace("\"", "\"\"").replace("\n", " ")
        val safeOfficer = inc.officerName.replace("\"", "\"\"")
        val iso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(Date(inc.createdAtEpochMs))
        listOf(
          inc.id,
          "\"$safeOfficer\"",
          "\"$safeTitle\"",
          inc.category,
          inc.severity,
          inc.latitude.toString(),
          inc.longitude.toString(),
          inc.accuracyMeters?.toString() ?: "",
          inc.gpsProvider,
          inc.photoPaths.size.toString(),
          iso,
          "\"$safeDesc\"",
        ).joinToString(",")
      }
      val csvContent = (listOf(csvHeader) + csvRows).joinToString("\n")
      val jsonContent = json.encodeToString(incidents)

      var exportedPhotos = 0

      val writeZipToStream: (java.io.OutputStream) -> Unit = { rawOut ->
        ZipOutputStream(rawOut.buffered()).use { zos ->
          zos.putNextEntry(ZipEntry("incidents.json"))
          zos.write(jsonContent.toByteArray(Charsets.UTF_8))
          zos.closeEntry()

          zos.putNextEntry(ZipEntry("incidents.csv"))
          zos.write(csvContent.toByteArray(Charsets.UTF_8))
          zos.closeEntry()

          for (inc in incidents) {
            inc.photoPaths.forEachIndexed { idx, path ->
              val file = File(path)
              if (file.exists()) {
                zos.putNextEntry(ZipEntry("photos/${inc.id}_${idx + 1}_${file.name}"))
                file.inputStream().use { it.copyTo(zos) }
                zos.closeEntry()
                exportedPhotos++
              }
            }
          }
        }
      }

      val displayPath: String
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val values = ContentValues().apply {
          put(MediaStore.Downloads.DISPLAY_NAME, zipFileName)
          put(MediaStore.Downloads.MIME_TYPE, "application/zip")
          put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/TrinetraExports")
        }
        val resolver = context.contentResolver
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
          ?: error("Could not create export file in Downloads/TrinetraExports")
        resolver.openOutputStream(uri)?.use(writeZipToStream)
          ?: error("Could not open export stream")
        displayPath = "Download/TrinetraExports/$zipFileName"
      } else {
        @Suppress("DEPRECATION")
        val dir = File(
          Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
          "TrinetraExports",
        ).apply { mkdirs() }
        val outFile = File(dir, zipFileName)
        outFile.outputStream().use(writeZipToStream)
        displayPath = outFile.absolutePath
      }

      UsbExportResult(
        bundleName = zipFileName,
        displayPath = displayPath,
        incidentCount = incidents.size,
        photoCount = exportedPhotos,
      )
    }
  }
}
