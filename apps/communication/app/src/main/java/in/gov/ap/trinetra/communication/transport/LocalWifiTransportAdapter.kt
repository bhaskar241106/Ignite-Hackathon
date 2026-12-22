package `in`.gov.ap.trinetra.communication.transport

import `in`.gov.ap.trinetra.communication.model.MessageEnvelope
import `in`.gov.ap.trinetra.communication.model.MessageSecurity
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.PrintWriter
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket

/**
 * Local Wi-Fi LAN TCP transport for exchanging versioned MessageEnvelopes
 * when devices share a local Wi-Fi network without internet access.
 */
class LocalWifiTransportAdapter(
  private val port: Int = 9411,
  private val hmacKey: ByteArray? = null,
) {
  private val json = Json { ignoreUnknownKeys = true }
  @Volatile private var serverSocket: ServerSocket? = null

  fun startListener(onEnvelopeReceived: (MessageEnvelope) -> String) {
    if (serverSocket != null) return
    val server = ServerSocket(port)
    serverSocket = server
    Thread {
      while (!server.isClosed) {
        try {
          val client = server.accept()
          client.use { sock ->
            val reader = BufferedReader(InputStreamReader(sock.getInputStream()))
            val writer = PrintWriter(sock.getOutputStream(), true)
            val line = reader.readLine() ?: return@use
            val env = json.decodeFromString<MessageEnvelope>(line)
            val valid = MessageSecurity.validate(env, hmacKey = hmacKey)
            if (!valid.isValid) {
              writer.println("REJECT:${valid.reason}")
            } else {
              val status = onEnvelopeReceived(env)
              writer.println("ACK:${env.messageId}:$status")
            }
          }
        } catch (_: Exception) {
          if (server.isClosed) break
        }
      }
    }.apply { isDaemon = true }.start()
  }

  fun sendToPeer(host: String, envelope: MessageEnvelope, timeoutMs: Int = 4000): Result<String> {
    return runCatching {
      Socket().use { socket ->
        socket.connect(InetSocketAddress(host, port), timeoutMs)
        socket.soTimeout = timeoutMs
        val writer = PrintWriter(socket.getOutputStream(), true)
        val reader = BufferedReader(InputStreamReader(socket.getInputStream()))
        writer.println(json.encodeToString(envelope))
        val ack = reader.readLine() ?: error("Empty peer response")
        if (!ack.startsWith("ACK:")) error("Peer rejected message: $ack")
        ack
      }
    }
  }

  fun stopListener() {
    runCatching { serverSocket?.close() }
    serverSocket = null
  }
}
