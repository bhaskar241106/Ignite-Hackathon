package `in`.gov.ap.trinetra.field.cloud

import android.content.Context
import `in`.gov.ap.trinetra.field.BuildConfig
import `in`.gov.ap.trinetra.field.model.IncidentReport
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

class SupabaseUploader(context: Context) {
  private val prefs = context.getSharedPreferences("trinetra_cloud_prefs", Context.MODE_PRIVATE)
  private val json = Json { ignoreUnknownKeys = true }

  val supabaseUrl: String = BuildConfig.SUPABASE_URL.trimEnd('/')
  val anonKey: String = BuildConfig.SUPABASE_ANON_KEY

  var accessToken: String?
    get() = prefs.getString("access_token", null)
    private set(value) = prefs.edit().putString("access_token", value).apply()

  var refreshToken: String?
    get() = prefs.getString("refresh_token", null)
    private set(value) = prefs.edit().putString("refresh_token", value).apply()

  var userId: String?
    get() = prefs.getString("user_id", null)
    private set(value) = prefs.edit().putString("user_id", value).apply()

  var signedInEmail: String?
    get() = prefs.getString("email", null)
    private set(value) = prefs.edit().putString("email", value).apply()

  var smsGatewayEnabled: Boolean
    get() = prefs.getBoolean("sms_gateway_enabled", BuildConfig.IS_GATEWAY_BUILD)
    set(value) = prefs.edit().putBoolean("sms_gateway_enabled", value).apply()

  fun isSignedIn(): Boolean = !accessToken.isNullOrBlank() && !userId.isNullOrBlank()

  fun signOut() {
    prefs.edit().remove("access_token").remove("refresh_token").remove("user_id").remove("email").apply()
  }

  suspend fun signIn(email: String, password: String): Result<String> = withContext(Dispatchers.IO) {
    runCatching {
      require(supabaseUrl.isNotBlank() && anonKey.isNotBlank()) {
        "Supabase URL / Anon Key not configured in BuildConfig."
      }
      val body = buildJsonObject {
        put("email", email.trim())
        put("password", password)
      }.toString()

      val (code, resp) = httpRequest(
        method = "POST",
        url = "$supabaseUrl/auth/v1/token?grant_type=password",
        bodyBytes = body.toByteArray(Charsets.UTF_8),
        contentType = "application/json",
        bearerToken = null,
      )
      if (code !in 200..299) {
        val msg = runCatching {
          json.parseToJsonElement(resp).jsonObject["error_description"]?.jsonPrimitive?.content
            ?: json.parseToJsonElement(resp).jsonObject["msg"]?.jsonPrimitive?.content
        }.getOrNull()
        error(msg ?: "Sign-in failed (HTTP $code)")
      }
      val obj = json.parseToJsonElement(resp).jsonObject
      val token = obj["access_token"]?.jsonPrimitive?.content ?: error("Missing access_token")
      val rToken = obj["refresh_token"]?.jsonPrimitive?.content
      val uid = obj["user"]?.jsonObject?.get("id")?.jsonPrimitive?.content ?: error("Missing user.id")
      accessToken = token
      refreshToken = rToken
      userId = uid
      signedInEmail = email.trim()
      email.trim()
    }
  }

  private fun tryRefreshSession(): String? {
    val rToken = refreshToken ?: return null
    val body = buildJsonObject { put("refresh_token", rToken) }.toString()
    val (code, resp) = httpRequest(
      method = "POST",
      url = "$supabaseUrl/auth/v1/token?grant_type=refresh_token",
      bodyBytes = body.toByteArray(Charsets.UTF_8),
      contentType = "application/json",
      bearerToken = null,
    )
    if (code !in 200..299) return null
    val obj = runCatching { json.parseToJsonElement(resp).jsonObject }.getOrNull() ?: return null
    val newToken = obj["access_token"]?.jsonPrimitive?.content ?: return null
    val newRefresh = obj["refresh_token"]?.jsonPrimitive?.content
    accessToken = newToken
    if (!newRefresh.isNullOrBlank()) refreshToken = newRefresh
    return newToken
  }

  suspend fun uploadIncidentReport(
    report: IncidentReport,
    sourceLabel: String = "android_field_online",
  ): Result<String> = withContext(Dispatchers.IO) {
    runCatching {
      var token = accessToken ?: error("Sign in to TRINETRA Cloud in Exports tab first.")
      val uid = userId ?: error("Missing officer user ID.")
      require(supabaseUrl.isNotBlank() && anonKey.isNotBlank()) { "Supabase config missing." }

      val categoryId = try {
        resolveCategoryId(token, report.category)
      } catch (e: IllegalStateException) {
        if (e.message?.contains("HTTP 401") == true) {
          val refreshed = tryRefreshSession()
            ?: error("Session expired (HTTP 401). Please Sign Out & Sign In again in Exports tab.")
          token = refreshed
          resolveCategoryId(token, report.category)
        } else {
          throw e
        }
      }
      val incidentUuid = UUID.nameUUIDFromBytes("trinetra-inc:${report.id}".toByteArray()).toString()
      val isoFmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
        timeZone = TimeZone.getTimeZone("UTC")
      }
      val reportedIso = isoFmt.format(Date(report.createdAtEpochMs))
      val sev = report.severity.lowercase(Locale.US).let {
        when (it) {
          "critical", "high", "moderate", "low" -> it
          "medium" -> "moderate"
          else -> "moderate"
        }
      }

      val incidentPayload = buildJsonObject {
        put("id", incidentUuid)
        put("category_id", categoryId)
        put("title", report.title)
        put("description", report.description.ifBlank { "Field report from ${report.officerName}" })
        put("severity", sev)
        put(
          "location",
          buildJsonObject {
            put("type", "Point")
            put("coordinates", kotlinx.serialization.json.buildJsonArray {
              add(kotlinx.serialization.json.JsonPrimitive(report.longitude))
              add(kotlinx.serialization.json.JsonPrimitive(report.latitude))
            })
          },
        )
        put("reported_at", reportedIso)
        put("reporter_id", uid)
        put("idempotency_key", "field-${report.id}")
        put(
          "metadata",
          buildJsonObject {
            put("source", sourceLabel)
            put("field_incident_id", report.id)
            put("officer_name", report.officerName)
            put("gps_provider", report.gpsProvider)
          },
        )
      }.toString()

      val (incCode, incResp) = httpRequest(
        method = "POST",
        url = "$supabaseUrl/rest/v1/incidents",
        bodyBytes = incidentPayload.toByteArray(Charsets.UTF_8),
        contentType = "application/json",
        bearerToken = token,
        extraHeaders = mapOf("Prefer" to "resolution=ignore-duplicates,return=minimal"),
      )
      if (incCode !in 200..299 && incCode != 409) {
        error("Incident upload failed (HTTP $incCode): $incResp")
      }

      var uploadedPhotos = 0
      for ((idx, path) in report.photoPaths.withIndex()) {
        val file = File(path)
        if (!file.exists() || file.length() == 0L) continue
        val evUuid = UUID.nameUUIDFromBytes("trinetra-photo:${report.id}:$idx:${file.name}".toByteArray()).toString()
        val safeName = file.name.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val storagePath = "$incidentUuid/$evUuid-$safeName"
        val mime = if (safeName.lowercase(Locale.US).endsWith(".png")) "image/png" else "image/jpeg"

        val fileBytes = file.readBytes()
        val sha256 = MessageDigest.getInstance("SHA-256")
          .digest(fileBytes)
          .joinToString("") { "%02x".format(it) }

        // 1. Upload binary photo to private incident-photos bucket
        val (stCode, stResp) = httpRequest(
          method = "POST",
          url = "$supabaseUrl/storage/v1/object/incident-photos/$storagePath",
          bodyBytes = fileBytes,
          contentType = mime,
          bearerToken = token,
          extraHeaders = mapOf("x-upsert" to "true"),
        )
        if (stCode !in 200..299) {
          error("Photo upload failed (HTTP $stCode): $stResp")
        }

        // 2. Insert evidence_records row
        val evPayload = buildJsonObject {
          put("id", evUuid)
          put("incident_id", incidentUuid)
          put("source_type", "field_photo")
          put("provenance_class", "officer_reported")
          put("title", "${report.title} — Photo ${idx + 1}")
          put(
            "location",
            buildJsonObject {
              put("type", "Point")
              put("coordinates", kotlinx.serialization.json.buildJsonArray {
                add(kotlinx.serialization.json.JsonPrimitive(report.longitude))
                add(kotlinx.serialization.json.JsonPrimitive(report.latitude))
              })
            },
          )
          put("collected_at", reportedIso)
          put("verification_status", "officer_reported")
          put("submitted_by", uid)
          put(
            "metadata",
            buildJsonObject {
              put("original_filename", safeName)
              put("source", sourceLabel)
            },
          )
        }.toString()

        val (evCode, evResp) = httpRequest(
          method = "POST",
          url = "$supabaseUrl/rest/v1/evidence_records",
          bodyBytes = evPayload.toByteArray(Charsets.UTF_8),
          contentType = "application/json",
          bearerToken = token,
          extraHeaders = mapOf("Prefer" to "resolution=ignore-duplicates,return=minimal"),
        )
        if (evCode !in 200..299 && evCode != 409) {
          error("Evidence record failed (HTTP $evCode): $evResp")
        }

        // 3. Insert incident_media row
        val mediaUuid = UUID.nameUUIDFromBytes("trinetra-media:$evUuid".toByteArray()).toString()
        val mediaPayload = buildJsonObject {
          put("id", mediaUuid)
          put("incident_id", incidentUuid)
          put("evidence_id", evUuid)
          put("media_type", "photo")
          put("storage_bucket", "incident-photos")
          put("storage_path", storagePath)
          put("mime_type", mime)
          put("byte_size", file.length())
          put("checksum_sha256", sha256)
          put("uploaded_by", uid)
          put("captured_at", reportedIso)
        }.toString()

        val (mCode, mResp) = httpRequest(
          method = "POST",
          url = "$supabaseUrl/rest/v1/incident_media",
          bodyBytes = mediaPayload.toByteArray(Charsets.UTF_8),
          contentType = "application/json",
          bearerToken = token,
          extraHeaders = mapOf("Prefer" to "resolution=ignore-duplicates,return=minimal"),
        )
        if (mCode !in 200..299 && mCode != 409) {
          error("Media link failed (HTTP $mCode): $mResp")
        }
        uploadedPhotos++
      }

      // If text/SMS-only report with 0 photos, still create a text_report evidence record so it shows in Evidence Inspection
      if (uploadedPhotos == 0) {
        val textEvUuid = UUID.nameUUIDFromBytes("trinetra-text:$incidentUuid".toByteArray()).toString()
        val textEvPayload = buildJsonObject {
          put("id", textEvUuid)
          put("incident_id", incidentUuid)
          put("source_type", "text_report")
          put("provenance_class", "officer_reported")
          put("title", "${report.title} (${report.category})")
          put("description", report.description.ifBlank { "Field report from ${report.officerName}" })
          put(
            "location",
            buildJsonObject {
              put("type", "Point")
              put("coordinates", kotlinx.serialization.json.buildJsonArray {
                add(kotlinx.serialization.json.JsonPrimitive(report.longitude))
                add(kotlinx.serialization.json.JsonPrimitive(report.latitude))
              })
            },
          )
          put("collected_at", reportedIso)
          put("verification_status", "officer_reported")
          put("submitted_by", uid)
          put(
            "metadata",
            buildJsonObject {
              put("source", sourceLabel)
              put("field_incident_id", report.id)
              put("officer_name", report.officerName)
            },
          )
        }.toString()

        httpRequest(
          method = "POST",
          url = "$supabaseUrl/rest/v1/evidence_records",
          bodyBytes = textEvPayload.toByteArray(Charsets.UTF_8),
          contentType = "application/json",
          bearerToken = token,
          extraHeaders = mapOf("Prefer" to "resolution=ignore-duplicates,return=minimal"),
        )
      }

      "Synced ${report.id} ($uploadedPhotos photo(s)) to Website Evidence Inspection"
    }
  }

  private fun resolveCategoryId(token: String, categoryName: String): String {
    val (code, resp) = httpRequest(
      method = "GET",
      url = "$supabaseUrl/rest/v1/incident_categories?select=id,code,display_name&is_active=eq.true",
      bodyBytes = null,
      contentType = "application/json",
      bearerToken = token,
    )
    if (code !in 200..299) error("Could not load incident_categories (HTTP $code)")
    val arr = json.parseToJsonElement(resp).jsonArray
    val lower = categoryName.lowercase(Locale.US)
    var fallbackId: String? = null
    for (el in arr) {
      val obj: JsonObject = el.jsonObject
      val id = obj["id"]?.jsonPrimitive?.content ?: continue
      val catCode = obj["code"]?.jsonPrimitive?.content?.lowercase(Locale.US) ?: ""
      val disp = obj["display_name"]?.jsonPrimitive?.content?.lowercase(Locale.US) ?: ""
      if (fallbackId == null) fallbackId = id
      if (disp == lower || catCode.replace("_", " ") == lower ||
        (lower.contains("flood") && catCode == "flooding") ||
        (lower.contains("medical") && catCode == "medical_emergency") ||
        (lower.contains("other") && catCode == "other_infrastructure_damage")
      ) {
        return id
      }
    }
    return fallbackId ?: error("No active incident_categories in database.")
  }

  private fun httpRequest(
    method: String,
    url: String,
    bodyBytes: ByteArray?,
    contentType: String,
    bearerToken: String?,
    extraHeaders: Map<String, String> = emptyMap(),
  ): Pair<Int, String> {
    val conn = (URL(url).openConnection() as HttpURLConnection).apply {
      requestMethod = method
      connectTimeout = 12_000
      readTimeout = 20_000
      setRequestProperty("apikey", anonKey)
      setRequestProperty("Content-Type", contentType)
      if (!bearerToken.isNullOrBlank()) {
        setRequestProperty("Authorization", "Bearer $bearerToken")
      }
      extraHeaders.forEach { (k, v) -> setRequestProperty(k, v) }
      if (bodyBytes != null) {
        doOutput = true
        outputStream.use { it.write(bodyBytes) }
      }
    }
    val code = conn.responseCode
    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
    val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
    conn.disconnect()
    return code to text
  }
}
