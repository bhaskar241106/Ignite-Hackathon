package `in`.gov.ap.trinetra.communication

import `in`.gov.ap.trinetra.communication.model.MessageEnvelope
import `in`.gov.ap.trinetra.communication.model.MessagePriority
import `in`.gov.ap.trinetra.communication.model.MessageType
import `in`.gov.ap.trinetra.communication.transport.SmsCodec
import `in`.gov.ap.trinetra.communication.transport.SmsReassembler
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class SmsCodecTest {
  @Test
  fun multipartEncodeOutOfOrderReassemblyAndDuplicateDetection() {
    val env = MessageEnvelope(
      messageId = "11111111-2222-3333-4444-555555555555",
      incidentId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      senderId = "officer99",
      senderDeviceId = "dev-A",
      messageType = MessageType.EMERGENCY_COORDINATION,
      priority = MessagePriority.CRITICAL,
      payload = "Water level rising rapidly at Prakasam Barrage; road NH-65 submerged near approach bridge and 40 residents stranded.",
      createdAtUtc = Instant.parse("2026-12-22T10:00:00Z").toString(),
      expiresAtUtc = Instant.parse("2026-12-22T20:00:00Z").toString(),
    )

    val parts = SmsCodec.encodeParts(env)
    assertTrue(parts.size >= 2)

    val reassembler = SmsReassembler()
    // Deliver in reverse order
    val r1 = reassembler.accept(parts.last())
    assertTrue(r1 is SmsReassembler.ReassemblyResult.Pending)

    val r2 = reassembler.accept(parts.first())
    assertTrue(r2 is SmsReassembler.ReassemblyResult.Complete)
    val complete = r2 as SmsReassembler.ReassemblyResult.Complete
    assertEquals(env.payload, complete.payload)
    assertEquals(MessagePriority.CRITICAL, complete.header.priority)

    // Duplicate part after completion
    val dup = reassembler.accept(parts.first())
    assertTrue(dup is SmsReassembler.ReassemblyResult.Duplicate)

    // Invalid SMS
    assertNull(SmsCodec.decodePart("Hello normal SMS"))
  }
}
