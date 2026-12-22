package `in`.gov.ap.trinetra.communication.routing

import `in`.gov.ap.trinetra.communication.model.MessageEnvelope
import `in`.gov.ap.trinetra.communication.model.MessagePriority
import `in`.gov.ap.trinetra.communication.model.MessageSecurity
import `in`.gov.ap.trinetra.communication.model.MessageType
import java.time.Instant

sealed class ForwardDecision {
  data class Forward(val updatedEnvelope: MessageEnvelope) : ForwardDecision()
  data class Skip(val reason: String) : ForwardDecision()
}

/**
 * Multi-hop store-and-forward engine with:
 * - Duplicate prevention
 * - Hop-limit enforcement
 * - Expiry checking
 * - Routing-loop prevention (via routeHistory)
 * - Priority-aware ordering with anti-starvation aging
 */
class MultiHopRouter(
  private val localDeviceId: String,
  private val hmacKey: ByteArray? = null,
) {
  private val seenMessageIds = LinkedHashSet<String>()

  fun acceptIncoming(envelope: MessageEnvelope, nowUtc: Instant = Instant.now()): Boolean {
    if (seenMessageIds.contains(envelope.messageId)) {
      return false
    }
    val validation = MessageSecurity.validate(envelope, nowUtc, hmacKey)
    if (!validation.isValid) {
      return false
    }
    seenMessageIds.add(envelope.messageId)
    return true
  }

  fun prepareForwardToPeer(
    envelope: MessageEnvelope,
    targetPeerDeviceId: String,
    nowUtc: Instant = Instant.now(),
  ): ForwardDecision {
    val expires = runCatching { Instant.parse(envelope.expiresAtUtc) }.getOrNull()
      ?: return ForwardDecision.Skip("Invalid expiry timestamp")
    if (!expires.isAfter(nowUtc)) {
      return ForwardDecision.Skip("Message expired")
    }
    if (envelope.hopCount >= envelope.maximumHopCount) {
      return ForwardDecision.Skip("Maximum hop count (${envelope.maximumHopCount}) reached")
    }
    if (targetPeerDeviceId == localDeviceId || envelope.routeHistory.contains(targetPeerDeviceId)) {
      return ForwardDecision.Skip("Routing loop prevented: peer $targetPeerDeviceId already in routeHistory")
    }

    val nextRoute = if (envelope.routeHistory.contains(localDeviceId)) {
      envelope.routeHistory
    } else {
      envelope.routeHistory + localDeviceId
    }

    val forwarded = envelope.copy(
      lastRelayDeviceId = localDeviceId,
      hopCount = envelope.hopCount + 1,
      routeHistory = nextRoute,
    )
    return ForwardDecision.Forward(forwarded)
  }

  /**
   * Orders pending messages by priority with anti-starvation aging:
   * every 30 minutes of age improves effective rank by 1 tier so LOW messages
   * cannot permanently starve behind continuous HIGH traffic.
   */
  fun prioritizeQueue(
    envelopes: List<MessageEnvelope>,
    nowUtc: Instant = Instant.now(),
  ): List<MessageEnvelope> {
    return envelopes.sortedWith(
      compareBy<MessageEnvelope> { env ->
        val created = runCatching { Instant.parse(env.createdAtUtc) }.getOrNull() ?: nowUtc
        val ageMinutes = ((nowUtc.epochSecond - created.epochSecond).coerceAtLeast(0L)) / 60L
        val agingBoost = (ageMinutes / 30L).toInt().coerceAtMost(2)
        if (env.priority == MessagePriority.CRITICAL) 0 else (env.priority.rank - agingBoost).coerceAtLeast(1)
      }.thenBy { it.createdAtUtc },
    )
  }

  fun buildAckEnvelope(
    original: MessageEnvelope,
    recipientId: String,
    expiresAtUtc: String,
  ): MessageEnvelope {
    val raw = MessageEnvelope(
      incidentId = original.incidentId,
      senderId = recipientId,
      senderDeviceId = localDeviceId,
      recipientId = original.senderId,
      messageType = MessageType.DELIVERY_ACK,
      priority = MessagePriority.HIGH,
      payload = "ACK:${original.messageId}",
      expiresAtUtc = expiresAtUtc,
    )
    return MessageSecurity.seal(raw, hmacKey)
  }
}
