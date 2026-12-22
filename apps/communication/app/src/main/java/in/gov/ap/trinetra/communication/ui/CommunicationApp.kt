package `in`.gov.ap.trinetra.communication.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import `in`.gov.ap.trinetra.communication.data.CommunicationDao
import `in`.gov.ap.trinetra.communication.data.LocalMessageEntity
import `in`.gov.ap.trinetra.communication.model.MessageEnvelope
import `in`.gov.ap.trinetra.communication.model.MessagePriority
import `in`.gov.ap.trinetra.communication.model.MessageSecurity
import `in`.gov.ap.trinetra.communication.model.MessageType
import `in`.gov.ap.trinetra.communication.model.TransportChannel
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.temporal.ChronoUnit

@Composable
fun CommunicationApp(
  dao: CommunicationDao,
  deviceId: String,
  internetAvailable: Boolean,
  smsPermitted: Boolean,
  wifiDirectSupported: Boolean,
  onSendSmsFallback: (String, MessageEnvelope) -> String,
  onDiscoverPeers: () -> Unit,
) {
  val tabs = listOf("Dashboard", "Compose", "Inbox", "Outbox", "Peers", "Relay", "Diagnostics")
  var selectedTab by remember { mutableIntStateOf(0) }

  val inbox by dao.observeInbox().collectAsState(initial = emptyList())
  val outbox by dao.observeOutbox().collectAsState(initial = emptyList())
  val relays by dao.observeRelays().collectAsState(initial = emptyList())
  val peers by dao.observePeers().collectAsState(initial = emptyList())
  val scope = rememberCoroutineScope()
  var lastDiagnostic by remember { mutableStateOf("Ready. Local Room persistence active.") }

  Scaffold { padding ->
    Column(modifier = Modifier.fillMaxSize().padding(padding)) {
      Text(
        text = "TRINETRA Emergency Communication",
        style = MaterialTheme.typography.titleMedium,
        modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
      )
      ScrollableTabRow(selectedTabIndex = selectedTab) {
        tabs.forEachIndexed { idx, title ->
          Tab(selected = selectedTab == idx, onClick = { selectedTab = idx }, text = { Text(title) })
        }
      }

      when (selectedTab) {
        0 -> Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
              Text("Transport Status", style = MaterialTheme.typography.titleSmall)
              Text("Internet: ${if (internetAvailable) "Available" else "Offline (Queued)"}")
              Text("SMS Fallback: ${if (smsPermitted) "Permitted" else "Permission Not Granted"}")
              Text("Wi-Fi Direct: ${if (wifiDirectSupported) "Hardware Supported" else "Unsupported"}")
            }
          }
          Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
              Text("Queue Summary", style = MaterialTheme.typography.titleSmall)
              Text("Outbox Total: ${outbox.size}")
              Text("Pending / Failed: ${outbox.count { it.deliveryStatus == "QUEUED" || it.deliveryStatus == "FAILED" }}")
              Text("Inbox Received: ${inbox.size}")
              Text("Multi-Hop Relays: ${relays.size}")
            }
          }
        }

        1 -> {
          var recipientPhone by remember { mutableStateOf("") }
          var incidentId by remember { mutableStateOf("") }
          var content by remember { mutableStateOf("") }
          var priority by remember { mutableStateOf(MessagePriority.HIGH) }
          var channel by remember { mutableStateOf(TransportChannel.INTERNET) }

          Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
              value = incidentId,
              onValueChange = { incidentId = it },
              label = { Text("Incident UUID (optional)") },
              modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
              value = recipientPhone,
              onValueChange = { recipientPhone = it },
              label = { Text("Recipient Phone (for SMS fallback)") },
              modifier = Modifier.fillMaxWidth(),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              MessagePriority.entries.forEach { p ->
                FilterChip(selected = priority == p, onClick = { priority = p }, label = { Text(p.name) })
              }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              listOf(TransportChannel.INTERNET, TransportChannel.SMS, TransportChannel.LOCAL_WIFI).forEach { ch ->
                FilterChip(selected = channel == ch, onClick = { channel = ch }, label = { Text(ch.name) })
              }
            }
            OutlinedTextField(
              value = content,
              onValueChange = { content = it },
              label = { Text("Operational Message") },
              minLines = 3,
              modifier = Modifier.fillMaxWidth(),
            )
            Button(
              onClick = {
                if (content.isBlank()) return@Button
                val now = Instant.now()
                val sealed = MessageSecurity.seal(
                  MessageEnvelope(
                    incidentId = incidentId.trim().ifBlank { null },
                    senderId = "local-officer",
                    senderDeviceId = deviceId,
                    messageType = MessageType.EMERGENCY_COORDINATION,
                    priority = priority,
                    payload = content.trim(),
                    createdAtUtc = now.toString(),
                    expiresAtUtc = now.plus(24, ChronoUnit.HOURS).toString(),
                  ),
                )
                scope.launch {
                  dao.insertMessageIgnoreDuplicate(
                    LocalMessageEntity(
                      messageId = sealed.messageId,
                      schemaVersion = sealed.schemaVersion,
                      incidentId = sealed.incidentId,
                      senderId = sealed.senderId,
                      senderDeviceId = sealed.senderDeviceId,
                      recipientId = null,
                      recipientGroup = "command_centre",
                      messageType = sealed.messageType.name,
                      priority = sealed.priority.name,
                      priorityRank = sealed.priority.rank,
                      payload = sealed.payload,
                      checksumSha256 = sealed.checksumSha256,
                      hmacSignature = sealed.hmacSignature,
                      originDeviceId = sealed.originDeviceId,
                      lastRelayDeviceId = null,
                      hopCount = 0,
                      maximumHopCount = sealed.maximumHopCount,
                      routeHistoryCsv = deviceId,
                      transportChannel = channel.name,
                      deliveryStatus = "QUEUED",
                      direction = "OUTBOUND",
                      createdAtUtc = sealed.createdAtUtc,
                      createdAtEpochMs = now.toEpochMilli(),
                      expiresAtUtc = sealed.expiresAtUtc,
                      expiresAtEpochMs = now.plus(24, ChronoUnit.HOURS).toEpochMilli(),
                    ),
                  )
                  lastDiagnostic = if (channel == TransportChannel.SMS && recipientPhone.isNotBlank()) {
                    onSendSmsFallback(recipientPhone.trim(), sealed)
                  } else {
                    "Message ${sealed.messageId.take(8)} queued locally (${channel.name})."
                  }
                  content = ""
                }
              },
              modifier = Modifier.fillMaxWidth(),
            ) {
              Text("Queue & Transmit")
            }
            Text(lastDiagnostic, style = MaterialTheme.typography.bodySmall)
          }
        }

        2 -> MessageListScreen("Inbox", inbox)
        3 -> MessageListScreen("Outbox", outbox)

        4 -> Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Button(onClick = onDiscoverPeers) { Text("Discover Local / Wi-Fi Direct Peers") }
          LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            items(peers) { p ->
              Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(10.dp)) {
                  Text("${p.displayName} (${p.transport})")
                  Text("ID: ${p.deviceId} • Connected: ${p.isConnected}", style = MaterialTheme.typography.bodySmall)
                }
              }
            }
          }
        }

        5 -> MessageListScreen("Multi-Hop Relay", relays)

        6 -> Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
          Text("Device ID: $deviceId")
          Text("Last Status: $lastDiagnostic")
          Text("Pending Sync Count: ${outbox.count { !it.syncedToBackend }}")
          Text("Cryptographic keys are never displayed in diagnostics.")
        }
      }
    }
  }
}

@Composable
private fun MessageListScreen(title: String, itemsList: List<LocalMessageEntity>) {
  LazyColumn(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    item { Text("$title (${itemsList.size})", style = MaterialTheme.typography.titleSmall) }
    items(itemsList) { msg ->
      Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
          Text("[${msg.priority}] ${msg.payload}")
          Text(
            "Status: ${msg.deliveryStatus} • Transport: ${msg.transportChannel} • Hops: ${msg.hopCount}/${msg.maximumHopCount}",
            style = MaterialTheme.typography.bodySmall,
          )
          Text("ID: ${msg.messageId.take(8)} • Created: ${msg.createdAtUtc}", style = MaterialTheme.typography.bodySmall)
        }
      }
    }
  }
}
