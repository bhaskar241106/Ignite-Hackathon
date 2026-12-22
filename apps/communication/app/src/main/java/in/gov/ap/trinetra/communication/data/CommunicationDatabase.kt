package `in`.gov.ap.trinetra.communication.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

@Entity(
  tableName = "communication_messages",
  indices = [
    Index(value = ["deliveryStatus", "priorityRank", "createdAtEpochMs"]),
    Index(value = ["incidentId"]),
  ],
)
data class LocalMessageEntity(
  @PrimaryKey val messageId: String,
  val schemaVersion: Int,
  val incidentId: String?,
  val senderId: String,
  val senderDeviceId: String,
  val recipientId: String?,
  val recipientGroup: String?,
  val messageType: String,
  val priority: String,
  val priorityRank: Int,
  val payload: String,
  val checksumSha256: String,
  val hmacSignature: String?,
  val originDeviceId: String,
  val lastRelayDeviceId: String?,
  val hopCount: Int,
  val maximumHopCount: Int,
  val routeHistoryCsv: String,
  val transportChannel: String,
  val deliveryStatus: String,
  val direction: String, // "OUTBOUND" | "INBOUND" | "RELAY"
  val createdAtUtc: String,
  val createdAtEpochMs: Long,
  val expiresAtUtc: String,
  val expiresAtEpochMs: Long,
  val retryCount: Int = 0,
  val lastAttemptEpochMs: Long? = null,
  val syncedToBackend: Boolean = false,
  val failureReason: String? = null,
)

@Entity(
  tableName = "communication_delivery_events",
  indices = [Index(value = ["messageId", "eventAtEpochMs"])],
)
data class LocalDeliveryEventEntity(
  @PrimaryKey val eventId: String,
  val messageId: String,
  val deviceId: String,
  val transportChannel: String,
  val eventType: String,
  val details: String?,
  val eventAtUtc: String,
  val eventAtEpochMs: Long,
)

@Entity(
  tableName = "communication_relay_events",
  indices = [Index(value = ["messageId", "hopNumber"])],
)
data class LocalRelayEventEntity(
  @PrimaryKey val relayEventId: String,
  val messageId: String,
  val relayDeviceId: String,
  val hopNumber: Int,
  val relayedAtUtc: String,
)

@Entity(tableName = "communication_peers")
data class LocalPeerEntity(
  @PrimaryKey val deviceId: String,
  val displayName: String,
  val transport: String,
  val address: String?,
  val isConnected: Boolean,
  val lastSeenEpochMs: Long,
)

@Entity(tableName = "communication_acknowledgements")
data class LocalAcknowledgementEntity(
  @PrimaryKey val ackId: String,
  val messageId: String,
  val recipientId: String,
  val recipientDeviceId: String,
  val acknowledgedAtUtc: String,
  val synced: Boolean = false,
)

@Dao
interface CommunicationDao {
  @Insert(onConflict = OnConflictStrategy.IGNORE)
  suspend fun insertMessageIgnoreDuplicate(msg: LocalMessageEntity): Long

  @Query("SELECT EXISTS(SELECT 1 FROM communication_messages WHERE messageId = :messageId)")
  suspend fun hasMessage(messageId: String): Boolean

  @Query("SELECT * FROM communication_messages WHERE direction = 'INBOUND' ORDER BY createdAtEpochMs DESC")
  fun observeInbox(): Flow<List<LocalMessageEntity>>

  @Query("SELECT * FROM communication_messages WHERE direction = 'OUTBOUND' ORDER BY priorityRank ASC, createdAtEpochMs DESC")
  fun observeOutbox(): Flow<List<LocalMessageEntity>>

  @Query("SELECT * FROM communication_messages WHERE direction = 'RELAY' OR hopCount > 0 ORDER BY createdAtEpochMs DESC")
  fun observeRelays(): Flow<List<LocalMessageEntity>>

  @Query("SELECT * FROM communication_messages WHERE syncedToBackend = 0 AND deliveryStatus != 'EXPIRED' ORDER BY priorityRank ASC, createdAtEpochMs ASC")
  suspend fun getPendingSyncMessages(): List<LocalMessageEntity>

  @Query("SELECT * FROM communication_messages WHERE deliveryStatus IN ('QUEUED', 'FAILED') AND expiresAtEpochMs > :nowMs ORDER BY priorityRank ASC, createdAtEpochMs ASC")
  suspend fun getForwardableMessages(nowMs: Long): List<LocalMessageEntity>

  @Query("UPDATE communication_messages SET deliveryStatus = :status, lastAttemptEpochMs = :attemptMs, retryCount = retryCount + 1, failureReason = :reason WHERE messageId = :messageId")
  suspend fun updateDeliveryAttempt(messageId: String, status: String, attemptMs: Long, reason: String?)

  @Query("UPDATE communication_messages SET syncedToBackend = 1, deliveryStatus = CASE WHEN deliveryStatus = 'ACKNOWLEDGED' THEN 'ACKNOWLEDGED' ELSE 'SYNCED' END WHERE messageId = :messageId")
  suspend fun markSynced(messageId: String)

  @Query("UPDATE communication_messages SET deliveryStatus = 'ACKNOWLEDGED' WHERE messageId = :messageId")
  suspend fun markAcknowledged(messageId: String)

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insertDeliveryEvent(event: LocalDeliveryEventEntity)

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insertRelayEvent(event: LocalRelayEventEntity)

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsertPeer(peer: LocalPeerEntity)

  @Query("SELECT * FROM communication_peers ORDER BY lastSeenEpochMs DESC")
  fun observePeers(): Flow<List<LocalPeerEntity>>

  @Insert(onConflict = OnConflictStrategy.IGNORE)
  suspend fun insertAcknowledgement(ack: LocalAcknowledgementEntity)

  @Query("SELECT * FROM communication_acknowledgements WHERE synced = 0")
  suspend fun getPendingAcknowledgements(): List<LocalAcknowledgementEntity>

  @Query("UPDATE communication_acknowledgements SET synced = 1 WHERE ackId = :ackId")
  suspend fun markAckSynced(ackId: String)
}

@Database(
  entities = [
    LocalMessageEntity::class,
    LocalDeliveryEventEntity::class,
    LocalRelayEventEntity::class,
    LocalPeerEntity::class,
    LocalAcknowledgementEntity::class,
  ],
  version = 1,
  exportSchema = false,
)
abstract class CommunicationDatabase : RoomDatabase() {
  abstract fun dao(): CommunicationDao

  companion object {
    @Volatile private var instance: CommunicationDatabase? = null

    fun get(context: Context): CommunicationDatabase =
      instance ?: synchronized(this) {
        instance ?: Room.databaseBuilder(
          context.applicationContext,
          CommunicationDatabase::class.java,
          "trinetra_communication.db",
        ).build().also { instance = it }
      }
  }
}
