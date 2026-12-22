package `in`.gov.ap.trinetra.communication

import `in`.gov.ap.trinetra.communication.model.MessageEnvelope
import `in`.gov.ap.trinetra.communication.model.MessagePriority
import `in`.gov.ap.trinetra.communication.model.MessageSecurity
import `in`.gov.ap.trinetra.communication.model.MessageType
import `in`.gov.ap.trinetra.communication.routing.ForwardDecision
import `in`.gov.ap.trinetra.communication.routing.MultiHopRouter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.temporal.ChronoUnit

class MultiHopRouterTest {
  @Test
  fun forwardingLoopPreventionHopLimitDuplicateAndPriorityOrdering() {
    val now = Instant.parse("2026-12-22T10:00:00Z")
    val env = MessageSecurity.seal(
      MessageEnvelope(
        senderId = "user-a",
        senderDeviceId = "dev-A",
        priority = MessagePriority.HIGH,
        payload = "Need rescue boat at sector 4.",
        createdAtUtc = now.toString(),
        expiresAtUtc = now.plus(4, ChronoUnit.HOURS).toString(),
        maximumHopCount = 2,
      ),
    )

    val routerB = MultiHopRouter("dev-B")
    assertTrue(routerB.acceptIncoming(env, now))
    assertFalse(routerB.acceptIncoming(env, now)) // Duplicate rejected

    // Loop back to dev-A prevented
    val loopAttempt = routerB.prepareForwardToPeer(env, "dev-A", now)
    assertTrue(loopAttempt is ForwardDecision.Skip)

    // Forward B -> C succeeds (hopCount 1)
    val toC = routerB.prepareForwardToPeer(env, "dev-C", now) as ForwardDecision.Forward
    assertEquals(1, toC.updatedEnvelope.hopCount)
    assertTrue(toC.updatedEnvelope.routeHistory.contains("dev-B"))

    // Forward C -> D succeeds (hopCount 2 == maximumHopCount)
    val routerC = MultiHopRouter("dev-C")
    val toD = routerC.prepareForwardToPeer(toC.updatedEnvelope, "dev-D", now) as ForwardDecision.Forward
    assertEquals(2, toD.updatedEnvelope.hopCount)

    // Forward D -> E blocked by hop limit
    val routerD = MultiHopRouter("dev-D")
    val overLimit = routerD.prepareForwardToPeer(toD.updatedEnvelope, "dev-E", now)
    assertTrue(overLimit is ForwardDecision.Skip)

    // ACK generation
    val ack = routerC.buildAckEnvelope(env, "user-c", now.plus(2, ChronoUnit.HOURS).toString())
    assertEquals(MessageType.DELIVERY_ACK, ack.messageType)
    assertTrue(ack.payload.startsWith("ACK:${env.messageId}"))
  }

  @Test
  fun priorityQueuePreventsStarvation() {
    val now = Instant.parse("2026-12-22T12:00:00Z")
    val oldLow = MessageSecurity.seal(
      MessageEnvelope(
        senderId = "u1",
        senderDeviceId = "d1",
        priority = MessagePriority.LOW,
        payload = "Old low",
        createdAtUtc = now.minus(90, ChronoUnit.MINUTES).toString(), // +2 aging boost -> rank 1
        expiresAtUtc = now.plus(5, ChronoUnit.HOURS).toString(),
      ),
    )
    val freshCrit = MessageSecurity.seal(
      MessageEnvelope(
        senderId = "u2",
        senderDeviceId = "d1",
        priority = MessagePriority.CRITICAL,
        payload = "Fresh crit",
        createdAtUtc = now.toString(),
        expiresAtUtc = now.plus(5, ChronoUnit.HOURS).toString(),
      ),
    )
    val router = MultiHopRouter("d1")
    val ordered = router.prioritizeQueue(listOf(oldLow, freshCrit), now)
    assertEquals("Fresh crit", ordered[0].payload)
  }
}
