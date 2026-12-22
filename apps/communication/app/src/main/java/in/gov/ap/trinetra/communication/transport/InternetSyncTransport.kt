package `in`.gov.ap.trinetra.communication.transport

import `in`.gov.ap.trinetra.communication.data.LocalMessageEntity
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

@Serializable
data class SupabaseCommunicationPayload(
  val id: String,
  val schema_version: Int,
  val incident_id: String? = null,
  val sender_id: String,
  val sender_device_id: String,
  val recipient_id: String? = null,
  val recipient_group: String? = null,
  val message_type: String,
  val priority: String,
  val payload: String,
  val checksum_sha256: String,
  val hmac_signature: String? = null,
  val origin_device_id: String,
  val last_relay_device_id: String? = null,
  val hop_count: Int,
  val maximum_hop_count: Int,
  val route_history: List<String>,
  val transport_channel: String,
  val delivery_status: String,
  val created_at: String,
  val expires_at: String,
)

/**
 * Authenticated Supabase REST synchronisation client.
 * Uses the officer's Supabase JWT + public anon key (never service-role).
 * Preserves original created_at timestamps and uses Prefer: resolution=ignore-duplicates for idempotency.
 */
class InternetSyncTransport(
  private val supabaseUrl: String,
  private val anonKey: String,
  private val userJwt: String,
) {
  private val client = OkHttpClient.Builder()
    .connectTimeout(10, TimeUnit.SECONDS)
    .readTimeout(15, TimeUnit.SECONDS)
    .build()
  private val json = Json { ignoreUnknownKeys = true }

  fun syncMessage(msg: LocalMessageEntity): Result<Unit> {
    if (supabaseUrl.isBlank() || anonKey.isBlank() || userJwt.isBlank()) {
      return Result.failure(IllegalStateException("Supabase session or URL not configured."))
    }
    val dto = SupabaseCommunicationPayload(
      id = msg.messageId,
      schema_version = msg.schemaVersion,
      incident_id = msg.incidentId,
      sender_id = msg.senderId,
      sender_device_id = msg.senderDeviceId,
      recipient_id = msg.recipientId,
      recipient_group = msg.recipientGroup,
      message_type = msg.messageType.lowercase(),
      priority = msg.priority.lowercase(),
      payload = msg.payload,
      checksum_sha256 = msg.checksumSha256,
      hmac_signature = msg.hmacSignature,
      origin_device_id = msg.originDeviceId,
      last_relay_device_id = msg.lastRelayDeviceId,
      hop_count = msg.hopCount,
      maximum_hop_count = msg.maximumHopCount,
      route_history = msg.routeHistoryCsv.split(",").filter { it.isNotBlank() },
      transport_channel = msg.transportChannel.lowercase(),
      delivery_status = "synced",
      created_at = msg.createdAtUtc,
      expires_at = msg.expiresAtUtc,
    )
    val body = json.encodeToString(dto).toRequestBody("application/json".toMediaType())
    val req = Request.Builder()
      .url("${supabaseUrl.trimEnd('/')}/rest/v1/communication_messages")
      .addHeader("apikey", anonKey)
      .addHeader("Authorization", "Bearer $userJwt")
      .addHeader("Prefer", "resolution=ignore-duplicates")
      .post(body)
      .build()

    return runCatching {
      client.newCall(req).execute().use { resp ->
        if (!resp.isSuccessful) {
          error("Supabase sync failed (${resp.code}): ${resp.body?.string().orEmpty()}")
        }
      }
    }
  }
}
