package `in`.gov.ap.trinetra.communication.transport

import `in`.gov.ap.trinetra.communication.model.MessageEnvelope
import `in`.gov.ap.trinetra.communication.model.MessagePriority
import `in`.gov.ap.trinetra.communication.model.MessageType
import java.util.zip.CRC32

/**
 * Compact versioned SMS format (TRN1) designed for 160-char GSM / multipart limits.
 * Does NOT transmit large JSON blobs or media.
 * Format: TRN1|<msgIdShort>|<typeCode>|<prioCode>|<senderShort>|<incShort>|<epochSec>|<part>/<total>|<crc8>|<chunk>
 */
object SmsCodec {
  private const val PREFIX = "TRN1"
  private const val MAX_CHUNK_LEN = 90

  fun encodeParts(env: MessageEnvelope): List<String> {
    val typeCode = when (env.messageType) {
      MessageType.TEXT -> "T"
      MessageType.INCIDENT_UPDATE -> "I"
      MessageType.FIELD_OBSERVATION_REF -> "F"
      MessageType.LOCATION_REF -> "L"
      MessageType.EMERGENCY_COORDINATION -> "E"
      MessageType.DELIVERY_ACK -> "A"
    }
    val prioCode = when (env.priority) {
      MessagePriority.CRITICAL -> "C"
      MessagePriority.HIGH -> "H"
      MessagePriority.NORMAL -> "N"
      MessagePriority.LOW -> "L"
    }
    val msgShort = env.messageId.take(8)
    val senderShort = env.senderId.take(8)
    val incShort = env.incidentId?.take(8) ?: "-"
    val epochSec = runCatching { java.time.Instant.parse(env.createdAtUtc).epochSecond }.getOrDefault(0L)

    val safePayload = env.payload.replace("|", "/").replace("\n", " ")
    val chunks = if (safePayload.isEmpty()) listOf("") else safePayload.chunked(MAX_CHUNK_LEN)
    val total = chunks.size

    return chunks.mapIndexed { idx, chunk ->
      val body = "$PREFIX|$msgShort|$typeCode|$prioCode|$senderShort|$incShort|$epochSec|${idx + 1}/$total"
      val crc = crc8("$body|$chunk")
      "$body|$crc|$chunk"
    }
  }

  private fun crc8(text: String): String {
    val crc = CRC32()
    crc.update(text.toByteArray(Charsets.UTF_8))
    return (crc.value and 0xFF).toString(16).padStart(2, '0')
  }

  data class DecodedPart(
    val messageShortId: String,
    val messageType: MessageType,
    val priority: MessagePriority,
    val senderShortId: String,
    val incidentShortId: String?,
    val epochSec: Long,
    val partIndex: Int,
    val totalParts: Int,
    val chunk: String,
  )

  fun decodePart(rawSms: String): DecodedPart? {
    val parts = rawSms.split("|", limit = 10)
    if (parts.size != 10 || parts[0] != PREFIX) return null
    val partSpec = parts[7].split("/")
    if (partSpec.size != 2) return null
    val partIdx = partSpec[0].toIntOrNull() ?: return null
    val totalParts = partSpec[1].toIntOrNull() ?: return null
    if (partIdx < 1 || totalParts < 1 || partIdx > totalParts) return null

    val bodyWithoutCrc = parts.subList(0, 8).joinToString("|") + "|" + parts[9]
    if (crc8(bodyWithoutCrc) != parts[8]) return null

    val msgType = when (parts[2]) {
      "T" -> MessageType.TEXT
      "I" -> MessageType.INCIDENT_UPDATE
      "F" -> MessageType.FIELD_OBSERVATION_REF
      "L" -> MessageType.LOCATION_REF
      "E" -> MessageType.EMERGENCY_COORDINATION
      "A" -> MessageType.DELIVERY_ACK
      else -> return null
    }
    val prio = when (parts[3]) {
      "C" -> MessagePriority.CRITICAL
      "H" -> MessagePriority.HIGH
      "N" -> MessagePriority.NORMAL
      "L" -> MessagePriority.LOW
      else -> return null
    }
    val epoch = parts[6].toLongOrNull() ?: return null

    return DecodedPart(
      messageShortId = parts[1],
      messageType = msgType,
      priority = prio,
      senderShortId = parts[4],
      incidentShortId = if (parts[5] == "-") null else parts[5],
      epochSec = epoch,
      partIndex = partIdx,
      totalParts = totalParts,
      chunk = parts[9],
    )
  }
}

class SmsReassembler {
  private val buffers = mutableMapOf<String, MutableMap<Int, SmsCodec.DecodedPart>>()
  private val completedIds = mutableSetOf<String>()

  fun accept(rawSms: String): ReassemblyResult {
    val part = SmsCodec.decodePart(rawSms) ?: return ReassemblyResult.Invalid
    val key = "${part.senderShortId}:${part.messageShortId}"
    if (completedIds.contains(key)) {
      return ReassemblyResult.Duplicate(key)
    }
    val map = buffers.getOrPut(key) { mutableMapOf() }
    map[part.partIndex] = part
    if (map.size == part.totalParts) {
      val fullText = (1..part.totalParts).joinToString("") { idx -> map[idx]?.chunk.orEmpty() }
      buffers.remove(key)
      completedIds.add(key)
      return ReassemblyResult.Complete(part, fullText)
    }
    return ReassemblyResult.Pending(part.partIndex, part.totalParts)
  }

  sealed class ReassemblyResult {
    data object Invalid : ReassemblyResult()
    data class Duplicate(val key: String) : ReassemblyResult()
    data class Pending(val received: Int, val total: Int) : ReassemblyResult()
    data class Complete(val header: SmsCodec.DecodedPart, val payload: String) : ReassemblyResult()
  }
}
