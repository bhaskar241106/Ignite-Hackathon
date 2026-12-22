package `in`.gov.ap.trinetra.communication.model

import kotlinx.serialization.Serializable
import java.security.MessageDigest
import java.time.Instant
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

@Serializable
enum class MessageType {
  TEXT,
  INCIDENT_UPDATE,
  FIELD_OBSERVATION_REF,
  LOCATION_REF,
  EMERGENCY_COORDINATION,
  DELIVERY_ACK,
}

@Serializable
enum class MessagePriority(val rank: Int) {
  CRITICAL(0),
  HIGH(1),
  NORMAL(2),
  LOW(3),
}

@Serializable
enum class TransportChannel {
  INTERNET,
  SMS,
  LOCAL_WIFI,
  WIFI_DIRECT,
  MULTI_HOP,
}

@Serializable
enum class DeliveryStatus {
  CREATED,
  QUEUED,
  SENDING,
  SENT,
  RECEIVED,
  ACKNOWLEDGED,
  FORWARDED,
  SYNCED,
  FAILED,
  EXPIRED,
  DELIVERY_UNKNOWN,
}

@Serializable
data class MessageEnvelope(
  val messageId: String = UUID.randomUUID().toString(),
  val schemaVersion: Int = 1,
  val incidentId: String? = null,
  val senderId: String,
  val senderDeviceId: String,
  val recipientId: String? = null,
  val recipientGroup: String? = null,
  val messageType: MessageType = MessageType.TEXT,
  val priority: MessagePriority = MessagePriority.NORMAL,
  val payload: String,
  val createdAtUtc: String = Instant.now().toString(),
  val expiresAtUtc: String,
  val originDeviceId: String = senderDeviceId,
  val lastRelayDeviceId: String? = null,
  val hopCount: Int = 0,
  val maximumHopCount: Int = 5,
  val routeHistory: List<String> = listOf(senderDeviceId),
  val checksumSha256: String = "",
  val hmacSignature: String? = null,
  val transportMetadata: Map<String, String> = emptyMap(),
)

object MessageSecurity {
  const val CURRENT_SCHEMA_VERSION = 1

  fun canonicalBody(env: MessageEnvelope): String =
    listOf(
      env.messageId,
      env.schemaVersion.toString(),
      env.incidentId.orEmpty(),
      env.senderId,
      env.senderDeviceId,
      env.recipientId.orEmpty(),
      env.recipientGroup.orEmpty(),
      env.messageType.name,
      env.priority.name,
      env.payload,
      env.createdAtUtc,
      env.expiresAtUtc,
      env.originDeviceId,
    ).joinToString("|")

  fun computeSha256(input: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
    return digest.joinToString("") { "%02x".format(it) }
  }

  fun computeHmacSha256(input: String, secretKeyBytes: ByteArray): String {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(secretKeyBytes, "HmacSHA256"))
    return mac.doFinal(input.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
  }

  fun seal(env: MessageEnvelope, hmacKey: ByteArray? = null): MessageEnvelope {
    val body = canonicalBody(env)
    val checksum = computeSha256(body)
    val sig = hmacKey?.let { computeHmacSha256(body, it) }
    return env.copy(checksumSha256 = checksum, hmacSignature = sig)
  }

  fun validate(
    env: MessageEnvelope,
    nowUtc: Instant = Instant.now(),
    hmacKey: ByteArray? = null,
  ): ValidationResult {
    if (env.schemaVersion != CURRENT_SCHEMA_VERSION) {
      return ValidationResult(false, "Unsupported schemaVersion=${env.schemaVersion}")
    }
    runCatching { UUID.fromString(env.messageId) }.onFailure {
      return ValidationResult(false, "Invalid messageId UUID")
    }
    val created = runCatching { Instant.parse(env.createdAtUtc) }.getOrNull()
      ?: return ValidationResult(false, "Invalid createdAtUtc timestamp")
    val expires = runCatching { Instant.parse(env.expiresAtUtc) }.getOrNull()
      ?: return ValidationResult(false, "Invalid expiresAtUtc timestamp")
    if (!expires.isAfter(created) || !expires.isAfter(nowUtc)) {
      return ValidationResult(false, "Message expired")
    }
    val expectedChecksum = computeSha256(canonicalBody(env))
    if (env.checksumSha256 != expectedChecksum) {
      return ValidationResult(false, "Checksum mismatch (payload or metadata altered)")
    }
    if (hmacKey != null) {
      val expectedSig = computeHmacSha256(canonicalBody(env), hmacKey)
      if (env.hmacSignature != expectedSig) {
        return ValidationResult(false, "HMAC signature verification failed")
      }
    }
    return ValidationResult(true, null)
  }
}

data class ValidationResult(val isValid: Boolean, val reason: String?)
