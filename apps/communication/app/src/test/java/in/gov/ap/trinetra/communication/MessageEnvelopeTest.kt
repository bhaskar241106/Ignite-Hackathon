package `in`.gov.ap.trinetra.communication

import `in`.gov.ap.trinetra.communication.model.MessageEnvelope
import `in`.gov.ap.trinetra.communication.model.MessagePriority
import `in`.gov.ap.trinetra.communication.model.MessageSecurity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.temporal.ChronoUnit

class MessageEnvelopeTest {
  private val hmacKey = "trinetra-test-key-32-bytes-long!".toByteArray()

  @Test
  fun validSealedEnvelopePasses() {
    val now = Instant.parse("2026-12-22T10:00:00Z")
    val env = MessageSecurity.seal(
      MessageEnvelope(
        senderId = "user-1",
        senderDeviceId = "dev-A",
        priority = MessagePriority.CRITICAL,
        payload = "Bridge approach flooded near Vijayawada.",
        createdAtUtc = now.toString(),
        expiresAtUtc = now.plus(6, ChronoUnit.HOURS).toString(),
      ),
      hmacKey,
    )
    val res = MessageSecurity.validate(env, now.plus(1, ChronoUnit.HOURS), hmacKey)
    assertTrue(res.isValid)
  }

  @Test
  fun tamperedPayloadOrInvalidSchemaOrExpiredFails() {
    val now = Instant.parse("2026-12-22T10:00:00Z")
    val env = MessageSecurity.seal(
      MessageEnvelope(
        senderId = "user-1",
        senderDeviceId = "dev-A",
        payload = "Original",
        createdAtUtc = now.toString(),
        expiresAtUtc = now.plus(2, ChronoUnit.HOURS).toString(),
      ),
      hmacKey,
    )

    val tampered = env.copy(payload = "Modified by relay")
    assertFalse(MessageSecurity.validate(tampered, now, hmacKey).isValid)

    val badSchema = env.copy(schemaVersion = 99)
    assertEquals("Unsupported schemaVersion=99", MessageSecurity.validate(badSchema, now, hmacKey).reason)

    val badUuid = env.copy(messageId = "not-a-uuid")
    assertFalse(MessageSecurity.validate(badUuid, now, hmacKey).isValid)

    val expiredRes = MessageSecurity.validate(env, now.plus(3, ChronoUnit.HOURS), hmacKey)
    assertFalse(expiredRes.isValid)
  }
}
