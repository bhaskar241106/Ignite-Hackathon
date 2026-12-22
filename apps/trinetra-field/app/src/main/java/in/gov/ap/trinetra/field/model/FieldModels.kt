package `in`.gov.ap.trinetra.field.model

import kotlinx.serialization.Serializable

@Serializable
data class GpsReading(
  val latitude: Double,
  val longitude: Double,
  val accuracyMeters: Float? = null,
  val provider: String = "manual",
  val capturedAtEpochMs: Long = System.currentTimeMillis(),
)

@Serializable
data class IncidentReport(
  val id: String,
  val officerName: String,
  val title: String,
  val category: String,
  val severity: String,
  val description: String,
  val latitude: Double,
  val longitude: Double,
  val accuracyMeters: Float? = null,
  val gpsProvider: String = "gps",
  val photoPaths: List<String> = emptyList(),
  val createdAtEpochMs: Long = System.currentTimeMillis(),
  val exportedToUsb: Boolean = false,
)

@Serializable
enum class MeshMessageType {
  TEXT,
  IMAGE,
  VOICE,
  INCIDENT_BUNDLE,
}

@Serializable
data class MeshPeer(
  val deviceId: String,
  val officerName: String,
  val ipAddress: String,
  val tcpPort: Int = 45102,
  val lastSeenEpochMs: Long = System.currentTimeMillis(),
  val manual: Boolean = false,
)

@Serializable
data class MeshMessage(
  val id: String,
  val senderDeviceId: String,
  val senderName: String,
  val senderIp: String,
  val type: MeshMessageType,
  val text: String = "",
  val mediaFilePath: String? = null,
  val mediaFileName: String? = null,
  val incidentJson: String? = null,
  val hops: Int = 0,
  val timestampEpochMs: Long = System.currentTimeMillis(),
  val outgoing: Boolean = false,
)

@Serializable
data class MeshWirePacket(
  val packetId: String,
  val originDeviceId: String,
  val originName: String,
  val originIp: String,
  val type: MeshMessageType,
  val text: String = "",
  val mediaFileName: String? = null,
  val mediaBase64: String? = null,
  val incidentJson: String? = null,
  val ttl: Int = 3,
  val hops: Int = 0,
  val timestampEpochMs: Long = System.currentTimeMillis(),
)
