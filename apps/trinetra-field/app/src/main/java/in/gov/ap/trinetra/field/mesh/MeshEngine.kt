package `in`.gov.ap.trinetra.field.mesh

import android.content.Context
import android.net.wifi.WifiManager
import android.util.Base64
import `in`.gov.ap.trinetra.field.model.MeshMessage
import `in`.gov.ap.trinetra.field.model.MeshMessageType
import `in`.gov.ap.trinetra.field.model.MeshPeer
import `in`.gov.ap.trinetra.field.model.MeshWirePacket
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.File
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.util.Collections
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

@Serializable
private data class DiscoveryBeacon(
  val deviceId: String,
  val officerName: String,
  val ipAddress: String,
  val tcpPort: Int,
)

class MeshEngine(
  private val context: Context,
  private val mediaDir: File,
) {
  companion object {
    const val DISCOVERY_PORT = 45101
    const val TCP_PORT = 45102
  }

  private val json = Json { ignoreUnknownKeys = true }
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  val deviceId: String = UUID.randomUUID().toString().take(8)

  private val seenPacketIds = Collections.newSetFromMap(ConcurrentHashMap<String, Boolean>())
  private val peerMap = ConcurrentHashMap<String, MeshPeer>()

  private val _localIp = MutableStateFlow(resolveLocalWifiIp())
  val localIp: StateFlow<String?> = _localIp.asStateFlow()

  private val _peers = MutableStateFlow<List<MeshPeer>>(emptyList())
  val peers: StateFlow<List<MeshPeer>> = _peers.asStateFlow()

  private val _messages = MutableStateFlow<List<MeshMessage>>(emptyList())
  val messages: StateFlow<List<MeshMessage>> = _messages.asStateFlow()

  private val _running = MutableStateFlow(false)
  val running: StateFlow<Boolean> = _running.asStateFlow()

  private var officerName: String = "Officer-$deviceId"
  private var serverSocket: ServerSocket? = null
  private var udpSocket: DatagramSocket? = null
  private var beaconJob: Job? = null
  private var udpListenJob: Job? = null
  private var tcpListenJob: Job? = null

  fun setOfficerName(name: String) {
    val trimmed = name.trim()
    if (trimmed.isNotEmpty()) officerName = trimmed
  }

  fun start() {
    if (_running.value) return
    _running.value = true
    _localIp.value = resolveLocalWifiIp()

    startTcpServer()
    startUdpDiscoveryListener()
    startUdpBeaconLoop()
  }

  fun stop() {
    _running.value = false
    beaconJob?.cancel()
    udpListenJob?.cancel()
    tcpListenJob?.cancel()
    runCatching { serverSocket?.close() }
    runCatching { udpSocket?.close() }
    serverSocket = null
    udpSocket = null
  }

  fun refreshLocalIp(): String? {
    val ip = resolveLocalWifiIp()
    _localIp.value = ip
    return ip
  }

  fun addManualPeer(ipAddress: String, label: String = "Peer Officer") {
    val cleanIp = ipAddress.trim()
    if (cleanIp.isEmpty() || cleanIp == _localIp.value) return
    val key = cleanIp
    peerMap[key] = MeshPeer(
      deviceId = "manual-${cleanIp.substringAfterLast('.')}",
      officerName = label.ifBlank { "Officer ($cleanIp)" },
      ipAddress = cleanIp,
      tcpPort = TCP_PORT,
      lastSeenEpochMs = System.currentTimeMillis(),
      manual = true,
    )
    publishPeers()
  }

  fun sendText(text: String, targetPeerIp: String? = null) {
    val clean = text.trim()
    if (clean.isEmpty()) return
    val packet = MeshWirePacket(
      packetId = UUID.randomUUID().toString(),
      originDeviceId = deviceId,
      originName = officerName,
      originIp = _localIp.value ?: "0.0.0.0",
      type = MeshMessageType.TEXT,
      text = clean,
    )
    dispatchPacket(packet, targetPeerIp)
  }

  fun sendMediaFile(
    file: File,
    type: MeshMessageType,
    caption: String = "",
    targetPeerIp: String? = null,
  ) {
    if (!file.exists()) return
    scope.launch {
      val bytes = runCatching { file.readBytes() }.getOrNull() ?: return@launch
      val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
      val packet = MeshWirePacket(
        packetId = UUID.randomUUID().toString(),
        originDeviceId = deviceId,
        originName = officerName,
        originIp = _localIp.value ?: "0.0.0.0",
        type = type,
        text = caption,
        mediaFileName = file.name,
        mediaBase64 = b64,
      )
      dispatchPacket(packet, targetPeerIp, localFilePathOverride = file.absolutePath)
    }
  }

  fun sendIncidentBundle(
    incidentJson: String,
    summaryText: String,
    targetPeerIp: String? = null,
  ) {
    val packet = MeshWirePacket(
      packetId = UUID.randomUUID().toString(),
      originDeviceId = deviceId,
      originName = officerName,
      originIp = _localIp.value ?: "0.0.0.0",
      type = MeshMessageType.INCIDENT_BUNDLE,
      text = summaryText,
      incidentJson = incidentJson,
    )
    dispatchPacket(packet, targetPeerIp)
  }

  private fun dispatchPacket(
    packet: MeshWirePacket,
    targetPeerIp: String?,
    localFilePathOverride: String? = null,
  ) {
    seenPacketIds.add(packet.packetId)
    val localMsg = MeshMessage(
      id = packet.packetId,
      senderDeviceId = packet.originDeviceId,
      senderName = packet.originName,
      senderIp = packet.originIp,
      type = packet.type,
      text = packet.text,
      mediaFilePath = localFilePathOverride,
      mediaFileName = packet.mediaFileName,
      incidentJson = packet.incidentJson,
      hops = 0,
      timestampEpochMs = packet.timestampEpochMs,
      outgoing = true,
    )
    appendMessage(localMsg)

    val targets = if (!targetPeerIp.isNullOrBlank()) {
      listOfNotNull(peerMap[targetPeerIp] ?: MeshPeer(targetPeerIp, targetPeerIp, targetPeerIp, TCP_PORT, manual = true))
    } else {
      peerMap.values.toList()
    }

    val payload = json.encodeToString(packet)
    for (peer in targets) {
      scope.launch {
        sendTcpLine(peer.ipAddress, peer.tcpPort, payload)
      }
    }
  }

  private fun startTcpServer() {
    tcpListenJob = scope.launch {
      val server = runCatching { ServerSocket(TCP_PORT) }.getOrNull() ?: return@launch
      serverSocket = server
      while (isActive && _running.value) {
        val client = runCatching { server.accept() }.getOrNull() ?: break
        launch { handleIncomingClient(client) }
      }
    }
  }

  private fun handleIncomingClient(socket: Socket) {
    socket.use { s ->
      val line = runCatching {
        BufferedReader(InputStreamReader(s.getInputStream(), Charsets.UTF_8)).readLine()
      }.getOrNull() ?: return

      val packet = runCatching { json.decodeFromString<MeshWirePacket>(line) }.getOrNull() ?: return
      if (!seenPacketIds.add(packet.packetId)) return
      if (packet.originDeviceId == deviceId) return

      var savedMediaPath: String? = null
      if (!packet.mediaBase64.isNullOrBlank()) {
        val bytes = runCatching { Base64.decode(packet.mediaBase64, Base64.DEFAULT) }.getOrNull()
        if (bytes != null) {
          mediaDir.mkdirs()
          val ext = packet.mediaFileName?.substringAfterLast('.', "bin") ?: "bin"
          val outFile = File(mediaDir, "RX_${packet.packetId.take(8)}_${System.currentTimeMillis()}.$ext")
          runCatching { outFile.writeBytes(bytes) }
          if (outFile.exists()) savedMediaPath = outFile.absolutePath
        }
      }

      val msg = MeshMessage(
        id = packet.packetId,
        senderDeviceId = packet.originDeviceId,
        senderName = packet.originName,
        senderIp = packet.originIp,
        type = packet.type,
        text = packet.text,
        mediaFilePath = savedMediaPath,
        mediaFileName = packet.mediaFileName,
        incidentJson = packet.incidentJson,
        hops = packet.hops + 1,
        timestampEpochMs = packet.timestampEpochMs,
        outgoing = false,
      )
      appendMessage(msg)

      // Multi-hop relay if TTL remains
      if (packet.ttl > 1) {
        val relayPacket = packet.copy(ttl = packet.ttl - 1, hops = packet.hops + 1)
        val relayPayload = json.encodeToString(relayPacket)
        val senderHost = s.inetAddress?.hostAddress
        for (peer in peerMap.values) {
          if (peer.ipAddress != senderHost && peer.ipAddress != packet.originIp) {
            scope.launch { sendTcpLine(peer.ipAddress, peer.tcpPort, relayPayload) }
          }
        }
      }
    }
  }

  private fun sendTcpLine(ip: String, port: Int, line: String) {
    runCatching {
      Socket().use { sock ->
        sock.connect(InetSocketAddress(ip, port), 2500)
        BufferedWriter(OutputStreamWriter(sock.getOutputStream(), Charsets.UTF_8)).use { writer ->
          writer.write(line)
          writer.newLine()
          writer.flush()
        }
      }
    }
  }

  private fun startUdpDiscoveryListener() {
    udpListenJob = scope.launch {
      val sock = runCatching {
        DatagramSocket(null).apply {
          reuseAddress = true
          broadcast = true
          bind(InetSocketAddress(DISCOVERY_PORT))
        }
      }.getOrNull() ?: return@launch
      udpSocket = sock
      val buf = ByteArray(2048)
      while (isActive && _running.value) {
        val dgram = DatagramPacket(buf, buf.size)
        val ok = runCatching { sock.receive(dgram) }.isSuccess
        if (!ok) break
        val text = String(dgram.data, 0, dgram.length, Charsets.UTF_8)
        val beacon = runCatching { json.decodeFromString<DiscoveryBeacon>(text) }.getOrNull() ?: continue
        if (beacon.deviceId == deviceId) continue
        val peerIp = dgram.address?.hostAddress ?: beacon.ipAddress
        peerMap[peerIp] = MeshPeer(
          deviceId = beacon.deviceId,
          officerName = beacon.officerName,
          ipAddress = peerIp,
          tcpPort = beacon.tcpPort,
          lastSeenEpochMs = System.currentTimeMillis(),
          manual = false,
        )
        publishPeers()
      }
    }
  }

  private fun startUdpBeaconLoop() {
    beaconJob = scope.launch {
      while (isActive && _running.value) {
        val myIp = resolveLocalWifiIp()
        _localIp.value = myIp
        if (myIp != null) {
          val beacon = DiscoveryBeacon(
            deviceId = deviceId,
            officerName = officerName,
            ipAddress = myIp,
            tcpPort = TCP_PORT,
          )
          val bytes = json.encodeToString(beacon).toByteArray(Charsets.UTF_8)
          val broadcastTargets = listOfNotNull(
            computeSubnetBroadcast(myIp),
            "255.255.255.255",
          ).distinct()

          for (target in broadcastTargets) {
            runCatching {
              DatagramSocket().use { ds ->
                ds.broadcast = true
                val addr = InetAddress.getByName(target)
                ds.send(DatagramPacket(bytes, bytes.size, addr, DISCOVERY_PORT))
              }
            }
          }
        }
        // Prune stale auto-discovered peers (> 18s)
        val now = System.currentTimeMillis()
        var changed = false
        val iter = peerMap.entries.iterator()
        while (iter.hasNext()) {
          val entry = iter.next()
          if (!entry.value.manual && now - entry.value.lastSeenEpochMs > 18_000L) {
            iter.remove()
            changed = true
          }
        }
        if (changed) publishPeers()
        delay(3_000L)
      }
    }
  }

  private fun publishPeers() {
    _peers.value = peerMap.values.sortedByDescending { it.lastSeenEpochMs }
  }

  private fun appendMessage(msg: MeshMessage) {
    _messages.value = _messages.value + msg
  }

  private fun computeSubnetBroadcast(ip: String): String? {
    val parts = ip.split('.')
    return if (parts.size == 4) "${parts[0]}.${parts[1]}.${parts[2]}.255" else null
  }

  private fun resolveLocalWifiIp(): String? {
    // 1. Check NetworkInterfaces for non-loopback IPv4 (prefer wlan* / ap*)
    val interfaces = runCatching { NetworkInterface.getNetworkInterfaces().toList() }.getOrDefault(emptyList())
    val candidates = mutableListOf<Pair<Int, String>>()
    for (iface in interfaces) {
      if (!iface.isUp || iface.isLoopback) continue
      val priority = if (iface.name.startsWith("wlan") || iface.name.startsWith("ap")) 0 else 1
      for (addr in iface.inetAddresses.toList()) {
        if (addr is Inet4Address && !addr.isLoopbackAddress && addr.isSiteLocalAddress) {
          addr.hostAddress?.let { candidates.add(priority to it) }
        }
      }
    }
    candidates.minByOrNull { it.first }?.second?.let { return it }

    // 2. Fallback via WifiManager
    val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
    @Suppress("DEPRECATION")
    val ipInt = wm?.connectionInfo?.ipAddress ?: 0
    if (ipInt != 0) {
      return "${ipInt and 0xff}.${ipInt shr 8 and 0xff}.${ipInt shr 16 and 0xff}.${ipInt shr 24 and 0xff}"
    }
    return null
  }
}
